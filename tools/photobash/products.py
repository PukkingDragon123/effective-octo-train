"""Product pictures with no brand and no words: only the real photo (owner's rule), sharp, at its own resolution.

    python3 -I tools/photobash/fetch.py --raw <raw> --only st_corn,st_prawn,...
    python3 tools/photobash/products.py --raw <raw>

Overwrites the printed/<kind>__<variant>.webp of every product and its manifest entry. The cut-out edge of a
crisp bag comes from the bag that was there before. printed.py still makes everything that is not a product.
"""
import argparse, json, os
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'textures')
# kind:variant -> (source photo, aspect w/h, focus x, focus y, zoom)
ITEMS = {
    'drink_label:energy': ('st_ginger', 768 / 288, .5, .45, 1), 'drink_label:energy_red': ('st_chili', 768 / 288, .5, .45, 1),
    'drink_label:soda_red': ('st_strawberry', 768 / 288, .6, .5, 1), 'drink_label:soda_green': ('st_lime', 768 / 288, .5, .5, 1),
    'snack_bag:corn': ('st_corn', .7, .42, .45, 1.35), 'snack_bag:prawn': ('st_prawn', .7, .5, .5, 1), 'snack_bag:squid': ('st_squid', .7, .26, .5, 1.25),
    'noodle_cup:tomyum': ('st_tomyum', 3, .45, .5, 1.3), 'noodle_cup:pork': ('st_pork_noodle', 3, .5, .55, 1.15),
    'cigarette_pack:plaifah': ('st_sunset_sky', 320 / 448, .5, .5, 1), 'cigarette_pack:khwanthian': ('st_candles', 320 / 448, .5, .4, 1),
    'betel_pack:nokkaew': ('st_parrot', 1, .5, .4, 1), 'incense_box:jetdao': ('st_incense', 512 / 320, .5, .93, 1),
    'candle_pack:dokbua': ('st_lotus', 448 / 320, .5, .6, 1.1),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', required=True)
    a = ap.parse_args()
    path = os.path.join(OUT, 'manifest.json')
    text = open(path).read()
    man = json.loads(text)
    man_p = man.get('printed', man)
    kinds = {k.split(':')[0] for k in ITEMS}
    for key in [k for k in man_p if k.split(':')[0] in kinds]:
        spec = ITEMS.get(key)
        if not spec:
            raise SystemExit(f'no photo for {key}')
        sid, aspect, fx, fy, zoom = spec
        im = Image.open(os.path.join(a.raw, sid, 'photo.jpg')).convert('RGB')
        W, H = im.size
        w = min(W, H * aspect) / zoom
        h = w / aspect
        x = min(max(fx * W - w / 2, 0), W - w)
        y = min(max(fy * H - h / 2, 0), H - h)
        long = min(1024, max(256, int(max(w, h) * 1.25)))
        size = (long, round(long / aspect)) if aspect >= 1 else (round(long * aspect), long)
        out = im.resize(size, Image.LANCZOS, box=(x, y, x + w, y + h)).filter(ImageFilter.UnsharpMask(0.8, 60, 2))
        e = man_p[key]
        dst = os.path.join(OUT, e['file'])
        if e.get('alpha'):
            old = Image.open(dst)
            if old.mode == 'RGBA':
                out.putalpha(old.getchannel('A').resize(size, Image.LANCZOS))
        out.save(dst, 'WEBP', quality=88, method=6)
        e['px'], e['bytes'] = list(size), os.path.getsize(dst)
        print(key, size, e['bytes'])
    open(path, 'w').write(json.dumps(man, ensure_ascii=False, indent=1 if text.startswith('{\n "') else 2 if text.startswith('{\n  "') else None, sort_keys=False) + ('\n' if text.endswith('\n') else ''))


if __name__ == '__main__':
    main()
