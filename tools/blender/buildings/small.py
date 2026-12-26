"""Everyday things modelled for every scene: the square plastic stool of every Thai noodle stall."""
import numpy as np
from tb import *
from parts import *


def stool(n=None):
    b = Builder(5)
    H, T, B_ = .44, .132, .178  # height, half width at the seat and at the feet

    def ring(a, hw, k=5.0):  # rounded square
        c, s = np.cos(a), np.sin(a)
        r = hw / (np.abs(c) ** k + np.abs(s) ** k) ** (1 / k)
        return c * r, s * r
    hw = lambda y: B_ + (T - B_) * (y / H) ** .85 + .010 * np.exp(-y / .012)

    # seat: raised rim, moulded concentric ribs, finger hole in the middle
    prof = [(.020, H - .030), (.021, H - .006), (.026, H - .001)]
    for i in range(3):
        r = .040 + i * .026
        prof += [(r, H - .001), (r + .004, H - .006), (r + .014, H - .006), (r + .018, H - .001)]
    prof += [(.121, H + .001), (.126, H + .005), (.131, H + .004), (T + .002, H - .004), (T + .003, H - .014)]
    P = np.array(prof)
    a = np.linspace(0, 2 * PI, 33)

    def seat(U, S):
        r = np.interp(S, np.arange(len(P)), P[:, 0])
        y = np.interp(S, np.arange(len(P)), P[:, 1])
        t = np.clip((r - .03) / .06, 0, 1)
        x, z = ring(U, r, 5)
        x0, z0 = np.cos(U) * r, np.sin(U) * r
        x, z = x0 + (x - x0) * t, z0 + (z - z0) * t
        return np.stack([x, y - .0025 * np.exp(-(r / .07) ** 2), z], 1)
    b.add('g:plastic', surf(a[::-1], np.arange(len(P)), seat), col=0xffffff, ao=.8)
    # shell: four faces, each cut by a tall arch so that only the corner legs reach the floor
    xs = np.concatenate([np.linspace(-1, -.66, 3), [-.655], np.linspace(-.58, .58, 9), [.655], np.linspace(.66, 1, 3)])

    def foot(x):
        ax = np.abs(x)
        return np.where(ax >= .657, 0, .06 + .245 * np.sqrt(np.clip(1 - (ax / .66) ** 3, 0, 1)))

    def face(X, S):
        y = foot(X) + (H - .012 - foot(X)) * S
        ang = X * PI / 4
        x, z = ring(ang, hw(y), 5)
        z = z - .003 * np.cos(np.clip(X, -1, 1) * PI * 4) * (np.abs(X) < .9)
        return np.stack([z, y, x], 1)
    for q in range(4):
        R = rot(0, q * PI / 2, 0)
        b.add('g:plastic', surf(xs, np.array([0, .02, .25, .6, 1]), face), (0, 0, 0), R, col=0xffffff, double=True, ao=1.1)
        # rolled lip round the cut-out and the feet
        X = np.concatenate([np.linspace(-1, -.66, 3), [-.655], np.linspace(-.58, .58, 9), [.655], np.linspace(.66, 1, 3)])
        L = face(X, X * 0) + [.0015, .003, 0]
        b.add('g:plastic', tube(L, .0042, 4, caps=False), (0, 0, 0), R, col=0xf0f0f0)
        # moulded X brace seen through the arch
        with b.at((0, 0, 0), R):
            b.add('g:plastic', box(.004, .035, .225, 0, .3), (.124, H - .072, 0), col=0xe0e0e0)
    return b.finish(near=.08, far=.6, rays=20, ground=0)


def build(n='stool'):
    return globals()[n]()
