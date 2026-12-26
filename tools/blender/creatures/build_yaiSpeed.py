SCALE = 1.1
cfg['morphs'] = {
    'grin': lr('mouthSmile', 1.25) + lr('mouthStretch', .5) + lr('cheekSquint', .8) + lr('mouthUpperUp', .75) + lr('mouthLowerDown', .75) + lr('noseSneer', .35),
    'scream': lr('mouthStretch', .8) + lr('mouthLowerDown', .8) + lr('mouthUpperUp', .8) + lr('browInnerUp', 0) if 0 else lr('mouthStretch', .8) + lr('mouthLowerDown', .8) + lr('mouthUpperUp', .8) + lr('eyeWide', .8),
    'blink': lr('eyeBlink', 1.0),
}
cfg['body_dec'] = (1, .80, 1)
cfg['hide'] = cloaked(S_['bhead'][src.index('lowerleg01.R')][2] + .035, S_['bhead'][src.index('upperarm01.R')][2] - .085, ['sarong', 'blouse'])
cfg['eyelashes'] = False
cfg['lash_color'] = (.35, .33, .30)


def build():
    add_hair((.62, .58, .52), .6)
    pl, li = fabric('cloth_sarong', 'plaid'), fabric('cloth_blouse', 'linen')
    for p, m in (('sarong', pl), ('blouse', li), ('strapR', li), ('strapL', li)):
        add_cloth(p, m, lod=.2 if p in ('sarong', 'blouse') else .5, dec=.7 if p in ('sarong', 'blouse') else 1)
