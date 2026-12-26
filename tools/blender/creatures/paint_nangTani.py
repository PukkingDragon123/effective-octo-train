# skin like the inside of a banana stem: cool ivory, almost no blood in it, waxy fine
def shade(T, nm):
    ph = crisp(photo(A1 + 'young_asian_female/young_lightskinned_female_diffuse3.png', T['old'], 3 if nm == 'head' else 1), None, 0.5, T, 2.2)
    col = mix(ph, lum(ph)[..., None], 0.42) * hexl('ecd9c4') / hexl('ecd9c4').max() * 0.60
    big, mid, fin = nz(T, 26, 3, 11), nz(T, 110, 3, 12), nz(T, 700, 2, 13)
    col = col * (1 + 0.10 * big + 0.06 * mid + 0.05 * fin)[..., None]
    lp = sstep(.42, .95, np.clip(T['lips'], 0, 1))
    if nm == 'head':
        eye, no = EYES(T), NOSE(T)
        col = mix(col, col * np.array([.84, .70, .68]), np.clip(eye * .8 + no * .2 + T['ears'] * .4, 0, 1))
        col = mix(col, col * np.array([.62, .58, .66]), sstep(.4, 1, eye) * .45)
        crw = np.clip(T['cavw'] / 0.0012, -1, 1)
        col = col * np.exp(-0.30 * np.clip(crw, 0, 1) + .06 * np.clip(-crw, 0, 1))[..., None]
        lt, seam = LIPS(T)
        col = mix(col, hexl('96493f') * (0.80 + .45 * nz(T, 500, 2, 8, scale=(1, 1, .25)))[..., None], lt * .80)
        col = mix(col, hexl('260c0a'), seam * .92)
        br = BROWS(T, .16)
        col = mix(col, hexl('1b1310'), np.clip(br * 2.2, 0, 1) * .85)
        sn = nz(T, 900, 2, 9, scale=(1, .10, .10)) * np.abs(T['N'][..., 1]) + nz(T, 900, 2, 19, scale=(.1, .10, 1)) * np.abs(T['N'][..., 0]) + nz(T, 900, 2, 29, scale=(.10, 1, .1)) * np.abs(T['N'][..., 2])
        sc = sstep(.22, .86, np.clip(T['scalp'], 0, 1) + .42 * sn + .20 * nz(T, 90, 2, 39))
        col = mix(col, hexl('15110f') * (1 + 1.1 * sn)[..., None], sc * .97)
    else:
        no, sc, br = 0, 0, 0
        # hands and feet darken as if they had stood in wet earth
        ends = np.clip(get(T, 'foot') + get(T, 'shin') * .25, 0, 1) * np.clip(.5 + .9 * mid + .6 * big, 0, 1)
        col = mix(col, col * np.array([.42, .35, .30]), ends * .8)
        col = mix(col, col * np.array([.66, .56, .54]), np.clip(get(T, 'hand') - .3, 0, 1) * np.clip(.3 + mid + big, 0, 1) * .6)
    ve = np.maximum(gauss(np.abs(nz(T, 30, 3, 41)), .035) * sstep(-.05, .2, nz(T, 12, 2, 42)) * .7, np.clip(get(T, 'vein'), 0, 1))
    if nm == 'head':
        ve = ve * np.clip(1.05 - 1.6 * MOUTH(T), 0, 1)
    col = mix(col, col * np.array([.72, .78, .88]), ve * .34)
    cr = np.clip(T['cav'] / 0.00025, -1, 1)
    col = col * np.exp(-0.32 * np.clip(cr, 0, 1) + 0.05 * np.clip(-cr, 0, 1))[..., None]
    nl_ = np.clip(T['nails'], 0, 1)
    col = mix(col, hexl('6b5348') * (0.8 + 0.5 * nz(T, 300, 3, 6, scale=(1, 1, .3)))[..., None], nl_ * 0.7)
    a, b_, _ = cells(T, 1250, 21)
    h = -0.000026 * gauss(a, .32) * (1 - lp) * (1 - sc)
    a, b_, _ = cells(T, 850, 23)
    h = h - 0.000014 * gauss(b_ - a, .16) * (1 - lp)
    h = h + 0.00010 * br
    h = h - 0.00010 * gauss(np.abs(nz(T, 420, 2, 31, scale=(1, 1, .12))), .10) * lp
    rough = 0.60 + 0.06 * mid - .06 * no - .10 * lp + .15 * sc + .10 * br - .15 * nl_
    return col, h, rough, .8
