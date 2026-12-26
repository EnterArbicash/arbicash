// The profit curve: what a cycle returns at every size. The dots are quotes from the engine; the line between them is drawn.
import { F, esc } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const money = (n) => (n >= 1000 ? `$${n / 1000}K` : `$${n}`);
let made = 0;

/** A smooth path through the points that never rises above or falls below them (monotone cubic, Fritsch and Carlson). */
function smooth(p) {
  if (p.length < 3) return `M${p.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}`;
  const n = p.length; const d = []; const m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])); m.push(d[n - 2]);
  let s = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const h = (p[i + 1][0] - p[i][0]) / 3; s += `C${(p[i][0] + h).toFixed(1)} ${(p[i][1] + m[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)} ${(p[i + 1][1] - m[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)} ${p[i + 1][1].toFixed(1)}`; }
  return s;
}

/**
 * chart(svg, { onAt }) -> { set({ lines, on, mode }), at(i), sizes() }
 * lines: [{ id, label, pts: [{ size, usd, bps }] }], on: the id drawn in full, mode: 'bps' or 'usd'.
 */
export function chart(svg, { onAt = () => {} } = {}) {
  const id = `c${++made}`; let st = { lines: [], on: null, mode: 'bps' }; let at = 0; let geo = null;
  const el = (name, cls) => { const e = document.createElementNS(NS, name); e.setAttribute('class', cls); return e; };
  svg.innerHTML = `<defs><linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="0" x2="0"><stop class="up"/><stop class="up"/><stop class="down"/><stop class="down"/></linearGradient><linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" x2="0"><stop class="up" stop-opacity=".34"/><stop class="up" stop-opacity="0"/><stop class="down" stop-opacity="0"/><stop class="down" stop-opacity=".3"/></linearGradient><clipPath id="${id}c"><rect/></clipPath><linearGradient id="${id}h"><stop offset=".25" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="${id}m" maskUnits="userSpaceOnUse"><rect fill="url(#${id}h)"/></mask></defs>`;
  const grid = el('g', 'grid'); const others = el('g', 'others'); const area = el('path', 'area'); const plot = el('path', 'plot'); const dots = el('g', 'dots'); const cur = el('g', 'cursor');
  for (const e of [others, area, plot]) e.setAttribute('clip-path', `url(#${id}c)`);
  const veil = el('g', 'veil'); veil.setAttribute('mask', `url(#${id}m)`); veil.append(area); area.setAttribute('fill', `url(#${id}f)`); plot.setAttribute('stroke', `url(#${id}s)`); svg.append(grid, others, veil, plot, dots, cur);
  const main = () => st.lines.find((l) => l.id === st.on) || st.lines[0];

  function draw() {
    const line = main(); if (!line || line.pts.length < 2) return;
    const W = svg.clientWidth || 760; const H = svg.clientHeight || 380; const val = (p) => p[st.mode]; const tight = W < 520;
    const best = Math.max(...line.pts.map(val)); const room = st.mode === 'bps' ? 140 : Math.max(1, Math.abs(best) * 14);
    const seen = line.pts.map(val).filter((v) => v >= best - room); const side = st.lines.flatMap((l) => l.pts.map(val)).filter((v) => v >= best - room);
    const hi = Math.max(0, ...side); const lo = Math.min(0, ...seen); const pad = (hi - lo) * 0.1 || 1;
    const L = 2; const R = W - 2; const T = 14; const B = H - 30; const all = [...new Set(st.lines.flatMap((l) => l.pts.map((p) => p.size)))].sort((a, b) => a - b); const a = Math.log(all[0]); const z = Math.log(all[all.length - 1]);
    const x = (s) => L + 8 + ((Math.log(s) - a) / (z - a || 1)) * (R - L - 16); const y = (v) => T + ((hi + pad - v) / (hi - lo + pad * 2)) * (B - T); const y0 = y(0);
    geo = { x, y, B, line, W };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); for (const box of svg.querySelectorAll('clipPath rect, mask, mask rect')) for (const [k, v] of Object.entries({ x: 0, y: 0, width: W, height: B + 2 })) box.setAttribute(k, v);
    svg.querySelectorAll('linearGradient[gradientUnits]').forEach((g) => { g.setAttribute('y1', T); g.setAttribute('y2', B); const mid = Math.max(0, Math.min(1, (y0 - T) / (B - T))); [0, mid, mid, 1].forEach((o, i) => g.children[i].setAttribute('offset', o)); });
    const step = tight ? 3 : 1; const say = (v) => (st.mode === 'bps' ? F.bps(v) : F.usd(v, { sign: true }));
    // two or three quiet lines to read the height by, on round numbers
    const raw = (hi - lo) / 3; const mag = 10 ** Math.floor(Math.log10(raw)); const tick = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw; const ticks = []; for (let v = Math.ceil(lo / tick) * tick; v <= hi + 1e-9; v += tick) if (Math.abs(v) > tick / 2) ticks.push(v);
    grid.innerHTML = `${ticks.map((v) => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${W}" y="${y(v) - 7}" text-anchor="end">${say(v)}</text>`).join('')}<line class="zero" x1="0" x2="${W}" y1="${y0}" y2="${y0}"/><text class="zero-t" x="0" y="${y0 - 8}">Break even</text>${all.map((s, i) => (i % step ? '' : `<text x="${x(s)}" y="${H - 6}" text-anchor="${!i ? 'start' : i === all.length - 1 ? 'end' : 'middle'}">${money(s)}</text>`)).join('')}`;
    others.innerHTML = st.lines.filter((l) => l !== line && l.pts.length > 1).map((l) => `<path d="${smooth(l.pts.map((p) => [x(p.size), y(val(p))]))}"><title>${esc(l.label)}</title></path>`).join('');
    const pts = line.pts.map((p) => [x(p.size), y(val(p))]); const d = smooth(pts);
    plot.setAttribute('d', d); area.setAttribute('d', `${d}L${pts[pts.length - 1][0].toFixed(1)} ${y0.toFixed(1)}L${pts[0][0].toFixed(1)} ${y0.toFixed(1)}Z`);
    dots.innerHTML = pts.filter((p) => p[1] <= B).map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6"/>`).join('');
    at = Math.min(at, line.pts.length - 1); mark();
  }
  function mark() {
    if (!geo) return; const p = geo.line.pts[at]; if (!p) return; const x = geo.x(p.size); const y = Math.min(geo.y(p[st.mode]), geo.B);
    cur.innerHTML = `<line x1="${x}" x2="${x}" y1="14" y2="${geo.B}"/><circle class="halo" cx="${x}" cy="${y}" r="15"/><circle cx="${x}" cy="${y}" r="6.5"/>`; cur.setAttribute('data-up', p.usd > 0 ? '1' : '0');
    onAt(p, geo.line, at);
  }
  const point = (e) => { if (!geo) return; const r = svg.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * geo.W; let n = 0; geo.line.pts.forEach((p, i) => { if (Math.abs(geo.x(p.size) - px) < Math.abs(geo.x(geo.line.pts[n].size) - px)) n = i; }); if (n !== at) { at = n; mark(); } };
  svg.addEventListener('pointermove', point); svg.addEventListener('pointerdown', point);
  let late = 0; addEventListener('resize', () => { clearTimeout(late); late = setTimeout(draw, 120); });
  return { set(next) { st = { ...st, ...next }; draw(); }, at(i) { at = i; mark(); }, points: () => (main() || { pts: [] }).pts };
}
