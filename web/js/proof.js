import './copy.js';
import { $, F, esc } from './ui.js';
import { both } from './record.js';
import { multicall } from './engine/rpc.js';
import { CHAIN, ENGINE, USDG, WETH } from './engine/config.js';
$('#source').href = `https://repo.sourcify.dev/${CHAIN.id}/${ENGINE.address}`;
$('#chain').href = `${CHAIN.explorer}/address/${ENGINE.address}`;
const put = (k, v) => { $(`[data-p="${k}"]`).textContent = v; };
const ran = { now: 'New engine', was: 'Earlier engine' };
both().then((r) => {
  put('count', String(r.count)); put('callers', String(r.callers)); put('gross', F.usd(r.gross)); put('largest', F.usd(r.largest)); put('fee', F.usd(r.fee)); put('last', r.last ? F.date(r.last) : 'None yet');
  $('#say').textContent = r.now.count ? `${r.now.count} of them ran on the contract in use now, the other ${r.was.count} on the ArbiStocks engine before it. Past cycles say nothing about the next one.` : `All ${r.count} ran on the ArbiStocks engine, which Arbicash used until December 26, 2026. The new contract went live that day and has not completed a cycle yet.`;
  $('#cycles').innerHTML = r.cycles.slice(0, 60).map((c) => `<li><b>${esc(c.symbol || 'Cycle')}</b><i>${ran[c.is]}</i><span>${c.at ? F.date(c.at) : ''}</span><span>${F.usd(c.usd)}</span><a href="${CHAIN.explorer}/tx/${esc(c.hash)}" target="_blank" rel="noopener noreferrer" aria-label="See this ${esc(c.symbol || '')} cycle on the explorer">View</a></li>`).join('') || '<li><span>None yet.</span></li>';
}).catch(() => { $('#cycles').innerHTML = ''; $('#say').textContent = 'The chain did not answer. Reload to try again, or use the explorer link below.'; });
const read = (fn, target = ENGINE.address, args = []) => ({ target, fn: `function ${fn}`, args });
multicall([read('feeBps() view returns (uint256)'), read('MAX_FEE_BPS() view returns (uint256)'), read('paused() view returns (bool)'), read('balanceOf(address) view returns (uint256)', USDG.address, [ENGINE.address]), read('balanceOf(address) view returns (uint256)', WETH.address, [ENGINE.address])]).then(([fee, max, paused, a, b]) => {
  if (fee.ok) put('feeBps', F.pct(Number(fee.value) / 1e4)); if (max.ok) put('maxFee', F.pct(Number(max.value) / 1e4)); if (paused.ok) put('paused', paused.value ? 'Yes' : 'No');
  if (a.ok && b.ok) put('held', a.value === 0n && b.value === 0n ? 'Nothing' : `${F.units(a.value, 6)} USDG, ${F.units(b.value, 18)} WETH`);
}).catch(() => {});
