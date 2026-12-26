// Watches every route and tells you when a cycle really pays: after the pool fees, our fee and the gas.
//
//   node tools/watch.mjs              every 15 seconds until you press Ctrl-C
//   node tools/watch.mjs --once       one round, then stop
//   node tools/watch.mjs --id         speaks Indonesian
//
// MIN_USD (0.01) is the least it must leave you. EVERY (15) is the pause in seconds. It only reads: there is no key here
// and it sends nothing. You open the app and sign, if you want to. A gap can close before you do; then the cycle reverts
// and costs you the gas. On a Mac it also shows a notification. What it finds goes to watch-log.csv.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import relay from '../web/api/rpc.js';
import { ENGINE } from '../web/js/engine/config.js';
import { configure, multicall } from '../web/js/engine/rpc.js';
import { readUniverse, routesFor } from '../web/js/engine/chain.js';
import { bestSize, estimateGas, fromStartUnits, quote, quoteGrid, split } from '../web/js/engine/engine.js';

const has = (f) => process.argv.includes(f);
const ONCE = has('--once');
const MIN = Number(process.env.MIN_USD || 0.01);
const EVERY = Math.max(5, Number(process.env.EVERY || 15)) * 1000;
const GAS_MARGIN = 1.25; // a cycle can use about a quarter more gas than the typical figure
const AGAIN_MS = 10 * 60 * 1000; // the same stock is not announced again sooner, unless it pays twice as much
const SIZES = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];
const LOG = process.env.WATCH_LOG || fileURLToPath(new URL('../watch-log.csv', import.meta.url));

const EN = {
  on: 'Watching', onBody: 'You will be told here when a cycle really pays.', least: 'At least', quiet: 'The chain is not answering, trying again', paused: 'The owner has paused the engine', found: 'pays now',
  none: (b, n, near) => `block ${b}, ${n} routes, none pays. Closest: ${near}`, near: (s, x) => `${s}, short by ${x} bps`, small: (s, x, gas) => `${s}, earns ${x} but gas is ${gas}`,
  body: (r, size, net) => `${r}. Size ${size}, about ${net} left after gas. The gap can close within seconds.`, stop: (n, f) => `Stopped. ${n} rounds, ${f} paying cycles seen.`,
};
const ID = {
  on: 'Pemantau menyala', onBody: 'Anda diberi tahu di sini kalau ada celah yang benar-benar untung.', least: 'Minimal', quiet: 'Chain tidak menjawab, dicoba lagi', paused: 'Engine sedang dijeda pemiliknya', found: 'untung sekarang',
  none: (b, n, near) => `blok ${b}, ${n} rute, belum ada yang untung. Terdekat: ${near}`, near: (s, x) => `${s}, kurang ${x} bps`, small: (s, x, gas) => `${s}, untung ${x} tapi gasnya ${gas}`,
  body: (r, size, net) => `${r}. Ukuran ${size}, bersih sekitar ${net} setelah gas. Celah bisa hilang dalam hitungan detik.`, stop: (n, f) => `Berhenti. ${n} putaran, ${f} celah untung terlihat.`,
};
const say = has('--id') ? ID : EN;

const usd = (x) => `$${x.toFixed(x < 1 ? 4 : 2)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// in a terminal the quiet rounds overwrite one line; a cycle that pays stays on the screen
const line = (text, keep = false) => {
  const s = `${new Date().toTimeString().slice(0, 8)}  ${text}`;
  if (!process.stdout.isTTY) console.log(s);
  else process.stdout.write(`\r\x1b[2K${keep ? `${s}\n` : s.slice(0, (process.stdout.columns || 100) - 1)}`);
};
const notify = (title, body) => {
  if (process.platform !== 'darwin' || ONCE) return;
  execFile('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"', '-e', 'end run', title, body], () => {});
};

// the site's own read-only relay, for this program alone
const server = http.createServer(relay);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
configure({ base: `http://127.0.0.1:${server.address().port}` });

let rounds = 0;
let finds = 0;
const told = new Map();

/** What the best size of a route leaves the caller. `pays` is false below MIN; null means every size loses. */
async function price(route, eth, feeBps) {
  const rows = (await quoteGrid(route, SIZES, eth)).filter((g) => g.ok);
  let top = rows.reduce((a, g) => (!a || g.profit > a.profit ? g : a), null);
  if (!top || top.profit <= 0n) return null;
  const fine = await bestSize(route, eth);
  if (fine.ok && fine.profit > top.profit) top = fine;
  const gas = await estimateGas(route, top.amountIn, null, { ethUsd: eth });
  if (gas.costUsd === null) return null;
  const cost = gas.costUsd * GAS_MARGIN;
  const net = (q) => fromStartUnits(split(q.profit, feeBps).toYou, route, eth) - cost;
  const found = (q, pays) => ({ route, size: top.sizeUsd, net: net(q), gas: cost, pays });
  if (net(top) < MIN) return found(top, false);
  await sleep(1500); // still there a moment later?
  const again = await quote(route, top.amountIn);
  return again.ok && again.profit > 0n ? found(again, net(again) >= MIN) : null;
}

async function round() {
  const u = await readUniverse();
  if (u.source !== 'live' || u.stale) { line(say.quiet); return; }
  const [fee, paused] = await multicall([
    { target: ENGINE.address, fn: 'function feeBps() view returns (uint256)', args: [] },
    { target: ENGINE.address, fn: 'function paused() view returns (bool)', args: [] },
  ]);
  if (!fee.ok || !paused.ok) { line(say.quiet); return; }
  if (paused.value) { line(say.paused); return; }
  const routes = u.stocks.flatMap((s) => routesFor(s, { ethUsd: u.ethUsd, wethUsdg: u.wethUsdg })).sort((a, b) => b.midEdgeBps - a.midEdgeBps);
  rounds++;
  // a route with no edge left at the middle price loses at every size, because size only moves the prices against it
  // (an almost empty pool can show a huge edge that no size can earn: the engine's own quote sorts those out)
  const priced = [];
  const open = routes.filter((x) => x.midEdgeBps > 0).slice(0, 20);
  while (open.length) priced.push(...(await Promise.all(open.splice(0, 5).map((r) => price(r, u.ethUsd, Number(fee.value))))).filter(Boolean));
  const hits = priced.filter((p) => p.pays);
  if (!hits.length) {
    const small = priced.sort((a, b) => b.net - a.net)[0]; const n = routes.find((x) => x.midEdgeBps <= 0);
    line(say.none(u.block, routes.length, small ? say.small(small.route.symbol, usd(small.net + small.gas), usd(small.gas)) : n ? say.near(n.symbol, Math.abs(n.midEdgeBps).toFixed(1)) : '--'));
    return;
  }
  const best = new Map(); // one line per stock
  for (const h of hits) if (!best.has(h.route.symbol) || best.get(h.route.symbol).net < h.net) best.set(h.route.symbol, h);
  for (const [symbol, h] of best) {
    finds++;
    if (!existsSync(LOG)) appendFileSync(LOG, 'time,block,stock,route,size_usd,net_usd,gas_usd\n');
    appendFileSync(LOG, `${new Date().toISOString()},${u.block},${symbol},${h.route.label},${h.size},${h.net.toFixed(6)},${h.gas.toFixed(6)}\n`);
    const body = say.body(h.route.label, usd(h.size), usd(h.net));
    line(`${symbol} ${say.found}. ${body} https://arbicash.de/app?stock=${encodeURIComponent(symbol)}`, true);
    const was = told.get(symbol);
    if (was && Date.now() - was.at < AGAIN_MS && h.net < was.net * 2) continue;
    told.set(symbol, { at: Date.now(), net: h.net });
    notify(`${symbol} ${say.found}`, `${body} arbicash.de/app?stock=${symbol}`);
  }
}

// a connection that breaks after its request has already ended reports here; the next round opens a new one
const BROKEN = new Set(['EPIPE', 'ECONNRESET', 'ETIMEDOUT', 'ENETDOWN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENOTCONN']);
process.on('uncaughtException', (e) => { if (!BROKEN.has(e?.code)) { console.error(e); process.exit(1); } line(`${say.quiet} (${e.code})`); });
process.on('SIGINT', () => { console.log(`\n${say.stop(rounds, finds)}`); process.exit(0); });
if (!ONCE) { console.log(`${say.on}. ${say.onBody} ${say.least} ${usd(MIN)}.`); notify(say.on, say.onBody); }
do {
  try { await round(); } catch (e) { line(`${say.quiet}: ${String(e?.message || e).slice(0, 90)}`); }
  if (!ONCE) await sleep(EVERY);
} while (!ONCE);
process.exit(finds ? 0 : 3);
