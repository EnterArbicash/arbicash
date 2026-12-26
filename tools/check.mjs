// Checks that need no browser: module graph, links, APK contents, RPC method lists, copy rules and the Android bridge.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const A = fileURLToPath(new URL('..', import.meta.url)); const WEB = join(A, 'web');
let bad = 0; const t = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` ${more}` : ''}`); };
const read = (p) => readFileSync(join(WEB, p), 'utf8');
const js = [...readdirSync(join(WEB, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`), ...readdirSync(join(WEB, 'js/engine')).map((f) => `js/engine/${f}`)];
const imports = (f) => [...read(f).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)].map((m) => normalize(join(dirname(f), m[1])));
t('every import resolves', js.every((f) => imports(f).every((i) => existsSync(join(WEB, i)))));
const pages = readdirSync(WEB).filter((f) => f.endsWith('.html')); const miss = [];
for (const p of pages) for (const m of read(p).matchAll(/(?:href|src)="(\/[^"#?]*)/g)) if (m[1] !== '/' && !existsSync(join(WEB, m[1])) && !existsSync(join(WEB, `${m[1]}.html`))) miss.push(`${p} ${m[1]}`);
t('every link resolves', !miss.length, miss.join(', '));
t('no long dashes in copy', ![...pages, ...js.filter((f) => !f.includes('engine/'))].some((f) => /[\u2013\u2014]/.test(read(f))));
const coin = '0xD23663bfBeE5e5cc2bc528b874994D9bbD05c78d'; const seenCoin = pages.flatMap((p) => read(p).match(/0x[0-9a-fA-F]{40}/g) || []);
t('the only address on a page is the token, spelled right', seenCoin.length > 0 && seenCoin.every((x) => x === coin || x === coin.toLowerCase()));
t('no inline style or script (CSP)', !pages.some((p) => /\sstyle=|<style|<script(?![^>]*src=)|\son\w+=/.test(read(p))));
// search and sharing: every page describes itself, and the sitemap lists exactly the pages that exist
const HOST = 'https://arbicash.de'; const open = pages.filter((p) => p !== '404.html'); const get = (s, re) => (s.match(re) || [])[1] || '';
const heads = open.map((p) => { const s = read(p); return { url: HOST + (p === 'index.html' ? '/' : `/${p.slice(0, -5)}`), canon: get(s, /rel="canonical" href="([^"]+)"/), og: get(s, /og:url" content="([^"]+)"/), desc: get(s, /name="description" content="([^"]+)"/), img: get(s, /og:image" content="([^"]+)"/) }; });
t('every page has its own address and description', heads.every((h) => h.canon === h.url && h.og === h.url && h.desc.length > 60 && h.desc.length <= 160 && existsSync(join(WEB, h.img.replace(HOST, '')))) && new Set(heads.map((h) => h.desc)).size === heads.length, heads.map((h) => h.desc.length).join(' '));
t('sitemap lists the real pages and nothing else', [...read('sitemap.xml').matchAll(/<loc>([^<]+)</g)].map((m) => m[1]).sort().join() === heads.map((h) => h.url).sort().join() && read('robots.txt').includes(`Sitemap: ${HOST}/sitemap.xml`) && read('404.html').includes('content="noindex"'));
const ico = readFileSync(join(WEB, 'favicon.ico')); t('favicon.ico is an icon', ico.readUInt32LE(0) === 0x00010000 && ico.readUInt16LE(4) === 3, `${ico.readUInt16LE(4)} sizes`);
// security.txt needs a contact a person really reads (RFC 9116), so it stays unpublished until there is one
const sec = existsSync(join(WEB, '.well-known/security.txt')) ? read('.well-known/security.txt') : null;
if (sec === null) console.log('     no security.txt yet: it needs a real contact');
else t('security.txt has a contact and has not expired', /^Contact: (mailto:|https:|tel:)\S+/m.test(sec) && Date.parse(get(sec, /^Expires: (\S+)/m)) > Date.now());
// the relay's limit per visitor, on a clock of its own
const { limiter, visitor, BURST, PER_SECOND } = await import('../web/api/_limit.mjs'); const L = limiter(); let pass = 0;
for (let i = 0; i < BURST + 50; i++) if (!L.take('a', 1000)) pass++;
t('limit stops one visitor and spares the next', pass === BURST && L.take('a', 1000) > 0 && L.take('b', 1000) === 0 && L.take('a', 1001 + 1000 / PER_SECOND) === 0);
let steady = 0; const calm = limiter(); for (let i = 0; i < 600; i++) steady += calm.take('c', i * 700) ? 1 : 0;
L.take('z', 1e6); const small = limiter({ max: 100 }); for (let i = 0; i < 5000; i++) small.take(`v${i}`, 1000);
t('limit lets steady use through and forgets idle visitors', steady === 0 && L.size() === 1 && small.size() <= 101);
const from = (ip) => visitor({ headers: { 'x-real-ip': ip } }); t('limit counts IPv6 per connection', from('2001:db8:1:2::9') === from('2001:0db8:1:2:aaaa::1') && from('2001:db8:1:3::9') !== from('2001:db8:1:2::9') && from('::ffff:192.0.2.1') === '192.0.2.1');
t('terms keep the warnings the footer no longer carries', ['Not affiliated', 'No advice', 'Profit is not guaranteed'].every((x) => read('terms.html').includes(x)));
const java = readFileSync(join(A, 'android/src/de/arbicash/app/MainActivity.java'), 'utf8');
const used = new Set(js.flatMap((f) => [...read(f).matchAll(/rpc\('(eth_\w+)'|method: '(eth_\w+)', params/g)].map((m) => m[1] || m[2])).filter((m) => !/send|request/i.test(m)));
t('app methods allowed on both paths', [...used].every((m) => java.includes(`"${m}"`) && read('api/rpc.js').includes(`'${m}'`)), [...used].join(' '));
const apk = readdirSync(join(WEB, 'download')).find((f) => f.endsWith('.apk')); const names = new Set(execFileSync('unzip', ['-Z1', join(WEB, 'download', apk)], { encoding: 'utf8' }).split('\n'));
const seen = new Set(); const walk = (f) => { if (seen.has(f)) return; seen.add(f); imports(f).forEach(walk); }; walk('js/app.js');
t('APK holds the whole app graph', [...seen, 'app.html', 'terms.html', 'privacy.html', 'css/base.css', 'css/app.css', 'fonts/archivo-var.woff2', 'data/pools.json'].every((f) => names.has(`assets/web/${f}`)), `${seen.size} modules`);
t('APK holds no key material', ![...names].some((n) => /\.(jks|pass|env)/.test(n)));
// the Android bridge, with this machine's proxy standing in for the native side
const base = process.env.BASE || 'http://127.0.0.1:6180'; let calls = 0;
globalThis.document = { documentElement: { classList: { add() {} } } };
globalThis.ArbiNative = { rpc(id, body) { calls++; fetch(`${base}/api/rpc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }).then(async (r) => globalThis.__arbiRpcDone(id, r.status, Buffer.from(await r.text()).toString('base64'))).catch(() => globalThis.__arbiRpcDone(id, 0, '')); } };
await import('../web/js/native.js');
const { configure } = await import('../web/js/engine/rpc.js'); configure({ base });
const u = await (await import('../web/js/engine/chain.js')).readUniverse();
t('live read through the Android bridge', u.source === 'live' && calls > 0, `block ${u.block}, ${u.livePoolCount} pools`);
const w = await fetch(`${base}/api/rpc`, { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"eth_sendRawTransaction","params":[]}' }); t('proxy refuses writes', w.status === 403);
const st = await fetch(`${base}/package.json`); console.log(`     /package.json answers ${st.status}`);
process.exit(bad ? 1 : 0);
