# Posing maths for the human-form monsters (numpy only): rotations are deltas in armature axes on top of the parent's pose,
# two-bone IK for arms and legs, and a clip writer that keys a pose function. Blender frame: +y forward, +x its right, z up.
import numpy as np


def rot(axis, ang):
    a = np.asarray(axis, float)
    a = a / (np.linalg.norm(a) + 1e-12)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


D2R = np.pi / 180
RX = lambda d: rot((1, 0, 0), d * D2R)      # + leans back / looks up
RY = lambda d: rot((0, 1, 0), d * D2R)      # + rolls to its right
RZ = lambda d: rot((0, 0, 1), d * D2R)      # + turns to its left
unit = lambda v: np.asarray(v, float) / (np.linalg.norm(v) + 1e-12)


def frame(d, n):
    """columns: d, n made perpendicular, d x n"""
    d = unit(d)
    n = unit(np.asarray(n, float) - np.dot(n, d) * d)
    return np.stack([d, n, np.cross(d, n)], 1)


def slerpm(a, b, t):
    """interpolate rotation matrices"""
    R = a.T @ b
    ang = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if ang < 1e-6:
        return a
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    if np.linalg.norm(ax) < 1e-6:
        return a if t < .5 else b
    return a @ rot(ax, ang * t)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def ease(t, a, b):
    return smooth((t - a) / (b - a))


def keyed(t, keys):
    """smooth interpolation through [(time, value), ...]"""
    if t <= keys[0][0]:
        return np.asarray(keys[0][1], float) * 1.0
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            k = smooth((t - t0) / (t1 - t0))
            return np.asarray(v0, float) * (1 - k) + np.asarray(v1, float) * k
    return np.asarray(keys[-1][1], float) * 1.0


def loopn(t, T, seed=0, oct=3):
    """smooth noise that loops after T seconds, about -1..1"""
    r = np.random.RandomState(seed)
    s = 0
    for k in range(1, oct + 1):
        s += r.uniform(.6, 1) / k * np.sin(2 * np.pi * (k * t / T + r.rand()))
    return s / 1.4


class Rig:
    def __init__(s, names, parents, heads, tails):
        s.names, s.i = list(names), {n: i for i, n in enumerate(names)}
        s.par, s.h, s.t = list(parents), np.array(heads, float), np.array(tails, float)
        s.reset()

    def reset(s):
        s.D = [np.eye(3) for _ in s.names]
        s.T = [np.zeros(3) for _ in s.names]   # translation deltas (armature axes)
        s.S = [1.0 for _ in s.names]
        s.solve()

    def solve(s):
        n = len(s.names)
        s.G, s.p = [None] * n, np.zeros((n, 3))
        for i in range(n):
            p = s.par[i]
            if p < 0:
                s.G[i], s.p[i] = s.D[i], s.h[i] + s.T[i]
            else:
                s.G[i] = s.G[p] @ s.D[i]
                s.p[i] = s.p[p] + s.G[p] @ (s.h[i] - s.h[p] + s.T[i])

    def rot(s, name, *Rs):
        """apply rotations given in armature axes, first one first"""
        i = s.i[name]
        for R in Rs:
            s.D[i] = R @ s.D[i]

    def move(s, name, d):
        s.T[s.i[name]] = s.T[s.i[name]] + np.asarray(d, float)

    def pos(s, name):
        return s.p[s.i[name]].copy()

    def world(s, name, off):
        i = s.i[name]
        return s.p[i] + s.G[i] @ np.asarray(off, float)

    def set_world(s, name, G):
        """make the bone's world delta rotation = G (after solve of the parents)"""
        i = s.i[name]
        p = s.par[i]
        s.D[i] = (s.G[p].T if p >= 0 else np.eye(3)) @ G

    def ik(s, a, b, c, target, pole, end=None, twist=None):
        """bend a->b->c so that c reaches target, the middle joint pointing toward `pole` (a direction).
        end = (rest dir, rest normal, dir, normal): orientation of c; half its twist is taken by `twist`"""
        s.solve()
        ia, ib, ic = s.i[a], s.i[b], s.i[c]
        A = s.p[ia]
        l1, l2 = np.linalg.norm(s.h[ib] - s.h[ia]), np.linalg.norm(s.h[ic] - s.h[ib])
        d = np.asarray(target, float) - A
        L = np.clip(np.linalg.norm(d), abs(l1 - l2) * 1.02 + 1e-4, (l1 + l2) * 0.999)
        u = unit(d)
        pole = unit(np.asarray(pole, float) - np.dot(pole, u) * u)
        ca = np.clip((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1)
        B = A + u * l1 * ca + pole * l1 * np.sqrt(1 - ca * ca)
        C = A + u * L
        r1, r2 = s.h[ib] - s.h[ia], s.h[ic] - s.h[ib]
        nr = np.cross(r1, r2)
        nw = np.cross(B - A, C - B)
        if np.linalg.norm(nw) < 1e-6:
            nw = np.cross(B - A, pole)
        s.set_world(a, frame(B - A, nw) @ frame(r1, nr).T)
        s.solve()
        s.set_world(b, frame(C - B, nw) @ frame(r2, nr).T)
        s.solve()
        if end is not None:
            G = frame(end[2], end[3]) @ frame(end[0], end[1]).T
            if twist:
                # spread the roll about the forearm over the twist bone
                it = s.i[twist]
                loc = s.G[s.par[ic]].T @ G
                ax = unit(r2)
                q = twist_angle(loc, ax)
                s.D[it] = rot(ax, q * .6) @ s.D[it]
                s.solve()
            s.set_world(c, G)
            s.solve()


def twist_angle(R, ax):
    """signed rotation of R about ax (swing-twist)"""
    w = np.sqrt(max(0, 1 + np.trace(R))) / 2
    if w < 1e-6:
        return 0.0
    v = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (4 * w)
    return 2 * np.arctan2(np.dot(v, ax), w)


class Body(Rig):
    """named helpers for the MakeHuman skeleton"""

    def __init__(s, *a):
        super().__init__(*a)
        s.rest_hand, s.rest_foot = {}, {}
        for q, sg in (('R', 1), ('L', -1)):
            if 'wrist_' + q in s.i:
                w = s.h[s.i['wrist_' + q]]
                f = s.h[s.i['finger3-1_' + q]] - w
                side = s.h[s.i['finger2-1_' + q]] - s.h[s.i['finger5-1_' + q]]
                s.rest_hand[q] = (unit(f), unit(np.cross(f, side) * sg))     # finger direction, back of the hand (index finger on the thumb's side)
            if 'foot_' + q in s.i:
                a = s.h[s.i['foot_' + q]]
                b = s.t[s.i['foot_' + q]]
                f = np.array([b[0] - a[0], b[1] - a[1], 0])
                s.rest_foot[q] = (unit(f), np.array([0, 0, 1.0]))

    def spine(s, bend=0, side=0, turn=0, parts=('spine05', 'spine04', 'spine03', 'spine02', 'spine01')):
        """bend > 0 forward, side > 0 to its right, turn > 0 to its left; spread over the back"""
        n = len(parts)
        for p in parts:
            s.rot(p, RY(side / n), RX(-bend / n), RZ(turn / n))

    def neck(s, bend=0, side=0, turn=0, head=.4):
        for p, k in (('neck01', (1 - head) * .35), ('neck02', (1 - head) * .35), ('neck03', (1 - head) * .3), ('head', head)):
            s.rot(p, RY(side * k), RX(-bend * k), RZ(turn * k))

    def head_world(s, yaw=0, pitch=0, roll=0, k=1.0, share=.45):
        """aim the head in world space (degrees, 0 = forward level), the neck takes `share` of the way"""
        G = RZ(yaw) @ RX(pitch) @ RY(roll)
        s.solve()
        for b, f in (('neck01', share * .45), ('neck02', share * .5), ('neck03', share * .6), ('head', 1.0)):
            cur = s.G[s.i[b]]
            s.set_world(b, slerpm(cur, G, f * k))
            s.solve()

    def arm(s, q, target, pole, fingers=None, back=None):
        e = None
        if fingers is not None:
            f, n = s.rest_hand[q]
            e = (f, n, fingers, back)
        s.ik(f'upperarm01_{q}', f'lowerarm01_{q}', f'wrist_{q}', target, pole, e, f'lowerarm02_{q}')

    def leg(s, q, target, pole, toe=(0, 1, 0), up=(0, 0, 1)):
        f, n = s.rest_foot[q]
        s.ik(f'upperleg01_{q}', f'lowerleg01_{q}', f'foot_{q}', target, pole, (f, n, toe, up))

    def curl(s, q, k, spread=0.0, thumb=None, joints=(1, 1, .8)):
        """fingers: k degrees per joint (number or four numbers: index..little), + closes; spread fans them"""
        ks = [k] * 4 if np.isscalar(k) else list(k)
        f, nb = s.rest_hand[q]
        side = unit(np.cross(f, nb))            # axis across the hand
        for i, kk in zip(range(2, 6), ks):
            d = unit(s.h[s.i[f'finger{i}-2_{q}']] - s.h[s.i[f'finger{i}-1_{q}']])
            ax = unit(np.cross(nb, d))
            for j, w in zip((1, 2, 3), joints):
                r = rot(ax, kk * w * D2R)
                if j == 1 and spread:
                    r = rot(nb, spread * (3.5 - i) * D2R * (1 if q == 'R' else -1)) @ r
                s.rot(f'finger{i}-{j}_{q}', r)
        if thumb is not None:
            d = unit(s.h[s.i[f'finger1-3_{q}']] - s.h[s.i[f'finger1-1_{q}']])
            palm = unit(s.h[s.i[f'finger4-1_{q}']] - s.h[s.i[f'finger1-1_{q}']])
            ax = unit(np.cross(d, palm))
            for j, w in zip((1, 2, 3), (.6, 1, 1)):
                s.rot(f'finger1-{j}_{q}', rot(ax, thumb * w * D2R))
