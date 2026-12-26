// What the engines have done, summed from their own events.
import { F } from './ui.js';
import { arbLogs, readUniverse } from './engine/chain.js';
import { EARLIER } from './engine/config.js';
export const earlier = () => record({ address: EARLIER.address, fromBlock: EARLIER.from, toBlock: EARLIER.to });
export async function record(where = {}) {
  const [u, logs] = await Promise.all([readUniverse({ maxAgeMs: 60000 }), arbLogs({ ...where, limit: 1000 })]);
  const usd = (l, x) => (Number(x) / 10 ** l.startDecimals) * (l.start === 'WETH' ? u.ethUsd : 1);
  const sum = (k) => logs.reduce((s, l) => s + usd(l, l[k]), 0);
  const cycles = logs.map((l) => ({ hash: l.hash, at: l.at, symbol: l.symbol, usd: usd(l, l.profit) }));
  return { cycles, count: logs.length, who: logs.map((l) => l.caller), callers: new Set(logs.map((l) => l.caller)).size, gross: sum('profit'), fee: sum('fee'), largest: logs.length ? Math.max(...logs.map((l) => usd(l, l.profit))) : 0, last: logs[0]?.at || null };
}
/** Both engines together. `now` is the contract in use, `was` the one before it, so a page can always say which did what. */
export async function both() {
  const [now, was] = await Promise.all([record(), earlier()]);
  const tag = (r, is) => r.cycles.map((c) => ({ ...c, is }));
  return { now, was, cycles: [...tag(now, 'now'), ...tag(was, 'was')], count: now.count + was.count, callers: new Set([...now.who, ...was.who]).size, gross: now.gross + was.gross, fee: now.fee + was.fee, largest: Math.max(now.largest, was.largest), last: now.last || was.last };
}
export const sentence = (r) => `Our engines have completed ${r.count} cycles so far, worth ${F.usd(r.gross)} in all. ${r.now.count ? `The contract in use now did ${r.now.count} of them.` : 'None of them ran on the contract in use now, which is new.'}`;
