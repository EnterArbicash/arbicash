// Request limit per visitor for the read-only relay: the second line of defence.
//
// Each address holds up to BURST requests and earns PER_SECOND back. Measured on the live site, opening a page
// takes about 15 requests and a busy visitor makes about one a second.
// The count lives in one running server's memory and is never written anywhere. Vercel spreads a flood over many
// servers (9 for 20 requests at once, measured), and each counts alone, so this only wears down a flood that
// lasts. A limit that holds across servers has to sit in front of them, in the Vercel firewall.
// IPv6 visitors are counted per /64, the block one connection usually gets.
export const BURST = 60;
export const PER_SECOND = 1.5;
const FULL_AGAIN_MS = (BURST / PER_SECOND) * 1000;
const MAX_VISITORS = 20000;

/** The visitor's address. Vercel sets x-real-ip itself and overwrites whatever a client sends under that name. */
export function visitor(req) {
  const ip = String(req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown').trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::'); const a = head ? head.split(':') : []; const b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

export function limiter({ burst = BURST, perSecond = PER_SECOND, max = MAX_VISITORS } = {}) {
  const seen = new Map(); // least recently seen first
  /** 0 when the request may pass, otherwise the whole seconds to wait. */
  const take = (key, now = Date.now()) => {
    for (const [k, v] of seen) { if (seen.size <= max && now - v.at < FULL_AGAIN_MS) break; seen.delete(k); }
    const was = seen.get(key); const left = was ? Math.min(burst, was.left + Math.max(0, now - was.at) / 1000 * perSecond) : burst;
    seen.delete(key); seen.set(key, { left: left >= 1 ? left - 1 : left, at: now });
    return left >= 1 ? 0 : Math.max(1, Math.ceil((1 - left) / perSecond));
  };
  return { take, size: () => seen.size };
}
