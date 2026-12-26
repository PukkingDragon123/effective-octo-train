# khwaiThanu: skeleton and clips. A frame of bamboo that moves like the animal it was made for: stiff, heavy, creaking.
import numpy as np
from math import sin, cos, pi, radians as rad
from mathutils import Vector, Quaternion
from sueaSaming_clips import sm, seg, keys, X, Y, Z, qx
FJ = dict(sh=(.25, .60, 1.10), el=(.255, .45, .82), kn=(.225, .565, .455), fe=(.215, .55, .135), ho=(.215, .60, 0)); HJ = dict(hip=(.22, -.72, 1.14), st=(.275, -.47, .80), hk=(.235, -.90, .50), fe=(.225, -.835, .145), ho=(.225, -.785, 0))
def load_bones(d=None):
    c, s_ = cos(rad(-44)), sin(rad(-44)); R = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]]); hd = lambda *p: tuple((np.array(p, float) - (0, -.10, .02)) * 1.60 @ R.T + (0, 1.36, 1.27))
    B = [('root', None, (0, 0, 0), (0, .2, 0)), ('pelvis', 'root', (0, -.72, 1.12), (0, -.45, 1.12)), ('spine1', 'pelvis', (0, -.45, 1.12), (0, -.10, 1.12)), ('spine2', 'spine1', (0, -.10, 1.12), (0, .25, 1.13)), ('chest', 'spine2', (0, .25, 1.13), (0, .70, 1.20)), ('neck1', 'chest', (0, .72, 1.21), (0, 1.00, 1.25)), ('neck2', 'neck1', (0, 1.00, 1.25), (0, 1.26, 1.29)), ('head', 'neck2', (0, 1.26, 1.29), hd(0, .20, .02)), ('jaw', 'head', hd(0, -.02, -.045), hd(0, .22, -.09)), ('faceAnchor', 'head', hd(0, .06, .05), hd(0, .10, .05))]
    T = [(0, -1.02, 1.24), (0, -1.14, 1.14), (0, -1.19, .96), (0, -1.205, .78), (0, -1.21, .45)]; B += [(f'tail{i + 1}', 'pelvis' if i == 0 else f'tail{i}', T[i], T[i + 1]) for i in range(4)]
    for s, S_ in ((1, 'R'), (-1, 'L')):
        m = lambda p: (p[0] * s, p[1], p[2]); F = {k: m(v) for k, v in FJ.items()}; H = {k: m(v) for k, v in HJ.items()}
        B += [('scapula' + S_, 'chest', (.12 * s, .56, 1.42), F['sh']), ('upperarm' + S_, 'scapula' + S_, F['sh'], F['el']), ('forearm' + S_, 'upperarm' + S_, F['el'], F['kn']), ('cannon' + S_, 'forearm' + S_, F['kn'], F['fe']), ('hoof' + S_, 'cannon' + S_, F['fe'], F['ho']), ('thigh' + S_, 'pelvis', H['hip'], H['st']), ('shin' + S_, 'thigh' + S_, H['st'], H['hk']), ('meta' + S_, 'shin' + S_, H['hk'], H['fe']), ('hoofh' + S_, 'meta' + S_, H['fe'], H['ho']), ('rib' + S_, 'spine2', (.06 * s, .08, 1.36), (.36 * s, .08, 1.02))]
    return [(n, p, h, t, (0, 1, 0) if n[:-1] in ('scapula', 'upperarm', 'forearm', 'cannon', 'hoof', 'thigh', 'shin', 'meta', 'hoofh', 'rib') else (0, 0, 1)) for n, p, h, t in B]
MATS = {'body': [('core', 'C')], 'trim': [('bamboo', 'T')], 'cloth': [('cloth', 'cloth', {'alpha': True, 'double': True})]}; CARDS, LOD_CARD, LOD_PART = (), 1, {'cloth': .3}; PREVIEW = {'body': ['C_base.png'], 'trim': ['T_base.png'], 'cloth': ['cloth_base.png']}


def legs(P, body=(0, 0, 0), pitch=0., roll=0., feet=None):
    """trunk, then four hooves: feet = {FL..: (dy, dz, fold of the lower leg, hoof pitch)}"""
    P.move('pelvis', body); P.rot('pelvis', X, pitch); P.rot('pelvis', Y, roll); feet = feet or {}
    for s, S_ in ((1, 'R'), (-1, 'L')):
        dy, dz, fold, a = feet.get('F' + S_, (0, 0, 0, 0)); fe = P.head['hoof' + S_]; kn = P.head['cannon' + S_]; q = qx(-a); ho = P.tail['hoof' + S_]; w = ho + Vector((0, dy, dz)) + q @ (fe - ho); qc = qx(-fold); k = w + qc @ (kn - fe); P.aim2('upperarm' + S_, 'forearm' + S_, kn, k, (s * .10, -1, -.05)); P.orient('cannon' + S_, qc); P.orient('hoof' + S_, q)
        dy, dz, fold, a = feet.get('H' + S_, (0, 0, 0, 0)); fe = P.head['hoofh' + S_]; hk = P.head['meta' + S_]; q = qx(-a); ho = P.tail['hoofh' + S_]; w = ho + Vector((0, dy, dz)) + q @ (fe - ho); qc = qx(-fold); k = w + qc @ (hk - fe); P.aim2('thigh' + S_, 'shin' + S_, hk, k, (s * .15, 1, .1)); P.orient('meta' + S_, qc); P.orient('hoofh' + S_, q)
def head_(P, x=0., yaw=0., tilt=0., jaw=0.):
    P.rot('neck1', X, x * .45); P.rot('neck2', X, x * .30); P.rot('head', X, x * .25); P.rot('neck1', Z, yaw * .3); P.rot('neck2', Z, yaw * .3); P.rot('head', Z, yaw * .4); P.rot('neck2', Y, tilt * .4); P.rot('head', Y, tilt * .6); P.rot('jaw', X, -jaw)
def tail_(P, t, amp=.2, lift=0., sp=1):
    for i in range(4): P.rot(f'tail{i + 1}', Z, amp * .3 * sin(2 * pi * (t * sp - i * .13))); P.rot(f'tail{i + 1}', Y, amp * sin(2 * pi * (t * sp - i * .13))); P.rot(f'tail{i + 1}', X, -lift)
def breathe(P, t, n=1, a=.05): k = sin(2 * pi * n * t); P.rot('ribR', Y, -a * k); P.rot('ribL', Y, a * k); return k
def creak(t, f, a): return a * (sin(2 * pi * f * t) + .5 * sin(2 * pi * (2 * f + 1) * t + 1.3))
def gait_(P, t, stride, lift, duty, ph, fold=1.25):
    F = {}
    for k, p0 in ph.items():
        u = (t + p0) % 1.0
        if u < duty: q = u / duty; F[k] = (stride * duty * (.5 - q), 0, max(0, q - .75) * 1.6 + (q - .5) * .28, max(0, q - .8) * 2.0)
        else: q = (u - duty) / (1 - duty); b = sin(pi * q); F[k] = (stride * duty * (-.5 + sm(q)), lift * b, fold * b ** 1.1 * (1 if k[0] == 'F' else -.35) + .14 * (1 - 2 * q) + (.4 if k[0] == 'F' else .25) * (1 - q) ** 3, .9 * b * (1 - q) + .4 * (1 - q) ** 3)
    return F
WALK = {'HL': 0, 'FL': .75, 'HR': .5, 'FR': .25}
def idle(P, t, s):
    k = breathe(P, t, 2, .055); w = 2 * pi * t; P.rot('chest', X, .012 * k); P.rot('spine1', Y, creak(t, 1, .008)); legs(P, (.015 * sin(w), 0, -.03 + .012 * k), 0, .008 * sin(w), {'FR': (.06, 0, .03, 0), 'FL': (-.05, 0, -.02, 0), 'HR': (-.08, 0, 0, 0), 'HL': (.09, 0, 0, 0)}); head_(P, -.22 + .035 * k, .10 * sin(w), .05 * sin(w + 1), .05 + .04 * k); tail_(P, t, .22)
def walk(P, t, s):
    w = 2 * pi * t; F = gait_(P, t, 1.35, .13, .66, WALK); P.rot('spine1', Z, .03 * sin(w)); P.rot('chest', Z, -.04 * sin(w + .4)); P.rot('chest', Y, creak(t, 1, .012)); legs(P, (.03 * sin(w), 0, -.03 + .018 * sin(2 * w + .6)), 0, .03 * sin(w + .5), F); head_(P, -.26 + .06 * sin(2 * w + .3), -.05 * sin(w), .03 * sin(w), .05); tail_(P, t, .18)
    for S_, p in (('R', .25), ('L', .75)): P.move('scapula' + S_, (0, 0, .03 * sin(2 * pi * (t + p))))
GAL = {'HL': 0, 'HR': .10, 'FR': .52, 'FL': .42}
def charge(P, t, s):
    """head down behind the horns, the whole frame rocking"""
    w = 2 * pi * t; f = sin(w + .9); F = gait_(P, t, 3.6, .30, .28, GAL, 1.7); P.rot('spine1', X, -.10 * f); P.rot('spine2', X, -.09 * f); P.rot('chest', X, -.05 * f); P.rot('chest', Y, creak(t, 2, .02)); legs(P, (0, 0, .02 + .07 * sin(2 * w + .4)), .16 * f + .01, creak(t, 1, .02), F); head_(P, -.62 + .22 * f, .03 * sin(w), .03 * sin(2 * w), .18 + .08 * f); tail_(P, t, .12, .45)
def paw(P, t, s):
    """a front hoof rakes the asphalt twice, head low"""
    e = seg(t, 0, .15) * (1 - seg(t, .85, 1)); u = (t * 2) % 1.0; F = {'FL': (-.05, 0, 0, 0), 'HR': (-.08, 0, 0, 0), 'HL': (.09, 0, 0, 0)}
    if u < .45: q = u / .45; F['FR'] = (.06 + e * .26 * sin(pi * q * .5), e * .26 * sin(pi * q), e * 1.35 * sin(pi * q), e * .5 * sin(pi * q))
    else: q = (u - .45) / .55; F['FR'] = (.06 + e * (.26 - .52 * sm(q) + .26 * sm(max(0, q - .8) / .2)), e * .01, e * .35 * sm(q) * (1 - seg(q, .85, 1)), e * .5 * sm(q) * (1 - seg(q, .85, 1)))
    P.rot('chest', X, -.06 * e); legs(P, (-.03 * e, -.03 * e, -.03 - .05 * e), -.03 * e, -.03 * e, F); head_(P, -.22 - .34 * e + .10 * e * sin(4 * pi * t), .10 * e * sin(2 * pi * t), .06 * e, .06 + .12 * e); tail_(P, t, .35); breathe(P, t, 2, .06)
def toss(P, t, s):
    k = keys(t, [(0, 0), (.22, -1), (.46, 1), (.62, .35), (.76, .8), (1, 0)]); y = keys(t, [(0, 0), (.25, .5), (.5, -.6), (.75, .4), (1, 0)]); P.rot('chest', X, .06 * k); legs(P, (0, -.02 * k, -.03 - .03 * abs(k)), .02 * k, 0, {'FR': (.06, 0, .03, 0), 'FL': (-.05, 0, -.02, 0), 'HR': (-.08, 0, 0, 0), 'HL': (.09, 0, 0, 0)}); head_(P, -.22 + .42 * k, .35 * y, .30 * y, .05 + .38 * max(0, k)); tail_(P, t, .4, 0, 2)
def skid(P, t, s):
    """missed: brakes on stiff forelegs and swings its rump round"""
    k = keys(t, [(0, 0), (.25, 1), (.7, .8), (1, 0)]); z = keys(t, [(0, 0), (.3, .35), (.75, 1), (1, .0)]); P.rot('spine1', Z, .22 * z); P.rot('spine2', Z, .16 * z); P.rot('chest', Z, .10 * z); P.rot('spine1', X, -.12 * k); legs(P, (.10 * z, -.10 * k, -.03 - .20 * k), .10 * k, .10 * z, {'FR': (.34 * k, 0, -.42 * k, -.25 * k), 'FL': (.22 * k, 0, -.30 * k, -.2 * k), 'HR': (.42 * k, 0, .10 * k, -.1 * k), 'HL': (.50 * k, .04 * k * z, .2 * k, 0)}); head_(P, -.35 + .30 * k, -.55 * z, .20 * z, .25 * k); tail_(P, t, .5, -.2 * k)
def collapse(P, t, s):
    a, b, c = seg(t, 0, .35), seg(t, .25, .6), seg(t, .5, .95); bn = .03 * sin(t * 40) * (1 - t); P.rot('chest', X, -.10 * a + .12 * c); P.rot('spine1', Y, .10 * c); legs(P, (.06 * c, .04 * a, -.03 - .28 * a - .22 * b - .16 * c + bn), -.16 * a + .20 * b, .16 * c, {'FR': (-.16 * a, .02 * a, 1.45 * a, 1.1 * a), 'FL': (-.05 * a, .02 * a, 1.35 * a, 1.0 * a), 'HR': (.24 * b, 0, -.55 * b, 0), 'HL': (.36 * b, 0, -.65 * b, 0)}); head_(P, -.22 + .25 * a - .62 * c, .30 * c, .40 * c, .05 + .45 * a * (1 - .4 * c)); tail_(P, 0, .1, .1 * c); P.rot('ribR', Y, .10 * c); P.rot('ribL', Y, -.14 * c)
def grab(P, t, s):
    """the skull comes up over the lens, jaw falling open on the fire"""
    k, m = seg(t, 0, .7), seg(t, .2, 1); w = .012 * sin(t * 45) * k; P.rot('chest', X, .10 * k); legs(P, (0, .06 * k, -.03 + .03 * k), .05 * k, 0, {'FR': (.10 * k, 0, 0, 0), 'FL': (-.05, 0, 0, 0)}); head_(P, -.22 + .60 * k + w, 0, .12 * k, .05 + .62 * m); breathe(P, t, 2, .1 * k)
CLIPS = {'idle': (4.4, True, idle, 0), 'walk': (1.5, True, walk, 1.35), 'charge': (.52, True, charge, 3.6), 'paw': (1.9, False, paw, 0), 'toss': (1.5, False, toss, 0), 'skid': (1.3, False, skid, 0), 'collapse': (2.0, False, collapse, 0), 'grab': (1.0, False, grab, 0)}
