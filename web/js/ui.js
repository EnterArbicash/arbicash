// Small pieces both pages use: the market view of a stock, logos, toast.
import * as F from './engine/format.js';
export { F };
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const MIN_NEAR = 250;

/** Dollars it takes to move a pool's price by about 1%, from its active liquidity. Balances alone mislead: a pool can
 *  hold thousands that sit far from the current price, where nobody can trade against them. */
export function near(p, ethUsd) {
  if (!p.live || !p.liquidity || !p.sqrtPriceX96) return 0;
  const root = Number(p.sqrtPriceX96) / 2 ** 96; const L = Number(p.liquidity);
  const quote = 0.005 * (p.stockIsToken0 ? L * root : L / root);
  return p.quote === 'WETH' ? (quote / 1e18) * ethUsd : quote / 1e6;
}
/** A stock through the pools that can really be traded now. Hollow pools never set the headline gap. */
export function view(stock, ethUsd) {
  const pools = stock.pools.filter((p) => near(p, ethUsd) >= MIN_NEAR).sort((a, b) => a.priceUsd - b.priceUsd);
  const lo = pools[0] || null; const hi = pools[pools.length - 1] || null;
  const ok = pools.length >= 2;
  const keys = new Set(pools.map((p) => p.key));
  const routes = stock.routes.filter((r) => keys.has(r.buy.key) && keys.has(r.sell.key));
  return { stock, symbol: stock.symbol, pools, lo, hi, ok, gap: ok ? (hi.priceUsd / lo.priceUsd - 1) * 1e4 : 0, routes, edge: routes.length ? routes[0].midEdgeBps : null };
}
export const profitUsd = (route, q, ethUsd) => (q && q.ok ? (Number(q.profit) / 10 ** route.startDecimals) * (route.start === 'WETH' ? ethUsd : 1) : null);
export const poolName = (p) => `${p.quote} ${F.feeTier(p.fee)}`;
export const logo = (s) => (s.logo ? `<img class="coin" src="${esc(s.logo)}" alt="" width="28" height="28" loading="lazy">` : `<span class="coin" aria-hidden="true">${esc(s.symbol[0])}</span>`);
export const signed = (n) => (n === null || n === undefined ? F.EMPTY : F.usd(n, { sign: true }));

let hide = 0;
export function toast(text) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = text; requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(hide); hide = setTimeout(() => el.classList.remove('on'), 4200);
}
/** Runs fn now and every ms while the page is visible. */
export function every(ms, fn) {
  let t = 0; let busy = false;
  const tick = async () => { clearTimeout(t); if (document.hidden || busy) return; busy = true; try { await fn(); } catch (e) { console.warn(e); } busy = false; t = setTimeout(tick, ms); };
  document.addEventListener('visibilitychange', tick); tick(); return tick;
}
