// Reads the facts the site states about the engine straight from the chain. Read only.
import { configure, rpc, multicall, encodeCall, fragment } from '../web/js/engine/rpc.js';
import { ENGINE, USDG } from '../web/js/engine/config.js';
import { ENGINE_RUNTIME } from '../web/js/engine/engine-code.js';
import { ENGINE_ABI } from '../web/js/engine/abi.js';
import { arbLogs, readUniverse } from '../web/js/engine/chain.js';
import { explain, toStartUnits } from '../web/js/engine/engine.js';
configure({ base: process.env.BASE || 'https://arbicash.de' });
const code = await rpc('eth_getCode', [ENGINE.address, 'latest']);
let diff = 0; for (let i = 0; i < Math.max(code.length, ENGINE_RUNTIME.length); i++) if (code[i] !== ENGINE_RUNTIME[i]) diff++;
console.log('code', { chainBytes: code.length / 2 - 1, localBytes: ENGINE_RUNTIME.length / 2 - 1, differingHexChars: diff });
const names = ['feeBps', 'MAX_FEE_BPS', 'paused', 'owner', 'pendingOwner', 'treasury', 'MAX_HOPS'];
const r = await multicall(names.map((n) => ({ target: ENGINE.address, fn: `function ${n}() view returns (${/owner|Owner|treasury/.test(n) ? 'address' : n === 'paused' ? 'bool' : 'uint256'})` })));
const facts = Object.fromEntries(names.map((n, i) => [n, r[i].ok ? r[i].value : r[i].error])); console.log('state', facts);
console.log('owner is a contract:', (await rpc('eth_getCode', [facts.owner, 'latest'])) !== '0x');
const bal = await multicall([{ target: USDG.address, fn: 'function balanceOf(address) view returns (uint256)', args: [ENGINE.address] }]); console.log('engine USDG balance', bal[0].value);
const u = await readUniverse(); const logs = await arbLogs({ limit: 1000 });
const usd = (l, x) => Number(x) / 10 ** l.startDecimals * (l.start === 'WETH' ? u.ethUsd : 1);
const by = {}; for (const l of logs) by[l.caller] = (by[l.caller] || 0) + 1;
console.log('cycles', { count: logs.length, first: logs.at(-1)?.at, last: logs[0]?.at, grossUsd: logs.reduce((s, l) => s + usd(l, l.profit), 0), feeUsd: logs.reduce((s, l) => s + usd(l, l.fee), 0), largestUsd: Math.max(...logs.map((l) => usd(l, l.profit))), feeAlways10pct: logs.every((l) => l.fee === l.profit / 10n), callers: Object.keys(by).length, byOwner: by[facts.owner] || 0, perCaller: Object.values(by) });
const route = u.stocks.find((s) => s.symbol === 'GLD').routes[0]; const from = facts.owner; const arb = fragment(ENGINE_ABI, 'arb');
try { await rpc('eth_call', [{ from, to: ENGINE.address, data: encodeCall(arb, [route.pools, route.startAddress, toStartUnits(100, route, u.ethUsd), 0n, from, BigInt(Math.floor(Date.now() / 1000) + 120)]) }, 'latest']); console.log('simulated GLD cycle would PAY now'); } catch (e) { console.log('simulated GLD cycle:', explain(e)); }
