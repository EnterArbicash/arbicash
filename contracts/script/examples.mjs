// Runs example cycles on a local copy of Robinhood Chain and writes them to EXAMPLES.md. Nothing is sent to the real chain.
//
//   node script/examples.mjs [count]        needs `forge build` first; about a minute
//
// The gaps are made by this script: a test account with test money pushes one pool, then an account that owns no tokens
// closes the gap through a new Arbicash. So the list shows how a cycle behaves. It says nothing about what anyone earns.
import { spawn, execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs'; import { createServer } from 'node:net'; import { fileURLToPath } from 'node:url';
import { UNIVERSE } from '../../web/js/engine/config.js';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const COUNT = Number(process.argv[2] || 24); const LOSERS = new Set([6, 12, 18, 24]); const STOCKS = ['NVDA', 'TSLA', 'GOOGL', 'SPCX', 'AAPL'];
const cast = (...a) => execFileSync('cast', a, { encoding: 'utf8' }).trim(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const mainnet = readFileSync('script/Mainnet.sol', 'utf8'); const c = (n) => mainnet.match(new RegExp(`constant ${n} = (0x[0-9a-fA-F]+|[0-9]+);`))[1];
const ROUTER = '0xCaf681a66D020601342297493863E78C959E5cb2'; const USDG = c('USDG'); const WETH = c('WETH');

// ---- the copy
const kids = []; process.on('exit', () => kids.forEach((k) => k.kill())); const [a, b] = [await port(), await port()];
kids.push(spawn('node', ['script/rpc-local.mjs'], { env: { ...process.env, PORT: a, PACE_MS: 60, CONCURRENCY: 4 }, stdio: 'ignore' })); await sleep(600);
kids.push(spawn('anvil', ['--fork-url', `http://127.0.0.1:${a}`, '--chain-id', '4663', '--port', String(b), '--retries', '20', '--timeout', '60000', '--no-storage-caching', '--silent'], { stdio: 'ignore' }));
let id = 0;
async function rpc(method, params = []) {
  const res = await fetch(`http://127.0.0.1:${b}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const r = await res.json(); if (r.error) throw new Error(r.error.message); return r.result;
}
for (let i = 0; ; i++) { try { if (Number(await rpc('eth_chainId')) === 4663) break; } catch { /* still starting */ } if (i > 120) throw new Error('the copy of the chain did not start'); await sleep(500); }
const [whale, owner, treasury, nobody] = await rpc('eth_accounts'); const forkBlock = Number(await rpc('eth_blockNumber'));
async function send(from, to, data, value = '0x0') {
  const h = await rpc('eth_sendTransaction', [{ from, to, data, value, gas: '0x5b8d80' }]);
  for (;;) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return { ...r, ok: Number(r.status) === 1 }; await sleep(40); }
}

// ---- a new engine, and test money for the account that makes the gaps
const args = cast('abi-encode', 'c(address,address,address,bytes32,address,address,uint16)', c('FACTORY'), USDG, WETH, c('STOCK_CODEHASH'), owner, treasury, c('FEE_BPS'));
const made = await send(whale, undefined, JSON.parse(readFileSync('out/Arbicash.sol/Arbicash.json', 'utf8')).bytecode.object + args.slice(2)); if (!made.ok) throw new Error('the deploy failed'); const engine = made.contractAddress;
await send(whale, WETH, '0xd0e30db0', `0x${(200n * 10n ** 18n).toString(16)}`);
for (const t of [WETH, USDG]) await send(whale, t, cast('calldata', 'approve(address,uint256)', ROUTER, String(2n ** 255n)));
const swap = (from, to, fee, amount) => send(whale, ROUTER, cast('calldata', 'exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))', `(${from},${to},${fee},${whale},${amount},0,0)`));
if (!(await swap(WETH, USDG, 100, 60n * 10n ** 18n)).ok) throw new Error('could not get test USDG');

const word = (h, i) => BigInt(`0x${h.slice(2 + i * 64, 66 + i * 64)}`);
async function quote(route, size) {
  try { const r = await rpc('eth_call', [{ from: nobody, to: engine, data: cast('calldata', 'quote(address[],address,uint256)', `[${route}]`, USDG, String(size)) }, 'latest']); return word(r, 1) - word(r, 0); } catch { return null; }
}
const bal = async (who) => BigInt(await rpc('eth_call', [{ to: USDG, data: cast('calldata', 'balanceOf(address)', who) }, 'latest']));
const usd = (x) => `${x < 0n ? '-' : ''}$${(Math.abs(Number(x)) / 1e6).toFixed(4)}`; const tier = (p) => `${p.fee / 1e4}%`;

// ---- the cycles
const plans = STOCKS.map((s) => UNIVERSE.find((u) => u.symbol === s)).filter(Boolean).map((u) => ({ u, pools: u.pools.filter((p) => p.quote === 'USDG').sort((x, y) => x.fee - y.fee) })).filter((p) => p.pools.length >= 2);
if (!plans.length) throw new Error('no stock with two USDG pools'); const rows = [];
for (let turn = 0; rows.length < COUNT && turn < COUNT * 3; turn++) {
  const n = rows.length + 1; const { u, pools } = plans[turn % plans.length]; const [cheap, dear] = [pools[0], pools[pools.length - 1]]; let route = [cheap.address, dear.address]; let best = null;
  // push the dearer pool, harder each time, until buying in the other one and selling here pays
  for (let push = 250n; push <= 16000n && !(best?.net > 0n); push *= 2n) {
    if (!(await swap(USDG, u.address, dear.fee, push * 10n ** 6n)).ok) break; best = null;
    for (const d of [5n, 10n, 25n, 50n, 100n, 250n, 500n, 1000n]) { const net = await quote(route, d * 10n ** 6n); if (net !== null && (!best || net > best.net)) best = { size: d * 10n ** 6n, net }; }
  }
  if (!(best?.net > 0n)) continue;
  const lose = LOSERS.has(n); if (lose) { route = [dear.address, cheap.address]; best.net = (await quote(route, best.size)) ?? 0n; }
  const before = [await bal(nobody), await bal(treasury)];
  const r = await send(nobody, engine, cast('calldata', 'arb(address[],address,uint256,uint256,address,uint256)', `[${route}]`, USDG, String(best.size), '0', nobody, '99999999999'));
  const got = await bal(nobody) - before[0]; const fee = await bal(treasury) - before[1]; const held = await bal(engine);
  const right = r.ok ? got + fee === best.net && fee === best.net / 10n : got === 0n && fee === 0n;
  if (r.ok === lose || !right || held !== 0n) throw new Error(`cycle ${n} did not do what its quote said`);
  const names = (lose ? [dear, cheap] : [cheap, dear]).map(tier).join(' then ');
  rows.push({ ok: r.ok, line: `| ${n} | ${u.symbol} | ${names} | ${usd(best.size)} | ${usd(best.net)} | ${usd(got)} | ${usd(fee)} | ${Number(r.gasUsed).toLocaleString('en-US')} | ${r.ok ? 'paid' : 'reverted'} |` });
}
if (rows.length < COUNT) throw new Error(`only ${rows.length} of ${COUNT} cycles`); const paid = rows.filter((r) => r.ok).length;
writeFileSync('EXAMPLES.md', `# Example cycles: a simulation

**None of this happened on Robinhood Chain.** These ${rows.length} transactions ran on a local copy of the chain, taken at block
${forkBlock.toLocaleString('en-US')}, through a new Arbicash engine and the real pools as they stood in that block. No explorer shows them.

**The profits are not a forecast.** Before each cycle the script made a gap itself, by pushing one pool with test money.
On the real chain nobody does that for you, and most gaps are smaller than the pool fees. Do not use these figures as
results, on the site or anywhere else.

${paid} cycles paid. The other ${rows.length - paid} were sent the wrong way round on purpose and reverted: the caller spent gas and nothing
else. The script checked every line: the caller and the treasury received exactly what the quote said, 90% and 10%, and
the engine held nothing afterwards.

Amounts are in USDG. The caller owned no tokens before the first cycle.

| # | stock | pools, buy then sell | borrowed | result of the cycle | caller got | fee | gas | |
|---|---|---|---|---|---|---|---|---|
${rows.map((r) => r.line).join('\n')}

Run it again with \`node script/examples.mjs\`. The pools move, so the figures will differ.
`);
console.log(`${rows.length} cycles, ${paid} paid, ${rows.length - paid} reverted, written to EXAMPLES.md`); process.exit(0);
