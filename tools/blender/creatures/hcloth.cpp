// XPBD cloth for the garments of the human-form monsters: distance + bending constraints, body contact (points + normals), self contact.
#include <cmath>
#include <vector>
#include <unordered_map>
#include <cstdint>
#include <algorithm>
struct Grid {
  float h; std::unordered_map<int64_t, std::vector<int>> m; const float* p;
  static int64_t key(int x, int y, int z) { return ((int64_t)(x + 100000) << 42) ^ ((int64_t)(y + 100000) << 21) ^ (int64_t)(z + 100000); }
  void build(const float* q, int n, float hh) { p = q; h = hh; m.clear(); m.reserve(n / 2); for (int i = 0; i < n; i++) m[key(std::floor(q[i*3]/h), std::floor(q[i*3+1]/h), std::floor(q[i*3+2]/h))].push_back(i); }
  template <class F> void near(const float* x, F f) { int a = std::floor(x[0]/h), b = std::floor(x[1]/h), c = std::floor(x[2]/h);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) { auto it = m.find(key(a+i, b+j, c+k)); if (it != m.end()) for (int q : it->second) f(q); } }
};
extern "C" {
// x (n,3) in/out; w inverse mass; con (m,2) with rest length and compliance (0 rigid .. 1 soft per step); body points bp, bn
void cloth(float* x, const float* w, int n, const int* con, const float* rest, const float* soft, int m, const float* bp, const float* bn, int nb, float thick, float self_, float gravity, float damp, float fric, int steps, int iters, float dt) {
  std::vector<float> v(n * 3, 0.f), p(n * 3), x0(x, x + n * 3);
  Grid B, S; B.build(bp, nb, 0.025f);
  std::vector<int> nearest(n, -1);
  for (int s = 0; s < steps; s++) {
    for (int i = 0; i < n; i++) for (int k = 0; k < 3; k++) { int q = i * 3 + k; if (w[i] > 0) { if (k == 2) v[q] -= gravity * dt; v[q] *= damp; p[q] = x[q] + v[q] * dt; } else p[q] = x[q]; }
    for (int it = 0; it < iters; it++)
      for (int c0 = 0; c0 < m; c0++) { int c = (it & 1) ? m - 1 - c0 : c0; int a = con[c*2], b = con[c*2+1]; float W = w[a] + w[b]; if (W <= 0) continue;
        float d[3] = {p[a*3]-p[b*3], p[a*3+1]-p[b*3+1], p[a*3+2]-p[b*3+2]}; float L = std::sqrt(d[0]*d[0]+d[1]*d[1]+d[2]*d[2]) + 1e-9f; float k = (L - rest[c]) / L / W * (1 - soft[c]);
        if (soft[c] < 0) { if (L >= rest[c]) continue; k = (L - rest[c]) / L / W * (-soft[c]); }   // soft < 0: only keeps apart (bending as a minimum distance)
        for (int q = 0; q < 3; q++) { p[a*3+q] -= w[a]*k*d[q]; p[b*3+q] += w[b]*k*d[q]; } }
    if (s % 2 == 0) for (int i = 0; i < n; i++) { float best = 1e9; int bi = -1; B.near(&p[i*3], [&](int q) { float a = p[i*3]-bp[q*3], b = p[i*3+1]-bp[q*3+1], c = p[i*3+2]-bp[q*3+2], d = a*a+b*b+c*c; if (d < best) { best = d; bi = q; } }); nearest[i] = bi; }
    for (int i = 0; i < n; i++) if (w[i] > 0 && nearest[i] >= 0) { int q = nearest[i]; float d = 0; for (int k = 0; k < 3; k++) d += (p[i*3+k] - bp[q*3+k]) * bn[q*3+k];
      if (d < thick) { for (int k = 0; k < 3; k++) { p[i*3+k] += (thick - d) * bn[q*3+k]; }
        float mv[3], dn = 0; for (int k = 0; k < 3; k++) { mv[k] = p[i*3+k] - x[i*3+k]; dn += mv[k] * bn[q*3+k]; } for (int k = 0; k < 3; k++) p[i*3+k] -= fric * (mv[k] - dn * bn[q*3+k]); } }
    if (self_ > 0 && s % 3 == 0) { S.build(p.data(), n, self_); for (int i = 0; i < n; i++) S.near(&p[i*3], [&](int q) { if (q <= i) return; float d[3], r = 0, r0 = 0; for (int k = 0; k < 3; k++) { d[k] = p[i*3+k]-p[q*3+k]; r += d[k]*d[k]; float e = x0[i*3+k]-x0[q*3+k]; r0 += e*e; }
        if (r < self_*self_ && r0 > 6.25f*self_*self_) { r = std::sqrt(r) + 1e-9f; float W = w[i]+w[q]; if (W <= 0) return; float k = (self_ - r) / r / W * .7f; for (int a = 0; a < 3; a++) { p[i*3+a] += w[i]*k*d[a]; p[q*3+a] -= w[q]*k*d[a]; } } }); }
    for (int i = 0; i < n * 3; i++) { v[i] = (p[i] - x[i]) / dt; x[i] = p[i]; }
  }
}
}
