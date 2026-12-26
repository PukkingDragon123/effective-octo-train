# hide dried on the bone: a photo skin and a leather scan, paler where it is stretched over bone, tar-dark in the hollows
def shade(T, nm):
    ph = crisp(photo(A3 + 'mindfront_skin_male_african_middleage/skin_male_african_middleage.png', T['old'], 3 if nm == 'head' else 1), None, 0.7, T, 2.0)
    po = crisp(photo(A1 + 'old_asian_male/old_lightskinned_male_diffuse2.png', T['old'], 3 if nm == 'head' else 1), None, 0.6, T, 2.0)
    le = tri(fab + '/brown_leather_albedo_2k.jpg', T['P'], T['N'], 1 / 0.21)
    lel = lum(le) / 0.045
    base = mix(po, lum(po)[..., None], 0.62) * hexl('b9a488') / hexl('b9a488').max() * 0.42
    base = mix(base, mix(ph, lum(ph)[..., None], .5) * 3.0, 0.35)
    col = base * np.clip(0.40 + 0.60 * lel, 0.25, 1.7)[..., None]
    big, mid, fin = nz(T, 9, 4, 11), nz(T, 42, 4, 12), nz(T, 210, 3, 13)
    col = col * (1 + 0.42 * big + 0.30 * mid + 0.16 * fin)[..., None]
    # stretched over bone: yellowed, thin, polished; hollows: tarry
    bo = np.clip(get(T, 'bone'), 0, 1)
    col = mix(col, hexl('a08a6a') * (0.62 + 0.5 * mid + .25 * lel)[..., None], bo * 0.42)
    cr = np.clip(T['cav'] / 0.00040, -1, 1)
    crw = np.clip(T['cavw'] / 0.0022, -1, 1)
    col = col * np.exp(-0.65 * np.clip(cr, 0, 1) - 0.75 * np.clip(crw, 0, 1) + 0.28 * np.clip(-cr, 0, 1) + 0.22 * np.clip(-crw, 0, 1))[..., None]
    ve = np.clip(get(T, 'vein'), 0, 1)
    col = mix(col, col * np.array([.55, .50, .56]), ve * .6)
    # dried blotches, livid patches where blood settled (feet, hands, belly)
    liv = np.clip(get(T, 'foot') * .8 + get(T, 'hand') * .75 + get(T, 'shin') * .35 + get(T, 'belly') * .5, 0, 1) * np.clip(.6 + 1.1 * mid, 0, 1)
    col = mix(col, col * np.array([.50, .40, .42]), liv * .75)
    a, _, idc = cells(T, 60, 7)
    col = mix(col, col * np.array([.42, .36, .32]), sstep(0.45, 0.1, a + .4 * nz(T, 260, 2, 5)) * (idc > 0.7) * .7)
    nl_ = np.clip(T['nails'], 0, 1)
    col = mix(col, hexl('5a4a30') * (0.7 + 0.7 * nz(T, 160, 3, 6, scale=(1, 1, .3)))[..., None], nl_ * 0.85)
    if nm == 'head':
        eye, mo = EYES(T), sstep(.5, 1., MOUTH(T))
        col = col * (1 - 0.55 * eye - 0.35 * mo)[..., None]
        col = mix(col, col * np.array([1.25, .78, .72]), np.clip(eye * .7 + np.clip(T['lips'], 0, 1), 0, 1) * .7)
    a, b_, _ = cells(T, 330, 21)
    h = -0.00011 * gauss(b_ - a, 0.17)
    a, b_, _ = cells(T, 900, 22)
    h = h - 0.00004 * gauss(b_ - a, 0.2) + 0.00007 * (lel - 1).clip(-1, 1)
    h = h * (1 - .8 * nl_)
    rough = 0.62 + 0.12 * mid - 0.17 * bo + 0.14 * np.clip(crw, 0, 1) - .15 * nl_ + 0.10 * fin
    return col, h, rough, 1.0
