import React, { useEffect, useRef } from "react";

export const fmtInt = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? "—" : Math.round(x).toLocaleString("en-IN"));
export const fmtInr = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? "—" : `₹${Math.round(x).toLocaleString("en-IN")}`);
export const fmtInrK = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? "—" : Math.abs(x) >= 100000 ? `₹${(x / 100000).toFixed(2)}L` : Math.abs(x) >= 1000 ? `₹${(x / 1000).toFixed(1)}k` : `₹${Math.round(x)}`);
export const fmtPct = (x: number | null | undefined, dp = 1) => (x === null || x === undefined || !isFinite(x) ? "—" : `${(x * 100).toFixed(dp)}%`);
export const fmtDate = (d: string | null | undefined) => { if (!d) return "—"; const t = new Date(`${d.slice(0, 10)}T00:00:00Z`); return t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
export const fmtDateShort = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export const CAMPAIGN_COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "var(--c7)", "var(--c8)"];
/** Colour follows the entity (campaign_id order), never its rank. */
export function campaignColor(id: string, allIds: string[]): string {
  const i = [...allIds].sort().indexOf(id);
  return i >= 0 && i < CAMPAIGN_COLORS.length ? CAMPAIGN_COLORS[i] : "var(--c9)";
}

export function Panel({ title, subtitle, actions, children, className = "", id }: { title?: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section className={`panel ${className}`} id={id}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3 pb-2">
          <div>
            {title && <h2 className="text-[15px] leading-tight">{title}</h2>}
            {subtitle && <div className="text-[12px] muted mt-0.5">{subtitle}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-4 pb-4">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, sub, tone, title, big }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "good" | "bad" | "warn"; title?: string; big?: boolean }) {
  const color = tone === "good" ? "var(--good-ink)" : tone === "bad" ? "var(--critical-ink)" : undefined;
  return (
    <div className="panel px-3 py-2.5" title={title}>
      <div className="text-[12px] ink2 font-medium">{label}</div>
      <div className={`display num ${big ? "text-[30px]" : "text-[22px]"} leading-tight mt-0.5`} style={{ color }}>{value}</div>
      {sub && <div className="text-[12px] muted mt-0.5 leading-snug">{sub}</div>}
    </div>
  );
}

export function Delta({ v, unit = "", invert = false }: { v: number | null; unit?: string; invert?: boolean }) {
  if (v === null || !isFinite(v)) return <span className="muted">—</span>;
  if (v === 0) return <span className="muted">±0{unit}</span>;
  const good = invert ? v < 0 : v > 0;
  return <span style={{ color: good ? "var(--good-ink)" : "var(--critical-ink)" }}>{v > 0 ? "▲" : "▼"} {Math.abs(v).toLocaleString("en-IN")}{unit}</span>;
}

export function StatusBadge({ tone, children }: { tone: "good" | "bad" | "warn" | "neutral" | "info"; children: React.ReactNode }) {
  const map = { good: ["var(--good)", "✓"], bad: ["var(--critical)", "!"], warn: ["var(--warn)", "▲"], neutral: ["var(--ink-3)", "•"], info: ["var(--c1)", "i"] } as const;
  const [c, icon] = map[tone];
  return <span className="chip" style={{ borderColor: `color-mix(in srgb, ${c} 50%, transparent)`, background: `color-mix(in srgb, ${c} 12%, transparent)`, color: "var(--ink)" }}><span aria-hidden style={{ color: c, fontWeight: 700 }}>{icon}</span>{children}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus(); return () => window.removeEventListener("keydown", k); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(10,12,14,.45)" }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`panel w-full ${wide ? "max-w-3xl" : "max-w-xl"} mt-10 shadow-xl`}>
        <div className="flex items-center justify-between px-4 py-3 border-b hair"><h2 className="text-[16px]">{title}</h2><button className="btn btn-sm" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: React.ReactNode; hint?: string; error?: string | null }) {
  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {children}
      {hint && !error && <span className="block text-[11px] muted mt-1">{hint}</span>}
      {error && <span className="block text-[12px] mt-1" style={{ color: "var(--critical-ink)" }}>{error}</span>}
    </label>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="text-center py-8 px-4"><div className="font-semibold">{title}</div>{children && <div className="muted text-[13px] mt-1">{children}</div>}</div>;
}

export function Toasts({ items }: { items: { id: number; text: string; tone?: "good" | "bad" }[] }) {
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2" aria-live="polite">
      {items.map((t) => <div key={t.id} className="panel px-4 py-2.5 shadow-lg text-[13px] max-w-sm" style={{ borderLeft: `4px solid ${t.tone === "bad" ? "var(--critical)" : "var(--good)"}` }}>{t.text}</div>)}
    </div>
  );
}

/** Minimal, safe markdown renderer for analyst answers (no HTML passthrough). */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let i = 0, key = 0;
  const inline = (s: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[(Observed|Calculated|Inference|Recommendation|Assumption|Missing data)\])/g;
    let last = 0, m: RegExpExecArray | null, k = 0;
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push(s.slice(last, m.index));
      const t = m[0];
      if (t.startsWith("**")) parts.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
      else if (t.startsWith("`")) parts.push(<code key={k++}>{t.slice(1, -1)}</code>);
      else if (t.startsWith("[")) { const lab = t.slice(1, -1); const cls = { Observed: "tag-obs", Calculated: "tag-calc", Inference: "tag-inf", Recommendation: "tag-rec", Assumption: "tag-asm", "Missing data": "tag-miss" }[lab]; parts.push(<span key={k++} className={`chip ${cls}`} style={{ height: 19, fontSize: 11, marginRight: 2 }}>{lab}</span>); }
      else parts.push(<em key={k++}>{t.slice(1, -1)}</em>);
      last = m.index + t.length;
    }
    if (last < s.length) parts.push(s.slice(last));
    return parts;
  };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { const cells = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim()); if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells); i++; }
      out.push(<div className="scroll" key={key++}><table><thead><tr>{rows[0]?.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•]|\d+\.)\s+/, "")); i++; }
      out.push(<ul key={key++}>{items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>);
      continue;
    }
    const h = /^#{1,4}\s+(.*)$/.exec(l);
    if (h) { out.push(<p key={key++}><strong>{inline(h[1])}</strong></p>); i++; continue; }
    out.push(<p key={key++}>{inline(l)}</p>);
    i++;
  }
  return <div className="md">{out}</div>;
}
