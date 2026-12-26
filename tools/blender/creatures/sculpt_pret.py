# เปรต: a man starved past death. The skin is vacuum-sealed over a real skeleton, the belly blown, the hands grown huge,
# the neck drawn out, the mouth shrunk to a pinhole (and the `tear` morph that rips it open again).
unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
JB = lambda n: np.array([J(n + '.R'), J(n + '.L')])


# ---- proportions
def neck_long(p, k=0.13):
    z0, z1 = NZ
    t = sstep(z0, z1, p[:, 2]) * (1 - sstep(0.09, 0.14, np.abs(p[:, 0]) * (p[:, 2] < z1)))
    q = p.copy()
    q[:, 2] += k * t
    return q


NZ = (J('neck01')[2] - 0.01, J('head')[2] - 0.01)
move_all(neck_long)


limb_thin()
# hands as long as palm fronds
for s in SIDES:
    w0 = J(f'wrist.{s}')
    fd = J(f'finger3-3.{s}') - w0
    fd /= np.linalg.norm(fd)
    names_ = [b for b in fing + metac if b.endswith(s)]

    def grow(p, k):
        q = p - w0
        a = q @ fd
        return w0 + (q - a[:, None] * fd) * (1 + 0.30 * k)[:, None] + (a * (1 + 0.95 * k))[:, None] * fd
    k = np.clip(wt(*names_) + 0.35 * wt(f'wrist.{s}'), 0, 1)
    v = v + (grow(v, np.ones(len(v))) - v) * k[:, None]
    for n_ in names_:
        i = bones.index(n_)
        bh[i:i + 1], bt[i:i + 1] = grow(bh[i:i + 1], np.ones(1)), grow(bt[i:i + 1], np.ones(1))

# ---- the skeleton under the skin
B0 = BVH(v, T)
hit = lambda p, d: np.asarray(p, float) + np.asarray(d, float) * B0.rays([p], [d], 0, 3)[0][0]
fz = lambda z, x=0.0, i=0.005: hit([x, 1.0, z], [0, -1, 0]) - np.array([0, i, 0])
bz = lambda z, x=0.0, i=0.005: hit([x, -1.0, z], [0, 1, 0]) + np.array([0, i, 0])
# the rib cage hangs lower than life: the ribs reach almost to the hip bones
zm = lambda z: J('upperleg01.R')[2] + (z - 0.2) * (J('upperarm01.R')[2] - J('upperleg01.R')[2]) / 4.58 - 0.045 * np.exp(-((z - 2.9) / 1.1) ** 2)
pr = [((0, -0.88, 4.7), bz(zm(4.7))), ((0, -0.80, 3.2), bz(zm(3.2))), ((0, -0.48, 2.2), bz(zm(2.2))), ((0, -0.54, 1.25), bz(zm(1.25))), ((0, -0.62, 0.6), bz(zm(0.6))),
      ((0, 0.49, 4.7), fz(zm(4.7))), ((0, 0.99, 4.0), fz(zm(4.0))), ((0, 1.18, 3.3), fz(zm(3.3)))]
top = v[:, 2].max()
pg, gl = lm('pog'), lm('glab')
pr += [((0, 0.94, 5.93), pg - [0, 0.006, 0]), ((0, 0.97, 7.15), gl - [0, 0.005, 0]), ((0, 0.0, 7.87), [0, (gl[1] + bz(gl[2])[1]) / 2, top - 0.005]), ((0, -0.85, 7.1), bz(gl[2] + 0.01))]
for sx, s in ((1, 'R'), (-1, 'L')):
    pr += [((1.43 * sx, -0.32, 4.78), J('upperarm01.' + s)), ((2.3 * sx, -0.30, 2.14), J('lowerarm01.' + s)), ((3.2 * sx, -0.18, 0.11), J('wrist.' + s)),
           ((0.95 * sx, -0.05, 0.2), J('upperleg01.' + s)), ((0.69 * sx, 0.03, -3.42), J('lowerleg01.' + s)), ((0.69 * sx, 0.05, -7.44), J('foot.' + s)),
           ((1.23 * sx, 0.1, 3.2), hit([sx * 1.0, 0.02, zm(3.2)], [-sx, 0, 0]) - np.array([sx * 0.005, 0, 0])),
           ((1.10 * sx, 0.52, 1.25), fz(zm(1.25), 0.112 * sx, -0.004)),
           ((0.66 * sx, 0.25, 6.55), lm('zyg' + s) - np.array([sx * 0.004, 0.004, 0])), ((0.68 * sx, -0.1, 7.2), hit([sx, bz(gl[2])[1] + 0.09, gl[2] + 0.01], [-sx, 0, 0]) - np.array([sx * 0.004, 0, 0]))]
bv, bf = skeleton(pr)
np.savez(work + '/pret_bones.npz', v=bv, f=bf)
om, _ = opening_mask()
trunk = np.clip(R['torso'] + R['uarm'] * 0.55 + R['thigh'] * 0.45 + R['neck'] * 0.35, 0, 1)
bones_wrap(bv, bf, thick=0.0035, sink=0.0125, gap=0.75, reach=0.055, sm=9, mask=trunk)
ey = np.minimum(np.linalg.norm(v - (lm('eyeInR') + lm('eyeOutR')) / 2, axis=1), np.linalg.norm(v - (lm('eyeInL') + lm('eyeOutL')) / 2, axis=1))
faceb = R['head'] * sstep(0.45, 0.85, ey / unit) * (1 - gauss(np.linalg.norm(v - (lm('mouthR') + lm('mouthL')) / 2, axis=1), 0.055)) * (1 - gauss(np.linalg.norm(v - lm('noseTip'), axis=1), 0.045)) * (1 - grp('ears'))
bones_wrap(bv, bf, thick=0.0035, sink=0.010, gap=0.9, reach=0.05, sm=26, mask=faceb * 0.85)
# ---- the old man's folds, dried
face_transfer(low=0.12, high=1.25)
# ---- the belly: blown under the last ribs, slack below the navel; hollow flanks
nav = fz(J('spine04')[2] + 0.022, 0, 0)
q = (v - nav - np.array([0, -0.035, -0.022])) / np.array([0.094, 0.09, 0.098])
bel = np.exp(-(q ** 2).sum(1) ** 1.35) * (v[:, 1] > 0.0) * R['torso']
v = v + np.array([0, 1, -0.10]) * (0.105 * lowpass(bel, 4))[:, None]
masks['belly'] = bel
# ---- cords, tendons, veins, hide
h = np.zeros(len(v))
n1 = J('neck01')
for sx in (-1, 1):
    m0 = lm('jawR' if sx > 0 else 'jawL') + np.array([0, -0.012, -0.004])
    for x, dz, r, a in ((0.012, 0.012, 0.0055, 0.0115), (0.040, 0.03, 0.0048, 0.0075), (0.072, 0.045, 0.0045, 0.0055)):
        p1 = np.array([sx * x, 1.0, n1[2] - 0.03 + dz * 0.5])
        p1[1] = hit(p1, [0, -1, 0])[1] if hit(p1, [0, -1, 0])[1] > -1 else n1[1]
        h += cords(m0 * np.array([1 - x * 4, 1, 1]) + np.array([0, 0.004, 0]), p1, r, a) * np.clip(R['neck'] * 1.2 + R['torso'] * 0.4 + 0.15 * R['head'], 0, 1)
wind = np.array([0, hit([0, 1, (NZ[0] + NZ[1]) / 2 + 0.07], [0, -1, 0])[1], 0])
ring = 0.5 + 0.5 * np.cos(v[:, 2] * 2 * np.pi / 0.0125)
h += gauss(v[:, 0], 0.0095) * R['neck'] * (v[:, 1] > n1[1]) * (0.0062 + 0.0016 * ring)   # the windpipe
disp(h, 2)
h = hands_and_feet(1.25, 1.0)
for s in SIDES:   # forearm and shin tendons
    a, b = J(f'lowerarm01.{s}'), J(f'wrist.{s}')
    n_ = vnormals(v, F)
    side = np.cross(b - a, [0, 0, 1.0]); side /= np.linalg.norm(side)
    for k in (-0.012, 0.0, 0.012):
        t, d, r = along(a + side * k * 1.2, b + side * k * 0.6)
        lat = np.abs(((v - (a + side * k)) @ side) - 0)
        h += gauss(lat, 0.0026) * R['farm'] * 0.0021 * sstep(0.35, 0.7, t) * (np.sign(v[:, 0]) == np.sign(b[0]))
dors = masks['back_L'] + masks['back_R']
h += veins(0.0019, 21, 5) * np.clip(dors + R['farm'] * 0.8 + R['uarm'] * 0.5 + R['foot'] * 0.6 + R['shin'] * 0.6 + R['thigh'] * 0.35 + masks['belly'] * 0.7 + R['head'] * 0.35 * om, 0, 1)
body = 1 - R['head']
h += crepe(0.0010, 120, (0.75, 1, 2.6), 1, body * (1 - 0.6 * masks['bone']))
h += crepe(0.00055, 210, (1, 1, 1.4), 4, R['head'] * om * (1 - grp('ears')))
h += fbm(v, 60, 3, seed=31) * 0.0011 * body
disp(h, 2)
# ---- the pinhole: lips drawn together into a puckered knot
mc = (lm('lipUp') + lm('lipLo')) / 2
RM = 0.052
open_ = v.copy()


def pucker(p, w=1.0):
    q = p - mc
    r = np.sqrt((q[:, 0] / 1.15) ** 2 + (q[:, 2] / 0.8) ** 2)
    f = 0.24 + 0.76 * sstep(0.0, RM, r) ** 0.8
    near = (p[:, 1] > mc[1] - 0.05) * w
    o = p.copy()
    o[:, 0] = np.where(near > 0, mc[0] + q[:, 0] * f, p[:, 0])
    o[:, 2] = np.where(near > 0, mc[2] + q[:, 2] * (0.45 + 0.55 * f), p[:, 2])
    o[:, 1] += near * 0.007 * gauss(r, 0.014) - near * 0.004 * gauss(r, 0.004)
    return o


v = pucker(v)
q = v - mc
rr = np.sqrt((q[:, 0] / 1.1) ** 2 + q[:, 2] ** 2)
an = np.arctan2(q[:, 2], q[:, 0] / 1.1)
ringp = np.stack([np.cos(an) * 3.4, np.sin(an) * 3.4, rr * 30], 1)
pl = gauss(np.abs(fbm(ringp, 1.0, 2, 0.6, 21)), 0.12)
disp(-pl * 0.0019 * sstep(0.003, 0.007, rr) * (1 - sstep(0.016, 0.034, rr)) * R['head'] * (v[:, 1] > mc[1] - 0.03), 1)
# the tear: jaw dropped past its hinge, lips ripped wide (deltas on the low mesh)
fu = lambda n: g['fu_' + n][keep]
jo = fu('jawOpen')
d_ = (open_[:nk] - v[:nk]) + jo * 1.9 + fu('mouthLowerDownLeft') * .8 + fu('mouthLowerDownRight') * .8 + fu('mouthUpperUpLeft') * .9 + fu('mouthUpperUpRight') * .9 + fu('eyeWideLeft') * .6 + fu('eyeWideRight') * .6
morphs['tear'] = d_
morphs['pucker'] = fu('mouthPucker') * 0.8
