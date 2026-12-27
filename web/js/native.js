// Bridge to the Android app. In a browser this file does nothing.
// The native side posts JSON-RPC bodies to Robinhood Chain (read methods only) and answers through __arbiRpcDone.
const host = globalThis.ArbiNative;
export const isApp = !!host;

if (host) {
  const waiting = new Map();
  let seq = 0;
  globalThis.__arbiRpcDone = (id, status, b64) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (!status) { w.fail(new Error('network')); return; }
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    w.ok({ status, text: new TextDecoder().decode(bytes) });
  };
  globalThis.__arbiRpc = (body, { signal } = {}) => new Promise((ok, fail) => {
    const id = `r${++seq}`;
    waiting.set(id, { ok, fail });
    if (signal) signal.addEventListener('abort', () => { waiting.delete(id); fail(new Error('aborted')); }, { once: true });
    host.rpc(id, body);
  });
  document.documentElement.classList.add('is-app');
  // a tab takes the place of the page you are on, so the back button leaves the app instead of walking through old tabs
  globalThis.addEventListener?.('click', (e) => { const a = e.target.closest?.('.tabs a'); if (!a || a.pathname === location.pathname) return; e.preventDefault(); location.replace(a.href); }, true);
}
