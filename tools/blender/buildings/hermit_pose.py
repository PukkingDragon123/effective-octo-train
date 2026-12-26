# The altar figure, step 2 (python3 + numpy/scipy): seats the MakeHuman old man, rests one hand on his knee,
# closes the other round a staff, then drops real cloth on him with the XPBD solver of tools/blender/creatures.
#   python3 hermit_pose.py <gen.npz> <out.npz> [preview.jpg]
# Units: metres, Y up, front +Z, origin = centre of the seat surface; the floor is at y = -SEAT.
import sys, os, ctypes, subprocess, tempfile
import numpy as np
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__))
SEAT, PI = .5, np.pi
gen, out = sys.argv[1:3]
d = np.load(gen, allow_pickle=True)
bones = [str(b) for b in d['bones']]
co, F, W, par, bh, bt = d['co'].astype(float), d['F'], d['W'].astype(float), d['bparent'], d['bhead'].astype(float), d['btail'].astype(float)
B = bones.index
unit = lambda a: np.asarray(a, float) / np.linalg.norm(a)


def axis(a, t):
    a = unit(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def swing(a, b):
    """shortest rotation taking direction a to b"""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-9 else axis(c, np.arctan2(s, a @ b))


# expression: eyes almost shut, a trace of a smile
for k, w in (('eyeBlinkLeft', .62), ('eyeBlinkRight', .62), ('mouthSmileLeft', .25), ('mouthSmileRight', .25), ('browInnerUp', .2)):
    if 'fu_' + k in d.files:
        co = co + d['fu_' + k] * w
M = np.tile(np.eye(4), (len(bones), 1, 1))   # world matrices (rest -> posed)
kids = [[j for j in range(len(bones)) if par[j] == i] for i in range(len(bones))]


def below(i):
    o = [i]
    for j in o:
        o += kids[j]
    return o


def pos(n, tail=False):
    i = B(n)
    p = bt[i] if tail else bh[i]
    return M[i][:3, :3] @ p + M[i][:3, 3]


def turn(n, R, share=None):
    """rotate bone n and everything below it by world rotation R about its head"""
    p = pos(n)
    T = np.eye(4)
    T[:3, :3], T[:3, 3] = R, p - R @ p
    for j in below(B(n)):
        M[j] = T @ M[j]


def aim(n, end, target):
    turn(n, swing(pos(end) - pos(n), np.asarray(target, float) - pos(n)))


def reach(a, m, e, target, pole):
    """two-bone reach: a root, m middle joint, e end joint"""
    A_, L1, L2 = pos(a), np.linalg.norm(pos(m) - pos(a)), np.linalg.norm(pos(e) - pos(m))
    t = np.asarray(target, float) - A_
    D = min(np.linalg.norm(t), (L1 + L2) * .995)
    u = unit(t)
    h = (L1 ** 2 - L2 ** 2 + D * D) / (2 * D)
    q = np.asarray(pole, float) - A_
    q = unit(q - u * (q @ u))
    aim(a, m, A_ + u * h + q * np.sqrt(max(L1 ** 2 - h * h, 0)))
    aim(m, e, target)


# ---- sit ---------------------------------------------------------------------------------
sitz = bh[B('upperleg01.L')][1] - .095          # sitting bones under the hip joints
for j in range(len(bones)):
    M[j][:3, 3] = [0, -sitz, .045 - bh[B('upperleg01.L')][2]]
turn('spine05', axis([1, 0, 0], .05))           # a little old-man slump
turn('spine03', axis([1, 0, 0], .06))
turn('spine01', axis([1, 0, 0], .05))
turn('neck01', axis([1, 0, 0], -.02))
turn('head', axis([1, 0, 0], .02))
ank = -SEAT + (bh[B('foot.L')][1] - co[np.unique(F)][:, 1].min()) + .004
for s, S in ((1, 'L'), (-1, 'R')):
    hip = pos('upperleg01.' + S)
    reach('upperleg01.' + S, 'lowerleg01.' + S, 'foot.' + S, [s * .150, ank, .455 if s > 0 else .490], [s * .30, .35, 1.6])
    f = pos('foot.' + S, True) - pos('foot.' + S)
    turn('foot.' + S, swing(f, [s * .16 * np.linalg.norm(f), f[1] * 0 + (bt[B('foot.' + S)] - bh[B('foot.' + S)])[1], .075]))
kneeL = pos('lowerleg01.L')
kneeR = pos('lowerleg01.R')
print('hip', pos('upperleg01.L').round(3), 'knee', kneeL.round(3), 'ankle', pos('foot.L').round(3), 'shoulder', pos('upperarm01.L').round(3), 'head', pos('head').round(3))


def hand(S, wrist, pole, along, back, curls, thumb):
    """arm to the wrist position, then the hand: 'along' = knuckle direction, 'back' = back of the hand"""
    s = 1 if S == 'L' else -1
    reach('upperarm01.' + S, 'lowerarm01.' + S, 'wrist.' + S, wrist, pole)
    k = pos('finger3-1.' + S) - pos('wrist.' + S)
    x = pos('finger2-1.' + S) - pos('finger5-1.' + S)
    n = -np.cross(k, x) * s
    fr = lambda a, b: np.stack([unit(a), unit(np.cross(unit(b), unit(a))), unit(np.cross(unit(a), np.cross(unit(b), unit(a))))], 1)
    R = fr(along, back) @ fr(k, n).T
    a = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    twist = unit(pos('wrist.' + S) - pos('lowerarm01.' + S))
    half = axis(twist, (unit(ax) @ twist) * a * .5) if a > 1e-4 else np.eye(3)
    turn('lowerarm02.' + S, half)            # half the twist in the forearm, the rest at the wrist
    turn('wrist.' + S, R @ half.T)
    y = unit(back)
    side = unit(np.cross(unit(along), y))    # the axis fingers close about
    for fi, c in zip((2, 3, 4, 5), curls):
        for j in (1, 2, 3):
            sg = -1
            turn(f'finger{fi}-{j}.{S}', axis(side, sg * c[j - 1]))
    for j in (1, 2, 3):
        turn(f'finger1-{j}.{S}', axis(thumb[j - 1][:3], thumb[j - 1][3]))


# left hand spread on the knee; the right one closed on the staff, beside the right knee
hand('L', kneeL + [.012, .117, -.125], [.60, .12, -.10], [-.06, -.34, 1], [.10, 1, .34],
     [(.12, .22, .15), (.16, .26, .16), (.18, .28, .18), (.20, .30, .2)], [(0, 1, 0, .10), (0, 1, 0, .0), (0, 0, 1, 0)])
GRIP = np.array([-.292, .33, .500])
hand('R', GRIP + [-.030, .008, -.088], [-.62, .02, -.10], [.10, .02, 1], [-1, .10, .10],
     [(.95, 1.25, .75), (.98, 1.28, .78), (1.0, 1.3, .8), (1.02, 1.32, .82)], [(0, 1, 0, -.30), (0, 1, 0, -.45), (0, 1, 0, -.45)])
q = np.mean([[pos(f'finger{f}-1.R'), pos(f'finger{f}-2.R'), pos(f'finger{f}-3.R'), pos(f'finger{f}-3.R', True)] for f in (2, 3, 4, 5)], (0, 1))
print('grip', q.round(3))
STAFF = np.array([[q[0] - .012, -SEAT, q[2] + .045], [q[0], q[1] - .12, q[2] + .008], [q[0], q[1], q[2]], [q[0] - .004, .62, q[2] - .018], [q[0] + .012, 1.02, q[2] - .030], [q[0] - .006, 1.16, q[2] - .040]])

Wn = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
P4 = np.einsum('ij,jkl->ikl', Wn, M)
V = np.einsum('ikl,il->ik', P4[:, :3, :3], co) + P4[:, :3, 3]
used = np.unique(F)
re = np.full(len(V), -1)
re[used] = np.arange(len(used))
V, F = V[used], re[F]
T3 = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, T[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


N = normals(V, T3)
R_ = dict(V=V.astype(np.float32), F=T3, N=N.astype(np.float32), staff=STAFF)
for g in ('ears', 'scalp', 'lips', 'fingernails'):
    if 'g_' + g in d.files:
        R_['g_' + g] = d['g_' + g][used]
hm = Wn[used][:, below(B('head'))].sum(1)
R_['w_head'] = hm.astype(np.float32)
R_['w_arm'] = Wn[used][:, [b for S in 'LR' for b in below(B('upperarm01.' + S))]].sum(1).astype(np.float32)
R_['w_leg'] = Wn[used][:, [b for S in 'LR' for b in below(B('upperleg01.' + S))]].sum(1).astype(np.float32)
R_['headpos'] = pos('head')
for e in ('eyeL', 'eyeR'):
    if e in d.files:
        R_[e] = np.r_[M[B('head')][:3, :3] @ d[e][:3] + M[B('head')][:3, 3], d[e][3]]
np.savez_compressed(out, **R_)
if len(sys.argv) > 3:
    import ras
    tb = lambda p, r, n=10: None
    Vs, Fs = [V], [T3]
    t = np.linspace(0, 2 * PI, 11)[:-1]
    S0 = np.concatenate([np.stack([p[0] + .014 * np.cos(t), np.full(10, p[1]), p[2] + .014 * np.sin(t)], 1) for p in STAFF])
    i = np.arange(len(STAFF) - 1)[:, None] * 10 + np.arange(10)
    j = np.arange(len(STAFF) - 1)[:, None] * 10 + (np.arange(10) + 1) % 10
    Vs.append(S0)
    Fs.append(np.concatenate([np.stack([i, j, j + 10], -1).reshape(-1, 3), np.stack([i, j + 10, i + 10], -1).reshape(-1, 3)]) + len(V))
    VV, FF = np.concatenate(Vs), np.concatenate(Fs)
    ims = [ras.render(VV, FF, np.full((len(VV), 3), .55), e, a, '/dev/null.jpg' if 0 else sys.argv[3], fov=f, W=620, H=820) for e, a, f in (((0, .75, 2.6), (0, .2, 0), 34), ((1.5, .7, 1.7), (0, .2, .1), 36), ((-.9, .75, 1.6), (-.05, .15, .4), 22))]
    from PIL import Image
    I = Image.new('RGB', (620 * 3, 820))
    [I.paste(m, (620 * i, 0)) for i, m in enumerate(ims)]
    I.save(sys.argv[3], quality=88)
