SCALE = 1.1
cfg['morphs'] = {
    'grin': lr('mouthSmile', 1.25) + lr('mouthStretch', .5) + lr('cheekSquint', .8) + lr('mouthUpperUp', .75) + lr('mouthLowerDown', .75) + lr('noseSneer', .35),
    'scream': lr('mouthStretch', .8) + lr('mouthLowerDown', .8) + lr('mouthUpperUp', .8) + lr('browInnerUp', 0) if 0 else lr('mouthStretch', .8) + lr('mouthLowerDown', .8) + lr('mouthUpperUp', .8) + lr('eyeWide', .8),
    'blink': lr('eyeBlink', 1.0),
}
cfg['round'] = {}
cfg['body_dec'] = (1, .62, 1)
cfg['body_lod'] = .125
cfg['hide'] = cloaked(S_['bhead'][src.index('lowerleg01.R')][2] + .012, S_['bhead'][src.index('upperarm01.R')][2] - .20, ['sarong', 'blouse'])
cfg['eyelashes'] = False
cfg['eyebrows'] = False      # (pressed into the skin by htex.py)
cfg['lash_color'] = (.16, .14, .12)


def build():
    add_hair((.40, .385, .36), .62)
    pl, li = fabric('cloth_sarong', 'plaid'), fabric('cloth_blouse', 'linen')
    # the sarong well inside the blouse is left out: it could only ever show through
    inside = (_cl['sarong_v'][_cl['sarong_F']][..., 2].min(1) > _cl['blouse_v'][-100:, 2].max() + .055)
    for q in ('sarong_F', 'sarong_UV'):
        _cl[q] = _cl[q][~inside]      # never show through
    for p, m in (('sarong', pl), ('blouse', li), ('strapR', li), ('strapL', li)):
        add_cloth(p, m, lod=.2 if p in ('sarong', 'blouse') else .5, dec=.7 if p in ('sarong', 'blouse') else 1)
