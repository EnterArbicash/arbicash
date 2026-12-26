import './copy.js';
import './native.js';
import { $, $$, F, esc, every, logo, poolName, profitUsd, signed, view, MIN_NEAR } from './ui.js';
import { readUniverse } from './engine/chain.js';
import { bestSize, fromStartUnits, quoteMany, split, toStartUnits } from './engine/engine.js';
import { chart } from './curve.js';
import { curves } from './scan.js';
import { terminal } from './terminal.js';

// two lines across the sky, set apart by the live gap; the square root keeps 2 bps visible and 200 bps on the page
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let picks = []; let turn = 0;
function show(v) {
  const put = (k, t) => { $(`[data-p="${k}"]`).textContent = t; };
  $('[data-p="logo"]').innerHTML = logo(v.stock); $('[data-p="link"]').href = `/app?stock=${encodeURIComponent(v.symbol)}`;
  put('sym', v.symbol); put('gap', `${F.bps(v.gap, { sign: false })} apart`); put('lo', F.usd(v.lo.priceUsd)); put('hi', F.usd(v.hi.priceUsd)); put('lo-pool', poolName(v.lo)); put('hi-pool', poolName(v.hi));
  $('#hero').style.setProperty('--k', Math.min(1, Math.sqrt(Math.max(0, v.gap)) / 14).toFixed(3)); $('#quote').hidden = false;
}
// the next stock every seven seconds, unless someone is reading this one
setInterval(() => {
  if (calm || document.hidden || !picks.length || scrollY > innerHeight || $('#quote').matches(':hover, :focus-within')) return;
  turn = (turn + 1) % Math.min(5, picks.length); show(picks[turn]);
}, 7000);

// the app preview: the trade screen of the widest gap, fed by the same quotes
const quoted = new Map(); const cents = new Map(); const unread = new Set();
function paintTrade(v) {
  const usd = cents.get(v.symbol); const known = Number.isFinite(usd);
  const text = { sym: v.symbol, gap: `${F.bps(v.gap, { sign: false })} apart`, lo: F.usd(v.lo.priceUsd), hi: F.usd(v.hi.priceUsd), buy: poolName(v.lo), sell: poolName(v.hi), back: known ? F.usd(100 + usd) : F.EMPTY, net: known ? signed(usd) : F.EMPTY, say: unread.has(v.symbol) ? 'The chain did not answer. Trying again.' : !cents.has(v.symbol) ? 'Asking the engine' : !known ? 'No fill at this size' : usd > 0 ? 'The best route would pay, before our fee and gas.' : 'Even the best route does not pay right now.' };
  for (const [k, t] of Object.entries(text)) $$(`[data-trade] [data-d="${k}"]`).forEach((el) => { el.textContent = t; });
  $$('[data-trade] [data-d="logo"]').forEach((el) => { el.innerHTML = logo(v.stock); });
  $$('[data-trade] .d-net').forEach((el) => el.classList.toggle('neg', known && usd <= 0));
}
const mark = (td) => { const s = td.dataset.q; td.textContent = quoted.get(s) || F.EMPTY; td.toggleAttribute('data-pay', cents.get(s) > 0); };
function paintBoard(u) {
  const live = u.stocks.map((s) => view(s, u.ethUsd)).filter((v) => v.ok).sort((a, b) => b.gap - a.gap);
  if (!live.length) { $('#board-note').textContent = 'The chain did not answer just now. Prices return on their own when it does.'; return live; }
  picks = live.slice(0, 8); show(picks[Math.min(turn, picks.length - 1)]); paintTrade(picks[0]);
  const top = live[0].gap;
  $('#rows').innerHTML = picks.map((v) => `<tr><td><a href="/app?stock=${encodeURIComponent(v.symbol)}">${logo(v.stock)}${esc(v.symbol)}<small>${esc(v.stock.label)}</small></a></td><td class="num opt">${F.usd(v.lo.priceUsd)}</td><td class="opt" aria-hidden="true"><span class="span"><i data-w="${Math.max(2, (v.gap / top) * 88).toFixed(1)}"></i></span></td><td class="num opt">${F.usd(v.hi.priceUsd)}</td><td class="num r">${F.bps(v.gap, { sign: false })}</td><td class="num r" data-q="${esc(v.symbol)}"></td></tr>`).join('');
  $$('.span i').forEach((b) => { b.style.width = `${b.dataset.w}%`; }); $$('[data-q]').forEach(mark);
  $('#board-note').textContent = `Block ${F.block(u.block)}. Pools that ${F.usd(MIN_NEAR, { digits: 0 })} would move by 1% are left out. ${live.length} stocks qualify.`;
  return live;
}

async function paintNote(u, live) {
  // the eight stocks on the board plus the best candidates by mid price, all quoted at $100 by the engine itself
  const best = live.flatMap((v) => v.routes.slice(0, 1));
  const routes = [...new Set([...best.slice(0, 8), ...[...best].sort((x, y) => y.midEdgeBps - x.midEdgeBps).slice(0, 12)])];
  if (!routes.length) return;
  const qs = await quoteMany(routes.map((route) => ({ route, amountIn: toStartUnits(100, route, u.ethUsd) })));
  const ranked = routes.map((route, i) => ({ route, usd: profitUsd(route, qs[i], u.ethUsd) ?? -Infinity, unread: Boolean(qs[i] && qs[i].unread) })).sort((x, y) => y.usd - x.usd);
  for (const r of ranked) {
    const s = r.route.symbol;
    if (r.unread) { unread.add(s); quoted.set(s, 'Not read'); cents.delete(s); continue; }
    unread.delete(s); quoted.set(s, Number.isFinite(r.usd) ? signed(r.usd) : 'No fill'); cents.set(s, r.usd);
  }
  if (ranked.some((r) => r.unread)) n = 0; // ask again at the next refresh, not two refreshes later
  if (picks.length) paintTrade(picks[0]);
  $$('[data-q]').forEach(mark);
  if (!Number.isFinite(ranked[0].usd)) return;
  const { route } = ranked[0];
  const b = await bestSize(route, u.ethUsd);
  if (!b.ok) return;
  const pays = b.profitable;
  const { fee } = split(b.profit);
  const usd = (x) => fromStartUnits(x, route, u.ethUsd);
  const put = (k, v) => { $(`[data-n="${k}"]`).textContent = v; };
  put('borrow', F.usd(usd(b.amountInUsed))); put('buy', poolName(route.buy)); put('sell', poolName(route.sell)); put('back', F.usd(usd(b.amountOut)));
  put('total', pays ? signed(b.toYouUsd) : '$0.00'); $('#wave').dataset.pays = pays ? '1' : '0';
  put('block', `Read at block ${F.block(u.block)}.`);
  put('verdict', pays ? `${route.symbol} is the best cycle now. It would pay you ${F.usd(b.toYouUsd)} after our fee of ${F.usd(usd(fee))}, before a few cents of gas.` : `${route.symbol} comes closest now, and it is ${F.usd(Math.abs(b.profitUsd))} short, so this cycle would revert. We checked ${routes.length} routes.`);
  const others = ranked.slice(1).filter((r) => Number.isFinite(r.usd) && r.route.symbol !== route.symbol).slice(0, 4).map((r) => r.route);
  const got = await curves([route, ...others], u.ethUsd); if (got[0].pts.length < 3) return;
  plot.set({ lines: got.filter((c) => c.pts.length > 1).map((c) => ({ id: c.route.id, label: `${c.route.symbol}. ${c.route.label}`, pts: c.pts, route: c.route })), on: route.id });
  if (!shown) { shown = true; plot.at(Math.max(0, got[0].pts.findIndex((p) => p.size === 100))); }
}

let shown = false; const slide = $('#size');
const plot = chart($('#curve'), { onAt(p, line, i) {
  slide.max = String(line.pts.length - 1); slide.value = String(i); slide.disabled = false;
  $('#curve-out').textContent = signed(p.usd); $('#curve-label').textContent = `before our fee, trading ${F.usd(p.size, { digits: 0 })} of ${line.route.symbol}`;
  slide.setAttribute('aria-valuetext', `${F.usd(p.size, { digits: 0 })}: ${signed(p.usd)}`);
} });
slide.addEventListener('input', () => plot.at(Number(slide.value)));

// the terminal types its first command when you reach it
const term = terminal($('#term'));
new IntersectionObserver((seen, eye) => { if (seen.some((e) => e.isIntersecting)) { eye.disconnect(); term.type('scan'); } }, { threshold: 0.45 }).observe($('#term'));

import('./record.js').then(async ({ record, sentence }) => { $('#record').textContent = sentence(await record()); }).catch(() => {});

let n = 0;
every(12000, async () => {
  const u = await readUniverse({ maxAgeMs: 5000 });
  const live = paintBoard(u);
  if (live.length && n++ % 3 === 0) await paintNote(u, live);
});
