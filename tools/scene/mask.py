# Where the sky is, so the landing can draw its price lines behind the summit: python3 mask.py range.npy out.webp width [extra sky rows]
import sys, numpy as np
from PIL import Image
al = np.clip(np.load(sys.argv[1])[..., 3].astype('f4'), 0, 1); w = int(sys.argv[3]); more = int(sys.argv[4]) if len(sys.argv) > 4 else 0
sky = 1 - al; ridge = np.argmax(al > .5, axis=0); sky = np.where(np.arange(len(sky))[:, None] > ridge[None] + 3, 0, sky)  # no holes below the ridge
sky = np.pad(sky, ((more, 0), (0, 0)), constant_values=1); h = round(sky.shape[0] * w / sky.shape[1])
a = Image.fromarray((sky * 255).astype('u1')).resize((w, h), Image.LANCZOS); o = Image.new('RGBA', (w, h), (255, 255, 255, 0)); o.putalpha(a); o.save(sys.argv[2], 'WEBP', lossless=True, quality=100, method=6)
