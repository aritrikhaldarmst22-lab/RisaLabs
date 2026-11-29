// Operational persistence. Layering (later wins, by record id):
//   seed file (static starter plan, published with the page)
//   <- shared db (artifact database; every signed-in viewer reads, writers write)
//   <- local sandbox (this browser only; used when the viewer cannot write the shared db)
// Deletes are soft (deleted:true) so they also override the seed layer and stay auditable.
import type { Ops, SettingsDoc, AuditDoc } from "./types";
import { DEFAULT_SETTINGS } from "./engine";

export type Coll = "campaigns" | "tasks" | "entries" | "targets" | "owners";
export const COLLS: Coll[] = ["campaigns", "tasks", "entries", "targets", "owners"];
const DBC: Record<Coll, string> = { campaigns: "gc_campaigns", tasks: "gc_tasks", entries: "gc_entries", targets: "gc_targets", owners: "gc_owners" };
const SETTINGS_PATH = "gc_meta/settings";
const AUDIT = "gc_audit";
const LS_KEY = "gc_sandbox_v1";

type Docs = Record<string, any>;
interface Layer { campaigns: Docs; tasks: Docs; entries: Docs; targets: Docs; owners: Docs; settings: Partial<SettingsDoc>; audit: AuditDoc[] }
const emptyLayer = (): Layer => ({ campaigns: {}, tasks: {}, entries: {}, targets: {}, owners: {}, settings: {}, audit: [] });

export type Mode = "connecting" | "shared" | "sandbox";
/** Fired around every user write so listeners (the proactive copilot) can measure before/after impact. */
export interface ChangeEvent { phase: "before" | "after"; entity: Coll | "settings"; id: string; summary: string }
export interface StoreState { mode: Mode; reason: string; canWriteShared: boolean | null; sharedReady: boolean; localPersist: boolean; version: number; lastError: string | null; sandboxChanges: number }

declare global { interface Window { claude?: { use: (name: string) => Promise<any> } } }

export class OpsStore {
  private seed: Layer = emptyLayer();
  private shared: Layer = emptyLayer();
  private local: Layer = emptyLayer();
  private db: any = null;
  private listeners = new Set<() => void>();
  private changeFns = new Set<(e: ChangeEvent) => void>();
  private unsubs: (() => void)[] = [];
  private cache: Ops | null = null;
  state: StoreState = { mode: "connecting", reason: "Connecting to the shared workspace…", canWriteShared: null, sharedReady: false, localPersist: true, version: 0, lastError: null, sandboxChanges: 0 };

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  onChange = (fn: (e: ChangeEvent) => void) => { this.changeFns.add(fn); return () => { this.changeFns.delete(fn); }; };
  private fire(e: ChangeEvent) { this.changeFns.forEach((f) => { try { f(e); } catch { /* a listener must never block a save */ } }); }
  private emit(patch: Partial<StoreState> = {}) {
    this.cache = null;
    this.state = { ...this.state, ...patch, version: this.state.version + 1, sandboxChanges: this.countLocal() };
    this.listeners.forEach((l) => l());
  }
  private countLocal() { return COLLS.reduce((s, c) => s + Object.keys(this.local[c]).length, 0) + Object.keys(this.local.settings).length; }

  async init(seed: any) {
    this.seed = { ...emptyLayer(), ...seed, settings: seed?.settings ?? {}, audit: [] };
    this.loadLocal();
    const claude = typeof window !== "undefined" ? window.claude : undefined;
    if (!claude?.use) { this.emit({ mode: "sandbox", reason: "Running outside a Claude viewer: changes are saved in this browser only." }); return; }
    let db: any = null, user: any = null;
    try { [db, user] = await Promise.all([claude.use("db"), claude.use("user")]); } catch { db = null; }
    if (!db) { this.emit({ mode: "sandbox", reason: "Shared database unavailable in this view (signed out or not granted): changes are saved in this browser only." }); return; }
    this.db = db;
    let can: boolean | null = null;
    try { can = user ? await user.can("data.write") : null; } catch { can = null; }
    const timer = setTimeout(() => { if (!this.state.sharedReady) this.emit({ reason: "Shared data has not answered yet; showing the starter plan and any local changes." }); }, 10000);
    let pending = COLLS.length + 1;
    const ready = () => { if (--pending <= 0) { clearTimeout(timer); this.emit({ sharedReady: true }); } };
    for (const c of COLLS) {
      let first = true;
      this.unsubs.push(db.collection(DBC[c]).onSnapshot((snap: any) => {
        const docs: Docs = {}; for (const d of snap.docs) docs[d.id] = d.data();
        this.shared[c] = docs;
        if (first && !snap.metadata?.fromCache) { first = false; ready(); } else this.emit();
      }, (e: any) => { this.emit({ lastError: `Shared ${c}: ${e?.code ?? "error"}` }); if (first) { first = false; ready(); } }));
    }
    let firstS = true;
    this.unsubs.push(db.doc(SETTINGS_PATH).onSnapshot((snap: any) => {
      this.shared.settings = snap.exists ? (snap.data() as any) : {};
      if (firstS && !snap.metadata?.fromCache) { firstS = false; ready(); } else this.emit();
    }, () => { if (firstS) { firstS = false; ready(); } }));
    this.unsubs.push(db.collection(AUDIT).orderBy("at", "desc").limit(150).onSnapshot((snap: any) => { this.shared.audit = snap.docs.map((d: any) => d.data()); this.emit(); }, () => {}));
    if (can === false) this.emit({ mode: "sandbox", canWriteShared: false, reason: "You can view the shared workspace but not change it: your edits are saved as a private sandbox in this browser." });
    else this.emit({ mode: "shared", canWriteShared: can, reason: "Changes are saved to the shared workspace and visible to every viewer." });
  }

  // ---------- merged view used by the engine ----------
  ops(): Ops {
    if (this.cache) return this.cache;
    const merge = (c: Coll) => { const o: Docs = { ...this.seed[c], ...this.shared[c], ...this.local[c] }; for (const k of Object.keys(o)) if (o[k]?.deleted) delete o[k]; return o; };
    const audit = [...this.local.audit, ...this.shared.audit].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 200);
    this.cache = { campaigns: merge("campaigns"), tasks: merge("tasks"), entries: merge("entries"), targets: merge("targets"), owners: merge("owners"), settings: { ...DEFAULT_SETTINGS, ...this.seed.settings, ...this.shared.settings, ...this.local.settings }, audit };
    return this.cache;
  }

  // ---------- writes ----------
  private async writeShared(path: string, doc: any): Promise<boolean> {
    if (this.state.mode !== "shared" || !this.db) return false;
    try { await this.db.doc(path).set(JSON.parse(JSON.stringify(doc))); return true; }
    catch (e: any) {
      if (e?.code === "invalid_argument" || e?.code === "not_granted" || e?.code === "revoked") { this.emit({ mode: "sandbox", canWriteShared: false, reason: "The shared workspace refused the write (view-only access): your edits are now saved as a private sandbox in this browser." }); return false; }
      if (e?.code === "unavailable") { await new Promise((r) => setTimeout(r, 400 + Math.random() * 600)); try { await this.db.doc(path).set(JSON.parse(JSON.stringify(doc))); return true; } catch { /* fall through */ } }
      this.emit({ lastError: `Save failed (${e?.code ?? "error"}): kept in this browser` });
      return false;
    }
  }
  async put(c: Coll, id: string, doc: any, summary: string) {
    this.fire({ phase: "before", entity: c, id, summary });
    const ok = await this.writeShared(`${DBC[c]}/${id}`, doc);
    if (!ok) { this.local[c][id] = doc; this.saveLocal(); }
    else { this.shared[c][id] = doc; delete this.local[c][id]; this.saveLocal(); }
    await this.audit(ok ? "shared" : "sandbox", "save", c, id, summary);
    this.emit();
    this.fire({ phase: "after", entity: c, id, summary });
  }
  async remove(c: Coll, id: string, summary: string) {
    const existing = this.ops()[c][id] ?? {};
    await this.put(c, id, { ...existing, deleted: true, updated_at: new Date().toISOString() }, summary);
  }
  async setSettings(patch: Partial<SettingsDoc>) {
    const summary = `Settings: ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(", ")}`;
    this.fire({ phase: "before", entity: "settings", id: "forecast", summary });
    const next = { ...this.shared.settings, ...patch };
    const ok = await this.writeShared(SETTINGS_PATH, next);
    if (ok) this.shared.settings = next; else { this.local.settings = { ...this.local.settings, ...patch }; this.saveLocal(); }
    await this.audit(ok ? "shared" : "sandbox", "settings", "settings", "forecast", summary);
    this.emit();
    this.fire({ phase: "after", entity: "settings", id: "forecast", summary });
  }
  private async audit(mode: "shared" | "sandbox", action: string, entity: string, entity_id: string, summary: string) {
    const a: AuditDoc = { audit_id: `A-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), action, entity, entity_id, summary, mode };
    if (mode === "shared" && this.db) { try { await this.db.doc(`${AUDIT}/${a.audit_id}`).set(a as any); return; } catch { /* keep local */ } }
    this.local.audit = [a, ...this.local.audit].slice(0, 100); this.saveLocal();
  }
  resetSandbox() { this.local = emptyLayer(); this.saveLocal(); this.emit(); }

  private loadLocal() {
    try { const s = localStorage.getItem(LS_KEY); if (s) this.local = { ...emptyLayer(), ...JSON.parse(s) }; }
    catch { this.state = { ...this.state, localPersist: false }; }
  }
  private saveLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(this.local)); }
    catch { if (this.state.localPersist) this.state = { ...this.state, localPersist: false, lastError: "Browser storage unavailable: sandbox changes last until reload" }; }
  }
}

export const store = new OpsStore();
