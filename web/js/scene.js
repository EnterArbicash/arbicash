// Drives the landing by scroll: the header's tone, the price lines sinking behind the range, and the cycle drawing itself.
// Values ease toward the scroll position, so a wheel notch glides instead of jumping.
const $ = (s) => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x) => Math.max(0, Math.min(1, x));
const hero = $('#hero'); const pin = $('[data-pin=cycle]'); const wave = $('#wave'); const moves = [...document.querySelectorAll('#moves li')]; const toned = [...document.querySelectorAll('[data-tone]')].filter((el) => el !== document.body);
let raf = 0; let last = 0; let now = -1; let runs = []; let dot = null;

// two levels, the cheap pool below and the dear pool above; the trade walks along them from left to right.
// The last stretch leaves the cheap level by a little: up when the best cycle pays, down when it would not.
function draw() {
  const W = wave.clientWidth; const H = wave.clientHeight; if (!W || !H) return;
  const lo = H * 0.74; const hi = H * 0.24; const c = W / 4; const r = Math.min(c * 0.34, 120); const end = lo + (wave.dataset.pays === undefined ? 0 : wave.dataset.pays === '1' ? -1 : 1) * H * 0.11;
  const s = (x, a, b) => `C${x} ${a} ${x} ${b} ${x + r} ${b}`;
  const d = [`M0 ${lo}H${c - r}${s(c, lo, hi)}`, `M${c + r} ${hi}H${c * 2 - r}${s(c * 2, hi, lo)}`, `M${c * 2 + r} ${lo}H${c * 3 - r}`, `M${c * 3 - r} ${lo}${s(c * 3, lo, end)}H${W}`];
  wave.setAttribute('viewBox', `0 0 ${W} ${H}`);
  // colour follows height: green on the cheap level, orange on the dear one, and the climb between them is the blend
  const ink = getComputedStyle(wave); const cheap = ink.getPropertyValue('--cheap').trim(); const dear = ink.getPropertyValue('--dear').trim();
  const fade = (id, colour) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${W}" y1="0" y2="0"><stop stop-color="${colour}" stop-opacity="0"/><stop offset="1" stop-color="${colour}"/></linearGradient>`;
  wave.innerHTML = `<defs><linearGradient id="climb" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${lo}" y2="${hi}"><stop stop-color="${cheap}"/><stop offset="1" stop-color="${dear}"/></linearGradient>${fade('at-dear', dear)}${fade('at-cheap', cheap)}</defs><line class="rail" stroke="url(#at-dear)" x1="0" x2="${W}" y1="${hi}" y2="${hi}"/><line class="rail" stroke="url(#at-cheap)" x1="0" x2="${W}" y1="${lo}" y2="${lo}"/><text x="${W}" y="${hi - 12}" text-anchor="end">Dearest pool</text><text x="${W}" y="${lo + (end > lo ? -12 : 24)}" text-anchor="end">Cheapest pool</text><path class="track" d="${d.join('')}"/>${d.map((p, i) => `<path class="run${i === 3 ? ' tail' : ''}" stroke="url(#climb)" d="${p}"/>`).join('')}<circle r="6"/>`;
  runs = [...wave.querySelectorAll('.run')].map((el) => { const len = el.getTotalLength(); el.style.strokeDasharray = `${len} ${len + 9}`; return { el, len }; }); dot = wave.querySelector('circle'); cycle(Math.max(0, now));
}
function cycle(p) {
  const t = clamp((p - 0.03) / 0.88) * 4; const at = Math.min(4, Math.floor(t) + 1);
  moves.forEach((li, i) => { li.toggleAttribute('data-seen', i < at); li.toggleAttribute('data-now', i + 1 === at); });
  runs.forEach(({ el, len }, i) => { const k = clamp(t - i); el.style.strokeDashoffset = String(len * (1 - k)); el.style.visibility = k > 0 ? 'visible' : 'hidden'; });
  if (dot) { const { el, len } = runs[at - 1]; const q = el.getPointAtLength(len * clamp(t - at + 1)); dot.setAttribute('cx', q.x); dot.setAttribute('cy', q.y); }
}
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts; let busy = false; const k = still ? 1 : 1 - Math.exp(-dt * 11);
  hero.style.setProperty('--sink', still ? '0' : String(Math.round(Math.min(scrollY, innerHeight) * 0.34)));
  const under = toned.find((el) => { const b = el.getBoundingClientRect(); return b.top <= 40 && b.bottom > 40; }); if (under) document.body.dataset.tone = under.dataset.tone;
  // over the opening picture the header leaves with the page, so the headline never runs through it; it returns as a bar after
  document.body.style.setProperty('--up', under === hero ? String(Math.round(Math.min(scrollY, 90))) : '0');
  const b = pin.getBoundingClientRect(); const goal = still ? 1 : clamp(-b.top / Math.max(1, b.height - innerHeight));
  if (now !== goal) { now = now < 0 ? goal : now + (goal - now) * k; if (Math.abs(goal - now) < 0.0006) now = goal; else busy = true; cycle(now); }
  raf = busy ? requestAnimationFrame(frame) : 0;
}
const ask = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask);
new ResizeObserver(draw).observe(wave); new MutationObserver(draw).observe(wave, { attributeFilter: ['data-pays'] });
frame(performance.now());
