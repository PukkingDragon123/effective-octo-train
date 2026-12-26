# `wrong`: a smile that keeps going, with the eyes stretched open above it
cfg['morphs'] = {
    'smile': lr('mouthSmile', .42) + lr('mouthStretch', .20),
    'wrong': lr('mouthSmile', 1.0) + lr('mouthStretch', 1.25) + lr('mouthLowerDown', .42) + lr('mouthUpperUp', .42) + lr('eyeWide', 1.7) + lr('browDown', .45) - lr('cheekSquint', .4),
    'blink': lr('eyeBlink', 1.0),
}
cfg['eye'] = {'iris': 1.22}
cfg['mouth'] = {'rough': .60, 'tongue': 1.35}


cfg['body_dec'] = (1, .66, 1)      # (the hands fill the screen in a grab)
cfg['eyebrows'] = False      # (pressed into the skin by htex.py)
_hc = cloaked(S_['bhead'][src.index('foot.R')][2] + .20, S_['bhead'][src.index('upperarm01.R')][2] - .105, ['skirt', 'breast'])
# the pleats of the sabai sink between shoulder and neck: the skin right under it is left out, away from its two edges
_sb = _cl['sabai_v'].astype(float)
_nc = 29
_d, _i = cKDTree(_sb).query(lo)
_col = _i % _nc
_cv = (_d < .030) & (_col >= 4) & (_col <= _nc - 5) & (lo[:, 2] > S_['bhead'][src.index('upperarm01.R')][2] - .12)


def _hide(lo_, F_, fc, part):
    return _hc(lo_, F_, fc, part) | ((part == 1) & _cv[F_].all(1))


cfg['hide'] = _hide


def jasmine():
    """a string of jasmine buds pinned over the left ear and round the back of the head, its end hanging with three open flowers"""
    from hlib import fbm
    R = np.random.RandomState(8)
    head = S_['bhead'][src.index('head')].astype(float)
    top = lo[lo[:, 2] > head[2] - .03]
    tn_ = L_['nlo'][lo[:, 2] > head[2] - .03]
    tr = cKDTree(top)
    un = lambda a: np.asarray(a, float) / (np.linalg.norm(a) + 1e-12)
    hc = head + np.array([0, .0, .085])
    V, FC, N, C = [], [], [], []
    nv = [0]

    def lathe(p, d, L, r, seg=7, col=(1, 1, 1), tip=(1, 1, 1), swirl=.9):
        """a bud: narrow tube, swelling, a twisted point; the five petals show as a soft spiral ridge"""
        d = un(d)
        u = un(np.cross(d, [.2, .9, .4]))
        w = np.cross(d, u)
        prof = [(0, .20), (.26, .22), (.36, .50), (.50, .88), (.64, 1.0), (.80, .80), (.92, .42), (1.0, .05)] if seg > 6 else [(0, .20), (.34, .40), (.62, 1.0), (.84, .70), (1.0, .06)]
        P = []
        for z, q in prof:
            for k in range(seg):
                a = 2 * np.pi * k / seg + swirl * z
                rr = r * q * (1 + .10 * np.cos(a * 2.5))
                P.append(p + d * z * L + (u * np.cos(a) + w * np.sin(a)) * rr)
        P = np.array(P)
        i, j = np.meshgrid(np.arange(len(prof) - 1), np.arange(seg), indexing='ij')
        k = (j + 1) % seg
        q = np.stack([i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j], -1).reshape(-1, 4)
        V.append(P); FC.append(q + nv[0]); nv[0] += len(P)
        t = np.repeat([z for z, _ in prof], seg)[:, None]
        base = np.array([.40, .47, .20])
        c = np.array(col) * (1 - t) + np.array(tip) * t
        C.append(np.where(t < .15, base, np.where(t < .35, .5 * base + .5 * c, c)) * (1 + .08 * R.normal(size=(len(P), 1))))

    def flower(p, d, r):
        """an open flower: six petals, each a cupped blade with a raised midline"""
        d = un(d)
        u = un(np.cross(d, [.2, .9, .4]))
        w = np.cross(d, u)
        for k in range(6):
            a = k * np.pi / 3 + R.normal(0, .08)
            o = u * np.cos(a) + w * np.sin(a)
            s_ = np.cross(d, o)
            P = []
            for t, wd, up in ((.06, .10, .0), (.35, .30, .10), (.65, .34, .13), (.9, .18, .06), (1.0, .02, -.02)):
                for x in (-1, 0, 1):
                    P.append(p + (o * t + s_ * wd * x + d * (up + .06 * abs(x) + R.normal(0, .015))) * r)
            P = np.array(P)
            i, j = np.meshgrid(np.arange(4), np.arange(2), indexing='ij')
            q = np.stack([i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3], -1).reshape(-1, 4)
            V.append(P); FC.append(q + nv[0]); nv[0] += len(P)
            t = np.repeat([.06, .35, .65, .9, 1.0], 3)[:, None]
            C.append(np.array([.88, .85, .74]) * (1 - .35 * t ** 6) - np.array([.0, .10, .22]) * t ** 4 * R.uniform(.2, 1))

    # along the head
    n = 21
    for row in range(2):
        for k in range(n):
            a = np.radians(np.interp(k, [0, n - 1], [-62, -178]))
            z = np.interp(k, [0, 6, n - 1], [.052, .060, .020]) - row * .010
            d = np.array([np.sin(a), np.cos(a), 0])
            q = hc + np.array([0, 0, z]) + d * .16
            i = tr.query(hc + np.array([0, 0, z]) + d * .085)[1]
            nn = un(tn_[i])
            t = np.array([-np.cos(a), np.sin(a), 0])
            p = top[i] + nn * (.017 + .003 * R.rand()) + t * R.normal(0, .001) + np.array([0, 0, R.normal(0, .001)])
            dd = un(nn * .55 + np.array([0, 0, .75 if row == 0 else -.75]) + t * R.normal(0, .18))
            w = R.rand()
            lathe(p - dd * .006, dd, R.uniform(.0150, .0185), R.uniform(.0036, .0044), seg=8 if k < 5 else 5, col=np.array([.90, .87, .77]) * (1 - .12 * w), tip=np.array([.86, .80, .66]) * (1 - .30 * w))
    nh = nv[0]
    # the hanging end, falling in front of the shoulder with the lock of hair
    a = np.radians(-62)
    i = tr.query(hc + np.array([np.sin(a), np.cos(a), 0]) * .085 + np.array([0, 0, .05]))[1]
    p0 = top[i] + tn_[i] * .021
    for k in range(17):
        p = p0 + np.array([-.012 * np.sin(k * .16), .004 * np.sin(k * .3) + .010 * k / 17, -.0098 * k])
        i_ = tr.query(p)[1]
        h = (p - top[i_]) @ tn_[i_]
        if h < .018 and np.linalg.norm(p - top[i_]) < .06:
            p = p + tn_[i_] * (.018 - h)
        for q in range(2):
            b_ = k * 2.4 + q * np.pi
            dd = un([np.cos(b_) + R.normal(0, .12), np.sin(b_) + R.normal(0, .12), -.9 + R.normal(0, .15)])
            lathe(p, dd, .0155 * R.uniform(.88, 1.1), .0040 * R.uniform(.9, 1.1), seg=8, col=(.88, .85, .75), tip=(.84, .76, .60))
    end = p
    for q in range(3):
        b_ = q * 2.1
        flower(end + np.array([np.cos(b_) * .006, np.sin(b_) * .006, -.006 - .006 * q]), [np.cos(b_), np.sin(b_), -.5], .0125)
    V_, F_, C_ = np.concatenate(V), np.concatenate(FC), np.concatenate(C)
    N_ = vnormals(V_, F_)
    W = np.zeros((len(V_), len(names)), f32)
    W[:, names.index('head')] = 1
    f = sstep(p0[2] - .02, end[2], V_[:, 2])[nh:] * .6
    if 'hairF_1' in names:
        W[nh:, names.index('hairF_1')] = f
        W[nh:, names.index('head')] = 1 - f
    m = material('cloth_jasmine', rough=.62, double=True)
    mesh(who + '_jasmine', V_, F_, np.zeros((len(F_), 4, 2)), m, W=W, N=N_, col=np.clip(C_, 0, 1), lod=.10, err=.9, dec=.66)


def build():
    add_hair((.026, .021, .019), .42, lod=.15)
    gr, go = fabric('cloth_green', 'green'), fabric('cloth_gold', 'gold', metal=1.0)
    add_cloth('skirt', [gr, go], lod=.13, dec=.42)
    add_cloth('breast', gr, lod=.07, dec=.30)
    add_cloth('sabai', [gr, go], lod=.16, dec=.66, chain=('tail', 'tail_w', 'tail_chain', 'spine03'))
    add_cloth('belt', [gr, go], lod=.25, dec=.8)
    jasmine()
