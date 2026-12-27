import { isApp } from './native.js';
import { $, $$, F, esc, every, logo, poolName, profitUsd, signed, toast, view } from './ui.js';
import { BRAND, CHAIN, PROTOCOL } from './engine/config.js';
import { arbLogs, readUniverse } from './engine/chain.js';
import { bestSize, estimateGas, fromStartUnits, minProfitFor, quote, split, toStartUnits } from './engine/engine.js';
import * as W from './engine/wallet.js';

const st = { u: null, views: [], sym: new URLSearchParams(location.search).get('stock'), route: null, size: 100, q: null, gas: null, busy: false, seq: 0, sized: null };
const cur = () => st.views.find((v) => v.symbol === st.sym) || null;
const routesOf = (v) => (v.routes.length ? v.routes : v.stock.routes).slice(0, 4);
const route = () => { const v = cur(); if (!v) return null; const list = routesOf(v); return list.find((r) => r.id === st.route) || list[0] || null; };

// ---- list
function paintList() {
  const need = $('#find').value.trim().toLowerCase();
  const rows = st.views.filter((v) => !need || `${v.symbol} ${v.stock.label}`.toLowerCase().includes(need));
  $('#stocks').innerHTML = rows.map((v) => `<li><button type="button" data-s="${esc(v.symbol)}" aria-current="${v.symbol === st.sym}">${logo(v.stock)}<span><b>${esc(v.symbol)}</b><small>${esc(v.stock.label)}</small></span><span class="r num"><b class="${v.ok ? '' : 'thin'}">${v.ok ? F.bps(v.gap, { sign: false }) : 'Thin'}</b><small>${F.usd(v.stock.priceUsd)}</small></span></button></li>`).join('') || '<li class="list-head">No stock by that name.</li>';
}

// ---- the pools of one stock on a price line
function paintLadder(v) {
  const pools = (v.pools.length ? v.pools : v.stock.pools.filter((p) => p.live)).slice().sort((a, b) => a.priceUsd - b.priceUsd);
  if (!pools.length) { $('#ladder').innerHTML = ''; return; }
  const lo = pools[0].priceUsd; const hi = pools[pools.length - 1].priceUsd; const span = hi - lo || 1;
  const WW = Math.max(300, Math.round($('#ladder').clientWidth) || 1000); const m = 44;
  const x = (p) => m + ((p.priceUsd - lo) / span) * (WW - m * 2);
  // labels stack in rows so near neighbours never overlap
  const ends = []; const place = pools.map((p) => { const at = Math.max(m, Math.min(WW - m, x(p))); let r = 0; while (ends[r] !== undefined && at - ends[r] < 104) r++; ends[r] = at; return { p, at, r }; });
  const H = 46 + ends.length * 48; const tint = (name) => getComputedStyle($('#ladder')).getPropertyValue(name).trim(); // green for the cheapest pool, orange for the dearest
  $('#ladder').innerHTML = `<svg viewBox="0 0 ${WW} ${H}" role="img" aria-label="${pools.length} pools from ${F.usd(lo)} to ${F.usd(hi)}"><defs><linearGradient id="spread" gradientUnits="userSpaceOnUse" x1="${x(pools[0])}" x2="${x(pools[pools.length - 1])}" y1="0" y2="0"><stop stop-color="${tint('--cheap')}"/><stop offset="1" stop-color="${tint('--dear')}"/></linearGradient></defs><line x1="0" x2="${WW}" y1="20" y2="20" stroke="#ffffff" stroke-opacity=".16"/><line x1="${x(pools[0])}" x2="${x(pools[pools.length - 1])}" y1="20" y2="20" stroke="url(#spread)" stroke-width="2"/>
    ${place.map(({ p, r }) => `<line x1="${x(p)}" x2="${x(p)}" y1="20" y2="${40 + r * 48}" stroke="#ffffff" stroke-opacity=".16"/>`).join('')}${place.map(({ p, at, r }) => `<circle cx="${x(p)}" cy="20" r="5" fill="url(#spread)"/><text class="p" x="${at}" y="${56 + r * 48}" text-anchor="middle">${F.usd(p.priceUsd)}</text><text x="${at}" y="${74 + r * 48}" text-anchor="middle">${esc(poolName(p))}</text>`).join('')}</svg>`;
}

function paintStock() {
  const v = cur(); if (isApp && v) $('#tabs a').href = `/dashboard?stock=${encodeURIComponent(v.symbol)}`; $('#empty').hidden = !!v; $('#detail').hidden = !v; if (!v) return;
  $('#t-logo').innerHTML = logo(v.stock); $('#t-sym').textContent = v.symbol; $('#t-name').textContent = v.stock.label; $('#t-gap').textContent = v.ok ? `${F.bps(v.gap, { sign: false })} apart` : 'Too thin to trade';
  paintLadder(v);
  const r = route();
  $('#routes').innerHTML = routesOf(v).map((x) => `<li><button type="button" data-r="${esc(x.id)}" aria-pressed="${r && x.id === r.id}"><b>${esc(x.label)}</b><span class="num">${x.hops} pools</span></button></li>`).join('') || '<li>No route: this stock needs two live pools.</li>';
}

// ---- quote
function paintTicket() {
  const r = route(); const q = st.q; const eth = st.u?.ethUsd; const btn = $('#go'); const say = $('#say');
  const set = (k, t) => { $(`[data-t="${k}"]`).textContent = t; };
  const keep = $('#keep'); keep.className = 'keep'; say.className = '';
  if (!r || !q || !q.ok) {
    for (const k of ['in', 'out', 'fee', 'gas', 'net']) set(k, F.EMPTY);
    btn.disabled = true; btn.textContent = st.busy ? 'Asking the engine' : 'No quote';
    say.textContent = q && q.error ? `${q.error[0].toUpperCase()}${q.error.slice(1).replace(/\.$/, '')}.` : '';
    return;
  }
  const usd = (x) => fromStartUnits(x, r, eth); const p = profitUsd(r, q, eth); const { fee, toYou } = split(q.profit);
  const net = p > 0 ? usd(toYou) - (st.gas?.costUsd || 0) : p;
  set('in', F.usd(usd(q.amountInUsed))); set('out', F.usd(usd(q.amountOut))); set('fee', p > 0 ? F.usd(usd(fee)) : '$0.00'); set('gas', st.gas?.costUsd ? F.usd(st.gas.costUsd) : F.EMPTY); set('net', signed(net));
  keep.classList.add(net > 0 ? 'pos' : 'neg'); $('#keep dt').textContent = net > 0 ? 'You keep' : 'Result';
  if (st.busy) return;
  if (p <= 0) { btn.disabled = true; btn.textContent = 'Does not pay right now'; say.textContent = 'The engine would revert this cycle. Try another size or wait for the pools to move.'; }
  else if (isApp) { btn.disabled = false; btn.textContent = 'Open in your wallet'; say.textContent = 'Your wallet opens this cycle in its own browser, where you sign it.'; }
  else if (!W.account()) { btn.disabled = false; btn.textContent = 'Connect a wallet'; say.textContent = 'You sign the cycle yourself. No token approval is needed.'; }
  else { btn.disabled = false; btn.textContent = 'Run this cycle'; say.textContent = net > 0 ? 'If it would pay you less than half of this quote, it reverts and costs only gas.' : 'Gas would cost more than this cycle earns.'; }
}

async function requote({ best = false } = {}) {
  const r = route(); if (!r) { st.q = null; paintTicket(); return; }
  const id = ++st.seq; const eth = st.u.ethUsd;
  if (best) { st.busy = true; $('#best').disabled = true; paintTicket(); }
  try {
    if (best) {
      const b = await bestSize(r, eth); if (id !== st.seq) return;
      if (b.ok) { setSize(b.sizeUsd); st.q = { ...b }; if (!b.profitable && st.sized !== 'auto') toast(`No size pays on this route. ${F.usd(b.sizeUsd)} loses the least.`); } else st.q = b;
    } else { const q = await quote(r, toStartUnits(st.size, r, eth)); if (id !== st.seq) return; st.q = q; }
    st.busy = false; paintTicket();
    const g = await estimateGas(r, toStartUnits(st.size, r, eth), W.account(), { ethUsd: eth }); if (id === st.seq) { st.gas = g; paintTicket(); }
  } finally { if (id === st.seq) { st.busy = false; $('#best').disabled = false; } }
}

const toSlide = (usd) => (Math.log(usd / 10) / Math.log(2500)) * 100;
function setSize(usd, from) {
  st.size = Math.max(1, Math.min(25000, usd));
  if (from !== 'text') $('#size').value = String(Number(st.size.toFixed(st.size < 100 ? 2 : 0)));
  if (from !== 'slide') $('#slide').value = String(toSlide(st.size));
  $('#slide').setAttribute('aria-valuetext', F.usd(st.size));
}
let wait = 0; const soon = () => { st.sized = 'user'; clearTimeout(wait); wait = setTimeout(() => requote(), 260); };

// ---- on a phone the three views are tabs that slide past each other; on a wide screen they sit side by side
const ORDER = ['list', 'trade', 'log']; const phone = () => innerWidth <= 820;
function show(tab, then = () => {}) {
  const desk = $('#desk'); const from = desk.dataset.tab;
  const swap = () => { desk.dataset.tab = tab; $$('#tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab))); then(); if (from !== tab && cur()) paintLadder(cur()); if (phone() && from !== tab) scrollTo(0, 0); };
  if (!phone() || from === tab || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
  document.documentElement.dataset.go = ORDER.indexOf(tab) > ORDER.indexOf(from) ? 'on' : 'back';
  const slide = document.startViewTransition(swap); slide.ready.catch(() => {});
  slide.finished.catch(() => {}).then(() => { delete document.documentElement.dataset.go; });
}
function pick(sym, open = true) {
  st.sym = sym; st.route = null; st.q = null; st.gas = null;
  history.replaceState(null, '', `${location.pathname}?stock=${encodeURIComponent(sym)}`);
  const paint = () => { paintList(); paintStock(); paintTicket(); };
  if (open) show('trade', paint); else paint();
  if (open && !phone() && !matchMedia('(prefers-reduced-motion: reduce)').matches) $('#detail').animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.16, .8, .2, 1)' });
  st.sized = 'auto'; requote({ best: true });
}

// ---- run
async function run() {
  const r = route(); if (!r || !st.q?.ok) return;
  if (isApp) { location.href = `https://metamask.app.link/dapp/${BRAND.live}/app?stock=${encodeURIComponent(st.sym)}`; return; }
  if (!W.account()) { openWallets(); return; }
  const btn = $('#go'); const say = $('#say'); st.busy = true; btn.disabled = true; btn.textContent = 'Check your wallet';
  let end = null;
  try {
    const amountIn = toStartUnits(st.size, r, st.u.ethUsd); const q = await quote(r, amountIn);
    if (!q.ok || q.profit <= 0n) throw new Error('The gap closed before you signed. Nothing was sent.');
    const tx = await W.sendArb({ route: r, amountIn, minProfit: minProfitFor(q.profit, 50) });
    btn.textContent = 'Waiting for the block';
    const res = await tx.wait();
    end = res.status === 'success' ? { ok: true, text: `Cycle landed. ${res.arb ? `${F.units(res.arb.toYou, r.startDecimals, 6)} ${r.start} reached your wallet.` : ''}` } : { ok: false, text: res.error };
  } catch (e) { end = { ok: false, text: e.message || 'The cycle was not sent.' }; }
  st.busy = false; await requote(); say.textContent = end.text; say.className = end.ok ? '' : 'bad'; toast(end.text); loadLog();
}

// ---- wallets
function openWallets() {
  const d = $('#wallets'); const paint = () => {
    const list = W.listWallets();
    $('#wallet-list').innerHTML = list.map((w) => `<button type="button" class="btn line w" data-w="${esc(w.id)}">${w.icon && /^data:image\//.test(w.icon) ? `<img src="${esc(w.icon)}" alt="">` : ''}${esc(w.name)}</button>`).join('') || '<p>No wallet found in this browser. Install one that can add Robinhood Chain, then reload.</p>';
  };
  paint(); const off = W.onWallets(paint); d.addEventListener('close', off, { once: true }); d.showModal();
}
function paintWallet() { const a = W.account(); const b = $('#wallet'); b.hidden = isApp; b.textContent = a ? F.shortAddr(a) : 'Connect wallet'; b.toggleAttribute('data-user-address', !!a); b.title = a ? 'Disconnect' : ''; paintTicket(); }

async function loadLog() {
  const box = $('#log'); const mine = W.account();
  try {
    const logs = await arbLogs({ account: mine || undefined, limit: 8 });
    box.innerHTML = logs.map((l) => `<li><b>${esc(l.symbol || 'Cycle')}</b><span>${l.at ? F.ago(l.at) : ''}</span><span class="num">${F.units(l.profit, l.startDecimals, 6)} ${esc(l.start)}</span><a href="${CHAIN.explorer}/tx/${esc(l.hash)}" target="_blank" rel="noopener noreferrer">View</a></li>`).join('') || `<li><span>${mine ? 'This wallet has not run a cycle yet.' : 'No cycles yet. This contract is new.'}</span></li>`;
  } catch { box.innerHTML = '<li><span>The history did not load. It will try again when you reload.</span></li>'; }
  $('#log-title').textContent = mine ? 'Your cycles' : 'Latest cycles';
}

$('#stocks').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.s); });
$('#find').addEventListener('input', paintList);
$('#routes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.route = b.dataset.r; st.q = null; paintStock(); st.sized = 'auto'; requote({ best: true }); } });
$('#slide').addEventListener('input', (e) => { setSize(10 * 2500 ** (e.target.value / 100), 'slide'); soon(); });
$('#size').addEventListener('input', (e) => { const n = Number(e.target.value.replace(/[^0-9.]/g, '')); if (n > 0) { setSize(n, 'text'); soon(); } });
$('#size').addEventListener('blur', () => setSize(st.size));
$('#best').addEventListener('click', () => { st.sized = 'ask'; requote({ best: true }); });
$('#back').addEventListener('click', () => { show('list'); history.replaceState(null, '', location.pathname); });
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.tab); });
$('#go').addEventListener('click', run);
$('#wallet').addEventListener('click', () => { if (W.account()) { W.disconnect(); toast('Wallet disconnected'); } else openWallets(); });
$('#wallet-list').addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; try { await W.connect(b.dataset.w); $('#wallets').close(); loadLog(); } catch (err) { toast(err.message); } });
if (isApp) $('.brand').href = '/app';
W.onChange(paintWallet); paintWallet(); if (!isApp) W.reconnect(); loadLog(); const start = { '#trade': 'trade', '#log': 'log' }[location.hash] || 'list'; $('#desk').dataset.tab = start; show(start);
globalThis.__arbiBack = () => { if ($('#desk').dataset.tab !== 'list' && phone()) { $('#back').click(); return true; } return false; };

every(PROTOCOL.refreshMs, async () => {
  const u = await readUniverse({ maxAgeMs: 3000 }); const first = !st.u; st.u = u;
  st.views = u.stocks.map((s) => view(s, u.ethUsd)).sort((a, b) => Number(b.ok) - Number(a.ok) || b.gap - a.gap);
  const s = $('#state'); const live = u.source === 'live' && !u.stale; s.className = live ? 'num' : 'stale'; s.innerHTML = live ? `<i>Block </i>${F.block(u.block)}` : 'Chain not answering';
  if (first && !cur()) st.sym = st.views[0]?.symbol || null; else if (first && phone()) show('trade');
  paintList(); paintStock();
  if (!live) { st.q = null; paintTicket(); } else if (!st.busy) { if (first || !st.q) { st.sized = 'auto'; await requote({ best: true }); } else await requote(); }
});
