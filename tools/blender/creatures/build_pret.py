SCALE = 5.5 / (lo[:, 2].max() - lo[:, 2].min())
cfg['morphs'] = {'tear': S_['morph_tear'].astype(float), 'pucker': S_['morph_pucker'].astype(float), 'blink': lr('eyeBlink', 1.0)}
cfg['lash'] = False
cfg['round'] = dict(ang=8., lmin=.017)
cfg['body_dec'] = (.80, .46, 1)
cfg['body_lod'] = .10


def build():
    add_hair((.050, .040, .032), .55)
    rg = fabric('cloth_rag', 'rag')
    add_cloth('rag', rg, lod=.3)
    add_cloth('roll', rg, lod=.3)
