# pale living skin gone cold: rose around the lids and nose, dark wet lips, the neck reddening toward the tear
def shade(T, nm):
    ph = crisp(photo(A2 + 'onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png', T['old'], 3), None, 0.5, T, 2.2)
    col = mix(ph, lum(ph)[..., None], 0.34) * np.array([1.0, .955, .945]) * 0.60
    big, mid, fin = nz(T, 32, 3, 11), nz(T, 120, 3, 12), nz(T, 700, 2, 13)
    col = col * (1 + 0.10 * big + 0.07 * mid + 0.05 * fin)[..., None]
    lp = np.clip(T['lips'], 0, 1)
    lp = sstep(.42, .95, lp)
    eye, no = EYES(T), NOSE(T)
    col = mix(col, col * np.array([.90, .62, .64]), np.clip(eye * .75 + no * .30 + T['ears'] * .5, 0, 1))
    col = mix(col, col * np.array([.66, .56, .68]), sstep(.35, 1, eye) * .55)
    # faint veins under cold skin
    ve = gauss(np.abs(nz(T, 34, 3, 41)), .035) * sstep(-.05, .2, nz(T, 14, 2, 42)) * np.clip(1.1 - 1.5 * MOUTH(T), 0, 1)
    col = mix(col, col * np.array([.70, .72, .90]), ve * .38)
    crw = np.clip(T['cavw'] / 0.0012, -1, 1)
    col = col * np.exp(-0.30 * np.clip(crw, 0, 1) + .06 * np.clip(-crw, 0, 1))[..., None]
    lt, seam = LIPS(T)
    lipc = hexl('8e2f33') * (0.80 + .5 * nz(T, 500, 2, 8, scale=(1, 1, .25)))[..., None]
    col = mix(col, lipc, lt * .82)
    col = mix(col, hexl('2a0a0b'), seam * .92)
    br = BROWS(T, .14)
    col = mix(col, hexl('17100e'), np.clip(br * 2.2, 0, 1) * .88)
    # scalp black under wet hair
    sn = nz(T, 900, 2, 9, scale=(1, .10, .10)) * np.abs(T['N'][..., 1]) + nz(T, 900, 2, 19, scale=(.1, .10, 1)) * np.abs(T['N'][..., 0]) + nz(T, 900, 2, 29, scale=(.10, 1, .1)) * np.abs(T['N'][..., 2])
    sc = sstep(.22, .86, np.clip(T['scalp'], 0, 1) + .42 * sn + .20 * nz(T, 90, 2, 39))
    col = mix(col, hexl('17120f') * (1 + 1.1 * sn)[..., None], sc * .97)
    cr = np.clip(T['cav'] / 0.00025, -1, 1)
    col = col * np.exp(-0.30 * np.clip(cr, 0, 1) + 0.05 * np.clip(-cr, 0, 1))[..., None]
    a, _, idc = cells(T, 130, 7)
    col = mix(col, col * np.array([.55, .42, .36]), sstep(.16, .08, a) * (idc > .86) * (1 - sc) * .8)
    cut, bru = TORN(T)
    col = mix(col, col * np.array([.62, .40, .44]), bru * .75)
    # raw flesh: the photographed inside of a mouth, reddened
    fl = tri(work + '/krasue_flesh.png', T['P'], T['N'], 22.)
    fl = lum(fl)[..., None]
    col = mix(col, fl / fl.mean() * hexl('4a1512') * (.45 + .6 * nz(T, 160, 3, 77))[..., None], cut * .95)
    # pores: nose and cheeks strongest
    pk = np.clip(.35 + .8 * no + .35 * near(T, [0, L_('noseTip')[1], L_('noseTip')[2]], 1.2 * UNIT), 0, 1) * (1 - lp) * (1 - sc)
    a, b_, _ = cells(T, 1250, 21)
    h = -0.000030 * gauss(a, .32) * pk
    a, b_, _ = cells(T, 900, 23)
    h = h - 0.000014 * gauss(b_ - a, .16) * (1 - lp)
    h = h + 0.00012 * br
    h = h - 0.00012 * gauss(np.abs(nz(T, 420, 2, 31, scale=(1, 1, .12))), .10) * lp
    rough = 0.60 + 0.06 * mid - .08 * no - .12 * lp + .15 * sc + .10 * br - .12 * cut
    return col, h, rough, .8


ZCUT = float(np.load(work + '/organs.npz')['Z0'])


def TORN(T):
    """the raw edge, and the bruise that climbs the throat from it"""
    d = T['P'][..., 2] - ZCUT
    return sstep(.016, .004, d + .022 * nz(T, 120, 4, 51) - .004), sstep(.075, .010, d + .04 * nz(T, 26, 3, 52))
