# ยายสปีด: ninety years of sun and work. Folds from the sculpted face, crepe skin, neck cords and wattle, veined bony hands.
limb_thin((('upperarm01', 'lowerarm01', .70, 'uarm'), ('lowerarm01', 'wrist', .74, 'farm'), ('upperleg01', 'lowerleg01', .74, 'thigh'), ('lowerleg01', 'foot', .72, 'shin')))
# what is left of the muscle hangs under the upper arms and behind the knees
for s in SIDES:
    t, d, r = along(J(f'upperarm01.{s}'), J(f'lowerarm01.{s}'))
    lowr = np.clip(-(r @ np.array([0, -.35, 1.0])) / (np.linalg.norm(r, axis=1) + 1e-9), 0, 1)
    v = v + np.array([0, -.25, -1.0]) * (.010 * lowr * gauss(t - .55, .28) * R['uarm'] * (np.sign(v[:, 0]) == np.sign(J(f'lowerarm01.{s}')[0])))[:, None]
bz = gauss(np.linalg.norm((v - (lm('browR') + lm('browL')) / 2) * np.array([0.6, 1, 1.4]), axis=1), 0.030)
face_transfer(low=0.18, high=1.8, blend=1 - 0.55 * bz)
h = np.zeros(len(v))
unit = np.linalg.norm(lm('eyeInR') - lm('eyeInL'))
om, _ = opening_mask()
# neck: two cords from the jaw to the collar bones, slack skin between them, rings of folds
ch, nk1 = lm('pog'), J('neck01')
front = sstep(-0.01, 0.03, v[:, 1] - J('neck02')[1])
nz = R['neck'] * front
for sx in (-1, 1):
    top = lm('chinR' if sx > 0 else 'chinL') * np.array([0.75, 0.80, 1]) + np.array([0, 0, -0.012])
    bot = np.array([sx * 0.016, nk1[1] + 0.045, nk1[2] - 0.012])
    top, bot = [np.array([p[0], surf([p[0], 0.5, p[2]], [0, -1, 0])[1], p[2]]) for p in (top, bot)]
    h += cords(top, bot, 0.0052, 0.0062) * (R['neck'] + R['head'] * 0.3 + R['torso'] * 0.5)
rings = np.sin((v[:, 2] + 0.006 * fbm(v, 45, 2, seed=4) + 0.35 * np.abs(v[:, 0]) * 0.3) * 2 * np.pi / 0.0105)
h += nz * (rings ** 3) * -0.0011
disp(h)
h = np.zeros(len(v))
h += hands_and_feet(1.15, 0.5)
dors = masks['back_L'] + masks['back_R']
h += veins(0.0015, 30, 3) * np.clip(dors + R['farm'] * 0.55 + R['foot'] * 0.5 + R['shin'] * 0.35, 0, 1)
limbs = np.clip(R['farm'] + R['hand'] + R['foot'] + R['shin'] + R['uarm'], 0, 1)
h += crepe(0.00085, 170, (0.8, 0.8, 2.6), 1, limbs * (1 - 0.7 * R['hand']))
h += crepe(0.0008, 150, (0.6, 1, 2.6), 2, np.clip(R['neck'] + R['torso'] * 0.8, 0, 1))
h += crepe(0.00030, 260, (1, 1, 1.5), 3, R['head'] * om * (1 - 0.5 * sstep(.2, .6, grp('scalp'))) * (1 - grp('ears')))
# lips drawn over the gums: uneven pleats running out from the mouth line
mc = (lm('lipUp') + lm('lipLo')) / 2
q = v - mc
rr = np.sqrt((q[:, 0] / 1.5) ** 2 + q[:, 2] ** 2)
an = np.arctan2(q[:, 2], q[:, 0] / 1.5)
ring = np.stack([np.cos(an) * 3.2, np.sin(an) * 3.2, rr * 45], 1)
pl = gauss(np.abs(fbm(ring, 1.0, 2, 0.6, 21)), 0.10)
h -= pl * 0.0010 * sstep(0.004, 0.008, rr) * (1 - sstep(0.012, 0.022, rr)) * R['head'] * (1 - sstep(.3, .8, grp('lips')))
disp(h, 2)
