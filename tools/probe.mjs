import { configure } from '../web/js/engine/rpc.js';
import { readUniverse } from '../web/js/engine/chain.js';
import { bestSize, canQuote, mode } from '../web/js/engine/engine.js';
import { CHAIN } from '../web/js/engine/config.js';
configure({ base: process.env.BASE || 'http://127.0.0.1:6180', timeoutMs: 15000 });
const t0 = Date.now();
const u = await readUniverse();
console.log({ source: u.source, block: u.block, ethUsd: u.ethUsd, stocks: u.stocks.length, live: u.livePoolCount, pools: u.poolCount, open: u.openCount, err: u.error, ms: Date.now() - t0 });
for (const s of [...u.stocks].sort((a, b) => b.spreadBps - a.spreadBps).slice(0, 8)) console.log(s.symbol, s.livePools, s.spreadBps.toFixed(1), 'edge', s.best?.midEdgeBps.toFixed(2), s.best?.label);
if (u.best) { const q = await bestSize(u.best, u.ethUsd); console.log(mode(), await canQuote(), { ok: q.ok, profitable: q.profitable, size: q.sizeUsd, profitUsd: q.profitUsd, toYou: q.toYouUsd, calls: q.quotes, err: q.error }); }
