#!/bin/bash
# Makes web/img/range*.webp and web/img/sky*.webp from nothing: terrain -> Blender render -> grade and sky mask -> WebP. Needs clang, Blender, numpy, Pillow, cwebp.
set -euo pipefail
cd "$(dirname "$0")"; T="$PWD"; W="${WORK:-$(mktemp -d)}"; IMG="$T/../../web/img"; BL="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
cc -O3 -ffast-math -o "$W/terrain" terrain.c; [ -f "$W/h21.f32" ] || "$W/terrain" "$W/h21.f32" 21
"$BL" -b --factory-startup -P render.py -- "$W/h21.f32" "$W/range.npy" w=2400 h=2500 spp=64 step=1 az=290 dist=8000 up=520 fov=44 lift=-.12 side=.17 sunaz=-82 sunel=21 > "$W/render.log" 2>&1
python3 grade.py "$W/range.npy" "$W/range.png"; python3 grade.py "$W/range.npy" "$W/tall.png" 900; python3 mask.py "$W/range.npy" "$IMG/sky.webp" 2400; python3 mask.py "$W/range.npy" "$IMG/sky-s.webp" 1080 900
cwebp -quiet -m 6 -q 78 "$W/range.png" -o "$IMG/range.webp"
cwebp -quiet -m 6 -q 76 -resize 1080 0 "$W/tall.png" -o "$IMG/range-s.webp"
python3 share.py; ls -l "$IMG"/*.webp
