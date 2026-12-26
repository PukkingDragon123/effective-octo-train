// Small native helpers for the human-form monsters' sculpt and bake steps (called through ctypes from hsculpt.py):
// UV rasteriser, BVH ray casting (shrink-wrap over bones, ambient occlusion), 3D noises.
// g++ -O3 -march=native -fopenmp -shared -fPIC hbake.cpp -o hbake.so
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>
#include <algorithm>
#include <random>
struct V { float x, y, z; };
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { float l = std::sqrt(dot(a, a)); return l > 1e-20f ? a * (1 / l) : V{0, 0, 1}; }

extern "C" {
// triangles in uv (0..1, v up) with C attributes per vertex -> image (row 0 = top). mask 1 where covered.
void raster(const float* uv, const float* attr, const int32_t* tuv, const int32_t* tat, int nt, int C, int W, int H, float* out, uint8_t* mask) {
  for (int t = 0; t < nt; t++) {
    float px[3], py[3];
    for (int k = 0; k < 3; k++) { px[k] = uv[tuv[t * 3 + k] * 2] * W - 0.5f; py[k] = (1 - uv[tuv[t * 3 + k] * 2 + 1]) * H - 0.5f; }
    float area = (px[1] - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (py[1] - py[0]);
    if (std::fabs(area) < 1e-12f) continue;
    float ia = 1 / area;
    int x0 = std::max(0, (int)std::floor(std::min({px[0], px[1], px[2]}))), x1 = std::min(W - 1, (int)std::ceil(std::max({px[0], px[1], px[2]})));
    int y0 = std::max(0, (int)std::floor(std::min({py[0], py[1], py[2]}))), y1 = std::min(H - 1, (int)std::ceil(std::max({py[0], py[1], py[2]})));
    const float e = -1e-4f;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float w0 = ((px[1] - x) * (py[2] - y) - (px[2] - x) * (py[1] - y)) * ia;
      float w1 = ((px[2] - x) * (py[0] - y) - (px[0] - x) * (py[2] - y)) * ia;
      float w2 = 1 - w0 - w1;
      if (w0 < e || w1 < e || w2 < e) continue;
      float* o = out + (size_t)(y * W + x) * C;
      const float *a = attr + (size_t)tat[t * 3] * C, *b = attr + (size_t)tat[t * 3 + 1] * C, *c = attr + (size_t)tat[t * 3 + 2] * C;
      for (int k = 0; k < C; k++) o[k] = a[k] * w0 + b[k] * w1 + c[k] * w2;
      mask[y * W + x] = 1;
    }
  }
}

struct Node { V lo, hi; int l, r, s, n; };
struct BVH { std::vector<Node> nodes; std::vector<int> idx; std::vector<V> v; std::vector<int32_t> f; };
static int build(BVH& B, std::vector<V>& c, int s, int n) {
  Node nd; nd.lo = {1e30f, 1e30f, 1e30f}; nd.hi = {-1e30f, -1e30f, -1e30f};
  V cl = nd.lo, ch = nd.hi;
  for (int i = s; i < s + n; i++) {
    int t = B.idx[i];
    for (int k = 0; k < 3; k++) { V p = B.v[B.f[t * 3 + k]]; nd.lo = {std::min(nd.lo.x, p.x), std::min(nd.lo.y, p.y), std::min(nd.lo.z, p.z)}; nd.hi = {std::max(nd.hi.x, p.x), std::max(nd.hi.y, p.y), std::max(nd.hi.z, p.z)}; }
    V p = c[t]; cl = {std::min(cl.x, p.x), std::min(cl.y, p.y), std::min(cl.z, p.z)}; ch = {std::max(ch.x, p.x), std::max(ch.y, p.y), std::max(ch.z, p.z)};
  }
  nd.s = s; nd.n = n; nd.l = nd.r = -1;
  int me = B.nodes.size(); B.nodes.push_back(nd);
  if (n > 6) {
    V e = ch - cl; int ax = e.x > e.y ? (e.x > e.z ? 0 : 2) : (e.y > e.z ? 1 : 2);
    auto key = [&](int t) { V p = c[t]; return ax == 0 ? p.x : ax == 1 ? p.y : p.z; };
    int m = s + n / 2;
    std::nth_element(B.idx.begin() + s, B.idx.begin() + m, B.idx.begin() + s + n, [&](int a, int b) { return key(a) < key(b); });
    int l = build(B, c, s, m - s), r = build(B, c, m, s + n - m);
    B.nodes[me].l = l; B.nodes[me].r = r; B.nodes[me].n = 0;
  }
  return me;
}
void* bvh_new(const float* v, int nv, const int32_t* f, int nf) {
  BVH* B = new BVH; B->v.resize(nv); memcpy(B->v.data(), v, sizeof(V) * nv); B->f.assign(f, f + nf * 3); B->idx.resize(nf);
  std::vector<V> c(nf);
  for (int i = 0; i < nf; i++) { B->idx[i] = i; c[i] = (B->v[f[i * 3]] + B->v[f[i * 3 + 1]] + B->v[f[i * 3 + 2]]) * (1 / 3.f); }
  B->nodes.reserve(nf); build(*B, c, 0, nf); return B;
}
void bvh_free(void* b) { delete (BVH*)b; }
static inline bool box(const Node& n, V o, V id, float tmax) {
  float a = (n.lo.x - o.x) * id.x, b = (n.hi.x - o.x) * id.x, t0 = std::min(a, b), t1 = std::max(a, b);
  a = (n.lo.y - o.y) * id.y; b = (n.hi.y - o.y) * id.y; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
  a = (n.lo.z - o.z) * id.z; b = (n.hi.z - o.z) * id.z; t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
  return t1 >= std::max(t0, 0.f) && t0 < tmax;
}
static float cast(const BVH& B, V o, V d, float tmin, float tmax, int* tri, bool any) {
  V id = {1 / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1 / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1 / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f)};
  int st[64], sp = 0; st[sp++] = 0; float best = tmax; if (tri) *tri = -1;
  while (sp) {
    const Node& n = B.nodes[st[--sp]];
    if (!box(n, o, id, best)) continue;
    if (n.l >= 0) { st[sp++] = n.l; st[sp++] = n.r; continue; }
    for (int i = n.s; i < n.s + n.n; i++) {
      int t = B.idx[i]; V a = B.v[B.f[t * 3]], e1 = B.v[B.f[t * 3 + 1]] - a, e2 = B.v[B.f[t * 3 + 2]] - a;
      V p = cross(d, e2); float det = dot(e1, p); if (std::fabs(det) < 1e-14f) continue;
      float inv = 1 / det; V s = o - a; float u = dot(s, p) * inv; if (u < 0 || u > 1) continue;
      V q = cross(s, e1); float w = dot(d, q) * inv; if (w < 0 || u + w > 1) continue;
      float h = dot(e2, q) * inv;
      if (h > tmin && h < best) { best = h; if (tri) *tri = t; if (any) return best; }
    }
  }
  return best;
}
void rays(void* b, const float* o, const float* d, int n, float tmin, float tmax, float* t, int32_t* tri) {
  const BVH& B = *(BVH*)b;
#pragma omp parallel for schedule(dynamic, 2048)
  for (int i = 0; i < n; i++) t[i] = cast(B, ((V*)o)[i], ((V*)d)[i], tmin, tmax, tri ? tri + i : nullptr, false);
}
// cosine-weighted ambient occlusion per point (1 = open)
void ao(void* b, const float* p, const float* nn, int n, int nr, float eps, float dist, float* out) {
  const BVH& B = *(BVH*)b;
#pragma omp parallel for schedule(dynamic, 1024)
  for (int i = 0; i < n; i++) {
    std::minstd_rand rng(i * 7919 + 1); std::uniform_real_distribution<float> U(0, 1);
    V N = norm(((V*)nn)[i]), T = norm(std::fabs(N.x) > 0.9f ? cross(N, V{0, 1, 0}) : cross(N, V{1, 0, 0})), K = cross(N, T), o = ((V*)p)[i] + N * eps;
    float acc = 0;
    for (int r = 0; r < nr; r++) {
      float u = (r + U(rng)) / nr, ph = 6.2831853f * U(rng), s = std::sqrt(u), c = std::sqrt(1 - u);
      V d = T * (s * std::cos(ph)) + K * (s * std::sin(ph)) + N * c;
      float h = cast(B, o, d, 0, dist, nullptr, false);
      acc += h < dist ? h / dist * 0.6f : 1.f;
    }
    out[i] = acc / nr;
  }
}

static inline uint32_t h3(int x, int y, int z, int s) { uint32_t h = x * 374761393u + y * 668265263u + z * 2147483647u + s * 1274126177u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return h * 2654435761u ^ (h >> 11); }
static inline float grad(uint32_t h, float x, float y, float z) { h &= 15; float u = h < 8 ? x : y, v = h < 4 ? y : h == 12 || h == 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
static float pnoise(float x, float y, float z, int s) {
  int X = std::floor(x), Y = std::floor(y), Z = std::floor(z); x -= X; y -= Y; z -= Z;
  auto f = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); }; float u = f(x), v = f(y), w = f(z);
  auto L = [](float a, float b, float t) { return a + (b - a) * t; };
  auto g = [&](int i, int j, int k) { return grad(h3(X + i, Y + j, Z + k, s), x - i, y - j, z - k); };
  return L(L(L(g(0, 0, 0), g(1, 0, 0), u), L(g(0, 1, 0), g(1, 1, 0), u), v), L(L(g(0, 0, 1), g(1, 0, 1), u), L(g(0, 1, 1), g(1, 1, 1), u), v), w);
}
void fbm(const float* p, int n, float freq, int oct, float gain, int seed, int ridged, float* out) {
#pragma omp parallel for schedule(static)
  for (int i = 0; i < n; i++) {
    float a = 0, am = 1, f = freq, t = 0;
    for (int o = 0; o < oct; o++) { float v = pnoise(p[i * 3] * f, p[i * 3 + 1] * f, p[i * 3 + 2] * f, seed + o * 31); a += am * (ridged ? 1 - 2 * std::fabs(v) : v); t += am; am *= gain; f *= 2.03f; }
    out[i] = a / t;
  }
}
// worley: F1, F2 (cell units) and a per-cell random value
void worley(const float* p, int n, float freq, float jitter, int seed, float* out) {
#pragma omp parallel for schedule(static)
  for (int i = 0; i < n; i++) {
    float x = p[i * 3] * freq, y = p[i * 3 + 1] * freq, z = p[i * 3 + 2] * freq; int X = std::floor(x), Y = std::floor(y), Z = std::floor(z);
    float f1 = 9, f2 = 9, id = 0;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
      int cx = X + a, cy = Y + b, cz = Z + c; float jx = (h3(cx, cy, cz, seed) & 65535) / 65535.f, jy = (h3(cx, cy, cz, seed + 1) & 65535) / 65535.f, jz = (h3(cx, cy, cz, seed + 2) & 65535) / 65535.f;
      float dx = cx + 0.5f + (jx - 0.5f) * jitter - x, dy = cy + 0.5f + (jy - 0.5f) * jitter - y, dz = cz + 0.5f + (jz - 0.5f) * jitter - z, d = std::sqrt(dx * dx + dy * dy + dz * dz);
      if (d < f1) { f2 = f1; f1 = d; id = (h3(cx, cy, cz, seed + 3) & 65535) / 65535.f; } else if (d < f2) f2 = d;
    }
    out[i * 3] = f1; out[i * 3 + 1] = f2; out[i * 3 + 2] = id;
  }
}
}
