// A JSON-RPC forwarder for forge, cast and anvil, on 127.0.0.1 only.
//
//   PORT=8670 node script/rpc-local.mjs
//
// On this Mac the node's name resolves to a hijacked address and these tools only take a URL, so this asks for the
// address over HTTPS (web/api/_doh.mjs) and relays to the real node. Unlike the site's /api/rpc it relays writes,
// because its job is to carry a deploy. It never sees a key: cast signs first and hands it a signed transaction.
//
// Requests go out PACE_MS apart, CONCURRENCY at a time. When the node answers 429 every request waits, then one goes
// out alone; the rest follow only once that one is answered. The wait doubles each time, up to 30 seconds.
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { postJson } from '../../web/api/_doh.mjs';

const PORT = Number(process.env.PORT || 8670);
const UPSTREAM = process.env.RH_RPC_URL || 'https://rpc.mainnet.chain.robinhood.com';
const PACE_MS = Number(process.env.PACE_MS || 120); const CONCURRENCY = Number(process.env.CONCURRENCY || 2);
const TRIES = 6; const MAX_BATCH = 5; // the node refuses bigger batches
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const backoff = () => Math.min(30000, 1000 * 2 ** limited);
let active = 0; let next = 0; let limited = 0; const queue = [];
async function turn(fn) {
  while (active >= CONCURRENCY) await new Promise((r) => queue.push(r));
  active++;
  try {
    for (let wait; (wait = next - Date.now()) > 0;) await sleep(Math.min(wait, 250));
    next = Date.now() + (limited ? backoff() : PACE_MS);
    return await fn();
  } finally { active--; queue.shift()?.(); }
}

async function send(calls, single) {
  const body = JSON.stringify(single ? calls[0] : calls); const write = calls.some((c) => c?.method === 'eth_sendRawTransaction');
  if (write) console.log('eth_sendRawTransaction: this one broadcasts');
  let last;
  for (let i = 0; i < TRIES; i++) {
    try {
      const r = await turn(() => postJson(UPSTREAM, body, { accept: 'application/json' }, 30000));
      if (r.status === 429) { limited++; const ra = Number(r.headers['retry-after']) * 1000; next = Math.max(next, Date.now() + (ra > 0 ? Math.min(30000, ra) : backoff())); last = new Error('the node is limiting requests (HTTP 429)'); console.log(`429, everything waits ${next - Date.now()} ms`); continue; }
      if (r.status >= 500) { last = new Error(`the node answered HTTP ${r.status}`); console.log(last.message); await sleep(500 * 2 ** i); continue; }
      if (limited) { limited = 0; next = Date.now() + PACE_MS; }
      const out = [JSON.parse(r.text)].flat();
      // a signed transaction the node already has did arrive the first time: answer with its hash
      for (const a of out) {
        const c = calls.find((x) => x?.id === a?.id);
        if (c?.method === 'eth_sendRawTransaction' && /already known|known transaction/i.test(a?.error?.message || '')) { delete a.error; a.result = execFileSync('cast', ['keccak', c.params[0]], { encoding: 'utf8' }).trim(); }
      }
      return out;
    } catch (e) { last = e; console.log(`no answer: ${e.message}`); if (i < TRIES - 1) await sleep(500 * 2 ** i); }
  }
  return calls.map((c) => ({ jsonrpc: '2.0', id: c?.id ?? null, error: { code: -32000, message: `forwarder: ${last?.message || 'no answer'}` } }));
}

http.createServer(async (req, res) => {
  const answer = (status, x) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); };
  if (req.method !== 'POST') return answer(405, { error: 'POST a JSON-RPC body' });
  let body; try { const parts = []; for await (const c of req) parts.push(c); body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return answer(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); }
  if (!Array.isArray(body)) return answer(200, (await send([body], true))[0]);
  const out = []; for (let i = 0; i < body.length; i += MAX_BATCH) out.push(...await send(body.slice(i, i + MAX_BATCH), false));
  return answer(200, out);
}).listen(PORT, '127.0.0.1', () => console.log(`${UPSTREAM} on http://127.0.0.1:${PORT}`));
