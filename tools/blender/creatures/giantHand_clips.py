# giant hand: skeleton only (the fingers are posed in code by GlbHandRig in src/creatures/hand.js)
import json, numpy as np
CLIPS = {}; MATS = {'body': [('skin', 'A'), ('nail', 'A')]}; CARDS, LOD_CARD, LOD_PART = (), 1, {}; PREVIEW = {'body': ['A_base.png', 'A_base.png']}
def load_bones(d):
    q = json.load(open(d + '/../hand/joints2.json')); J = q['J']; B = [('arm', None, tuple(q['arm']), (0, 0, 0)), ('wrist', 'arm', (0, 0, 0), J['m'][0])]
    for f in 'imrpt': B += [(f'{f}{k + 1}', 'wrist' if k == 0 else f'{f}{k}', J[f][k], J[f][k + 1]) for k in range(3)]
    return [(n, p, h, t, (0, 1, 0)) for n, p, h, t in B]
