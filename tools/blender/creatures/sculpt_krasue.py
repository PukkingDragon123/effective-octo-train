# กระสือ: twenty-four, beautiful, a little too thin. Only light work: fine folds, drawn neck tendons, wet lips.
unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
targets(('mouth/mouth-upperlip-volume-decr', .55), ('mouth/mouth-lowerlip-volume-decr', .5), ('mouth/mouth-scale-horiz-decr', .55), ('mouth/mouth-upperlip-height-decr', .45), ('mouth/mouth-lowerlip-height-decr', .35), ('mouth/mouth-cupidsbow-incr', .25), ('mouth/mouth-angles-up', .25))
face_units(browInnerUp=.75, mouthSmile=.10, eyeWide=.12)
close_lips(0.0007)
om, _ = opening_mask()
h = np.zeros(len(v))
n1 = J('neck01')
for sx in (-1, 1):   # sternomastoid cords, stretched by the weight hanging under the head
    m0 = lm('jawR' if sx > 0 else 'jawL') + np.array([0, -0.030, -0.006])
    p1 = np.array([sx * 0.014, 1.0, n1[2] - 0.012])
    p1[1] = surf(p1, [0, -1, 0])[1]
    h += cords(m0, p1, 0.0062, 0.0030) * np.clip(R['neck'] + R['torso'] * 0.5, 0, 1)
ring = 0.5 + 0.5 * np.cos(v[:, 2] * 2 * np.pi / 0.009)
h += gauss(v[:, 0], 0.0085) * R['neck'] * (v[:, 1] > n1[1]) * (0.0016 + 0.0005 * ring)
h += veins(0.00045, 34, 4) * np.clip(R['neck'] + R['torso'], 0, 1)
h += np.clip(1 - 0, 0, 1) * fbm(v, 30, 2, seed=2) * 0.0004 * R['head'] * om   # nobody's face is perfectly even
disp(h, 3)
