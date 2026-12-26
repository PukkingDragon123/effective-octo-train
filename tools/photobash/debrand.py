"""Take brand names, logos and label text off the scanned (CC0) props: the marks are masked and filled in from the
scan around them, nothing is painted.    python3 tools/photobash/debrand.py [--only cement_bag,...] [--sheet out.jpg]   (needs opencv)
"""
import io, json, os, struct, sys
import cv2
import numpy as np
from PIL import Image

P = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'props'))
# file -> [(picture name part, [(x0, y0, x1, y1 as fractions, mode, threshold)])]
# mode: diff (differs from the area's own colour), bright, dark, fill (the whole area), clone (cover it with another clean
# area of the same scan, given in place of the threshold)
JOBS = {
    'cement_bag.glb': [('diff', [(.06, .04, .39, .13, 'diff', 26), (.58, .03, .91, .13, 'diff', 26), (.07, .18, .59, .5, 'diff', 26),
                                 (.06, .585, .58, .945, 'diff', 26), (.665, .42, .775, .945, 'diff', 26), (.8, .41, .905, .93, 'diff', 26)])],
    'propane_tank.glb': [('diff', [(.27, .48, .39, .6, 'diff', 40)])],
    'polyhaven/leather_cleaner_can.glb': [('diff', [(.03, .605, .888, .985, 'clone', (.03, .4, .888, .59))])],
    'polyhaven/cleaner_tin_01.glb': [('diff', [(.38, .685, .62, .745, 'bright', 60), (.02, .84, .34, .985, 'dark', 40), (.385, .895, .625, 1, 'fill', 0),
                                               (.7, .85, .9, .99, 'fill', 0), (.02, .03, .34, .33, 'dark', 60)]),
                                     ('nor', [(.72, .86, .87, .98, 'fill', 0)])],
    'polyhaven/small_plastic_torch.glb': [('diff', [(.04, .68, .33, .78, 'dark', 26)])],
    'polyhaven/tire_pump.glb': [('diff', [(.55, .5, .605, .955, 'dark', 22)])],
    'polyhaven/wall_clock.glb': [('diff', [(.22, .58, .325, .66, 'dark', 16)])],
    'polyhaven/vintage_lighter.glb': [('diff', [(.04, .42, .32, .53, 'diff', 14)]), ('nor', [(.05, .43, .31, .535, 'diff', 5)])],
    'multi_cleaner_5_litre.glb': [('diff', [(.045, .615, .305, .935, 'fill', 0), (.425, .71, .695, .93, 'fill', 0), (.785, .8, .86, .895, 'fill', 0)])],
    'polyhaven/multi_cleaner_bottle.glb': [('diff', [(.01, .572, .283, .99, 'diff', 16), (.283, .715, .5, .99, 'diff', 16)])],
    'polyhaven/can_rusted.glb': [('diff', [(.09, .665, .92, .975, 'clone', (.09, .552, .92, .66))])],
    'polyhaven/propane_torch.glb': [('diff', [(.09, .38, .31, .93, 'bright', 34), (.37, .5, .5, .64, 'diff', 40)])],
    'polyhaven/portable_cassette_player.glb': [('diff', [(.015, .5, .33, .8, 'bright', 50)])],
}


def clean(a, areas):
    H, W = a.shape[:2]
    for x0, y0, x1, y1, mode, t in areas:
        X0, Y0, X1, Y1 = int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)
        if mode == 'clone':
            c = a[int(t[1] * H):int(t[3] * H), int(t[0] * W):int(t[2] * W), :3]
            c = cv2.resize(c, (X1 - X0, c.shape[0]), interpolation=cv2.INTER_CUBIC)
            n = (Y1 - Y0) // c.shape[0] + 1  # stacked, every other one upside down, so the edges meet
            a[Y0:Y1, X0:X1, :3] = np.vstack([c if i % 2 else c[::-1] for i in range(n)])[:Y1 - Y0]
            continue
        r = a[Y0:Y1, X0:X1, :3].astype(np.int16)
        med = np.median(r.reshape(-1, 3), axis=0)
        d = r - med
        m = {'diff': np.abs(d).max(2) > t, 'bright': d.max(2) > t, 'dark': d.min(2) < -t, 'fill': np.ones(r.shape[:2], bool)}[mode]
        k = max(5, W // 200) | 1
        m = cv2.dilate(m.astype(np.uint8), np.ones((k, k), np.uint8), iterations=1)
        pad = 24
        A0, B0, A1, B1 = max(0, Y0 - pad), max(0, X0 - pad), min(H, Y1 + pad), min(W, X1 + pad)
        full = np.zeros((A1 - A0, B1 - B0), np.uint8)
        full[Y0 - A0:Y1 - A0, X0 - B0:X1 - B0] = m
        src = a[A0:A1, B0:B1, :3].copy()
        out = cv2.inpaint(src, full, 4, cv2.INPAINT_TELEA).astype(np.float32)
        # the scan's own grain back over the filled places, from the clean part of the same area
        soft = cv2.GaussianBlur(src, (0, 0), 3).astype(np.float32)
        grain = np.where(full[..., None] > 0, 0, np.clip(src.astype(np.float32) - soft, -9, 9))
        g = grain + np.roll(np.roll(grain, src.shape[0] // 3, 0), src.shape[1] // 3, 1) * (full[..., None] > 0)
        out = np.where(full[..., None] > 0, out + g, src)
        a[A0:A1, B0:B1, :3] = np.clip(out, 0, 255).astype(np.uint8)
    return a


def main():
    sheet = []
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    for f, jobs in JOBS.items():
        if only and not any(o in f for o in only):
            continue
        path = os.path.join(P, f)
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        j = json.loads(b[20:20 + n])
        body = b[28 + n:]
        # a meshopt-compressed view keeps its real bytes where the extension says; its own offsets describe an empty fallback buffer
        where = [v.get('extensions', {}).get('EXT_meshopt_compression', v) for v in j['bufferViews']]
        assert all(w.get('buffer', 0) == 0 for w in where), f
        parts = [body[w.get('byteOffset', 0):w.get('byteOffset', 0) + w['byteLength']] for w in where]
        for im in j['images']:
            for key, areas in jobs:
                if key not in im['name'] or (key == 'diff' and 'nor' in im['name']):
                    continue
                pic = Image.open(io.BytesIO(parts[im['bufferView']]))
                arr = np.array(pic.convert('RGBA' if 'A' in pic.getbands() else 'RGB'))
                before = Image.fromarray(arr[..., :3].copy())
                out = Image.fromarray(clean(arr, areas))
                buf = io.BytesIO()
                out.save(buf, 'WEBP' if im['mimeType'].endswith('webp') else 'PNG', quality=90, method=6)
                parts[im['bufferView']] = buf.getvalue()
                sheet.append((before, out.convert('RGB'), f + ' ' + im['name']))
        off, blob = 0, b''
        for w, p in zip(where, parts):
            w['byteOffset'], w['byteLength'] = off, len(p)
            p += b'\0' * (-len(p) % 4)
            blob += p
            off += len(p)
        j['buffers'][0]['byteLength'] = len(blob)
        head = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
        head += b' ' * (-len(head) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head
                               + struct.pack('<II', len(blob), 0x004E4942) + blob)
        print(f, len(b), '->', 28 + len(head) + len(blob))
    if '--sheet' in sys.argv:
        o = Image.new('RGB', (1800, 300 * ((len(sheet) + 2) // 3)))
        for i, (x, y, _) in enumerate(sheet):
            for q, im in enumerate((x, y)):
                o.paste(im.resize((298, 298)), ((i % 3) * 600 + q * 300, (i // 3) * 300))
        o.save(sys.argv[sys.argv.index('--sheet') + 1], quality=85)


if __name__ == '__main__':
    main()
