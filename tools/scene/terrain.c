// Grows a mountain range by uplift and river erosion (implicit stream power law, coarse to fine) and writes float32 heights.
// Then it refines the part the camera sees to 6 m cells and carves gullies that run down the slopes.
// usage: terrain out.f32 seed   -> int32 nx, ny; float cell, x0, y0 (metres from the summit); then nx * ny heights in metres
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static float hash(int x, int y, int s) { uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; return ((h ^ (h >> 16)) & 0xffffff) / 16777215.f; }
static float vn(float x, float y, int s) { int i = floorf(x), j = floorf(y); float u = x - i, v = y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  float a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
static float fbm(float x, float y, int s, int o) { float t = 0, a = .5f; for (int i = 0; i < o; i++) { t += a * vn(x, y, s + i); x = x * 2.03f + 17.1f; y = y * 2.03f - 9.7f; a *= .5f; } return t; }
typedef struct { float h; int i; } Q; static Q *q; static int qn;
static void push(float h, int i) { int k = qn++; while (k && q[(k - 1) / 2].h > h) { q[k] = q[(k - 1) / 2]; k = (k - 1) / 2; } q[k] = (Q){h, i}; }
static Q pop(void) { Q r = q[0], l = q[--qn]; int k = 0; for (;;) { int c = 2 * k + 1; if (c >= qn) break; if (c + 1 < qn && q[c + 1].h < q[c].h) c++; if (q[c].h >= l.h) break; q[k] = q[c]; k = c; } q[k] = l; return r; }
static void step(float *h, const float *up, int n, float dx, float dt, float K, float D, int *rec, int *ord, float *area, float *fill, char *seen, float *tmp, const float *hard) {
  int N = n * n, m = 0; memset(seen, 0, N); qn = 0;
  for (int i = 0; i < n; i++) { int e[4] = {i, (n - 1) * n + i, i * n, i * n + n - 1}; for (int k = 0; k < 4; k++) if (!seen[e[k]]) { seen[e[k]] = 1; rec[e[k]] = e[k]; fill[e[k]] = h[e[k]]; push(h[e[k]], e[k]); } }
  while (qn) { Q c = pop(); ord[m++] = c.i; int cx = c.i % n, cy = c.i / n;
    for (int dy = -1; dy <= 1; dy++) for (int ex = -1; ex <= 1; ex++) { int x = cx + ex, y = cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; int j = y * n + x; if (seen[j]) continue; seen[j] = 1; rec[j] = c.i; fill[j] = fmaxf(h[j], c.h + 1e-3f); push(fill[j], j); } }
  // steepest receiver on the filled surface, so every drop reaches the edge
  for (int k = 0; k < N; k++) { int i = ord[k]; if (rec[i] == i) continue; int cx = i % n, cy = i / n; float best = 0; for (int dy = -1; dy <= 1; dy++) for (int ex = -1; ex <= 1; ex++) { int x = cx + ex, y = cy + dy; if ((!dy && !ex) || x < 0 || y < 0 || x >= n || y >= n) continue; int j = y * n + x; float s = (fill[i] - fill[j]) / (dy && ex ? 1.41421f : 1.f); if (s > best) { best = s; rec[i] = j; } } }
  for (int i = 0; i < N; i++) area[i] = dx * dx;
  for (int k = N - 1; k >= 0; k--) { int i = ord[k]; if (rec[i] != i) area[rec[i]] += area[i]; }
  for (int k = 0; k < N; k++) { int i = ord[k], r = rec[i]; if (r == i) continue; float d = (abs(i % n - r % n) + abs(i / n - r / n)) == 2 ? dx * 1.41421f : dx; float F = K * dt * sqrtf(area[i]) / d; float z = h[i] + up[i] * dt; if (z > h[r]) z = (z + F * h[r]) / (1 + F); float lim = h[r] + d * .98f * hard[i]; h[i] = fminf(z, lim); }
  float a = D * dt / (dx * dx); if (a > .2f) a = .2f; memcpy(tmp, h, N * 4);
  for (int y = 1; y < n - 1; y++) for (int x = 1; x < n - 1; x++) { int i = y * n + x; h[i] += a * (tmp[i - 1] + tmp[i + 1] + tmp[i - n] + tmp[i + n] - 4 * tmp[i]); }
}
int main(int c, char **v) {
  int seed = atoi(v[2]), top = 2048; int M = top * top; float L = 24576;
  float *h = calloc(M, 4), *g = calloc(M, 4), *up = calloc(M, 4), *ar = calloc(M, 4), *fi = calloc(M, 4), *tm = calloc(M, 4), *hd = calloc(M, 4); int *re = calloc(M, 4), *od = calloc(M, 4); char *se = calloc(M, 1); q = calloc(M + 8, sizeof(Q));
  int it[3] = {170, 34, 9};
  for (int l = 0; l < 3; l++) { int n = 512 << l; float dx = L / n;
    for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { float X = (float)x / n, Y = (float)y / n; hd[y * n + x] = .74f + .62f * fbm(X * 34, Y * 34, seed + 70, 4); float w = fbm(X * 3, Y * 3, seed + 50, 4) - .5f; float r = 1 - fabsf(2 * fbm(X * 2.6f + w, Y * 2.6f - w, seed, 4) - .94f) * 3.2f; if (r < 0) r = 0;
        float px = X - .60f, py = Y - .56f; float peak = expf(-(px * px + py * py) / .012f); float plain = 1 / (1 + expf(-(Y - .30f) * 26)); up[y * n + x] = (.22f + .95f * r * r + 1.7f * peak) * (.12f + .88f * plain); }
    if (l) { for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { float fx = fminf(x * .5f, n / 2 - 1.001f), fy = fminf(y * .5f, n / 2 - 1.001f); int i = fx, j = fy; float a = fx - i, b = fy - j; int p = n / 2; g[y * n + x] = (h[j * p + i] * (1 - a) + h[j * p + i + 1] * a) * (1 - b) + (h[(j + 1) * p + i] * (1 - a) + h[(j + 1) * p + i + 1] * a) * b + (hash(x, y, seed + l) - .5f) * dx * .25f; } memcpy(h, g, n * n * 4); }
    else for (int i = 0; i < n * n; i++) h[i] = hash(i % n, i / n, seed + 9) * 12;
    for (int k = 0; k < it[l]; k++) step(h, up, n, dx, 10.f, .0088f, .0035f * dx * dx / 10.f * (l == 2 ? 6.f : 1.f), re, od, ar, fi, se, tm, hd);
  }
  float hi = 0; int at = 0; for (int i = 0; i < M; i++) if (h[i] > hi) { hi = h[i]; at = i; } int px = at % top, py = at / top; fprintf(stderr, "highest %.1f at %d %d\n", hi, px, py);
  for (int k = 0; k < 2; k++) { memcpy(tm, h, M * 4); for (int y = 1; y < top - 1; y++) for (int x = 1; x < top - 1; x++) { int i = y * top + x; h[i] = tm[i] * .5f + (tm[i - 1] + tm[i + 1] + tm[i - top] + tm[i + top]) * .125f; } }
  int nx = 2800, ny = 2100; float cell = L / top / 2; float x0 = -9200, y0 = -8200; float *f = malloc((size_t)nx * ny * 4), *gx = malloc((size_t)nx * ny * 4), *gy = malloc((size_t)nx * ny * 4);
  for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) { float u = px + (x0 + x * cell) / (cell * 2), v = py + (y0 + y * cell) / (cell * 2); u = fmaxf(1, fminf(u, top - 3)); v = fmaxf(1, fminf(v, top - 3)); int i = u, j = v; float a = u - i, b = v - j, r[4];
      for (int k = 0; k < 4; k++) { float *p = h + (j + k - 1) * top + i; r[k] = p[0] + .5f * a * (p[1] - p[-1] + a * (2 * p[-1] - 5 * p[0] + 4 * p[1] - p[2] + a * (3 * (p[0] - p[1]) + p[2] - p[-1]))); }
      f[y * nx + x] = r[1] + .5f * b * (r[2] - r[0] + b * (2 * r[0] - 5 * r[1] + 4 * r[2] - r[3] + b * (3 * (r[1] - r[2]) + r[3] - r[0]))); }
  // gullies: waves across the slope, whose own slopes steer the next, finer set, so they branch
  for (int o = 0; o < 5; o++) { float wave = 300.f / (1 << o), amp = 34.f * powf(.40f, o); int rad = o < 1 ? 3 : 2;
    for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) { int l = x >= rad ? x - rad : 0, r = x + rad < nx ? x + rad : nx - 1, d = y >= rad ? y - rad : 0, t = y + rad < ny ? y + rad : ny - 1; gx[y * nx + x] = (f[y * nx + r] - f[y * nx + l]) / ((r - l) * cell); gy[y * nx + x] = (f[t * nx + x] - f[d * nx + x]) / ((t - d) * cell); }
    for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) { int i = y * nx + x; float sx = gx[i], sy = gy[i], sl = sqrtf(sx * sx + sy * sy) + 1e-5f; float cx = -sy / sl, cy = sx / sl, P = x * cell / (wave * 1.6f), Q_ = y * cell / (wave * 1.6f); int ip = floorf(P), iq = floorf(Q_); float s = 0, wt = 0;
        for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) { float qx = P - ip - a - hash(ip + a, iq + b, 300 + o), qy = Q_ - iq - b - hash(ip + a, iq + b, 400 + o); float w = expf(-(qx * qx + qy * qy) * 2.6f); s += w * cosf(6.2832f * 1.6f * (qx * cx + qy * cy)); wt += w; }
        float on = fmaxf(0, fminf(1, (sl - .22f) / .6f)); f[i] += amp * on * (s / wt - .35f) + (o == 4 ? (fbm(x * cell / 70, y * cell / 70, 900, 4) - .5f) * 7.f * on : 0); } }
  for (int k = 0; k < 2; k++) { memcpy(gx, f, (size_t)nx * ny * 4); for (int y = 1; y < ny - 1; y++) for (int x = 1; x < nx - 1; x++) { int i = y * nx + x; f[i] = gx[i] * .5f + (gx[i - 1] + gx[i + 1] + gx[i - nx] + gx[i + nx]) * .125f; } }
  FILE *q_ = fopen(v[1], "wb"); int dim[2] = {nx, ny}; float org[3] = {cell, x0, y0}; fwrite(dim, 4, 2, q_); fwrite(org, 4, 3, q_); fwrite(f, 4, (size_t)nx * ny, q_); fclose(q_); return 0; }
