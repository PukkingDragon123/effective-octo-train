# sueaSaming, step 1 (system python): sculpt, UVs, bakes and textures of the weretiger -> <work>/tg/*.npz, *.png
# Sources: "Free strong lioness - 4k" by Pebegou (CC BY) as the big-cat base mesh, MakeHuman (CC0) for the human brow and lids,
# "Hand" by cgspektor (CC BY) for the hand-like forepaws, tiger photographs from GBIF (CC BY / CC0, see docs/credits/creatures.md).
# Everything below is written in the lioness' own space (withers ~1.15 high, faces +Y); SC turns it into metres.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beastnp import *
D = W + '/tg'; SC = 1.30; os.makedirs(D, exist_ok=True)
LEN = [(-9, -.17), (-.22, -.17), (.30, 0), (9, 0)]                 # the torso is stretched by 17 cm between hips and shoulders
yw = lambda y: y + interp(y, LEN)
HS = 1.13                                                            # head size


def warp_body(p):
    """shape changes that every part of the animal follows (skin, teeth, eyes, claws)"""
    p = p.copy(); y0 = p[:, 1].copy(); p[:, 1] = yw(y0)
    k = sstep(.84, 1.02, y0); c = np.array([0, .96, 1.10]); s = 1 + (HS - 1) * k; p = c + (p - c) * s[:, None]
    # carried low: neck and head sink forward (stalking posture is animated from here)
    a = -.10 * sstep(.62, 1.02, y0); cc = np.array([.62, 1.02]); dy, dz = p[:, 1] - cc[0], p[:, 2] - cc[1]; p[:, 1] = cc[0] + dy * np.cos(a) - dz * np.sin(a); p[:, 2] = cc[1] + dy * np.sin(a) + dz * np.cos(a)
    return p


def body():
    d = np.load(W + "/lion.npz"); l = np.load(W + "/lion_body_lab.npy"); V, F = d["body_V"], d["body_F"]; ok = l[F[:, 0]] == 0; tx = photo(W + "/tex/lion_0.png"); fu = d["body_UV"][ok] % 1; lc = np.zeros((len(V), 3)); lc[F[ok].ravel()] = sample(tx, fu[..., 0].ravel() * 1023, fu[..., 1].ravel() * 1023); V, F, lc = compact(V, F[ok], lc); V, F, lc = subdiv(V, F, (lc,))
    fc = V[F].mean(1); V, F, lc = subdiv(V, F, (lc,), mask=(fc[:, 1] > .93) & (np.abs(fc[:, 0]) < .2) & (fc[:, 2] > .85)); L0 = V.copy(); A = adj(F, len(V))
    x, y, z = V.T; ax = np.abs(x); sg = np.sign(x); N = vnormals(V, F); lat = np.abs(N[:, 0]); up = N[:, 2]
    notleg = sstep(.50, .62, z)
    # ---- starvation: the barrel narrows, the belly climbs to the loins
    waist = np.exp(-((y + .08) / .20) ** 2); chest = np.exp(-((y - .28) / .24) ** 2)
    V[:, 0] *= 1 - (.24 * waist + .10 * chest) * notleg * sstep(.42, .30, np.abs(y + .02) - .10)
    V[:, 0] *= 1 - .10 * np.exp(-((y - .82) / .14) ** 2)                                          # neck
    for x0, yc, zl, zh, k in ((.150, .53, .16, .60, .20), (.120, -.70, .10, .42, .10)):                 # forearms and hocks waste to bone and sinew
        w = sstep(zl - .06, zl + .06, z) * sstep(zh + .06, zh - .08, z) * (np.abs(y - yc) < .2); V[:, 0] -= sg * (np.abs(V[:, 0]) - x0) * k * w; V[:, 1] -= (y - yc) * k * w * (1 if yc > 0 else .4)
    nk = np.exp(-((y - .84) / .12) ** 2); zc = interp(y, [(.6, 1.0), (1.0, 1.12)]); V[:, 2] -= (z - zc) * .13 * nk
    top = interp(y, [(-.6, 1.05), (.2, 1.1), (.45, 1.15), (.7, 1.22), (1, 1.27)]); bel = interp(y, [(-.35, .70), (-.2, .665), (0, .64), (.2, .585), (.45, .60), (.6, .66)])
    t = np.clip((top - z) / (top - bel), 0, 1.1); lift = interp(y, [(-.40, 0), (-.27, .10), (-.12, .15), (.05, .10), (.24, .03), (.42, .0)])
    intorso = sstep(-.42, -.30, y) * sstep(.50, .40, y) * sstep(.10, .30, notleg) * sstep(.42, .60, z)
    thigh = np.exp(-(((y + .40) / .17) ** 2 + ((z - .62) / .22) ** 2)) * sstep(.05, .09, ax); V[:, 2] += lift * t ** 1.6 * intorso * (1 - .9 * np.clip(thigh * 1.4, 0, 1))
    N = vnormals(V, F); x, y, z = V.T; ax = np.abs(x); h = np.zeros(len(V)); lat = np.abs(N[:, 0]); n1 = fbm(V, 6, 4, seed=3); n2 = fbm(V, 18, 4, seed=5)
    P = np.stack([ax, y, z], 1)
    bump = lambda c, s, a, sq=(1, 1, 1): a * np.exp(-.5 * (((P - np.asarray(c)) * sq) ** 2).sum(1) / s ** 2)
    def cord(pts, w, a, mask=1.0, taper=True):
        dd, s = polyline(P, pts); k = np.sin(np.clip(s, 0, 1) * np.pi) ** .5 if taper else 1; return a * np.exp(-.5 * (dd / w) ** 2) * k * mask
    # ---- 13 ribs: born at the spine, swept back and down, then curling forward to the breast bone
    v = np.clip((1.03 - z) / .36, -.2, 1.2); curve = .150 * np.sin(np.clip(v, 0, 1) * np.pi * .62) - .05 * v ** 2; phase = (y + curve + .010 * n1) / .0545
    rib = np.cos(2 * np.pi * phase) * .5 + .5; rib = rib ** 1.25
    rm = sstep(-.15, -.05, y + curve) * sstep(.47, .38, y + curve * .4) * sstep(1.06, 1.0, z) * sstep(.60, .67, z + .12 * sstep(.1, -.15, y)) * sstep(.2, .55, lat); rm = smooth(A, rm, 10)
    h += rm * ((rib - .5) * .0185 * (1 + .8 * n1)) - .012 * rm
    # ---- spine: processes stand out of a wasted back
    mid_ = np.exp(-(x / .013) ** 2) * sstep(.3, .7, N[:, 2]) * sstep(-.60, -.5, y) * sstep(.86, .75, y); h += mid_ * (.008 + .010 * (np.cos(2 * np.pi * (y + .004 * n1) / .046) * .5 + .5) ** 1.5)
    h -= .014 * np.exp(-((ax - .052) / .026) ** 2) * sstep(.45, .8, N[:, 2]) * sstep(-.45, -.35, y) * sstep(.5, .3, y)
    # ---- pelvis, hips, thighs
    h += bump((.085, -.355, 1.060), .034, .046, (1, .8, 1.2)) + bump((.055, -.545, 1.035), .022, .016) + bump((.095, -.585, .935), .026, .022) + bump((.175, -.445, .86), .034, .016)
    h -= bump((.13, -.235, .94), .060, .046, (1, .9, .8)) + bump((.13, -.44, .965), .042, .018) + bump((.16, -.36, .74), .05, .012, (1, 1, .6))
    h += cord([(.10, -.36, 1.04), (.155, -.30, .82), (.165, -.255, .62)], .014, .009) + cord([(.17, -.45, .86), (.17, -.38, .72), (.165, -.27, .60)], .016, .008) + bump((.16, -.245, .585), .024, .012)
    h += cord([(.13, -.70, .36), (.125, -.62, .46), (.13, -.55, .58)], .010, .010) - cord([(.13, -.655, .385), (.135, -.57, .47)], .012, .010)
    # ---- shoulder blades: a loose plate under the skin with its spine and upper corner showing
    h += bump((.070, .475, 1.150), .040, .052, (1, .75, 1)) + bump((.085, .60, 1.165), .030, .018) + cord([(.10, .50, 1.12), (.150, .585, .98), (.185, .655, .845)], .014, .026)
    h -= cord([(.13, .52, 1.02), (.175, .575, .87)], .022, .013) + cord([(.12, .60, 1.07), (.16, .68, .93)], .020, .013) + cord([(.10, .425, 1.08), (.165, .43, .88)], .020, .012)
    h += bump((.185, .675, .815), .034, .016) + bump((.175, .455, .665), .022, .012) + cord([(.20, .62, .80), (.215, .56, .70), (.205, .53, .56)], .020, .010)
    # ---- forearm tendons and veins
    for k, a in ((-.030, .0065), (-.008, .005), (.018, .006)): h += cord([(.17 + k, .57, .56), (.165 + k * .8, .56, .36), (.155 + k, .555, .16)], .0065, a, sstep(.0, .5, N[:, 1] + .5 * lat))
    h += cord([(.19, .50, .60), (.185, .49, .40), (.165, .482, .2)], .009, .007) - cord([(.20, .535, .56), (.19, .525, .32)], .010, .007)
    # ---- loose skin: folds hang under the throat, the breast and the empty belly
    f1 = fbm(np.stack([x * 1.3, y * .35 + z * .5, z * .6 + y * .25], 1), 26, 3, seed=9, ridged=True); th = sstep(-.1, -.6, N[:, 2]) * sstep(.58, .72, y) * sstep(1.02, .92, y); h += th * (f1 - .35) * .020
    ap = np.exp(-(x / .055) ** 2) * sstep(-.2, -.7, N[:, 2]) * sstep(-.36, -.26, y) * sstep(.42, .25, y); h += ap * (.018 + .008 * n1)
    f2 = fbm(np.stack([x, y * 1.2 + z * .5, z * .35 - y * .2], 1), 22, 3, seed=19, ridged=True); fl = sstep(.12, .3, lat) * (np.exp(-(((y + .24) / .10) ** 2 + ((z - .80) / .16) ** 2)) + np.exp(-(((y - .42) / .07) ** 2 + ((z - .72) / .13) ** 2)) + .7 * np.exp(-(((y - .80) / .09) ** 2 + ((z - 1.02) / .13) ** 2))); h += fl * (f2 - .4) * .016
    # ---- skull under the face
    h -= bump((.090, 1.055, 1.180), .026, .018) + bump((.105, 1.105, 1.045), .024, .020) + bump((.095, .985, 1.10), .03, .010); h += cord([(.092, 1.135, 1.092), (.120, 1.09, 1.095), (.132, 1.03, 1.105)], .011, .013) + cord([(0, 1.13, 1.235), (0, 1.04, 1.275), (0, .95, 1.27)], .012, .012, taper=False)
    h -= cord([(.022, 1.175, 1.135), (.032, 1.225, 1.085)], .010, .006); wr = fbm(np.stack([ax * .8 + (z - 1.1) * .9, y * .55 + ax * .5, z], 1), 34, 3, seed=4, ridged=True); mz = np.exp(-(((y - 1.185) / .035) ** 2 + ((z - 1.075) / .040) ** 2)) * sstep(.1, .5, np.abs(N[:, 0]) + N[:, 2] * .5); h += mz * (wr - .4) * .013
    h += .0035 * n2 * sstep(.62, .8, z) 
    V = V + N * smooth(A, h, 2)[:, None]
    # ---- old wounds: healed gashes with swollen lips
    N = vnormals(V, F); g = np.zeros(len(V)); wn = fbm(V, 40, 2, seed=8) * .006
    for pts, w in (([(.150, .30, 1.00), (.160, .22, .88), (.150, .10, .80)], .0065), ([(.152, .25, .99), (.160, .16, .87), (.150, .06, .81)], .0055), ([(.150, .21, .98), (.158, .11, .87)], .005),
                   ([(-.170, -.43, .92), (-.165, -.34, .80), (-.17, -.30, .70)], .008), ([(-.16, .60, 1.05), (-.19, .62, .90), (-.215, .56, .76)], .007), ([(.060, 1.130, 1.205), (.085, 1.150, 1.130), (.078, 1.165, 1.060)], .0038), ([(-.030, 1.230, 1.105), (-.060, 1.210, 1.050), (-.075, 1.175, 1.015)], .0036), ([(.03, .72, 1.19), (.10, .78, 1.13), (.13, .80, 1.02)], .006)):
        dd, s = polyline(V, pts); dd = np.abs(dd + wn); e = np.sin(np.clip(s, .02, .98) * np.pi) ** .4; V = V + N * (e * (-.85 * w * np.exp(-(dd / (w * .8)) ** 2) + .55 * w * np.exp(-((dd - w * 2) / w) ** 2)))[:, None]; g = np.maximum(g, e * np.exp(-(dd / (w * 2.2)) ** 2))
    return V, F, lc, g


def ears(V, F):
    """the left ear is torn: notches bitten out of its rim (vertices slide back to the edge of the bite, so nothing opens)"""
    m = (V[:, 0] < -.07) & (V[:, 1] > .95) & (V[:, 1] < 1.09) & (V[:, 2] > 1.17); c = np.array([-.125, 1.19])
    for tip, r, dep in (((-.118, 1.315), .030, .062), ((-.176, 1.262), .021, .034), ((-.082, 1.295), .014, .022)):
        tip = np.asarray(tip); ax_ = (c - tip) / np.linalg.norm(c - tip); q = V[:, [0, 2]] - tip; a = q @ ax_; o = q - a[:, None] * ax_; w = np.linalg.norm(o, axis=1); lim = dep * (1 - (w / r) ** 1.3) + .006 * np.sin(w * 900); k = m & (w < r) & (a < lim) & (a > -.06); V[k][:, 0]; mv = (lim - a)[k]; V[k, 0] += mv * ax_[0]; V[k, 2] += mv * ax_[1]
    # both ears are frayed and a little narrower
    return V


def human_brow(V, F, g, lc):
    """the brow, sockets, lids and bags of a tired old man, carried over as relief on the cat's face (harmonic membranes make the seam vanish)"""
    d = np.load(W + '/kk/sueaFace_gen.npz'); hv, hf = d['hco'], tri(d['hF']); ev, ef = d['p_eyes_co'], tri(d['p_eyes_F']); bh, be = BVH(hv, hf), BVH(ev, ef); R = ev[ev[:, 0] > 0]; ec = (R.min(0) + R.max(0)) / 2; er = (R[:, 0].max() - R[:, 0].min()) / 2; ec[1] = R[:, 1].max() - er; print('human eye', ec.round(4), er)
    E0 = np.array([.0640, 1.142, 1.142]); S = E0[0] / ec[0]; print('scale', S)
    fc = V[F].mean(1); near = lambda r: (np.abs(np.abs(fc[:, 0]) - E0[0]) < r) & (np.abs(fc[:, 1] - E0[1]) < r * 1.1) & (np.abs(fc[:, 2] - E0[2]) < r)
    V, F, g, lc = subdiv(V, F, (g, lc), loop=True, mask=near(.075)); fc = V[F].mean(1); V, F, g, lc = subdiv(V, F, (g, lc), loop=False, mask=near(.045))
    tau = np.radians(27); U = np.array([0, -np.sin(tau), np.cos(tau)]); Wd = np.array([0, np.cos(tau), np.sin(tau)]); q = V - [0, E0[1], E0[2]]; x, u, w = V[:, 0], q @ U, q @ Wd; N = vnormals(V, F)
    bv = BVH(V, F); fr = (np.abs(x) < .16) & (np.abs(u) < .13) & (w > -.12); i = np.nonzero(fr)[0]; t, _ = bv.rays(V[i] + Wd * .5, np.repeat(-Wd[None], len(i), 0), 0, 1.0); vis = np.zeros(len(V), bool); vis[i] = t > .5 - .004
    ax = np.abs(x); m = np.maximum(np.exp(-(((ax - .064) / .052) ** 4 + ((u - .006) / .056) ** 4)), np.exp(-((ax / .05) ** 4 + ((u - .030) / .034) ** 4))) * vis; m = np.clip(m * 1.25, 0, 1); A = adj(F, len(V)); m = np.where(vis, smooth(A, m, 4), 0)
    act = m > .004; H = np.zeros(len(V)); ii = np.nonzero(act | (smooth(A, act.astype(float), 6) > 0))[0]; o = np.stack([x[ii] / S, np.full(len(ii), .5), ec[2] + u[ii] / S], 1); dn = np.repeat(np.array([[0, -1., 0]]), len(ii), 0); t1, _ = bh.rays(o, dn, 0, 1); t2, _ = be.rays(o, dn, 0, 1); ball = np.zeros(len(V), bool); ball[ii] = (t2 < t1) & (t2 < .99); H[ii] = .5 - np.minimum(t1, t2)
    # broad shape of both faces (wide normalised blur on a front-view grid; the cat's own eye sockets are left out); the difference is pure relief
    def film(f, ok, s_=.026, px=.001):
        W_, H_ = 340, 300; gx, gy = np.clip(((x + .17) / px).astype(int), 0, W_ - 1), np.clip(((u + .15) / px).astype(int), 0, H_ - 1); k = ok & (np.abs(x) < .165) & (np.abs(u) < .145); im = np.bincount(gy[k] * W_ + gx[k], f[k], W_ * H_).reshape(H_, W_); ct = np.bincount(gy[k] * W_ + gx[k], minlength=W_ * H_).reshape(H_, W_).astype(float); im = im / np.maximum(ct, 1); ct = (ct > 0).astype(float); im = blur(im * ct, s_ / px) / (blur(ct, s_ / px) + 1e-6); return sample(im.astype(np.float32), (x + .17) / px - .5, (u + .15) / px - .5)
    sock = np.hypot((ax - .064) / .034, (u + .002) / .026) < 1
    Tm, Hm = film(w, vis & ~sock), film(H, H != 0); rel = (H - Hm) * S; kk = np.clip(m * 1.15, 0, 1); w2 = w + (Tm + rel - w) * kk
    # the ball: a true sphere under those lids
    out = []; je = np.argmin((x - E0[0]) ** 2 + (u - 0) ** 2 + 9 * (~vis)); wc = Tm[je] + (ec[1] - Hm[je]) * S; r = er * S * 1.0; c = np.array([E0[0], 0, wc])
    for sg in (1, -1):
        rr = np.hypot(x - sg * c[0], u - c[1]); k = vis & (rr < r * .999); sph = np.where(k, c[2] + np.sqrt(np.maximum(r * r - rr ** 2, 0)), -9); lidk = sstep(r * .97, r * .80, rr); w2 = np.where(k & ball, sph - .0045, np.where(k, np.maximum(w2, sph + .0016 * lidk - .02 * (1 - lidk)), w2)); out.append(np.array([0, E0[1], E0[2]]) + np.array([1, 0, 0]) * sg * c[0] + U * c[1] + Wd * c[2])
    V = V + Wd * (w2 - w)[:, None]; bl = ball & vis
    # frown lines, crow's feet, creases under the eyes
    N = vnormals(V, F); h = np.zeros(len(V)); s1 = fbm(np.stack([ax * 1.3 + u * .12, u * .30, w * .3], 1), 42, 2, seed=12, ridged=True); s2 = fbm(np.stack([ax * .35 + u * .15, u * 1.6 + ax * .2, w * .3], 1), 48, 2, seed=6, ridged=True); gl = np.exp(-((ax / .028) ** 2 + ((u - .036) / .024) ** 2)); fh = np.exp(-((ax / .075) ** 4 + ((u - .072) / .020) ** 2)); cf = np.exp(-(((ax - .112) / .018) ** 2 + ((u + .002) / .022) ** 2)); bg = np.exp(-(((ax - .064) / .030) ** 2 + ((u + .034) / .014) ** 2)); h = vis * ((s1 - .5) * .0060 * gl + (s2 - .45) * (.0052 * fh + .0055 * cf + .0050 * bg)); V = V + N * smooth(A, np.where(bl, 0, h), 1)[:, None]
    return V, F, g, lc, bl, np.array(out), r


def rotm(ax, a):
    ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


HJ = {  # joints read on the hand sculpt (x, z), back of the hand
    'i': [(.085, -.10), (.105, -.255), (.122, -.335), (.136, -.425)], 'm': [(-.010, -.11), (-.012, -.285), (-.012, -.395), (-.010, -.49)], 'r': [(-.100, -.10), (-.135, -.26), (-.146, -.365), (-.152, -.445)],
    'p': [(-.178, -.07), (-.235, -.20), (-.262, -.285), (-.280, -.352)], 't': [(.050, .13), (.140, .03), (.205, -.02), (.280, -.07)]}
HSZ = .385; WR = np.array([.150, .528, .150])                       # hand size and wrist position (lioness space, right side)


def hand_paw(V, F):
    """a big human hand (right) grown onto the foreleg: palm down, fingers arched, weight on the finger ends"""
    d = np.load(W + '/cghand.npz'); hv, hf = weld(d['V'], d['F'], 1e-5); bv = BVH(hv, hf)
    def mid(x, z):
        o = np.array([[x, -1, z], [x, 1, z]]); t, _ = bv.rays(o, np.array([[0, 1., 0], [0, -1., 0]]), 0, 3); return np.array([x, (-1 + t[0] + 1 - t[1]) / 2, z])
    J = {f: [mid(*q) for q in (v[:3] + [(v[3][0] * .75 + v[2][0] * .25, v[3][1] * .75 + v[2][1] * .25)])] for f, v in HJ.items()}
    for f in J: J[f][3] = J[f][2] + (J[f][3] - J[f][2]) / .75
    w0 = mid(-.065, .20); bones = {'fore': [(w0 + [0, 0, .32], w0, 1.6)], 'palm': [(w0, J[f][0], 1.2) for f in 'imrp'] + [(w0, J['t'][0], 1.2)]}
    for f in J:
        for k in range(3): bones[f + str(k + 1)] = [(J[f][k], J[f][k + 1], .9 if f != 't' else 1.1)]
    names, w = skin(hv, hf, bones, 40, 6)
    # fingers a little thicker and longer than a man's
    B = np.array([[-1., 0, 0], [0, 0, -1], [0, -1, 0]])                # hand axes -> world: thumb inward, back up, fingers forward
    G = {}; X = np.array([1., 0, 0])
    def bone(n, par, head, pitch, yaw=0, roll=0):
        """pitch: world pitch of the segment below the horizon (radians, + = down)"""
        G[n] = (head, rotm((0, 0, 1), yaw) @ rotm(X, -pitch) @ rotm((0, 1, 0), roll))
    nh = {}; Rf = B @ rotm((1, 0, 0), 0)
    M = {}
    def place(R, head_src, head_dst): m = np.eye(4); m[:3, :3] = R * HSZ; m[:3, 3] = head_dst - R @ head_src * HSZ; return m
    ap = lambda m, p: m[:3, :3] @ p + m[:3, 3]
    # forearm goes straight up from the wrist
    Rfore = rotm(X, np.radians(-86)) @ B; M['fore'] = place(Rfore, w0, WR); Rp = rotm((0, 0, 1), np.radians(-7)) @ rotm(X, np.radians(-30)) @ B; M['palm'] = place(Rp, w0, WR)
    # finger pitches: knuckles high, ends pressed into the ground
    PT = {'i': (12, 56, 50, 13), 'm': (8, 56, 52, 2), 'r': (12, 56, 52, -10), 'p': (16, 50, 46, -23), 't': (40, 44, 34, 40)}
    JW = {'wrist': [WR]}
    for f, (a, b, c, yaw) in PT.items():
        par = 'palm'; src_ = J[f][0]; head = ap(M['palm'], src_); JW[f] = [head]
        for k, ang in enumerate((a, b, c)):
            u = J[f][k + 1] - J[f][k]; L = np.linalg.norm(u); u = u / L; tg = rotm((0, 0, 1), np.radians(yaw - 7)) @ np.array([0, np.cos(np.radians(ang)), -np.sin(np.radians(ang))])
            u1 = Rp @ u; ax = np.cross(u1, tg); s = np.linalg.norm(ax); R = (rotm(ax, np.arctan2(s, u1 @ tg)) if s > 1e-6 else np.eye(3)) @ Rp; S = np.eye(3) + (.13 if f != 't' else .05) * np.outer(u, u) + .10 * (np.eye(3) - np.outer(u, u)); m = np.eye(4); m[:3, :3] = R @ S * HSZ; m[:3, 3] = head - R @ S @ J[f][k] * HSZ; M[f + str(k + 1)] = m; head = ap(m, J[f][k + 1]); JW[f].append(head)
    MM = np.stack([M[n] for n in names]); pv = np.einsum('ij,jkl,il->ik', w, MM, np.c_[hv, np.ones(len(hv))])[:, :3]; A = adj(hf, len(hv)); print('hand low z', pv[:, 2].min(), 'tips', {f: v[-1].round(3).tolist() for f, v in JW.items()})
    # bony: sunken between the metacarpals, big joints
    N = vnormals(pv, hf); h = np.zeros(len(pv)); nb = sstep(.2, .7, N[:, 2])
    for f in 'imrp': h += .0035 * nb * np.exp(-(seg(pv, WR + [0, .02, .015], JW[f][0])[0] / .020) ** 2) + .0045 * np.exp(-(np.linalg.norm(pv - JW[f][0] - [0, 0, .012], axis=1) / .012) ** 2) + .0025 * np.exp(-(np.linalg.norm(pv - JW[f][1], axis=1) / .013) ** 2)
    for a, b in ('im', 'mr', 'rp'): h -= .0045 * nb * np.exp(-(seg(pv, WR + [0, .03, .01], (JW[a][0] + JW[b][0]) / 2)[0] / .008) ** 2)
    pv = pv + N * smooth(A, h, 6)[:, None]; NH = vnormals(pv, hf); top = .262
    # the scanned hand keeps its own surface (fingers, creases, nails); only the wrist is drawn out to meet the leg of the cat
    leg = (V[:, 0] > .04) & (V[:, 1] > .38) & (V[:, 1] < .82) & (V[:, 2] < .42); fk = leg[F].all(1); lv, lf = compact(V, F[fk]); bl = BVH(lv, lf)
    ks = pv[:, 2] < .292; pv, hf2 = compact(pv, hf[ks[hf].all(1)]); from scipy.sparse.csgraph import connected_components
    lb = connected_components(adj(hf2, len(pv)), directed=False)[1]; pv, hf2 = compact(pv, hf2[lb[hf2[:, 0]] == np.bincount(lb).argmax()]); A = adj(hf2, len(pv))
    zz = np.linspace(.14, .30, 33); ca = np.array([pv[np.abs(pv[:, 2] - z) < .012][:, :2].mean(0) for z in np.minimum(zz, .28)]); cl = np.array([(lambda q: (q.min(0) + q.max(0)) / 2)(lv[np.abs(lv[:, 2] - max(z, .20)) < .010][:, :2]) for z in zz]); at_ = lambda c: np.stack([np.interp(pv[:, 2], zz, c[:, 0]), np.interp(pv[:, 2], zz, c[:, 1])], 1)
    o2 = at_(ca); d2 = pv[:, :2] - o2; d2 /= np.linalg.norm(d2, axis=1, keepdims=True) + 1e-9; oL = np.c_[at_(cl), pv[:, 2]]; t_, _ = bl.rays(oL + np.c_[d2, 0 * d2[:, 0]] * .2, np.c_[-d2, 0 * d2[:, 0]], 0, .2); hit = t_ < .199; tgt = oL + np.c_[d2, 0 * d2[:, 0]] * (.2 - t_)[:, None]; k = sstep(.148, .250, pv[:, 2]); k = np.where(hit | (k <= 0), k, np.minimum(k, .0)); far = (pv[:, 1] > WR[1] + .075) & (pv[:, 2] < .20); k = np.where(far, 0, k); dlt = np.where(hit[:, None], tgt - pv, 0); k3 = sstep(.250, .285, pv[:, 2]); MV = pv + dlt * k[:, None]; MV[:, :2] -= d2 * (.0035 * k3)[:, None]
    MV = smooth(A, MV, 10, .5, sstep(.142, .165, MV[:, 2]) * sstep(.288, .27, MV[:, 2]) * (~far)); MF = hf2; print('paw', len(MV), len(MF), 'wrist hits', hit[pv[:, 2] > .15].mean().round(3))
    # the leg above keeps the cat's own mesh; everything under the cuff is replaced
    return MV, MF, JW, top


if __name__ == '__main__':
    V, F, lc, g = body(); V = ears(V, F); hv, hf, HJW, top = hand_paw(V, F); V, F, g, lc, ball, eyec, eyer = human_brow(V, F, g, lc); V0 = V; V = warp_body(V); hv = warp_body(hv); eyec = warp_body(eyec)
    d = np.load(W + '/lion.npz'); lt = np.load(W + '/lion_teeth_lab.npy'); tx = photo(W + '/tex/lion_0.png'); tu = np.zeros((len(d['teeth_V']), 2)); tu[d['teeth_F'].ravel()] = d['teeth_UV'].reshape(-1, 2) % 1
    np.savez(D + '/body.npz', V=V, F=F, V0=V0, g=g, lc=lc, hv=hv, hf=hf, ball=ball, eyec=eyec, eyer=eyer * HS, tv=warp_body(d['teeth_V']), tf=d['teeth_F'], tl=lt, tc=sample(tx, tu[:, 0] * 1023, tu[:, 1] * 1023), top=top, **{'J_' + k: np.array(v) for k, v in HJW.items()}); print('body', len(V), len(F), V.min(0).round(3), V.max(0).round(3), 'eyes', eyec, eyer)
