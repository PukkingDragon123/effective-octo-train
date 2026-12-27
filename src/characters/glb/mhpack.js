// Runtime MakeHuman character pack (built by tools/characters/build_mh.py + textures.py):
//   public/assets/characters/mh/mh.json + mh.bin   bodies, morphs, fitted proxies, clothing shells
//   public/assets/characters/mh/tex/               skins, hair cards, parts atlas, eyes (manifest.json)
// Everything is CC0 MakeHuman / community assets (docs/credits/characters.md).
//
// The pack holds a neutral T-posed body (B0) plus one T-posed MakeHuman body per cast member /
// background archetype as int16 deltas, the Quaternius-named joints of every body, sparse morphs
// (ARKit face units, face-detail axes, the ghost "uncanny"), and proxies (eyes, brows, lashes,
// teeth, tongue, hair styles, LOD bodies, clothing shells) bound to base vertices so they refit to
// any blended body (see mhperson.js).
import { unpack } from '../../core/packed.js';
import { laterFile } from '../../render/laterFiles.js';
import * as THREE from 'three';
import { streamingOn, streamTexture } from '../../render/textureStream.js';

export const MH = { ready: false, meta: null, buf: null, tex: null, error: null };
let _loading = null;

const assetURL = (p) => new URL(p, document.baseURI).href;
const TYPES = { f32: Float32Array, i16: Int16Array, u16: Uint16Array, u32: Uint32Array, u8: Uint8Array, i8: Int8Array };

/** typed view of a bin section {o, n, t} */
export function arr(d) {
  if (!d) return null;
  const T = TYPES[d.t];
  return new T(MH.buf, d.o, d.n);
}

/** images of one size decoded into the layers of a texture array (one sampler for many maps) */
async function loadArray(files, dir, w, h, ch, repeat, srgb = false) {
  const data = new Uint8Array(w * h * ch * files.length);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < files.length; i++) {
    const r = await fetch(assetURL(dir + files[i]));
    if (!r.ok) throw new Error('missing ' + files[i]);
    const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    g.clearRect(0, 0, w, h);
    g.drawImage(b, 0, 0, w, h);
    b.close?.();
    const px = g.getImageData(0, 0, w, h).data, o = i * w * h * ch;
    if (ch === 4) data.set(px, o);
    else for (let k = 0; k < w * h; k++) data[o + k] = px[k * 4];
  }
  const t = new THREE.DataArrayTexture(data, w, h, files.length);
  t.format = ch === 4 ? THREE.RGBAFormat : THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.unpackAlignment = 1;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const texCache = new Map();
/** fabric detail maps in public/assets/characters/fabric (fabric_<name>.jpg) */
export const PRINTS = ['sarong', 'check', 'jacquard', 'gingham'];
export const FABRICS = ['jersey', 'poplin', 'linen', 'denim', 'herringbone', 'satin', 'leather'];
// decode off the main thread (createImageBitmap: flipped, straight alpha, raw colours) so neither the
// load nor the first GPU upload of a 2048 skin stalls a frame; <img> TextureLoader as the fallback
const BITMAP_OK = typeof createImageBitmap === 'function' && typeof fetch === 'function' &&
  !(typeof navigator !== 'undefined' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent || '') && !(Number((navigator.userAgent.match(/Version\/(\d+)/) || [])[1]) >= 17));
const decodeFlipped = (b) => (b ? createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null);
function setupTex(t, srgb, repeat = false) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
function loadTexImg(url, srgb, file, repeat = false) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (t) => resolve(setupTex(t, srgb, repeat)),
      undefined,
      () => { console.warn('[characters-mh] texture failed', file); resolve(null); },
    );
  });
}
/** a tileable photo from public/assets/characters/fabric (repeat wrapping, cached) */
export function loadFabricTex(file, srgb = true) { return loadTex(file, srgb, 'assets/characters/fabric/', true); }
function loadTex(file, srgb = true, dir = 'assets/characters/mh/tex/', repeat = false) {
  const url = assetURL(dir + file);
  if (texCache.has(url)) return texCache.get(url);
  const p = !BITMAP_OK
    ? loadTexImg(url, srgb, file, repeat)
    : (streamingOn ? Promise.resolve(laterFile(url)) : fetch(url).then((r) => (r.ok ? r.blob() : null)).then(decodeFlipped))
        .then((img) => {
          if (!img) throw new Error('missing');
          const t = new THREE.Texture(streamingOn ? null : img);
          t.flipY = false; // flipped by createImageBitmap (same orientation as TextureLoader's flipY)
          t.premultiplyAlpha = false;
          t.name = file;
          // decoded when somebody who wears it comes near, always at full size (render/textureStream.js)
          if (streamingOn) streamTexture(t, { blob: img, flip: true, full: true });
          return setupTex(t, srgb, repeat);
        })
        .catch(() => loadTexImg(url, srgb, file, repeat));
  texCache.set(url, p);
  return p;
}

/** Load the pack once (json + bin + every texture). Resolves true, or false if the pack is missing. */
export function loadMHPack() {
  if (_loading) return _loading;
  _loading = (async () => {
    try {
      const [mr, br, tr] = await Promise.all([
        fetch(assetURL('assets/characters/mh/mh.json')),
        fetch(assetURL('assets/characters/mh/mh.bin')),
        fetch(assetURL('assets/characters/mh/tex/manifest.json')),
      ]);
      if (!mr.ok || !br.ok || !tr.ok) throw new Error('character pack missing (HTTP ' + [mr.status, br.status, tr.status].join('/') + ')');
      MH.meta = await mr.json();
      MH.buf = await unpack(await br.arrayBuffer());
      const man = await tr.json();
      const tex = { skins: {}, hair: null, head: null, parts: null, eye: null, rects: man.parts || {}, skinAvg: man.skinAvgLinear || {} };
      const jobs = [];
      for (const [k, f] of Object.entries(man.skins || {})) jobs.push(loadTex(f).then((t) => (tex.skins[k] = t)));
      jobs.push(loadTex(man.hair.atlas, false).then((t) => (tex.hair = t)));
      jobs.push(loadArray(man.head, 'assets/characters/mh/tex/', 2048, 1472, 4, false).then((t) => (tex.head = t)));
      // garments: baked relief maps, and photographed prints (CC0) for sarongs, checked cloths and blouses
      jobs.push(loadArray(man.garments, 'assets/characters/mh/tex/', 768, 768, 4, false).then((t) => (tex.garments = t)));
      jobs.push(loadArray(PRINTS.map((k) => 'print_' + k + '.webp'), 'assets/characters/print/', 512, 512, 4, true, true).then((t) => (tex.prints = t)));
      jobs.push(loadTex(man.partsFile || 'parts.webp').then((t) => (tex.parts = t)));
      jobs.push(loadTex(man.eye || 'eye.jpg').then((t) => (tex.eye = t)));
      // photographed fabric detail maps (greyscale, tileable; CC0 Poly Haven scans, see docs/credits)
      jobs.push(loadArray(FABRICS.map((k) => 'fabric_' + k + '.jpg'), 'assets/characters/fabric/', 1024, 1024, 1, true).then((t) => (tex.fabrics = t)));
      await Promise.all(jobs);
      MH.tex = tex;
      MH.ready = true;
      return true;
    } catch (e) {
      MH.error = e;
      console.warn('[characters-mh] MakeHuman pack unavailable:', e.message || e);
      return false;
    }
  })();
  return _loading;
}

/** body names available in the pack */
export function packBodies() {
  return MH.meta ? Object.keys(MH.meta.bodies) : [];
}
