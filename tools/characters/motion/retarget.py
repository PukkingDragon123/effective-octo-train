#!/usr/bin/env python3
"""Builds public/assets/characters/anims.glb: motion capture (100STYLE, CC BY 4.0, BVH at 60 fps) retargeted onto the game's
skeleton, plus the few CC0 Quaternius clips that are still played.   python3 -I retarget.py <old anims.glb> <bvh dir> <out.glb>
Both skeletons rest in a T-pose facing +Z, so a bone's world turn away from that pose carries over as it is; the hips move in
proportion to leg length. Walks: straight stretches of whole strides, travel taken out, ends blended into one loop."""
import json, struct, sys
import numpy as np

SRC, BVH, OUT = sys.argv[1:4]
FPS = 30
KEEP = ['Crouch_Fwd_Loop', 'Crouch_Idle_Loop', 'Death01', 'Driving_Loop', 'Idle_Talking_Loop', 'Jog_Fwd_Loop', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop', 'Sprint_Loop']

# ------------------------------------------------------------------ quaternions (xyzw) and matrices
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], -1)
def qinv(q): return q * np.array([-1, -1, -1, 1.0])
def qrot(q, v):
    v = np.broadcast_to(v, q.shape[:-1] + (3,)); u = q[..., :3]
    return v + 2 * np.cross(u, np.cross(u, v) + q[..., 3:] * v)
def qaxis(ax, a): a = np.asarray(a) / 2; s = np.sin(a); o = np.zeros(a.shape + (4,)); o[..., ax] = s; o[..., 3] = np.cos(a); return o
def slerp(a, b, t):
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.clip(np.abs(d), 0, 1)
    t = np.broadcast_to(np.asarray(t, float).reshape(np.shape(t) + (1,) * (d.ndim - np.ndim(t))), d.shape)
    th = np.arccos(d); s = np.sin(th); w = np.where(s > 1e-5, np.sin((1 - t) * th) / np.maximum(s, 1e-9), 1 - t); v = np.where(s > 1e-5, np.sin(t * th) / np.maximum(s, 1e-9), t)
    q = a * w + b * v
    return q / np.linalg.norm(q, axis=-1, keepdims=True)
def qmean(q):
    s = np.sign((q * q[:1]).sum(-1, keepdims=True)); m = (q * s).mean(0); return m / np.linalg.norm(m, axis=-1, keepdims=True)

# ------------------------------------------------------------------ BVH
def bvh(name):
    lines = open(f'{BVH}/{name}.bvh').read().split('\n')
    J, st, i = [], [], 0
    while not lines[i].startswith('MOTION'):
        w = lines[i].split()
        if w and w[0] in ('ROOT', 'JOINT'): J.append({'n': w[1], 'p': st[-1] if st else -1}); st.append(len(J) - 1)
        elif w and w[0] == 'End': st.append(None)
        elif w and w[0] == 'OFFSET' and st[-1] is not None: J[st[-1]]['o'] = np.array([float(x) for x in w[1:]])
        elif w and w[0] == 'CHANNELS': J[st[-1]]['c'] = w[2:]
        elif w and w[0] == '}': st.pop()
        i += 1
    D = np.array([[float(x) for x in l.split()] for l in lines[i + 3:] if l.strip()])
    Q, P, k = {}, {}, 0
    for j in J:
        q = None
        for c in j['c']:
            v = D[:, k]; k += 1
            if 'position' in c: j.setdefault('t', []).append(v); continue
            r = qaxis('XYZ'.index(c[0]), np.radians(v)); q = r if q is None else qmul(q, r)
        n = j['n']; par = J[j['p']]['n'] if j['p'] >= 0 else None
        Q[n] = q if par is None else qmul(Q[par], q)
        P[n] = np.stack(j['t'], -1) if par is None else P[par] + qrot(Q[par], j['o'])
    # standing height of the hip joint in the T-pose, from the leg offsets
    o = {j['n']: j['o'] for j in J}
    return Q, P, o

# ------------------------------------------------------------------ the game skeleton
raw = open(SRC, 'rb').read(); nj = struct.unpack('<I', raw[12:16])[0]
G = json.loads(raw[20:20 + nj]); BIN = raw[20 + nj + 8:]
nodes = G['nodes']; idx = {n['name']: i for i, n in enumerate(nodes)}; par = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
def acc(i):
    a = G['accessors'][i]; bv = G['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    t = {5126: np.float32, 5120: np.int8, 5122: np.int16}[a['componentType']]; o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    v = np.frombuffer(BIN, t, a['count'] * k, o).astype(float)
    if t != np.float32: v = np.maximum(v / np.iinfo(t).max, -1)
    return v.reshape(-1, k) if k > 1 else v
def rest(i):
    n = nodes[i]; q = np.array(n.get('rotation', [0, 0, 0, 1.0])); p = np.array(n.get('translation', [0, 0, 0.0]))
    if i not in par: return q, p
    Q, P = rest(par[i]); return qmul(Q, q), P + qrot(Q, p)
R = {n: rest(i) for n, i in idx.items()}
MAP = {'pelvis': 'Hips', 'spine_01': 'Chest2', 'spine_02': 'Chest3', 'spine_03': 'Chest4', 'neck_01': 'Neck', 'Head': 'Head'}
for s, S in (('l', 'Left'), ('r', 'Right')):
    MAP.update({f'clavicle_{s}': S + 'Collar', f'upperarm_{s}': S + 'Shoulder', f'lowerarm_{s}': S + 'Elbow', f'hand_{s}': S + 'Wrist', f'thigh_{s}': S + 'Hip', f'calf_{s}': S + 'Knee', f'foot_{s}': S + 'Ankle', f'ball_{s}': S + 'Toe'})
order = [n for n in ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'] + [b + '_' + s for s in 'lr' for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball')] if n in idx]
pn = lambda n: nodes[par[idx[n]]]['name']
lp = lambda n: np.array(nodes[idx[n]].get('translation', [0, 0, 0.0]))

def fk(Gq, pel):
    P = {'pelvis': pel}
    for n in order[1:]: P[n] = P[pn(n)] + qrot(Gq[pn(n)], lp(n))
    return P
def locals_(Gq):
    return {n: qmul(qinv(Gq[pn(n)] if pn(n) in Gq else np.broadcast_to(R[pn(n)][0], Gq[n].shape)), Gq[n]) for n in order}

def capture(name, a, b, yaw0=None):
    """frames a..b (60 fps) as world turns of the game bones and hip path, facing +Z at the middle"""
    Q, P, o = bvh(name)
    a, b = max(0, a), min(len(P['Hips']), b)
    fwd = qrot(Q['Hips'], np.array([0, 0, 1.0])); yaw = np.unwrap(np.arctan2(fwd[:, 0], fwd[:, 2]))
    g = np.exp(-0.5 * (np.arange(-150, 151) / 45) ** 2); sm = np.convolve(np.pad(yaw, 150, mode='edge'), g / g.sum(), 'valid')  # where he is heading, without the swing of the hips
    return {'Q': {k: v[a:b] for k, v in Q.items()}, 'P': {k: v[a:b] for k, v in P.items()}, 'o': o, 'yaw': yaw[a:b], 'smooth': sm[a:b]}

def build(C, a, b, blend, walk, name, detrend=True, rate=FPS):
    """cut a..b out of a capture, straighten, retarget, close the loop"""
    k0 = a - blend
    sl = slice(k0, b)
    yaw = C['yaw'][sl]; n = len(yaw); t = np.arange(n)
    if walk: head = C['smooth'][sl]
    else: head = np.full(n, np.median(yaw)) + (np.linspace(-.5, .5, n) * (yaw[-blend:].mean() - yaw[:blend].mean()) if detrend else 0)
    un = qaxis(1, -head)
    Gq = {g: qmul(qmul(un, C['Q'][s][sl]), np.broadcast_to(R[g][0], (n, 4))) for g, s in MAP.items() if g in idx}
    hip = qrot(un, C['P']['Hips'][sl] - C['P']['Hips'][sl][:1])  # travel, turned to +Z
    if walk:
        d = C['P']['Hips'][sl]; step = np.diff(d, axis=0, prepend=d[:1]); hip = np.cumsum(qrot(un, step), 0)
    leg = -sum(C['o'][x][1] for x in ('LeftKnee', 'LeftAnkle')); kr = np.linalg.norm(lp('calf_l')) + np.linalg.norm(lp('foot_l')); k = kr / leg
    pel = np.empty((n, 3)); pel[:, [0, 2]] = hip[:, [0, 2]] * k; pel[:, 1] = C['P']['Hips'][sl][:, 1] * k
    speed = 0
    if walk:
        c = np.polyfit(t, pel[:, 2], 1); speed = c[0] * 60
    for ax in (0, 2):
        c = np.polyfit(t, pel[:, ax], 1); pel[:, ax] -= np.polyval(c, t) if walk or detrend else pel[:, ax].mean()
    pel[:, [0, 2]] += R['pelvis'][1][[0, 2]]
    # height: the supporting ankle stands where it stands in the rest pose
    P = fk(Gq, pel); low = np.minimum(P['foot_l'][:, 1], P['foot_r'][:, 1]) if 'foot_l' in P else None
    pel[:, 1] += R['foot_l'][1][1] - np.percentile(low, 25 if walk else 50)
    L = locals_(Gq); root = R[pn('pelvis')]
    L['pelvis@'] = qrot(qinv(np.broadcast_to(root[0], (n, 4))), pel - root[1])
    # close the loop: the last frames turn into the ones before the first
    w = np.linspace(0, 1, blend + 2)[1:-1]; w = w * w * (3 - 2 * w); m = n - blend
    out = {}
    for key, v in L.items():
        body, tail, pre = v[blend:].copy(), v[-blend:], v[:blend]
        body[-blend:] = tail * (1 - w[:, None]) + pre * w[:, None] if key.endswith('@') else slerp(tail, pre, w)
        body = np.concatenate([body, body[:1]])
        T = np.arange(0, m + 1e-6, 60 / rate); i = np.minimum(T.astype(int), m); f = T - i; j = np.minimum(i + 1, m)
        out[key] = body[i] * (1 - f[:, None]) + body[j] * f[:, None] if key.endswith('@') else slerp(body[i], body[j], f)
        out[key][-1] = out[key][0]
    P2 = fk({g: v[blend:] for g, v in Gq.items()}, pel[blend:])
    return {'name': name, 't': np.arange(len(out['pelvis'])) / rate * (m / 60) / ((len(out['pelvis']) - 1) / rate), 'tr': out, 'speed': speed, 'dur': m / 60, 'P': P2}

def feature(C, step=1):
    un = qaxis(1, -C['yaw']); h = C['P']['Hips']
    return np.concatenate([qrot(un, C['P'][n] - h * np.array([1, 0, 1.0])) for n in ('LeftAnkle', 'RightAnkle', 'LeftToe', 'RightToe', 'LeftWrist', 'RightWrist', 'Head', 'LeftElbow', 'RightElbow', 'Hips')], -1)

def best_loop(C, lo, hi, blend, straight, step=2, fast=95):
    F = feature(C); V = np.gradient(F, axis=0) * 8; X = np.concatenate([F, V], -1); n = len(F); yaw = C['yaw']; H = C['P']['Hips']
    best = (1e9, 0, 0)
    for a in range(blend + 2, n - lo - 2, step * 2):
        e = np.arange(a + lo, min(n - 2, a + hi), step)
        if not len(e): break
        c = np.sqrt(((X[e] - X[a]) ** 2).mean(-1))
        if straight:
            for q, b in enumerate(e):
                r = np.abs(np.diff(C['smooth'][a:b + 1])).mean() * 60  # rad/s of turning
                v = np.linalg.norm(H[a + 30:b:15, ::2] - H[a:b - 30:15, ::2], axis=1) * 2 if b - a > 60 else np.zeros(1)
                c[q] += 9 * r + 0.12 * max(0, fast - v.mean()) + 0.08 * v.std()
        else: c += 4 * abs(yaw[e] - yaw[a])
        q = int(np.argmin(c))
        if c[q] < best[0]: best = (float(c[q]), a, int(e[q]))
    return best

CUTS = {l.split(',')[0]: l.strip().split(',') for l in open(f'{BVH}/Frame_Cuts.csv')}; HEAD = CUTS['STYLE_NAME']
def cut(style, k): r = CUTS[style]; return int(r[HEAD.index(k + '_START')]), int(r[HEAD.index(k + '_STOP')])

clips = []
def loop(style, kind, name, lo, hi, blend, walk, end=None):
    a, b = cut(style, kind); C = capture(f'{style}_{kind}', a, min(b, end) if end else b)
    s, i, j = best_loop(C, int(lo * 60), int(hi * 60), blend, walk)
    c = build(C, i, j, blend, walk, name)
    if walk:  # whole strides: count the left foot's forward swings
        z = c['P']['foot_l'][:, 2] - c['P']['foot_r'][:, 2]; c['strides'] = int(((z[:-1] <= 0) & (z[1:] > 0)).sum()) or 1
    clips.append(c); print(f"{name:14s} {style}_{kind} [{a + i}:{a + j}] {c['dur']:.2f}s cost {s:.2f} speed {c['speed']:.2f} m/s strides {c.get('strides', '-')}", 'ankle', np.round([c['P']['foot_l'][:, 1].min(), R['foot_l'][1][1]], 3))
    return c
loop('Neutral', 'ID', 'Idle_Loop', 9, 14, 40, False)
loop('Depressed', 'ID', 'Idle_Tired', 7, 12, 40, False)
loop('Old', 'ID', 'Idle_Old', 9, 20, 40, False)
W = loop('Neutral', 'FW', 'Walk_Loop', 2.2, 4.2, 14, True)
loop('Depressed', 'FW', 'Walk_Tired', 2.4, 4.6, 14, True)
def ground(c):
    """speed at which the planted foot goes back under the body"""
    n = len(c['t']); Gq = {}
    for g in order: Gq[g] = qmul(Gq[pn(g)] if pn(g) in Gq else np.broadcast_to(R[pn(g)][0], (n, 4)), c['tr'][g])
    root = R[pn('pelvis')]; P = fk(Gq, root[1] + qrot(np.broadcast_to(root[0], (n, 4)), c['tr']['pelvis@'])); f = np.stack([P['ball_l'], P['ball_r']]); v = -np.gradient(f[:, :, 2], c['t'], axis=1); lo = np.argmin(f[:, :, 1], 0)
    return float(np.median(v[lo, np.arange(n)])), P
def settle(c, like, trunk, limbs):
    """the performers act 'old' and 'tired' broadly: their mean pose moves back toward the plain one, their motion stays as recorded"""
    n = len(c['t'])
    for key, v in c['tr'].items():
        if key.endswith('@'): continue
        m, m0 = qmean(v), qmean(like['tr'][key]); d = qmul(qinv(np.repeat(m[None], n, 0)), v)
        c['tr'][key] = qmul(np.repeat(slerp(m0[None], m[None], np.array([trunk if key[:5] in ('spine', 'neck_', 'Head') else limbs])), n, 0), d)
    c['tr']['pelvis@'] = c['tr']['pelvis@'].copy(); root = R[pn('pelvis')]; _, P = ground(c)
    up = R['foot_l'][1][1] - np.percentile(np.minimum(P['foot_l'][:, 1], P['foot_r'][:, 1]), 25)
    c['tr']['pelvis@'] += qrot(qinv(root[0]), np.array([0, up, 0]))
by = {c['name']: c for c in clips}
settle(by['Idle_Tired'], by['Idle_Loop'], 0.36, 0.6); settle(by['Walk_Tired'], by['Walk_Loop'], 0.34, 0.7); settle(by['Idle_Old'], by['Idle_Loop'], 0.36, 0.45)
# old people: the recorded stride of the plain walk, shorter, around the recorded bearing of the old walk (that one alone creeps at 0.25 m/s)
O = capture('Old_FW', *cut('Old', 'FW')); i = 2000; o = build(O, i, i + 900, 14, True, 'x'); n = len(W['t']); tr = {}
for key, v in W['tr'].items():
    if key.endswith('@'): m = v.mean(0); tr[key] = m + (v - m) * 0.7 + (o['tr'][key].mean(0) - m) * 0.6; continue
    m = qmean(v); d = qmul(qinv(np.repeat(m[None], n, 0)), v); k = 0.62 if key[:5] in ('thigh', 'upper', 'lower') else 0.8 if key[:4] == 'calf' else 0.9
    mo = slerp(m[None], qmean(o['tr'][key])[None], np.array([0.36 if key[:5] in ('spine', 'neck_', 'Head') else 0.36]))[0]
    tr[key] = qmul(np.repeat(mo[None], n, 0), slerp(np.broadcast_to([0, 0, 0, 1.0], d.shape), d, np.full(n, k)))
c = {'name': 'Walk_Old', 't': W['t'], 'tr': tr, 'dur': W['dur'], 'strides': W['strides']}; clips.append(c)
root = R[pn('pelvis')]
_, P = ground(c); lift = R['foot_l'][1][1] - np.percentile(np.minimum(P['foot_l'][:, 1], P['foot_r'][:, 1]), 25); tr['pelvis@'] = tr['pelvis@'] + qrot(qinv(root[0]), np.array([0, lift, 0]))
for c in clips:
    if 'strides' in c: print(f"{c['name']:12s} planted foot {ground(c)[0]:.2f} m/s, strides {c['strides']}, {c['dur'] / c['strides']:.2f} s each, lifted {lift if c['name'] == 'Walk_Old' else 0:.3f}")

# ------------------------------------------------------------------ kept clips (no fingers: the hands rest open, Humanoid._fingers)
old = {}
FING = ('thumb', 'index', 'middle', 'ring', 'pinky')
for an in G['animations']:
    nm = an['name'].replace('_Armature', '')
    if nm not in KEEP: continue
    tr = {}
    for ch in an['channels']:
        node, path = nodes[ch['target']['node']]['name'], ch['target']['path']
        if path == 'scale' or node.startswith(FING) or 'leaf' in node or node == 'root': continue
        if path == 'translation' and node != 'pelvis': continue
        s = an['samplers'][ch['sampler']]; tr[node + ('@' if path == 'translation' else '')] = (acc(s['input']), acc(s['output']))
    old[nm] = tr

# seated: the clip's own pose, held; what moves is the recorded person's trunk, head and arms (their small turns away from the mean)
def seated(name, idle, amt_trunk, amt_arm):
    S, I = old['Sitting_Idle_Loop'], next(c for c in clips if c['name'] == idle); n = len(I['t']); tr = {}
    for key, (t, v) in S.items():
        if key.endswith('@'): tr[key] = np.repeat(v.mean(0)[None], n, 0); continue
        m = qmean(v); q = np.repeat(m[None], n, 0); b = key.split('_')[0]
        k = amt_trunk if key in ('spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head') else amt_arm if b in ('clavicle', 'upperarm', 'lowerarm', 'hand') else 0
        if k and key in I['tr']:
            mi = qmean(I['tr'][key]); d = qmul(qinv(np.repeat(mi[None], n, 0)), I['tr'][key]); q = qmul(q, slerp(np.broadcast_to([0, 0, 0, 1.0], d.shape), d, np.full(n, k)))
        tr[key] = q
    clips.append({'name': name, 't': I['t'], 'tr': tr, 'dur': I['dur'], 'speed': 0})
seated('Sitting_Idle_Loop', 'Idle_Loop', 1.0, 0.5)
seated('Sitting_Idle_Old', 'Idle_Old', 1.0, 0.5)
del old['Sitting_Idle_Loop']

# ------------------------------------------------------------------ write
buf, views, accs = bytearray(), [], []
def put(a, typ, mm=False):
    a = np.asarray(a, np.float32); o = len(buf); buf.extend(a.tobytes()); views.append({'buffer': 0, 'byteOffset': o, 'byteLength': a.nbytes})
    d = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(a), 'type': typ}
    if mm: d.update(min=[float(a.min())], max=[float(a.max())])
    accs.append(d); return len(accs) - 1
def thin(t, v, q):
    """keys that a straight blend between their neighbours gives anyway are left out"""
    keep = [0]; i = 0; n = len(t); tol = 0.0006 if q else 0.0004
    while i < n - 1:
        j = min(n - 1, i + 2)
        while j < n - 1:
            f = (t[i + 1:j + 1] - t[i]) / (t[j + 1] - t[i]); e = v[i][None] * (1 - f[:, None]) + v[j + 1][None] * f[:, None]
            if q: e /= np.linalg.norm(e, axis=-1, keepdims=True)
            if np.abs(e - v[i + 1:j + 1]).max() > tol: break
            j += 1
        if j == i + 2 and n - 1 >= i + 2:
            f = (t[i + 1] - t[i]) / (t[j] - t[i]); e = v[i] * (1 - f) + v[j] * f
            if np.abs(e - v[i + 1]).max() > tol: j = i + 1
        keep.append(j); i = j
    return t[keep], v[keep]
def cont(q):
    q = q.copy()
    for i in range(1, len(q)):
        if (q[i] * q[i - 1]).sum() < 0: q[i] = -q[i]
    return q
anims = []
def add(name, tracks):
    ch, sm = [], []
    for key, (t, v) in tracks.items():
        rot = not key.endswith('@'); v = cont(v) if rot else v; t, v = thin(np.asarray(t, float), v, rot)
        sm.append({'input': put(t, 'SCALAR', True), 'output': put(v, 'VEC4' if rot else 'VEC3'), 'interpolation': 'LINEAR'})
        ch.append({'sampler': len(sm) - 1, 'target': {'node': idx[key.rstrip('@')], 'path': 'rotation' if rot else 'translation'}})
    anims.append({'name': name, 'channels': ch, 'samplers': sm})
for c in clips: add(c['name'], {k: (c['t'], v) for k, v in c['tr'].items()})
for nm, tr in old.items(): add(nm, tr)
doc = {'asset': {'version': '2.0', 'generator': 'tools/characters/motion/retarget.py'}, 'scene': 0, 'scenes': G['scenes'], 'nodes': [{k: v for k, v in n.items() if k in ('name', 'children', 'rotation', 'translation', 'scale')} for n in nodes], 'animations': anims, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
js = json.dumps(doc, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(OUT, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))
print('written', OUT, 28 + len(js) + len(buf), 'bytes', [a['name'] for a in anims])
