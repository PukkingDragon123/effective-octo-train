# kongKoi: skeleton and clips. A starved ape-child on one leg: folds up like a mantis, bounces like a wagtail, knuckles trailing.
import os
import numpy as np
from math import sin, cos, pi, radians as rad
from mathutils import Vector, Quaternion, Matrix
from sueaSaming_clips import sm, seg, keys, X, Y, Z, qx
FN = ('thumb', 'index', 'middle', 'ring', 'pinky'); FR = {}; GLASS = .255        # GLASS: how far in front of the root the pane is in the clinging clips
def load_bones(d):
    H = np.load(os.path.join(d, 'high.npz')); J = {str(b): H['j_' + str(b)] for b in H['names']}; e, tip, m, ax = H['eye'], H['tipc'], H['mouth'], H['axis']; t0 = m + (tip - m) * .12; tm = m + (tip - m) * .55; B = [('root', None, (0, 0, 0), (0, .15, 0))]; par = dict(pelvis='root', spine1='pelvis', spine2='spine1', chest='spine2', neck='chest', head='neck', thigh='pelvis', shin='thigh', foot='shin', toes='foot')
    for b in ('pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head', 'thigh', 'shin', 'foot', 'toes'): B.append((b, par[b], *J[b]))
    B += [('faceAnchor', 'head', (0, e[1] + .01, e[2]), (0, e[1] + .05, e[2])), ('tube1', 'head', t0, tm), ('tube2', 'tube1', tm, tip + ax * .012), ('eyeR', 'head', e, e + [0, .04, 0]), ('eyeL', 'head', e * [-1, 1, 1], e * [-1, 1, 1] + [0, .04, 0])]
    for s in 'RL':
        B += [('clav' + s, 'chest', *J['clav' + s]), ('upperarm' + s, 'clav' + s, *J['upperarm' + s]), ('forearm' + s, 'upperarm' + s, *J['forearm' + s]), ('wrist' + s, 'forearm' + s, *J['wrist' + s]), ('hand' + s, 'wrist' + s, *J['hand' + s])]
        for f in FN:
            for j in (1, 2, 3): B.append((f'{f}{j}{s}', 'hand' + s if j == 1 else f'{f}{j - 1}{s}', *J[f'{f}{j}{s}']))
        u = Vector(J['middle1' + s][0] - J['hand' + s][0]).normalized(); a = Vector(J['pinky1' + s][0] - J['index1' + s][0]).normalized(); n = u.cross(a); n = n if n.z < 0 else -n; n = (n - u * n.dot(u)).normalized(); FR[s] = (u, n, u.cross(n).normalized())       # fingers, palm normal, side axis
    return [(n, p, tuple(h), tuple(t), (0, 0, 1) if not n.startswith(('thigh', 'shin', 'upperarm', 'forearm', 'wrist', 'neck', 'spine', 'chest', 'pelvis', 'head')) else (0, 1, 0)) for n, p, h, t in B]
MATS = {'body': [('skin', 'B')], 'hair': [('hair', 'hair', {'alpha': True, 'double': True})], 'eye': [('eye', 'eye', {'emis': .10})]}; CARDS, LOD_CARD, LOD_PART = ('hair',), 1.8, {'eye': .12}; PREVIEW = {'body': ['B_base.png'], 'eye': ['eye_base.png'], 'hair': ['hair_base.png']}


def fr(u, n): u = Vector(u).normalized(); n = Vector(n); n = (n - u * n.dot(u)).normalized(); return Matrix((u, n, u.cross(n))).transposed()
def body(P, drop=.0, lean=0., hunch=0., y=0., x=0., lift=0., foot=(0, 0, 0), fp=0., toe=0., knee=(0, 1, 0), twist=0., roll=0.):
    """pelvis over the one foot (foot: its offset, fp: heel up), torso folded forward by lean + hunch"""
    P.move('pelvis', (x, y, -drop + lift)); P.rot('pelvis', Z, twist * .3); P.rot('pelvis', Y, roll); P.rot('pelvis', X, -lean * .55)
    for b, k in (('spine1', .20), ('spine2', .20), ('chest', .25)): P.rot(b, X, -lean * .45 * k / .65 - hunch * k); P.rot(b, Z, twist * .23)
    a = P.head['foot']; q = qx(-fp); ball = P.tail['foot']; t = Vector(foot) + Vector((0, 0, lift * 0)) + ball + q @ (a - ball); P.aim2('thigh', 'shin', a, t, knee); P.orient('foot', q); P.rot('toes', X, fp * .8 + toe)
def neck(P, x=0., yaw=0., tilt=0.): P.rot('neck', X, x * .5); P.rot('head', X, x * .5); P.rot('neck', Z, yaw * .4); P.rot('head', Z, yaw * .6); P.rot('head', Y, tilt)
def tube(P, x=0., z=0.): P.rot('tube1', X, x * .5); P.rot('tube2', X, x * .7); P.rot('tube1', Z, z * .5); P.rot('tube2', Z, z * .7)
def arm(P, s, to, fingers, palm, pole=None, shrug=0.):
    """hand (wrist) to a point, fingers and palm to world directions"""
    m = 1 if s == 'R' else -1; to = Vector((to[0] * m, to[1], to[2])); pole = pole or (.7, -.6, .35); P.rot('clav' + s, Y, -shrug * m); P.aim2('upperarm' + s, 'forearm' + s, P.head['hand' + s], to, (pole[0] * m, pole[1], pole[2])); u, n, _ = FR[s]; P.orient('hand' + s, (fr((fingers[0] * m, *fingers[1:]), (palm[0] * m, *palm[1:])) @ fr(u, n).transposed()).to_quaternion())
def curl(P, s, k=.3, k2=None, spread=0., thumb=None, wig=0., t=0.):
    u, n, a = FR[s]; k2 = k if k2 is None else k2
    for i, f in enumerate(FN):
        kk = (thumb if thumb is not None else k * .6) if i == 0 else k * (1 + .08 * i) + wig * sin(2 * pi * t + i * 1.3); ax = a if (Quaternion(a, .5) @ u).dot(n) > 0 else -a
        for j, q in ((1, .75), (2, 1.0), (3, .7)): P.rot(f'{f}{j}{s}', ax, kk * q * (1 if j == 1 else (k2 / k if abs(k) > 1e-3 else 1)))
        if i: P.rot(f'{f}1{s}', n, spread * (i - 2.5) * .5 * (1 if (Quaternion(n, .3) @ Vector(P.tail['pinky1' + s] - P.head['pinky1' + s])).dot(P.head['pinky1' + s] - P.head['index1' + s]) > 0 else -1))
def blinklook(P, yaw=0, up=0):
    for s in 'RL': P.rot('eye' + s, Z, yaw); P.rot('eye' + s, X, up)


def idle(P, t, s):
    """folded on its foot, knuckles on the ground, the head jerking from one sound to the next"""
    w = 2 * pi * t; b = sin(w * 2); yaw = keys(t, [(0, 0), (.16, 0), (.20, .55), (.44, .50), (.49, -.35), (.74, -.40), (.80, 0), (1, 0)]); tl = keys(t, [(0, .05), (.20, .22), (.46, .18), (.50, -.28), (.76, -.2), (.82, .05), (1, .05)])
    body(P, .235 + .010 * b, .95, .55 + .04 * b, y=-.075 + .01 * sin(w), x=.012 * sin(w), fp=.10); neck(P, 1.05 + .05 * b, yaw, tl); tube(P, -.15 + .25 * sin(w * 3) * .4, .25 * sin(w * 2 + 1)); arm(P, 'R', (.185, .30, .172 + .006 * b), (.15, .35, -1), (-.1, -1, -.35), shrug=.20); arm(P, 'L', (.215, .19, .178), (.10, .2, -1), (-.2, -1, -.2), shrug=.22)
    curl(P, 'R', .42, wig=.06, t=t); curl(P, 'L', .55, wig=.06, t=t + .3); blinklook(P, yaw * .3)
def crouch(P, t, s):
    w = 2 * pi * t; b = sin(w); body(P, .315 + .006 * b, 1.10, .75, y=-.10, fp=.55); neck(P, 1.45 + .03 * b, .06 * sin(w), .04); tube(P, -.35, .1 * b); arm(P, 'R', (.20, .26, .062), (.35, 1, .02), (0, 0, -1), shrug=.35); arm(P, 'L', (.20, .20, .062), (.35, 1, .02), (0, 0, -1), shrug=.35)
    for S_ in 'RL': curl(P, S_, .03, .13, spread=.25)
HOP = 1.35
def hop(P, t, s):
    """one bound: sinks on the leg, snaps straight off the toes, folds in the air and reaches for the ground"""
    c = .40; air = t > c; q = (t - c) / (1 - c) if air else t / c
    if not air: dr = keys(q, [(0, .17), (.38, .29), (.78, .12), (1, .015)]); fy = HOP * c * (.5 - q); fp = seg(q, .45, 1) * .95; z = 0; ln = keys(q, [(0, .55), (.4, .95), (1, .45)]); f = (0, fy, 0)
    else: z = .30 * 4 * q * (1 - q); dr = keys(q, [(0, .015), (.35, .10), (.7, .08), (1, .17)]); tuck = sin(pi * min(1, q * 1.1)) ** 1.3; f = (0, HOP * c * (-.5 + sm(q)), z + .13 * tuck); fp = .95 * (1 - q) ** 2 + .55 * tuck - .25 * seg(q, .75, 1) * (1 - q); ln = keys(q, [(0, .45), (.5, .75), (1, .55)])
    body(P, dr, ln, .45, y=-.03, lift=z, foot=f, fp=fp); neck(P, ln * .9 + .30 + .12 * sin(2 * pi * t), 0, .06 * sin(2 * pi * t)); tube(P, .5 * sin(2 * pi * t + 2.4)); sw = sin(2 * pi * (t - .12)); up = z + .22 * max(0, sin(pi * q)) * (1 if air else .1)
    for S_, k in (('R', 1), ('L', .85)): arm(P, S_, (.27 + .10 * up, .16 - .26 * sw * k, .34 - dr * .5 + up * 1.0), (.25, .1 - .5 * sw, -1), (-.3, -1, -.3), shrug=.15 + .5 * up); curl(P, S_, .35 + .25 * sw, spread=.3 * up)
def leap(P, t, s):
    """the same bound on the spot"""
    dr = keys(t, [(0, .235), (.22, .33), (.38, .02), (.55, .10), (.74, .05), (.86, .28), (1, .235)]); q = min(max((t - .36) / .42, 0), 1); z = .34 * 4 * q * (1 - q); ln = keys(t, [(0, .95), (.22, 1.15), (.38, .30), (.6, .7), (.86, 1.1), (1, .95)]); body(P, dr, ln, .55, y=-.075, lift=z, foot=(0, 0, z + .10 * sin(pi * q)), fp=keys(t, [(0, .1), (.22, .3), (.38, 1.), (.6, .5), (.78, .0), (1, .1)])); neck(P, ln * .9 + .25, 0, .05); tube(P, .4 * sin(6 * pi * t)); u = sin(pi * q)
    for S_ in 'RL': arm(P, S_, (.20 + .22 * u, .25 - .10 * u, .11 + z + .45 * u), (.2 + .6 * u, .3, -1 + .7 * u), (-.1, -1 + .3 * u, -.3), shrug=.2 + .4 * u); curl(P, S_, .45 - .3 * u, spread=.5 * u)
def land(P, t, s):
    """drops out of the dark on to the roof: heel, hands, chest almost to the metal, then the head comes up"""
    d = keys(t, [(0, .05), (.20, .10), (.34, .37), (.60, .32), (1, .315)]); z = .30 * (1 - min(1, t / .24)) ** 1.0 if t < .24 else 0; k = seg(t, .16, .32); body(P, d, .55 + .60 * k, .35 + .45 * k, y=-.10 * k, lift=z, foot=(0, 0, z), fp=.55 * k); neck(P, .5 + .35 * seg(t, .3, .45) + .62 * seg(t, .55, .85), .12 * sin(t * 9) * seg(t, .7, .9), .14 * seg(t, .6, .9)); tube(P, -.5 * k + .4 * sin(t * 26) * (1 - t))
    for S_ in 'RL': arm(P, S_, (.34 - .13 * k, .20 + .06 * k, .62 * (1 - k) + .062), (.5 - .1 * k, .7 + .3 * k, -.2 + .22 * k), (0, 0, -1), shrug=.5 * (1 - k) + .35); curl(P, S_, .03, .14, spread=.5)
def sniff(P, t, s):
    e = seg(t, 0, .15) * (1 - seg(t, .88, 1)); n = sin(2 * pi * t * 7) * e; body(P, .235 - .05 * e, .95 - .25 * e, .55, y=-.06 + .03 * e, fp=.1 + .2 * e); neck(P, 1.05 + .30 * e + .03 * n, .55 * sin(2 * pi * t * 1.5) * e, .20 * sin(2 * pi * t) * e); tube(P, .55 * e + .22 * n, .5 * sin(2 * pi * t * 2) * e); arm(P, 'R', (.185, .30 - .02 * e, .172 + .01 * e), (.15, .35, -1), (-.1, -1, -.35), shrug=.2); arm(P, 'L', (.17 + .02 * e, .24 + .06 * e, .178 + .30 * e), (.05, .9 * e + .2, -1 + .6 * e), (-.2, -1 + .6 * e, -.2 - .6 * e), shrug=.25)
    curl(P, 'R', .42); curl(P, 'L', .55 + .2 * e, wig=.12 * e, t=t * 3)
def prone(P, b=0.):
    """on its belly on the roof, leg folded out behind, chest and head hung over the front edge. KongKoi.js tilts the whole pose 35 degrees
    forward to lie along the windscreen, so what rests on the roof (hip, foot, left hand) is raised here by as much"""
    P.move('pelvis', (0, -.33, -.455)); P.rot('pelvis', X, -1.50)
    for x_, k in (('spine1', .16), ('spine2', .34), ('chest', .48)): P.rot(x_, X, -k - .02 * b)
    P.aim2('thigh', 'shin', P.head['foot'], (.17, -.522, .470), (.9, .2, .35)); P.orient('foot', qx(-.61) @ Quaternion(Z, -.9) @ qx(-1.35))
def peek(P, t, s):
    """hangs its head down over the windscreen, upside-down, and looks in; one hand feels along the glass"""
    w = 2 * pi * t; b = sin(w); d = .5 + .5 * sin(w - .6); prone(P, b); neck(P, -.62 - .12 * d, .20 * sin(w * 2 + .5), .26 * sin(w)); tube(P, .15 + .35 * sin(w * 3), .35 * sin(w * 2)); arm(P, 'L', (.300, -.505, .264), (.35, .82, -.57), (0, -.574, -.819), pole=(1, .5, .9), shrug=.1); arm(P, 'R', (.235 + .03 * b, -.143, -.190 + .03 * b), (.05 + .15 * b, .41, -.91), (0, -.91, -.41), pole=(1, .7, .4), shrug=.1); curl(P, 'L', .06, .18, spread=.45); curl(P, 'R', .02, .05, spread=.6, wig=.10, t=t * 2)
def cling_(P, b=0., pull=0., x=0., dy=0.):
    """flat against a pane: knee up beside it, sole on the door"""
    body(P, .245 + .10 * pull, .16 - .10 * pull, .10, y=-.035 - .05 * pull + dy, x=x, foot=(.05, -.02, .125), fp=1.05, toe=-.2, knee=(1, .55, .2))
def press(P, t, s):
    """face to the glass, eyes too wide, both palms spread on it"""
    w = 2 * pi * t; b = sin(w); cling_(P, b, 0, .02 * sin(w)); neck(P, .02 + .04 * b, .22 * sin(w), .30 * sin(w + .6)); tube(P, -.95 + .15 * sin(3 * w), .55 * sin(w * 2)); sl = .035 * sin(w); arm(P, 'R', (.225, .160, .955 + sl), (.15, .10, 1), (0, 1, 0), pole=(1, -.6, -.6), shrug=.35); arm(P, 'L', (.265, .160, .80 - sl), (.35, .10, 1), (0, 1, 0), pole=(1, -.6, -.7), shrug=.3)
    for S_, q in (('R', 0), ('L', .4)): curl(P, S_, -.06, -.02, spread=.75, thumb=-.1, wig=.05, t=t + q)
    blinklook(P, -.25 * sin(w))
def suck(P, t, s):
    """the mouth fastened on the glass, the throat working"""
    w = 2 * pi * t; b = sin(w * 2); cling_(P, 0, .15 + .10 * b, 0, -.034); neck(P, .12 + .05 * b, 0, .10 * sin(w)); tube(P, .34 - .10 * b, .05 * sin(w)); arm(P, 'R', (.235, .160, .93), (.25, .10, 1), (0, 1, 0), pole=(1, -.6, -.6), shrug=.35 + .06 * b); arm(P, 'L', (.235, .160, .90), (.25, .10, 1), (0, 1, 0), pole=(1, -.6, -.6), shrug=.35 + .06 * b)
    for S_ in 'RL': curl(P, S_, -.02 + .06 * b, spread=.7, thumb=-.1)
def tug(P, t, s):
    """fingers hooked over the top of the pane, and heaves"""
    k = keys(t, [(0, 0), (.12, .1), (.26, 1), (.40, .35), (.52, 1), (.66, .4), (.80, 1), (1, 0)]); j = .015 * sin(t * 60) * k; cling_(P, 0, .5 + .9 * k, j); neck(P, .15 + .35 * k, .15 * sin(t * 14) * k, .25 * k * sin(t * 9)); tube(P, .5 * k, .3 * sin(t * 30) * k)
    for S_ in 'RL': arm(P, S_, (.16, .205, 1.085 - .05 * k), (0, .55, .85), (0, .85, -.55), pole=(1, -.5, -.5), shrug=.6 - .2 * k); curl(P, S_, .75, 1.0)
def screech(P, t, s):
    k = seg(t, .06, .24) * (1 - seg(t, .80, 1)); v = sin(t * 95) * .02 * k; body(P, .235 - .13 * k, .95 - .55 * k, .55 - .45 * k, y=-.075 + .02 * k, fp=.1 + .5 * k); neck(P, 1.05 - .55 * k + v, .10 * sin(t * 25) * k, .10 * k); tube(P, .95 * k + v * 4, v * 5)
    for S_, m in (('R', 1), ('L', .92)): arm(P, S_, (.19 + .24 * k, .28 + .02 * k, .11 + .52 * k * m), (.2 + .7 * k, .3 + .3 * k, -1 + 1.3 * k), (-.1, -1 + 1.6 * k, -.35), shrug=.2 + .5 * k); curl(P, S_, .5 - .35 * k, .55, spread=.9 * k)
def grab(P, t, s):
    """comes at the face: hands either side of it, the sucker opening between them"""
    k, m = seg(t, 0, .65), seg(t, .15, 1); w = .012 * sin(t * 50) * k; body(P, .235 - .16 * k, .95 - .35 * k, .55 - .25 * k, y=-.075 + .02 * k, fp=.1 + .4 * k); neck(P, 1.05 - .30 * k + w, 0, .12 * k); tube(P, -.15 + 1.05 * m + w * 4)
    for S_ in 'RL': arm(P, S_, (.19 + .11 * k, .28 + .20 * m, .11 + .62 * k), (.2 - .1 * k, .3 + 1.1 * k, -1 + 1.35 * k), (-.1 - .5 * k, -1 + 1.1 * k, -.35 + .2 * k), shrug=.2 + .4 * k); curl(P, S_, .5 - .18 * m, .6, spread=.8 * k)
CLIPS = {'idle': (4.0, True, idle, 0), 'crouch': (2.4, True, crouch, 0), 'hop': (.55, True, hop, HOP), 'leap': (.80, False, leap, 0), 'land': (.95, False, land, 0), 'sniff': (2.0, False, sniff, 0), 'peek': (3.2, True, peek, 0), 'press': (3.0, True, press, 0), 'suck': (1.5, True, suck, 0), 'tug': (1.5, False, tug, 0), 'screech': (1.4, False, screech, 0), 'grab': (1.0, False, grab, 0)}
