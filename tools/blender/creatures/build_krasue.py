cfg['morphs'] = {
    'smile': lr('mouthSmile', .9) + lr('cheekSquint', .5) + lr('mouthDimple', .3),
    'scream': lr('mouthStretch', .55) + lr('mouthLowerDown', .9) + lr('mouthUpperUp', .9) + lr('noseSneer', .8) + lr('browDown', .7) + lr('cheekSquint', .4),
    'blink': lr('eyeBlink', 1.0),
    'wide': lr('eyeWide', 1.1) + fu('browInnerUp', .5),
}
O = np.load(work + '/organs.npz')
ORIGIN = np.array([0, float(O['AX'][1]) + .03, float(S_['bhead'][src.index('head')][2]) + .045])      # the middle of the head
SCALE = 1.12
# the neck is torn off: a ragged edge a little above the collar bones
from hlib import fbm


def _edge(p):
    a = np.arctan2(p[:, 0], p[:, 1] - O['AX'][1])
    q = np.stack([np.cos(a) * 2, np.sin(a) * 2, a * 0], 1)
    return float(O['Z0']) + .004 + .016 * fbm(q, 1.4, 4, .7, 5) + .006 * np.sin(a * 7 + 1)


_t = lo[:, 2] - _edge(lo)
_m = (_t < 0) & (np.abs(lo[:, 0]) < .10) & (_t > -.03)
lo[_m, 2] -= _t[_m]      # the skin ends along the tear itself, not in steps of whole quads
_t[_m & (_t > -.012)] = 0
cfg['eyebrows'] = False      # (pressed into the skin by htex.py)
cfg['hide'] = lambda lo_, F_, fc, part: ((_t[F_].min(1) < 0) | ((lo_[F_][..., 0].__abs__().max(1) > .10) & (lo_[F_][..., 2].max(1) < O['Z0'] + .05))) & (part != 2)


def build():
    add_hair((.020, .016, .015), .32, lod=.15)
    AX, HL, hz, gt, gb, Z0 = O['AX'].astype(float), float(O['HL']), float(O['hz']), float(O['gt']), float(O['gb']), float(O['Z0'])
    v, part, nm = O['v'].astype(float), O['part'], [str(n) for n in O['names']]
    c = lambda n: v[part == nm.index(n)].mean(0)
    at = lambda x, z, y=None: np.array([x, AX[1] + .012 if y is None else y, z])
    # the core: windpipe, bronchi, heart, stomach; every joint is a spring in the game
    core = [at(0, Z0 + .015), at(0, Z0 - .055), at(0, Z0 - .115), at(0, hz), at(.004, gt + .06), at(.004, gt - .01)]
    for i in range(5):
        add_bone(f'core_{i}', 'neck01' if i == 0 else f'core_{i - 1}', core[i], core[i + 1])
    for s_, sg in (('R', 1), ('L', -1)):
        p = np.array([sg * .012, AX[1] + .008, 1.150])
        q = c('lung_' + s_)
        add_bone('lung_' + s_, 'core_1', p, p + (q - p) * 1.9)
    hc = c('heart')
    add_bone('heart', 'core_2', hc, hc - [0, 0, .06])
    st = c('stomach')
    add_bone('stomach', 'core_3', st + [0, 0, .06], st - [0, 0, .06])
    g0 = [at(0, z) for z in np.linspace(gt - .01, gt - .60, 6)]
    for i in range(5):
        add_bone(f'gut_{i}', 'core_4' if i == 0 else f'gut_{i - 1}', g0[i], g0[i + 1])
    lp = {}
    for n, z0_ in (('loopA', gt - .12), ('loopB', gt - .14), ('loopC', gt - .30), ('colon', gt - .0)):
        vv = v[part == nm.index(n)]
        pts = []
        for z in np.linspace(z0_, vv[:, 2].min() + .01, 5):
            m = np.abs(vv[:, 2] - z) < .03
            pts.append(vv[m].mean(0) * [1, 1, 0] + [0, 0, z])
        lp[n] = np.array(pts)
        for i in range(4):
            add_bone(f'{n}_{i}', 'gut_0' if i == 0 and n != 'colon' else ('core_4' if i == 0 else f'{n}_{i - 1}'), pts[i], pts[i + 1])
    # the torn strips begin under the ragged edge, not through it
    m = np.isin(part, [i for i, n in enumerate(nm) if n.startswith('strip')])
    v[m, 2] = np.minimum(v[m, 2], _edge(v[m]) - .002)
    W = np.zeros((len(v), len(names)), f32)
    ix = names.index

    def chain(m, pts, bn, soft=1.0):
        z = v[m][:, 2]
        zz = np.array([p[2] for p in pts])
        mid = (zz[:-1] + zz[1:]) / 2
        k = np.interp(-z, -mid, np.arange(len(mid)))
        i = np.floor(k).astype(int).clip(0, len(mid) - 2)
        f = np.clip((k - i - .5) * soft + .5, 0, 1)
        r = np.where(m)[0]
        W[r, [ix(bn[j]) for j in i]] += 1 - f
        W[r, [ix(bn[j + 1]) for j in i]] += f

    cn = [f'core_{i}' for i in range(5)]
    for i, n in enumerate(nm):
        m = part == i
        if n in ('trachea', 'gullet'):
            chain(m, core, cn)
        elif n.startswith('lung'):
            W[m, ix('lung_' + n[-1])] = 1
        elif n in ('heart', 'stomach'):
            W[m, ix(n)] = 1
        elif n == 'gut':
            chain(m, g0, [f'gut_{k}' for k in range(5)])
        elif n in lp:
            chain(m, lp[n], [f'{n}_{k}' for k in range(4)])
        elif n == 'stump':
            W[m, ix('neck01')] = 1
        else:       # the torn strips follow the neck at the top and swing with the windpipe below
            chain(m, core, cn)
    # the lungs hang on their bronchi, the gullet enters the stomach
    m = part == nm.index('gullet')
    k = sstep(hz - .02, hz - .055, v[:, 2])[:, None] * m[:, None]
    W[:] = W * (1 - k)
    W[:, ix('stomach')] += k[:, 0]
    m = part == nm.index('trachea')
    for s_, sg in (('R', 1), ('L', -1)):
        k = (sstep(.010, .030, v[:, 0] * sg) * m)[:, None]
        W[:] = W * (1 - k)
        W[:, ix('lung_' + s_)] += k[:, 0]
    mt = material('organ', *[f'{work}/organs_{q}.png' for q in ('col', 'nor', 'orm')], q=(88, 90, 78), emis=(1, 1, 1), emap=f'{work}/organs_glow.png')
    mesh(who + '_organs', v, O['F'], O['UV'], mt, W=W, N=O['N'].astype(float), lod=.14, err=.5)
