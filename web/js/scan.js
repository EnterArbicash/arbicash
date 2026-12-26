// What the watcher does, in the browser: price every route, and let the engine judge the ones that look open.
import { view } from './ui.js';
import { estimateGas, quoteMany, split, fromStartUnits, toStartUnits } from './engine/engine.js';

/** Sizes every curve is quoted at, in dollars. */
export const SIZES = Object.freeze([10, 25, 50, 100, 200, 400, 800, 1500, 3000, 6000, 12000, 25000]);
const TRY = [5, 25, 100, 500, 2500];

const usdOf = (route, x, eth) => fromStartUnits(x, route, eth);

/** The profit curve of several routes at once: [{ route, pts: [{ size, usd, bps }] }], sizes a pool cannot fill left out. */
export async function curves(routes, eth, sizes = SIZES) {
  const list = routes.filter(Boolean); if (!list.length) return [];
  const qs = await quoteMany(list.flatMap((route) => sizes.map((s) => ({ route, amountIn: toStartUnits(s, route, eth) }))));
  return list.map((route, i) => {
    const mine = qs.slice(i * sizes.length, (i + 1) * sizes.length);
    const pts = sizes.map((size, k) => ({ size, q: mine[k] })).filter(({ q }) => q.ok && q.amountInUsed === q.amountIn).map(({ size, q }) => { const usd = usdOf(route, q.profit, eth); return { size, usd, bps: (usd / size) * 1e4 }; });
    return { route, pts, unread: mine.some((q) => q.unread) };
  });
}

/** Every stock that can really be traded, nearest to paying first. */
export const nearest = (u) => u.stocks.map((s) => view(s, u.ethUsd)).filter((v) => v.ok && v.routes.length).sort((a, b) => b.edge - a.edge);

/** One round of the watcher. `pays` holds only cycles the engine itself says would leave you something after fee and gas. */
export async function judge(u) {
  const all = u.stocks.flatMap((s) => s.routes); const near = nearest(u);
  const open = all.filter((r) => r.midEdgeBps > 0).sort((a, b) => b.midEdgeBps - a.midEdgeBps).slice(0, 10); const pays = []; let unread = false;
  if (open.length) {
    const qs = await quoteMany(open.flatMap((route) => TRY.map((s) => ({ route, amountIn: toStartUnits(s, route, u.ethUsd) }))));
    unread = qs.some((q) => q.unread);
    for (const [i, route] of open.entries()) {
      const top = TRY.map((size, k) => ({ size, q: qs[i * TRY.length + k] })).filter(({ q }) => q.ok && q.profit > 0n).sort((a, b) => (b.q.profit > a.q.profit ? 1 : -1))[0];
      if (!top) continue;
      const gas = await estimateGas(route, top.q.amountIn, null, { ethUsd: u.ethUsd }); if (gas.costUsd === null) continue;
      const net = usdOf(route, split(top.q.profit).toYou, u.ethUsd) - gas.costUsd * 1.25;
      if (net > 0) pays.push({ route, size: top.size, net, gas: gas.costUsd });
    }
  }
  return { block: u.block, routes: all.length, pools: u.livePoolCount, near, pays: pays.sort((a, b) => b.net - a.net), closest: near.find((v) => v.edge <= 0) || null, unread };
}
