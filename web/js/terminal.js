// A terminal that reads Robinhood Chain. Every line it prints comes from the pools or the engine at that moment. It has no
// wallet and cannot send a transaction.
import { F, esc, poolName, profitUsd, signed, view } from './ui.js';
import { curves, judge, nearest } from './scan.js';
import { earlier, record } from './record.js';
import { readUniverse } from './engine/chain.js';
import { estimateGas, quoteMany, toStartUnits } from './engine/engine.js';
import { multicall } from './engine/rpc.js';
import { ENGINE, USDG, WETH } from './engine/config.js';

const HELP = [
  ['scan', 'price every route and say if one pays'], ['gaps', 'the widest gaps between pools'], ['quote TSLA 100', 'ask the engine for a cycle, size in dollars'], ['curve TSLA', 'the result at every size'],
  ['watch', 'scan every 15 seconds, stop with "stop"'], ['engine', 'fee, pause switch and what the contract holds'], ['record', 'everything the engines have earned'], ['gas', 'what a cycle costs to send'], ['open TSLA', 'open that stock in the app'], ['clear', 'empty the screen'],
];
const NAMES = [...HELP.map(([c]) => c.split(' ')[0]), 'stop', 'help'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const pad = (s, n) => String(s).padEnd(n); const left = (s, n) => String(s).padStart(n);
const clock = () => new Date().toTimeString().slice(0, 8);

export function terminal(root, { onCurve = null } = {}) {
  const out = root.querySelector('[data-out]'); const input = root.querySelector('input'); const form = root.querySelector('form');
  const past = []; let turn = 0; let busy = false; let timer = 0; let symbols = []; let round = 0;
  const narrow = () => root.clientWidth < 560;
  const line = (html, cls = '') => { const p = document.createElement('p'); if (cls) p.className = cls; p.innerHTML = html; const low = out.scrollHeight - out.scrollTop - out.clientHeight < 60; out.append(p); while (out.children.length > 300) out.firstChild.remove(); if (low) out.scrollTop = out.scrollHeight; return p; };
  const row = (cells) => line(cells.map(([text, width, cls]) => `<span${cls ? ` class="${cls}"` : ''}>${esc(width < 0 ? left(text, -width) : pad(text, width))}</span>`).join(' '));
  let low = true; out.addEventListener('scroll', () => { low = out.scrollHeight - out.scrollTop - out.clientHeight < 60; }, { passive: true }); // the last line stays in view when a keyboard takes half the screen
  new ResizeObserver(() => { if (low) out.scrollTop = out.scrollHeight; }).observe(out);
  const read = async () => { const u = await readUniverse({ maxAgeMs: 4000 }); if (u.source !== 'live' || u.stale) throw new Error('The chain did not answer. Try again in a moment.'); symbols = u.stocks.map((s) => s.symbol); return u; };
  const stock = async (name) => {
    if (!name) throw new Error('Which stock? For example: quote TSLA 100');
    const u = await read(); const s = u.stocks.find((x) => x.symbol.toLowerCase() === name.toLowerCase()); if (!s) throw new Error(`No stock called ${name.toUpperCase()} here. Type "gaps" to see some.`);
    const v = view(s, u.ethUsd); const route = v.routes[0]; if (!route) throw new Error(`${s.symbol} does not have two pools deep enough to trade right now.`); return { u, v, route };
  };
  const verdict = (j) => {
    if (j.unread) return ['Some quotes did not arrive, so this round is not complete.', 'warn'];
    if (j.pays.length) { const p = j.pays[0]; return [`${p.route.symbol} pays now: ${p.route.label}, size ${F.usd(p.size)}, about ${F.usd(p.net)} left after our fee and gas. It can close within seconds.`, 'good']; }
    return [j.closest ? `None pays. Closest: ${j.closest.symbol}, short by ${Math.abs(j.closest.edge).toFixed(1)} bps.` : 'None pays.', ''];
  };
  const DO = {
    help() { const w = narrow() ? 15 : 16; HELP.forEach(([c, t]) => line(`<button type="button" data-cmd="${esc(c)}">${esc(pad(c, w))}</button><span class="dim">${esc(t)}</span>`)); },
    async scan() {
      const u = await read(); const j = await judge(u); const n = narrow();
      line(`Block ${F.block(j.block)}. ${j.routes} routes over ${j.pools} live pools.`, 'dim');
      row([['stock', 6, 'dim'], ['gap', -9, 'dim'], [n ? 'fees' : 'pool fees', n ? -8 : -10, 'dim'], [n ? 'short by' : 'to break even', n ? -9 : -14, 'dim'], ...(n ? [] : [['  route', 10, 'dim']])]);
      j.near.slice(0, 6).forEach((v) => { const r = v.routes[0]; row([[v.symbol, 6], [F.bps(r.grossBps), -9, 'dear'], [F.bps(-r.feeBps), n ? -8 : -10], [r.midEdgeBps > 0 ? 'open' : `${Math.abs(r.midEdgeBps).toFixed(1)}${n ? '' : ' short'}`, n ? -9 : -14], ...(n ? [] : [[`  ${r.label}`, 10, 'dim']])]); });
      line(esc(verdict(j)[0]), verdict(j)[1] || 'say');
    },
    async gaps() {
      const u = await read(); const list = u.stocks.map((s) => view(s, u.ethUsd)).filter((v) => v.ok).sort((a, b) => b.gap - a.gap).slice(0, 10); const top = list[0]?.gap || 1; const n = narrow();
      line(`Block ${F.block(u.block)}. Cheapest pool on the left, dearest on the right.`, 'dim');
      list.forEach((v) => row([[v.symbol, 6], [F.usd(v.lo.priceUsd), -10, 'cheap'], [F.usd(v.hi.priceUsd), -10, 'dear'], [F.bps(v.gap, { sign: false }), -8], ...(n ? [] : [[` ${'#'.repeat(Math.max(1, Math.round((v.gap / top) * 24)))}`, 25, 'dim']])]));
    },
    async quote(name, size) {
      const usd = Number(String(size || '100').replace(/[$,]/g, '')); if (!(usd >= 1 && usd <= 25000)) throw new Error('The size goes from 1 to 25000 dollars.');
      const { u, v, route } = await stock(name); const [q] = await quoteMany([{ route, amountIn: toStartUnits(usd, route, u.ethUsd) }]); const p = profitUsd(route, q, u.ethUsd);
      if (!q.ok) throw new Error(`No quote: ${q.error || 'the pools cannot fill that size'}.`);
      line(`${esc(v.symbol)}. ${esc(route.label)}, ${route.hops} pools, block ${F.block(u.block)}`, 'dim');
      row([['borrow', 12, 'dim'], [F.usd(usd), -12]]); row([['comes back', 12, 'dim'], [F.usd(usd + p), -12]]); row([['result', 12, 'dim'], [signed(p), -12, p > 0 ? 'good' : 'bad']]);
      line(p > 0 ? 'That is before our 10% and before gas.' : 'The engine would revert this cycle.', 'say');
    },
    async curve(name) {
      const { u, v, route } = await stock(name); const [c] = await curves([route], u.ethUsd); if (!c.pts.length) throw new Error('The pools cannot fill any of these sizes.');
      line(`${esc(v.symbol)}. ${esc(route.label)}, block ${F.block(u.block)}`, 'dim'); const far = Math.max(...c.pts.map((p) => Math.abs(p.bps)));  const w = narrow() ? 10 : 34;
      c.pts.forEach((p) => row([[F.usd(p.size, { digits: 0 }), -8], [F.bps(p.bps), -11, p.usd > 0 ? 'good' : 'bad'], [` ${(p.usd > 0 ? '+' : '-').repeat(Math.max(1, Math.round((Math.abs(p.bps) / far) * w)))}`, w, 'dim']]));
      const best = c.pts.reduce((a, b) => (b.usd > a.usd ? b : a)); line(best.usd > 0 ? `Best of these sizes: ${F.usd(best.size, { digits: 0 })}, ${signed(best.usd)} before our fee and gas.` : 'No size pays on this route.', 'say'); if (onCurve) onCurve(v.symbol);
    },
    async watch() {
      if (timer) { line('Already watching. Type "stop" to end it.', 'dim'); return; }
      line('Watching. It scans every 15 seconds while this page is open. Type "stop" to end it.', 'dim'); round = 0;
      const tick = async () => {
        if (!document.hidden) { try { const j = await judge(await read()); round++; const [t, c] = verdict(j); line(`<span class="dim">${clock()}</span> block ${F.block(j.block)}, ${j.routes} routes. ${esc(t)}`, c); } catch (e) { line(`<span class="dim">${clock()}</span> ${esc(e.message)}`, 'warn'); } }
        if (timer) timer = setTimeout(tick, 15000);
      };
      timer = 1; await tick();
    },
    stop() { if (!timer) { line('Nothing is running.', 'dim'); return; } clearTimeout(timer); timer = 0; line(`Stopped after ${round} ${round === 1 ? 'round' : 'rounds'}.`, 'dim'); },
    async engine() {
      const f = (fn, target = ENGINE.address, args = []) => ({ target, fn: `function ${fn}`, args });
      const [fee, max, paused, a, b] = await multicall([f('feeBps() view returns (uint256)'), f('MAX_FEE_BPS() view returns (uint256)'), f('paused() view returns (bool)'), f('balanceOf(address) view returns (uint256)', USDG.address, [ENGINE.address]), f('balanceOf(address) view returns (uint256)', WETH.address, [ENGINE.address])]);
      if (![fee, max, paused, a, b].every((x) => x.ok)) throw new Error('The contract did not answer. Try again in a moment.');
      row([['our share of a profit', 24, 'dim'], [F.pct(Number(fee.value) / 1e4), -8]]); row([['highest it allows', 24, 'dim'], [F.pct(Number(max.value) / 1e4), -8]]); row([['paused', 24, 'dim'], [paused.value ? 'yes' : 'no', -8]]); row([['money it holds', 24, 'dim'], [a.value === 0n && b.value === 0n ? 'nothing' : `${F.units(a.value, 6)} USDG, ${F.units(b.value, 18)} WETH`, -8]]);
      line('No outside audit. <a href="/proof">See the Proof page</a>.', 'say');
    },
    async record() {
      const [now, was] = await Promise.all([record(), earlier()]); const n = narrow();
      for (const [name, r] of [['this engine', now], ['the one before it', was]]) row([[name, n ? 17 : 20, 'dim'], [`${r.count} cycles`, -10], [F.usd(r.gross), n ? -7 : -9]]);
      line('Each one is listed with its transaction on the <a href="/proof">Proof page</a>.', 'say');
    },
    async gas() { const u = await read(); const v = nearest(u)[0]; if (!v) throw new Error('No route to measure right now.'); const g = await estimateGas(v.routes[0], toStartUnits(100, v.routes[0], u.ethUsd), null, { ethUsd: u.ethUsd }); if (g.costUsd === null) throw new Error('The gas price did not arrive.'); line(`A cycle through ${v.routes[0].hops} pools uses about ${F.num(Number(g.gas), { digits: 0 })} gas, ${F.usd(g.costUsd)} right now. You pay it even when the cycle reverts.`, 'say'); },
    async open(name) { const { v } = await stock(name); location.href = `/app?stock=${encodeURIComponent(v.symbol)}`; },
    clear() { out.textContent = ''; },
  };
  async function run(text) {
    const [name, ...args] = text.trim().split(/\s+/); if (!name || busy) return;
    line(`<span class="ps">arbicash</span> ${esc(text.trim())}`, 'cmd'); out.scrollTop = out.scrollHeight; past.push(text.trim()); turn = past.length;
    const go = Object.hasOwn(DO, name.toLowerCase()) ? DO[name.toLowerCase()] : null; if (!go) { line(`There is no command "${esc(name)}". Type <button type="button" data-cmd="help">help</button> to see them all.`, 'warn'); return; }
    busy = true; root.dataset.busy = ''; try { await go(...args); } catch (e) { line(esc(e.message || 'That did not work.'), 'warn'); } busy = false; delete root.dataset.busy; out.scrollTop = out.scrollHeight;
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; run(t); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (!past.length) return; e.preventDefault(); turn = Math.max(0, Math.min(past.length, turn + (e.key === 'ArrowUp' ? -1 : 1))); input.value = past[turn] || ''; } else if (e.key === 'Tab' && input.value && !e.shiftKey) {
      const parts = input.value.split(/\s+/); const last = parts.pop(); const from = parts.length ? symbols : NAMES; const hit = from.find((x) => x.toLowerCase().startsWith(last.toLowerCase())); if (hit && hit.toLowerCase() !== last.toLowerCase()) { e.preventDefault(); input.value = [...parts, hit].join(' ') + ' '; }
    } else if (e.key === 'c' && e.ctrlKey && timer) { e.preventDefault(); DO.stop(); }
  });
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) { run(b.dataset.cmd); return; } if (e.target === out && !String(getSelection())) input.focus({ preventScroll: true }); });
  /** Types a command the way you would, then runs it. */
  async function type(text) { if (!calm.matches) for (let i = 1; i <= text.length; i++) { input.value = text.slice(0, i); await new Promise((r) => setTimeout(r, 70)); } input.value = ''; await run(text); }
  return { run, type };
}
