// Cross-page "show me" requests (e.g. the copilot opening one campaign's detail on the Campaigns page).
// A page takes the pending request when it mounts, or when notified while already mounted.
const pending: Record<string, string> = {};
const fns = new Set<() => void>();
export function requestFocus(kind: string, id: string) { pending[kind] = id; fns.forEach((f) => f()); }
export function takeFocus(kind: string): string | null { const v = pending[kind] ?? null; delete pending[kind]; return v; }
export function onFocus(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; }
