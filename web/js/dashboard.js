import './copy.js';
import { isApp } from './native.js';
import { $, F, esc, every, logo, poolName, signed } from './ui.js';
import { chart } from './curve.js';
import { terminal } from './terminal.js';
import { curves, judge, nearest } from './scan.js';
import { readUniverse } from './engine/chain.js';

const st = { u: null, j: null, near: [], sym: new URLSearchParams(location.search).get('stock'), at: null, mode: 'bps', asked: 0 };
const put = (k, t) => { $(`[data-k="${k}"]`).textContent = t; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const chosen = () => st.near.find((v) => v.symbol === st.sym) || st.near[0] || null;

// ---- the curve and where the gap goes
const slide = $('#size');
const plot = chart($('#plot'), { onAt(p, line, i) {
  slide.max = String(line.pts.length - 1); slide.value = String(i); slide.disabled = false; st.at = p.size;
  slide.setAttribute('aria-valuetext', `${F.usd(p.size, { digits: 0 })}: ${signed(p.usd)}`);
  put('size', F.usd(p.size, { digits: 0 })); put('net', signed(p.usd)); $('[data-k="net"]').className = `big num ${p.usd > 0 ? 'up' : 'down'}`; steps(p, line.route);
} });
function steps(p, r) {
  // the four parts add up to the engine's own quote: middle prices and fees are known, what is left is the trade moving the price
  const parts = [['Gap between the pools', r.grossBps], ['Pool fees', r.midEdgeBps - r.grossBps], ['Your own trade moves the price', p.bps - r.midEdgeBps]]; const ends = [0]; parts.forEach(([, v]) => ends.push(ends[ends.length - 1] + v));
  const lo = Math.min(...ends, 0); const span = Math.max(...ends, 0) - lo || 1; let from = 0;
  const rows = parts.map(([name, v]) => { const a = Math.min(from, from + v); from += v; return [name, v, a]; }); rows.push([p.usd > 0 ? 'Left before our fee and gas' : 'Short of break even', p.bps, Math.min(0, p.bps)]);
  const box = $('#steps'); if (box.children.length !== rows.length) box.innerHTML = rows.map(() => '<li><span></span><b></b><i><em></em></i></li>').join('');
  rows.forEach(([name, v, a], i) => { const li = box.children[i]; li.children[0].textContent = name; li.children[1].textContent = F.bps(v); const bar = li.querySelector('em'); bar.style.left = `${((a - lo) / span) * 100}%`; bar.style.width = `${Math.max(0.6, (Math.abs(v) / span) * 100)}%`; bar.className = v > 0 ? 'up' : 'down'; });
}
async function paintCurve() {
  const v = chosen(); if (!v) return; const id = ++st.asked; const mine = v.routes[0];
  const more = st.near.filter((x) => x !== v).slice(0, 5).map((x) => x.routes[0]);
  const got = await curves([mine, ...more], st.u.ethUsd); if (id !== st.asked) return; const main = got[0];
  if (main.pts.length < 2) { put('route', `${v.symbol}: the engine has no quote for this route right now.`); return; }
  $('[data-k="logo"]').innerHTML = logo(v.stock); put('sym', v.symbol); put('route', `${mine.label}. Read at block ${F.block(st.u.block)}.`); $('[data-k="app"]').href = `/app?stock=${encodeURIComponent(v.symbol)}`; if (isApp) $('#tabs [href*=trade]').href = `/app?stock=${encodeURIComponent(v.symbol)}#trade`;
  const want = st.at ?? 100;
  plot.set({ lines: got.filter((c) => c.pts.length > 1).map((c) => ({ id: c.route.id, label: `${c.route.symbol}. ${c.route.label}`, pts: c.pts, route: c.route })), on: mine.id, mode: st.mode });
  const pts = main.pts; plot.at(pts.reduce((n, p, i) => (Math.abs(Math.log(p.size / want)) < Math.abs(Math.log(pts[n].size / want)) ? i : n), 0));
}
slide.addEventListener('input', () => plot.at(Number(slide.value)));
$('#mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.mode = b.dataset.mode; for (const x of $('#mode').children) x.setAttribute('aria-pressed', String(x === b)); plot.set({ mode: st.mode }); });
function pick(sym) { st.sym = sym; history.replaceState(null, '', `${location.pathname}?stock=${encodeURIComponent(sym)}${location.hash}`); paintField(); paintCurve().catch((e) => console.warn(e)); }

// ---- every stock by how far it is from paying: right of the line would pay, before the trade itself moves the price
const field = $('#field');
function paintField() {
  const W = field.clientWidth; const list = st.near; if (!W || !list.length) return;
  const size = W < 620 ? 26 : 38; const gap = size + 5; const far = Math.max(60, ...list.map((v) => -v.edge)); const zero = W * (W < 620 ? 0.86 : 0.9);
  const x = (edge) => (edge > 0 ? zero + Math.min(1, edge / 60) * (W - zero - size / 2) : zero - Math.sqrt(-edge / far) * (zero - size));
  const put2 = []; for (const v of list) { const cx = Math.max(size / 2, Math.min(W - size / 2, x(v.edge))); let k = 0; let cy = 0; do { cy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (size * 0.52); k++; } while (put2.some((p) => (p.cx - cx) ** 2 + (p.cy - cy) ** 2 < gap ** 2) && k < 60); put2.push({ v, cx, cy }); }
  const tall = Math.max(...put2.map((p) => Math.abs(p.cy))) + size / 2 + 14; field.style.height = `${tall * 2 + 34}px`;
  const small = W < 620; const room = small ? 44 : 84; let last = zero - (small ? 14 : 0); // labels that would touch are left out
  const marks = [5, 10, 25, 50, 100, 200, 400].filter((b) => { const at = x(-b); if (b > far * 0.96 || at < room / 2 || last - at < room) return false; last = at; return true; });
  const lines = $('#field-lines'); lines.innerHTML = `<p class="zero"><span>Break even</span></p>${marks.map((b) => `<p><span>${b}${small ? '' : ' short'}</span></p>`).join('')}`; lines.children[0].style.left = `${zero}px`; marks.forEach((b, i) => { lines.children[i + 1].style.left = `${x(-b)}px`; });
  const box = $('#field-coins'); const have = new Map([...box.children].map((b) => [b.dataset.s, b])); const now = chosen();
  for (const { v, cx, cy } of put2) {
    let b = have.get(v.symbol); have.delete(v.symbol);
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.s = v.symbol; b.innerHTML = `${logo(v.stock)}<span></span>`; box.append(b); }
    b.style.transform = `translate(${(cx - size / 2).toFixed(1)}px, ${(tall + cy - size / 2).toFixed(1)}px)`; b.style.width = b.style.height = `${size}px`; b.setAttribute('aria-pressed', String(v === now)); b.toggleAttribute('data-open', v.edge > 0);
    const say = `${v.symbol}, ${v.edge > 0 ? `${v.edge.toFixed(1)} bps past break even at the middle price` : `${Math.abs(v.edge).toFixed(1)} bps short`}`; b.setAttribute('aria-label', say); b.children[1].textContent = say;
  }
  for (const b of have.values()) b.remove();
}
field.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.s); });
let late = 0; addEventListener('resize', () => { clearTimeout(late); late = setTimeout(paintField, 120); });

// ---- the closest cycle at every read since the page was opened
const tape = [];
function paintTape() {
  const W = 300; const H = 56; const v = tape.slice(-120); if (v.length < 2) return; const lo = Math.min(...v.map((t) => t.edge)); const hi = Math.max(0, ...v.map((t) => t.edge)); const y = (e) => 6 + ((hi - e) / (hi - lo || 1)) * (H - 12); const x = (i) => (i / (v.length - 1)) * W;
  $('#tape').innerHTML = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}"/><path d="M${v.map((t, i) => `${x(i).toFixed(1)} ${y(t.edge).toFixed(1)}`).join('L')}"/>`;
  put('tape', `${tape.length} reads since you opened this page`);
}

// ---- in the Android app the terminal is a tab of its own
if (isApp) {
  const tabs = [...document.querySelectorAll('#tabs [data-view]')]; $('.top .btn').textContent = 'All stocks'; $('[data-k="app"]').textContent = 'Trade this stock';
  const look = (name) => { document.body.dataset.view = name; for (const a of tabs) { if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); } scrollTo(0, 0); dispatchEvent(new Event('resize')); };
  $('#tabs').addEventListener('click', (e) => { const a = e.target.closest('[data-view]'); if (!a) return; e.preventDefault(); history.replaceState(null, '', `${location.pathname}${location.search}${a.hash}`); look(a.dataset.view); });
  look(location.hash === '#terminal' ? 'term' : 'dash');
  globalThis.__arbiBack = () => { if (history.length > 1) return false; location.replace('/app'); return true; };
}

const term = terminal($('#term'), { onCurve: (sym) => { if (st.near.some((v) => v.symbol === sym)) pick(sym); } });
let first = true; let n = 0;
every(12000, async () => {
  const u = await readUniverse({ maxAgeMs: 3000 }); const live = u.source === 'live' && !u.stale; const s = $('#state'); s.className = live ? 'num' : 'stale'; s.textContent = live ? `Block ${F.block(u.block)}` : 'Chain not answering';
  if (!live) return; st.u = u; st.near = nearest(u); if (!chosen()) return; st.sym = chosen().symbol; // the stock on the curve stays put until you choose another one
  const j = await judge(u); st.j = j;
  const pay = j.pays[0]; const c = j.closest; put('close', pay ? `${pay.route.symbol} pays` : c ? c.symbol : F.EMPTY); put('close-by', pay ? `${F.usd(pay.net)} left at a size of ${F.usd(pay.size)}` : c ? `${Math.abs(c.edge).toFixed(1)} bps short of break even` : 'No route to measure');
  const wide = [...st.near].sort((a, b) => b.gap - a.gap)[0]; put('wide', wide ? F.bps(wide.gap, { sign: false }) : F.EMPTY); put('wide-by', wide ? `${wide.symbol}, ${poolName(wide.lo)} against ${poolName(wide.hi)}` : '');
  put('routes', String(j.routes)); put('routes-by', `over ${j.pools} live pools`); put('stocks', `${st.near.length} of ${u.stocks.length}`); put('eth', F.usd(u.ethUsd, { digits: 0 })); put('pays', j.unread ? F.EMPTY : String(j.pays.length));
  if (c || pay) { tape.push({ edge: pay ? 0 : c.edge }); paintTape(); }
  paintField(); if (first || n++ % 2 === 1) await paintCurve();
  if (first) { first = false; document.body.dataset.ready = ''; setTimeout(() => term.type('scan'), calm ? 0 : 700); }
});
