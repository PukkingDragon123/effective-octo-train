# brown field-worker's skin, thinned with age: spots, broken veins, betel juice in the pleats of the mouth
def shade(T, nm):
    ph = photo(A1 + 'old_asian_female/old_lightskinned_female_diffuse2.png', T['old'], 3 if nm == 'head' else 1)
    ph = crisp(ph, None, 0.6, T, 2.0)
    ph2 = photo(A1 + 'old_african_male/old_darkskinned_male_diffuse.png', T['old'])
    L = lum(ph)[..., None]
    col = mix(ph, L, 0.52) * hexl('d8bb9f') / hexl('d8bb9f').max() * 0.50
    col = mix(col, mix(ph2, lum(ph2)[..., None], .3) * 1.7, 0.20)
    # blotches: sun spots (two sizes) and pale scars, broken up by noise
    big, mid = nz(T, 38, 3, 11), nz(T, 150, 3, 12)
    col = col * (1 + 0.30 * big + (0.22 if nm == 'head' else .13) * mid)[..., None]
    a, _, idc = cells(T, 95, 7)
    d = a
    few = 0.62 if nm == 'head' else 0.80       # the body has fewer and softer spots than the sun-worn face
    spot = sstep(0.42, 0.18, d + 0.35 * nz(T, 420, 2, 5)) * (idc > few)
    col = mix(col, col * np.array([.52, .40, .33]), spot * (0.75 if nm == 'head' else .5))
    a, _, idc = cells(T, 260, 9)
    d = a
    col = mix(col, col * np.array([.62, .50, .42]), sstep(0.40, 0.15, d) * (idc > (.55 if nm == 'head' else .74)) * (0.6 if nm == 'head' else .38))
    # creases hold dirt and shadow, ridges are rubbed paler
    cr = np.clip(T['cav'] / 0.00028, -1, 1)
    crw = np.clip(T['cavw'] / 0.0012, -1, 1)
    col = col * np.exp(-0.55 * np.clip(cr, 0, 1) - 0.48 * np.clip(crw, 0, 1) + 0.22 * np.clip(-cr, 0, 1) + 0.10 * np.clip(-crw, 0, 1))[..., None]
    col = mix(col, col * np.array([.80, .84, .98]) * .9, np.clip(get(T, 'vein') * 0.8, 0, 1))
    # reddened lids, nose, ears; dark hollow around the eyes
    lp = np.clip(T['lips'], 0, 1)
    if nm == 'head':
        stain = np.clip(lp * 1.2 + 0.75 * sstep(0.62, 1.0, MOUTH(T)) * (0.45 + 0.9 * nz(T, 260, 3, 3)) * sstep(-.3, .7, cr), 0, 1)
        col = mix(col, hexl('5a231c') * (0.75 + 0.6 * nz(T, 500, 2, 8))[..., None], stain * 0.70)
        eye = EYES(T)
        col = col * (1 - 0.40 * eye * (0.7 + 0.6 * nz(T, 120, 2, 2)))[..., None]
        col = mix(col, col * np.array([1.18, .80, .74]), np.clip(eye * .6 + T['ears'] * .5 + NOSE(T) * .5, 0, 1))
        # thin white scalp under thin white hair
        sn = strands(T, (.12, -1., .18), 9, 1900)
        sc = sstep(.02, .30, sn) * sstep(.28, .80, np.clip(T['scalp'], 0, 1) + .25 * nz(T, 60, 2, 39))
        col = mix(col, col * np.array([.94, .84, .80]), sstep(.3, .9, np.clip(T['scalp'], 0, 1)) * .8)      # the scalp itself, never in the sun
        col = mix(col, hexl('8f887c') * (.6 + .9 * np.clip(sn + .2, 0, 1))[..., None], sc * .62)
        lt, seam = LIPS(T)
        col = mix(col, hexl('200a08'), seam * .9)
        col = mix(col, hexl('9c9488'), BROWS(T) * .62)
    nl_ = np.clip(T['nails'], 0, 1)
    col = mix(col, hexl('8a6c48') * (0.8 + 0.5 * nz(T, 300, 3, 6, scale=(1, 1, .3)))[..., None], nl_ * 0.75)
    # micro height: leathery cells + pores
    f1 = 620
    a, b_, _ = cells(T, f1, 21)
    h = -0.000055 * gauss(b_ - a, 0.16)
    a, b_, _ = cells(T, 1500, 22)
    h = h - 0.000022 * gauss(b_ - a, 0.2)
    h = h * (1 - .8 * nl_)
    rough = 0.72 + 0.10 * nz(T, 200, 3, 15) + 0.10 * np.clip(cr, 0, 1) - 0.10 * lp - 0.22 * nl_ - 0.06 * (NOSE(T) if nm == 'head' else 0)
    return col, h, rough, 0.75
