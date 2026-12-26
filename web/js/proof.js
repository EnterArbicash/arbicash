import './copy.js';
import { $, F, esc } from './ui.js';
import { earlier, record } from './record.js';
import { multicall } from './engine/rpc.js';
import { CHAIN, ENGINE, USDG, WETH } from './engine/config.js';
$('#source').href = `https://repo.sourcify.dev/${CHAIN.id}/${ENGINE.address}`;
$('#chain').href = `${CHAIN.explorer}/address/${ENGINE.address}`;
const put = (k, v) => { $(`[data-p="${k}"]`).textContent = v; };
const list = (at, r) => { $(at).innerHTML = r.cycles.slice(0, 60).map((c) => `<li><b>${esc(c.symbol || 'Cycle')}</b><span>${c.at ? F.date(c.at) : ''}</span><span>${F.usd(c.usd)}</span><a href="${CHAIN.explorer}/tx/${esc(c.hash)}" target="_blank" rel="noopener noreferrer" aria-label="See this ${esc(c.symbol || '')} cycle on the explorer">View</a></li>`).join('') || '<li><span>None yet.</span></li>'; };
record().then((r) => {
  put('count', String(r.count)); put('callers', String(r.callers)); put('gross', F.usd(r.gross)); put('largest', F.usd(r.largest)); put('fee', F.usd(r.fee)); put('last', r.last ? F.date(r.last) : 'None yet');
  list('#cycles', r);
  $('#say').textContent = !r.count ? 'This contract is new. Nobody has completed a cycle with it yet.' : r.gross < 100 ? 'That is not an income. We would rather you saw it here than found out later.' : 'Past cycles say nothing about the next one.';
}).catch(() => { $('#cycles').innerHTML = ''; $('#say').textContent = 'The chain did not answer. Reload to try again, or use the explorer link below.'; });
earlier().then((r) => { list('#earlier', r); $('#earlier-sum').textContent = `${r.count} cycles, worth ${F.usd(r.gross)} in all at today's ETH price.`; }).catch(() => { $('#earlier').innerHTML = '<li><span>The chain did not answer. Reload to try again.</span></li>'; });
const read = (fn, target = ENGINE.address, args = []) => ({ target, fn: `function ${fn}`, args });
multicall([read('feeBps() view returns (uint256)'), read('MAX_FEE_BPS() view returns (uint256)'), read('paused() view returns (bool)'), read('balanceOf(address) view returns (uint256)', USDG.address, [ENGINE.address]), read('balanceOf(address) view returns (uint256)', WETH.address, [ENGINE.address])]).then(([fee, max, paused, a, b]) => {
  if (fee.ok) put('feeBps', F.pct(Number(fee.value) / 1e4)); if (max.ok) put('maxFee', F.pct(Number(max.value) / 1e4)); if (paused.ok) put('paused', paused.value ? 'Yes' : 'No');
  if (a.ok && b.ok) put('held', a.value === 0n && b.value === 0n ? 'Nothing' : `${F.units(a.value, 6)} USDG, ${F.units(b.value, 18)} WETH`);
}).catch(() => {});
