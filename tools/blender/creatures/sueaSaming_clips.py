# sueaSaming: skeleton and clips (pure pose functions, shared by the numpy preview and the Blender export). Metres, Z up, faces +Y.
import numpy as np
from math import sin, cos, pi, radians as rad
from mathutils import Vector, Quaternion, Matrix
SC = 1.30
sm = lambda t: t * t * (3 - 2 * t)
def seg(t, a, b): return sm(min(max((t - a) / (b - a), 0), 1))
def keys(t, k):
    """smooth interpolation through (time, value) keys"""
    if t <= k[0][0]: return k[0][1]
    for (a, x), (b, y) in zip(k[:-1], k[1:]):
        if t <= b: return x + (y - x) * sm((t - a) / (b - a))
    return k[-1][1]


def bones(J, eyes):
    """J: finger joints {f: 4x3} of the right hand, eyes 2x3 (lioness space)"""
    V = lambda *a: np.array(a, float); B = [('root', None, V(0, 0, 0), V(0, .2, 0)), ('pelvis', 'root', V(0, -.50, 1.02), V(0, -.30, 1.04)), ('spine1', 'pelvis', V(0, -.30, 1.04), V(0, -.05, 1.04)), ('spine2', 'spine1', V(0, -.05, 1.04), V(0, .20, 1.03)), ('chest', 'spine2', V(0, .20, 1.03), V(0, .52, 1.02)),
        ('neck1', 'chest', V(0, .56, 1.02), V(0, .77, 1.07)), ('neck2', 'neck1', V(0, .77, 1.07), V(0, .98, 1.08)), ('head', 'neck2', V(0, .98, 1.08), V(0, 1.25, 1.02)), ('jaw', 'head', V(0, 1.038, .990), V(0, 1.20, .86)), ('tongue', 'jaw', V(0, 1.07, .925), V(0, 1.17, .865)), ('faceAnchor', 'head', V(0, 1.215, 1.095), V(0, 1.27, 1.095))]
    tail = [(-.72, 1.03), (-.90, .925), (-1.05, .79), (-1.17, .60), (-1.27, .42), (-1.36, .335), (-1.445, .32)]
    for i in range(6): B.append((f'tail{i + 1}', 'pelvis' if i == 0 else f'tail{i}', V(0, *tail[i]), V(0, *tail[i + 1])))
    for s, S_ in ((1, 'R'), (-1, 'L')):
        m = V(s, 1, 1); W = V(.150, .528, .150)
        B += [('scapula' + S_, 'chest', V(.08, .47, 1.16) * m, V(.185, .675, .82) * m), ('upperarm' + S_, 'scapula' + S_, V(.185, .675, .82) * m, V(.175, .475, .665) * m), ('forearm' + S_, 'upperarm' + S_, V(.175, .475, .665) * m, W * m), ('hand' + S_, 'forearm' + S_, W * m, J['m'][0] * m)]
        for f in 'imrpt': B += [(f + '1' + S_, 'hand' + S_, J[f][0] * m, J[f][1] * m), (f + '2' + S_, f + '1' + S_, J[f][1] * m, J[f][3] * m)]
        B += [('rib' + S_, 'chest', V(.05, .16, 1.0) * m, V(.15, .10, .76) * m), ('ear' + S_, 'head', V(.105, 1.0, 1.165) * m, V(.15, 1.03, 1.28) * m), ('eye' + S_, 'head', eyes[0] * m, eyes[0] * m + V(0, .08, 0)),
              ('thigh' + S_, 'pelvis', V(.11, -.62, .92) * m, V(.155, -.44, .585) * m), ('shin' + S_, 'thigh' + S_, V(.155, -.44, .585) * m, V(.130, -.865, .385) * m), ('meta' + S_, 'shin' + S_, V(.130, -.865, .385) * m, V(.130, -.845, .07) * m), ('toe' + S_, 'meta' + S_, V(.130, -.845, .07) * m, V(.130, -.74, .02) * m)]
    up = {n: (0, 1, 0) for n in ('scapula', 'upperarm', 'forearm', 'thigh', 'shin', 'meta', 'rib')}
    return [(n, p, h * SC, t * SC, up.get(n.rstrip('LR'), (0, 0, 1))) for n, p, h, t in B]


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
def qx(a): return Quaternion(X, a)


def stand4(P, body=(0, 0, 0), pitch=0., feet=None, hand_rot=None, meta=None):
    """places the trunk, then plants four feet: feet = {FL, FR, HL, HR: (dy, dz, foot pitch)} offsets from the rest stance"""
    P.move('pelvis', body); P.rot('pelvis', X, pitch); feet = feet or {}
    for s, S_ in ((1, 'R'), (-1, 'L')):
        dx, dy, dz, a = (0, *feet.get('F' + S_, (0, 0, 0))) if len(feet.get('F' + S_, (0, 0, 0))) == 3 else feet['F' + S_]
        wr = P.head['hand' + S_]; tip = Vector((wr.x, .69 * SC, 0)); r = wr - tip; w = tip + qx(-a) @ r + Vector((dx * s, dy, dz))       # rolls over the finger ends
        P.aim2('upperarm' + S_, 'forearm' + S_, wr, w, (s * .12, -1, -.05)); P.orient('hand' + S_, qx(-a * .85))
        g = feet.get('H' + S_, (0, 0, 0)); dx, dy, dz, a = (0, *g) if len(g) == 3 else g
        an = P.tail['meta' + S_]; hk = P.head['meta' + S_]; f = an + Vector((dx * s, dy, dz)); q = qx(-a); h = f + q @ (hk - an); P.aim2('thigh' + S_, 'shin' + S_, hk, h, (s * .15, 1, .1)); P.orient('meta' + S_, q); P.orient('toe' + S_, qx(-a * .35 if dz <= .002 else -a * 1.1))
    return P


def face(P, jaw=0., eyes=(0, 0), ears=0., tongue=0.):
    """jaw: 0 closed ... 1 as sculpted (22 degrees) ... 1.6 torn open"""
    P.rot('jaw', X, rad(21.0) * (1 - jaw)); P.rot('tongue', X, rad(-6) * tongue)
    for s, S_ in ((1, 'R'), (-1, 'L')): P.rot('ear' + S_, X, ears); P.rot('ear' + S_, Y, s * abs(ears) * .4); P.rot('eye' + S_, Z, eyes[0]); P.rot('eye' + S_, X, eyes[1])


def tail(P, t, amp=.18, lift=0., speed=1, curl=.0):
    for i in range(6): P.rot(f'tail{i + 1}', Z, amp * (.5 + i * .16) * sin(2 * pi * (t * speed - i * .11))); P.rot(f'tail{i + 1}', X, -lift * (1 if i < 3 else -.55) + curl * i)


def head_level(P, amount, yaw=0., tilt=0., up=0.):
    """share a pitch over neck and head: + looks up"""
    P.rot('neck1', X, amount * .45); P.rot('neck2', X, amount * .25); P.rot('head', X, amount * .30 + up); P.rot('neck1', Z, yaw * .3); P.rot('neck2', Z, yaw * .3); P.rot('head', Z, yaw * .4); P.rot('head', Y, tilt)


def breathe(P, t, n=1, a=.030):
    k = sin(2 * pi * n * t); P.rot('ribR', Y, -a * k); P.rot('ribL', Y, a * k); return k


def gait(P, t, stride, lift, duty, ph, body_z, sway, roll, spine, tilt=0., grip=.5):
    """cyclic four-beat gait, walking on the spot: feet slide back linearly in stance"""
    F = {}
    for k, p0 in ph.items():
        u = (t + p0) % 1.0
        if u < duty: q = u / duty; dy = stride * duty * (.5 - q); dz = 0; a = (max(0, q - .72) / .28) ** 1.5 * .75
        else:
            q = (u - duty) / (1 - duty); dy = stride * duty * (-.5 + sm(q)); dz = lift * sin(pi * q) ** 1.1; a = .75 * (1 - q) ** 1.5 + (.95 if k[0] == 'F' else .55) * sin(pi * min(1, q * 1.25)) * (1 if q < .8 else 1) * (1 - q) - .18 * sin(pi * q) * q
        F[k] = (dy, dz, a)
        if k[0] == 'F':
            S_ = k[1]; s = 1 if S_ == 'R' else -1; load = sm(max(0, 1 - abs(u / duty - .5) * 2)) if u < duty else 0
            P.move('scapula' + S_, (0, dy * .10, load * .055 + (0 if u < duty else -.012))); P.rot('scapula' + S_, X, -dy * .42)                     # the blades slide up over the spine
            for f in 'imrpt': P.rot(f + '1' + S_, X, -(1 - load) * .30 * grip if u >= duty else 0.05); P.rot(f + '2' + S_, X, -(1 - load) * .45 * grip if u >= duty else 0)
    w = 2 * pi * t; bob = sin(2 * w + .6); P.rot('pelvis', Z, sway * sin(w)); P.rot('pelvis', Y, roll * sin(w + .5)); P.rot('chest', Z, -sway * 1.5 * sin(w + .4)); P.rot('chest', Y, -roll * .8 * sin(w)); P.rot('spine1', Z, -sway * .5 * sin(w)); P.rot('spine2', X, spine * bob)
    return F, body_z + .012 * bob


WALK = {'HL': 0, 'FL': .75, 'HR': .5, 'FR': .25}


def idle(P, t, s):
    k = breathe(P, t, 2); P.rot('chest', X, .012 * k); P.rot('spine1', X, -.03); stand4(P, (0, 0, -.055 + .006 * k), .0, {'FR': (.05, 0, 0), 'FL': (-.09, 0, 0), 'HR': (-.10, 0, 0), 'HL': (.10, 0, 0)}); w = 2 * pi * t; head_level(P, -.30 + .03 * k, .16 * sin(w) + .05 * sin(3 * w), .07 * sin(w + 1)); face(P, .16 + .06 * k, (.10 * sin(w), 0), .12 * sin(5 * w) * (sin(w) > .6)); tail(P, t, .20, -.02)


def walk(P, t, s):
    F, z = gait(P, t, 1.30, .11, .66, WALK, -.10, .045, .05, .015); P.rot('spine1', X, -.05); P.rot('chest', X, .03); w = 2 * pi * t; stand4(P, (.012 * sin(w), 0, z), .02, F); head_level(P, -.46 + .035 * sin(2 * w), -.06 * sin(w)); face(P, .14, (0, .1)); tail(P, t, .16, .05); breathe(P, t)


def creep(P, t, s):
    F, z = gait(P, t, .85, .075, .72, WALK, -.42, .05, .05, .01); P.rot('spine1', X, -.05); P.rot('chest', X, .06); w = 2 * pi * t; stand4(P, (.01 * sin(w), 0, z), .05, F); head_level(P, -.20 + .02 * sin(2 * w), -.04 * sin(w)); face(P, .10, (0, .06), -.25); tail(P, t, .10, .16); breathe(P, t)


TROT = {'HL': 0, 'FR': .03, 'HR': .5, 'FL': .53}
def trot(P, t, s):
    F, z = gait(P, t, 1.98, .17, .44, TROT, -.09, .035, .04, .02); P.rot('spine1', X, -.05); P.rot('chest', X, .03); w = 2 * pi * t; stand4(P, (.008 * sin(w), 0, z + .035 * sin(2 * w + 1.2)), .03, F); head_level(P, -.36 + .04 * sin(2 * w + .5), -.04 * sin(w)); face(P, .30, (0, .08), -.15); tail(P, t, .10, .0); breathe(P, t)


def run(P, t, s):
    ph = {'HL': .00, 'HR': .10, 'FR': .56, 'FL': .46}; F, z = gait(P, t, 4.0, .30, .24, ph, -.10, .02, .02, 0); w = 2 * pi * t; f = sin(w + .9)                                                  # f > 0: gathered, f < 0: stretched
    P.rot('spine1', X, -.20 * f); P.rot('spine2', X, -.22 * f); P.rot('chest', X, -.12 * f); stand4(P, (0, 0, z + .05 + .075 * sin(2 * w + .4)), .24 * f + .02, F); head_level(P, -.10 + .30 * f); face(P, .55 + .25 * f, (0, 0), -.5); tail(P, t, .06, -.10 + .10 * f)
    for S_ in 'LR':
        for g in 'imrpt': P.rot(g + '1' + S_, X, .12 * f)


def flinch(P, t, s):
    """caught in the high beams: low, head turned from the light, a tremor running through it; loops"""
    w = 2 * pi * t; j = .006 * sin(w * 11) + .004 * sin(w * 17 + 1); k = breathe(P, t, 3, .05); P.rot('spine1', X, -.08); P.rot('spine2', Z, .06); P.rot('chest', X, .04); stand4(P, (0, -.10, -.40 + j), .10, {'FR': (.02, .0, 0.), 'FL': (-.14, 0, 0), 'HR': (.12, 0, 0), 'HL': (.0, 0, 0)}); head_level(P, -.42 + j * 2, .95 + .03 * sin(2 * w), .22, -.10); face(P, .45 + .10 * k, (-.55, .1), -.7); tail(P, t, .22, .10, 2)


def rear_pose(P, k, w=0., arms=0.):
    """k 0: on all fours ... 1: upright, hunched over bent knees (a straighter hip would drag the belly skin between the thighs)"""
    th = rad(60) * k; P.rot('spine1', X, rad(4) * k); P.rot('spine2', X, rad(-3) * k); P.rot('chest', X, rad(-8) * k)
    hip = P.head['pelvis']; body = Vector((0, -.10, -.05)).lerp(Vector((0, -.16, -.10)), k); P.move('pelvis', body); P.rot('pelvis', X, th)
    for s, S_ in ((1, 'R'), (-1, 'L')):
        an = P.tail['meta' + S_]; hk = P.head['meta' + S_]; a = rad(24) * k; f = an + Vector((s * .06 * k, (.36 if S_ == 'R' else .12) * k, 0)); q = qx(-a); P.aim2('thigh' + S_, 'shin' + S_, hk, f + q @ (hk - an), (s * (.3 + .25 * k), 1, .1)); P.orient('meta' + S_, q); P.orient('toe' + S_, qx(0))
    return th


def arms_free(P, s, S_, sh, el, wr, spread=0., claw=0.):
    """front limbs used as arms: angles relative to the trunk"""
    P.rot('upperarm' + S_, X, sh); P.rot('upperarm' + S_, Y, -s * spread); P.rot('forearm' + S_, X, el); P.rot('hand' + S_, X, wr)
    for i, f in enumerate('imrpt'): P.rot(f + '1' + S_, X, claw * (.9 if f != 't' else .3)); P.rot(f + '2' + S_, X, -claw * .55); P.rot(f + '1' + S_, Z, -s * claw * (i - 1.5) * .10 if f != 't' else s * claw * .3)


def rear(P, t, s):
    k = keys(t, [(0, 0), (.10, -.03), (.62, 1.05), (.80, .985), (1, 1)])
    if k <= .02:
        stand4(P, (0, -.08 * seg(t, 0, .1), -.09 * seg(t, 0, .1)), 0)
    else:
        rear_pose(P, k)
        for sd, S_ in ((1, 'R'), (-1, 'L')): u = seg(t, .06 if S_ == 'R' else .10, .7); arms_free(P, sd, S_, rad(-6 - 26 * u + (6 if S_ == 'R' else 0)), rad(34 * u + 26 * sin(pi * u)), rad(-62 * u), .10 * u, .35 * u)
    head_level(P, -.30 * (1 - k) - rad(48) * k, .0, .06 * k); face(P, keys(t, [(0, .15), (.4, .7), (.8, .35), (1, .22)]), (0, 0), -.3 * k); tail(P, t, .15, -.05)


def stand(P, t, s):
    """upright, arms hanging, almost a man; loops from the end of `rear`"""
    w = 2 * pi * t; kb = breathe(P, t, 2, .05); rear_pose(P, 1 + .012 * sin(w))
    for sd, S_ in ((1, 'R'), (-1, 'L')): arms_free(P, sd, S_, rad(-32 + (6 if S_ == 'R' else 0) + 2.5 * sin(w + sd)), rad(34 + 3 * sin(w)), rad(-62), .10, .35 + .12 * sin(2 * w + sd))
    head_level(P, -rad(48), .10 * sin(w), .06 + .16 * sin(w) ** 3); face(P, .22 + .08 * kb, (.08 * sin(w), 0), -.3); tail(P, t, .15, -.05)


def roar(P, t, s):
    k = keys(t, [(0, 0), (.18, -.35), (.36, 1), (.72, 1), (1, 0)]); sh = k * (.018 * sin(60 * t) + .012 * sin(97 * t)) if k > .6 else 0; P.rot('chest', X, .05 * k); stand4(P, (0, -.04 * k, -.055 - .06 * abs(k)), .02 * k, {'FR': (.05, 0, 0), 'FL': (-.09, 0, 0), 'HR': (-.10, 0, 0), 'HL': (.10, 0, 0)}); head_level(P, -.30 + .42 * k + sh, sh * 2, .10 * k, .12 * k); face(P, .16 + 1.42 * max(k, 0), (0, -.1 * k), -.7 * max(k, 0), 1.5 * max(k, 0)); tail(P, t, .2, -.12 * k); breathe(P, t, 1, .08 * k)


SYL = [(.04, .55), (.13, .15), (.20, .70), (.27, .20), (.38, .95), (.50, .45), (.58, .12), (.66, .80), (.80, .35), (.90, .06)]
def call(P, t, s):
    """the borrowed voice: stock still, only the jaw talks, much too slowly for a cat"""
    e = seg(t, 0, .12) * (1 - seg(t, .88, 1)); j = keys(t, [(0, .10)] + SYL + [(1, .10)]); stand4(P, (0, 0, -.055), .0, {'FR': (.05, 0, 0), 'FL': (-.09, 0, 0), 'HR': (-.10, 0, 0), 'HL': (.10, 0, 0)}); head_level(P, -.30 + .16 * e, .0, .30 * e, .05 * j * e); face(P, .10 + (j - .10) * .95, (0, 0), .15 * e, j); tail(P, t, .02); breathe(P, t, 1)


def pounce(P, t, s):
    """in place; gameplay moves the root. gather, launch, arms out, claws open"""
    g = keys(t, [(0, 0), (.24, 1), (.42, 0), (1, 0)]); u = seg(t, .24, .62); P.rot('spine1', X, .12 * u - .10 * g); P.rot('spine2', X, .10 * u - .10 * g)
    if u <= .001: stand4(P, (0, -.12 * g, -.36 * g), .06 * g, {'HR': (.10 * g, 0, 0), 'HL': (.06 * g, 0, 0)})
    else:
        P.move('pelvis', (0, .10 * u, -.36 * g + .38 * u)); P.rot('pelvis', X, rad(20) * u + .06 * g)
        for sd, S_ in ((1, 'R'), (-1, 'L')):
            arms_free(P, sd, S_, rad(74) * u, rad(6 * u - 40 * g), rad(-46 * u), .30 * u, .9 * u); P.rot('thigh' + S_, X, -rad(58) * u + rad(18) * g); P.rot('shin' + S_, X, rad(34) * u - rad(30) * g); P.rot('meta' + S_, X, -rad(40) * u + rad(16) * g); P.rot('toe' + S_, X, -rad(40) * u)
    head_level(P, -.25 * (1 - u) + .06 * u, 0, 0, .10 * u); face(P, .15 + 1.35 * u, (0, 0), -.8 * u, 1.3 * u); tail(P, t, .05, -.15 * u)


def grab(P, t, s):
    """phase = how far the grab has gone: both hands come up around the lens, the mouth opens over it"""
    k = seg(t, 0, .7); m = seg(t, .25, 1.); w = sin(t * 40) * .01 * k; rear_pose(P, .62 * k)
    for sd, S_ in ((1, 'R'), (-1, 'L')): arms_free(P, sd, S_, rad(52) * k + w, rad(26) * k, rad(-58) * k, .22 * k, 1.0 * k)
    head_level(P, -.30 * (1 - k) - rad(29) * k + w, 0, .10 * k, .10 * m); face(P, .15 + 1.45 * m, (0, 0), -.8 * k, 1.4 * m); tail(P, t, .05)


# name: (seconds, loop, function, metres per cycle)
CLIPS = {'idle': (5.0, True, idle, 0), 'walk': (1.45, True, walk, 1.30), 'creep': (2.1, True, creep, .85), 'trot': (.60, True, trot, 1.98), 'run': (.46, True, run, 4.0), 'flinch': (2.4, True, flinch, 0), 'rear': (1.7, False, rear, 0), 'stand': (4.0, True, stand, 0), 'roar': (2.3, False, roar, 0), 'call': (2.6, False, call, 0), 'pounce': (.62, False, pounce, 0), 'grab': (1.0, False, grab, 0)}
PREVIEW = {'body': ['A_base.png', 'B_base.png', 'A_base.png']}
def load_bones(d):
    b = np.load(d + '/body.npz'); return bones({f: b['J_' + f] for f in 'imrpt'}, b['eyec'])

# part -> material slots: (name read by MonsterGLB, texture prefix, options)
MATS = {'body': [('hide_head', 'A'), ('hide_body', 'B'), ('teeth', 'A')], 'fur': [('fur', 'fur', {'alpha': True, 'double': True})], 'eye': [('eye', 'eye', {'emis': .10})]}
CARDS, LOD_CARD, LOD_PART = ('fur',), 1.7, {'eye': .12}
