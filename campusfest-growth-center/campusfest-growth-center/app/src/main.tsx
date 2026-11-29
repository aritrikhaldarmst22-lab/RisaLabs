import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
import { buildClean, fetchRaw } from "./lib/pipeline";
import { store } from "./lib/store";

const root = createRoot(document.getElementById("root")!);
function Loading({ done, total }: { done: number; total: number }) {
  return (
    <div style={{ padding: 48, maxWidth: 520 }}>
      <div className="display" style={{ fontSize: 22 }}>CampusFest Growth Center</div>
      <div className="muted" style={{ marginTop: 6 }}>Loading the original attendee dataset and running the pipeline (validate → de-duplicate → join → snapshot)…</div>
      <div style={{ marginTop: 14, height: 6, background: "var(--line)", borderRadius: 4 }}><div style={{ width: `${(done / Math.max(1, total)) * 100}%`, height: 6, background: "var(--ink)", borderRadius: 4, transition: "width .2s" }} /></div>
      <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>{done} of {total} source tables loaded</div>
    </div>
  );
}
async function boot() {
  root.render(<Loading done={0} total={9} />);
  try {
    const [raw, seed, model] = await Promise.all([
      fetchRaw("data/raw/", (d, t) => root.render(<Loading done={d} total={t} />)),
      fetch("data/seed/ops_seed.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch("data/model/growth_model.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    const data = buildClean(raw);
    store.init(seed);
    root.render(<App data={data} model={model} />);
  } catch (e: any) {
    root.render(<div style={{ padding: 48 }}><h2>Could not load the source data</h2><p className="muted">{String(e?.message ?? e)}</p><p className="muted">The page needs its data/raw/*.json files beside it. Reload to try again.</p></div>);
  }
}
boot();
