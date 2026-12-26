# pale living skin gone cold: rose around the lids and nose, dark wet lips, the neck reddening toward the tear
def shade(T, nm):
    ph = crisp(photo(A2 + 'onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png', T['old'], 3), None, 0.5, T, 2.2)
    col = mix(ph, lum(ph)[..., None], 0.34) * np.array([.98, .97, .99]) * 0.72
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
    lipc = mix(ph, hexl('7a3436') * 1.0, .55) * (0.85 + .5 * nz(T, 500, 2, 8, scale=(1, 1, .25)))[..., None]
    col = mix(col, lipc * .85, lp * .80)
    # scalp black under wet hair
    sn = nz(T, 900, 2, 9, scale=(1, .10, .10)) * np.abs(T['N'][..., 1]) + nz(T, 900, 2, 19, scale=(.1, .10, 1)) * np.abs(T['N'][..., 0]) + nz(T, 900, 2, 29, scale=(.10, 1, .1)) * np.abs(T['N'][..., 2])
    sc = sstep(.22, .86, np.clip(T['scalp'], 0, 1) + .42 * sn + .20 * nz(T, 90, 2, 39))
    col = mix(col, hexl('17120f') * (1 + 1.1 * sn)[..., None], sc * .97)
    cr = np.clip(T['cav'] / 0.00025, -1, 1)
    col = col * np.exp(-0.30 * np.clip(cr, 0, 1) + 0.05 * np.clip(-cr, 0, 1))[..., None]
    a, _, idc = cells(T, 130, 7)
    col = mix(col, col * np.array([.55, .42, .36]), sstep(.16, .08, a) * (idc > .86) * (1 - sc) * .8)
    cut = TORN(T)
    col = mix(col, hexl('6a1a16') * (0.6 + .9 * np.clip(nz(T, 90, 4, 17) + .4, 0, 1))[..., None], cut * .92)
    # pores: nose and cheeks strongest
    pk = np.clip(.35 + .8 * no + .35 * near(T, [0, L_('noseTip')[1], L_('noseTip')[2]], 1.2 * UNIT), 0, 1) * (1 - lp) * (1 - sc)
    a, b_, _ = cells(T, 1250, 21)
    h = -0.000030 * gauss(a, .32) * pk
    a, b_, _ = cells(T, 900, 23)
    h = h - 0.000014 * gauss(b_ - a, .16) * (1 - lp)
    h = h - 0.00012 * gauss(np.abs(nz(T, 420, 2, 31, scale=(1, 1, .12))), .10) * lp
    rough = 0.60 + 0.06 * mid - .08 * no - .20 * lp + .15 * sc - .12 * cut
    return col, h, rough, .8


def TORN(T):
    z0 = J1[2] + .012
    return sstep(.050, .0, T['P'][..., 2] - z0 + .012 * nz(T, 60, 3, 51))


J1 = g['bhead'][list(g['bones']).index('neck01')]
