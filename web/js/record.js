// The engine's whole history, summed from its own events.
import { F } from './ui.js';
import { arbLogs, readUniverse } from './engine/chain.js';
import { EARLIER } from './engine/config.js';
export const earlier = () => record({ address: EARLIER.address, fromBlock: EARLIER.from, toBlock: EARLIER.to });
export async function record(where = {}) {
  const [u, logs] = await Promise.all([readUniverse({ maxAgeMs: 60000 }), arbLogs({ ...where, limit: 1000 })]);
  const usd = (l, x) => (Number(x) / 10 ** l.startDecimals) * (l.start === 'WETH' ? u.ethUsd : 1);
  const sum = (k) => logs.reduce((s, l) => s + usd(l, l[k]), 0);
  const cycles = logs.map((l) => ({ hash: l.hash, at: l.at, symbol: l.symbol, usd: usd(l, l.profit) }));
  return { cycles, count: logs.length, callers: new Set(logs.map((l) => l.caller)).size, gross: sum('profit'), fee: sum('fee'), largest: logs.length ? Math.max(...logs.map((l) => usd(l, l.profit))) : 0, last: logs[0]?.at || null };
}
export const sentence = (r) => (r.count ? `The engine has completed ${r.count} cycles in its lifetime, worth ${F.usd(r.gross)} in all. The last one was on ${F.date(r.last)}.` : 'This contract is new, and nobody has completed a cycle with it yet.');
