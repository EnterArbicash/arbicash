# Sky, stars and tone for a render: python3 grade.py in.npy out.png [extra sky rows, for the tall phone cut]
import sys, numpy as np
from PIL import Image
def blur(q, sigma):
    r = max(1, int(sigma * 3)); g = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2).astype('f4'); g /= g.sum(); out = q
    for ax in (0, 1):
        n = out.shape[ax] + 2 * r; m = 1 << (n - 1).bit_length(); pad = np.pad(out, [(r, r) if k == ax else (0, 0) for k in (0, 1)], 'edge')
        shape = [1, 1]; shape[ax] = -1; f = np.fft.irfft(np.fft.rfft(pad, m, ax) * np.fft.rfft(g, m).reshape(shape), m, ax); sl = [slice(None)] * 2; sl[ax] = slice(2 * r, 2 * r + out.shape[ax]); out = f[tuple(sl)].astype('f4')
    return out
a = np.load(sys.argv[1]).astype('f4'); more = int(sys.argv[3]) if len(sys.argv) > 3 else 0; a = np.pad(a, ((more, 0), (0, 0), (0, 0))); H, W = a.shape[:2]; rgb, al = a[..., :3], np.clip(a[..., 3:], 0, 1)
y, x = np.mgrid[0:H, 0:W].astype('f4'); u = x / W; v = y / H
ridge = np.where(al[..., 0].max(0) > .5, (al[..., 0] > .5).argmax(0), H); top = np.argmin(ridge); hy = np.median(ridge) / H
def mix(p, q, t): return p + (q - p) * t[..., None]
t = np.clip(v / max(hy, .05), 0, 1.3)
sky = mix(np.array([.0022, .0040, .0130], 'f4'), np.array([.036, .098, .36], 'f4'), np.clip(t, 0, 1.2) ** 2.3)
glow = np.exp(-(((u - top / W - .10) / .34) ** 2 + ((v - hy) / .17) ** 2)); sky += glow[..., None] * np.array([.085, .19, .52], 'f4') * .55
rs = np.random.default_rng(5); n = int(W * H / 5200); s = np.zeros((H, W), 'f4'); sy = (rs.random(n) ** 1.25 * H * min(1, hy * 1.25)).astype(int); sx = (rs.random(n) * W).astype(int); np.maximum.at(s, (sy, sx), rs.random(n) ** 7 * 1.0 + .035)
k = W / 2400; soft = blur(s, .62 * max(k, .5)); sky += (soft * 3.4 * (1 - np.clip(t, 0, 1)) ** .8)[..., None] * np.array([.80, .90, 1.0], 'f4')
c = rgb * .92 + (1 - al) * sky
# the ground falls away into ink toward the bottom, where the page's text sits
c *= (1 - .34 * np.clip(((y - more) / (H - more) - .50) / .50, 0, 1) ** 1.1)[..., None]
lum = c[..., 0] * .2 + c[..., 1] * .7 + c[..., 2] * .1; hi = np.clip(lum - .30, 0, None); b = blur(hi, W / 70); c += b[..., None] * np.array([.20, .36, .9], 'f4') * .9
c = c * 1.22; c = np.clip(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0, 1)
c = np.where(c < .0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, 1) ** (1 / 2.4) - .055); c += (rs.random(c.shape, 'f4') - .5) / 200
Image.fromarray((np.clip(c, 0, 1) * 255 + .5).astype('u1')).save(sys.argv[2])
