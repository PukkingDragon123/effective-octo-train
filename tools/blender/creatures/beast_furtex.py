# fur locks for the beasts' cards (python3 beast_furtex.py out.png [size]): the same ray-cast strands as hhairtex.py, but clotted into pointed tufts,
# so a card still ends in points instead of a cut strip when it is only a few pixels wide
import sys, os
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
s = open(os.path.join(here, 'hhairtex.py')).read()
a, b = s.index('LOCKS = ['), s.index('\n', s.index('LOCKS = ['))
s = s[:a] + 'LOCKS = [(420, .100, 3.4, .05, 1.7), (300, .092, 3.8, .08, 1.7), (190, .080, 4.2, .10, 1.8), (110, .085, 3.4, .16, 1.8)]' + s[b:]
old = 'sub = R.uniform(-1, 1, (9 if k != 1 else 6, 1)) * w'
assert old in s
s = s.replace(old, "sub = (np.linspace(-.86, .86, (4, 3, 3, 4)[k]) + R.normal(0, .07, (4, 3, 3, 4)[k]))[:, None] * w")
exec(compile(s, 'hhairtex.py', 'exec'))
# the empty parts take the colour of the nearest hair: otherwise the smaller mip levels draw a black line round every lock
from scipy import ndimage as nd
im = np.asarray(Image.open(out)).copy(); al = im[..., 3] > 60
i = nd.distance_transform_edt(~al, return_distances=False, return_indices=True); fill = nd.gaussian_filter(im[i[0], i[1], :3].astype(np.float32), (6, 6, 0))
im[..., :3] = np.where(al[..., None], np.maximum(im[..., :3], 70), fill); im[..., 3] = np.maximum(im[..., 3], 8); Image.fromarray(im).save(out)      # never quite 0: decoders that premultiply would lose the colour there (black fringes)
