# นางตานี: tall, serene, smooth as a banana stem. Collar bones, fine neck rings, long quiet hands.
unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
targets(('mouth/mouth-upperlip-volume-decr', .45), ('mouth/mouth-lowerlip-volume-decr', .4), ('mouth/mouth-scale-horiz-decr', .30), ('mouth/mouth-upperlip-height-decr', .35), ('mouth/mouth-lowerlip-height-decr', .30))
face_units(browInnerUp=.55, browOuterUp=.15, mouthSmile=.16)
close_lips(0.0011)
limb_thin((('upperarm01', 'lowerarm01', .84, 'uarm'), ('lowerarm01', 'wrist', .86, 'farm')))
om, _ = opening_mask()
h = np.zeros(len(v))
n1 = J('neck01')
for sx in (-1, 1):
    s = 'R' if sx > 0 else 'L'
    a, b = J(f'clavicle.{s}'), J(f'shoulder01.{s}')
    a, b = a + np.array([0, 0.02, 0.006]), b + np.array([0, 0.012, 0.004])
    h += cords(a, b, 0.0075, 0.0032) * R['torso']
    m0 = lm('jaw' + s) + np.array([0, -0.03, -0.01])
    p1 = np.array([sx * 0.013, 1.0, n1[2] - 0.006])
    p1[1] = surf(p1, [0, -1, 0])[1]
    h += cords(m0, p1, 0.0060, 0.0016) * R['neck']
# the three neck lines of a Thai beauty
for k, z in enumerate((0.022, 0.044, 0.064)):
    d = v[:, 2] - (n1[2] + z + 0.10 * (np.abs(v[:, 0])) - 0.004 * np.sin(v[:, 0] * 40 + k))
    h -= gauss(d, 0.0016) * 0.00045 * R['neck'] * (v[:, 1] > n1[1])
h += hands_and_feet(0.35, 0.25)
h += veins(0.00030, 28, 6) * np.clip(masks['back_L'] + masks['back_R'] + R['farm'] * 0.3 + R['foot'] * 0.5, 0, 1)
h += fbm(v, 30, 2, seed=12) * 0.0003 * R['head'] * om
disp(h, 3)


def stand(r):
    # she hangs: legs together and straight under her, arms fallen to the sides
    from hrig import RY, RX, unit, rot
    for q, sg in (('R', 1), ('L', -1)):
        a, b = J('upperleg01.' + q), J('foot.' + q)
        want = np.array([sg * .058, a[1] - .01, b[2]]) - a
        cur = b - a
        ax = np.cross(cur, want)
        r.rot('upperleg01_' + q, rot(ax, np.arcsin(np.linalg.norm(np.cross(unit(cur), unit(want))))))


repose(stand)
