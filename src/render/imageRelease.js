// Frees decoded images (ImageBitmap / <img>) once they are on the GPU of the game's renderer.
//
//   releaseAfterUpload(texture, reload)      one texture; reload() -> Promise<ImageBitmap | HTMLImageElement>
//   releaseGLTFImages(gltf, url)             every texture of a parsed .glb (reloads from the file itself)
//   bindImageRelease(renderer)               the game's renderer (installRendering calls it)
//
// Only for images nothing in JavaScript reads again: never a canvas that is redrawn, a picture drawn into
// a canvas, or a data texture (those are ignored). An image shared by several textures (clones included)
// stays until all of them are on the GPU, or can use the copy that is.
//
// If a freed image is wanted again it is loaded again by itself: the texture was disposed and used again,
// cloned with other wrapping, or drawn by a second renderer (the loading screen has its own). Its stand-in
// says `complete: false`, so three.js waits and asks again on the next frame. ?keepImages=1 turns this off.
import * as THREE from 'three';
import { RENDER_CAPS } from './caps.js';

const REC = new WeakMap(); // image or its stand-in -> rec
/** For tests: { freed, freedMB, restored, failed, waiting (still in memory) }. */
export const imageReleaseStats = { freed: 0, freedMB: 0, restored: 0, failed: 0, waiting: 0, restoredNames: [] };
const enabled = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('keepImages') === '1');

let drawing = 0; // > 0 while the game's own renderer draws or uploads
export function bindImageRelease(renderer) {
  if (!renderer || renderer.userData_imageRelease) return;
  renderer.userData_imageRelease = true;
  for (const name of ['render', 'initTexture']) {
    const f = renderer[name];
    renderer[name] = function (...a) {
      drawing++;
      try {
        return f.apply(this, a);
      } finally {
        drawing--;
      }
    };
  }
}

const releasable = (i) => !!i && ((typeof ImageBitmap !== 'undefined' && i instanceof ImageBitmap) || (typeof HTMLImageElement !== 'undefined' && i instanceof HTMLImageElement));

/** three.js keeps one GPU texture per image and per set of these (WebGLTextures getTextureCacheKey). */
function gpuKey(t, anisotropy = t.anisotropy) {
  return [t.wrapS, t.wrapT, t.wrapR || 0, t.magFilter, t.minFilter, anisotropy, t.internalFormat, t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.flipY, t.unpackAlignment, t.colorSpace].join();
}
/** The key it will have once its material compiles (crispTexture raises the anisotropy of mipmapped maps). */
function keyWhenDrawn(t) {
  const mip = t.magFilter !== THREE.NearestFilter && (t.minFilter === THREE.LinearMipmapLinearFilter || t.minFilter === THREE.NearestMipmapLinearFilter);
  return gpuKey(t, mip ? Math.max(t.anisotropy, RENDER_CAPS.maxAnisotropy) : t.anisotropy);
}
function onGPU(rec, key) {
  for (const k of rec.uploaded.values()) if (k === key) return true;
  return false;
}

/**
 * reload must give the same picture as the first time (size, flip, alpha, colour handling).
 * opts.onFree: called when the image is let go (drop it from your own cache there).
 */
export function releaseAfterUpload(texture, reload, opts = {}) {
  if (!enabled || !texture?.isTexture || typeof reload !== 'function') return texture;
  const img = texture.source?.data;
  if (!releasable(img)) return texture;
  let rec = REC.get(img);
  if (!rec) {
    // uploaded: texture -> its key on the GPU
    rec = { image: img, stub: null, plain: null, reload, onFree: new Set(), textures: new Set(), uploaded: new Map(), sources: new Set(), loading: false, timer: 0, back: 0, fails: 0, name: texture.name };
    REC.set(img, rec);
    imageReleaseStats.waiting++;
  }
  if (opts.onFree) rec.onFree.add(opts.onFree);
  watch(rec, texture);
  return texture;
}

const recOf = (t) => REC.get(t.source?.data);
const watched = new WeakSet();

function watch(rec, t) {
  rec.textures.add(t);
  rec.sources.add(t.source);
  if (watched.has(t)) return;
  watched.add(t);
  // what three.js gets when it binds the texture
  Object.defineProperty(t, 'image', {
    configurable: true,
    get() {
      const r = recOf(this);
      if (!r?.stub) return this.source.data;
      if (drawing && onGPU(r, gpuKey(this))) {
        this.source.dataReady = false; // share the copy on the GPU, nothing to send
        return r.plain;
      }
      this.source.dataReady = true;
      return r.stub;
    },
    set(v) {
      this.source.data = v;
    },
  });
  const before = t.onUpdate;
  t.onUpdate = function (tex) {
    before?.call(this, tex);
    const r = recOf(tex);
    if (!r || !drawing) return; // (another renderer took its own copy)
    r.textures.add(tex);
    r.uploaded.set(tex, gpuKey(tex));
    settle(r);
  };
  t.addEventListener('dispose', () => {
    const r = recOf(t);
    if (!r) return;
    r.textures.delete(t); // gone for good, or it comes back through onUpdate
    r.uploaded.delete(t);
    settle(r);
  });
  const clone = t.clone;
  t.clone = function () {
    const c = clone.call(this);
    const r = recOf(c);
    if (r) watch(r, c);
    return c;
  };
}

/** Free it a moment after the last upload (never inside the frame that is using it). */
function settle(rec) {
  if (rec.stub || rec.timer) return;
  rec.timer = setTimeout(() => {
    rec.timer = 0;
    if (rec.stub || !rec.uploaded.size) return;
    for (const t of rec.textures) {
      if (recOf(t) !== rec) rec.textures.delete(t), rec.uploaded.delete(t); // shows something else now
      else if (!rec.uploaded.has(t) && !onGPU(rec, keyWhenDrawn(t))) return;
    }
    if (rec.uploaded.size) free(rec);
  }, rec.back ? 3000 : 250); // (one that was wanted again stays a little longer)
}

function free(rec) {
  const img = rec.image;
  const width = img.naturalWidth || img.width || 0, height = img.naturalHeight || img.height || 0;
  rec.plain = { width, height };
  rec.stub = {
    width,
    height,
    get complete() {
      restore(rec);
      return false;
    },
  };
  rec.image = null;
  REC.delete(img);
  REC.set(rec.stub, rec);
  for (const s of rec.sources) if (s.data === img) s.data = rec.stub;
  for (const f of rec.onFree) f();
  img.close?.();
  imageReleaseStats.freed++;
  imageReleaseStats.waiting--;
  imageReleaseStats.freedMB += (width * height * 4) / 1048576;
}

function restore(rec) {
  if (rec.loading || !rec.stub || rec.fails > 5) return;
  rec.loading = true;
  rec.back++;
  Promise.resolve()
    .then(() => rec.reload())
    .then((img) => {
      if (!releasable(img)) throw new Error('no image');
      const stub = rec.stub;
      rec.stub = rec.plain = null;
      rec.image = img;
      rec.loading = false;
      rec.fails = 0;
      REC.delete(stub);
      REC.set(img, rec);
      for (const s of rec.sources) {
        if (s.data !== stub) continue;
        s.data = img;
        s.dataReady = true;
      }
      imageReleaseStats.restored++;
      imageReleaseStats.waiting++;
      if (imageReleaseStats.restoredNames.length < 80) imageReleaseStats.restoredNames.push(rec.name || '?');
      settle(rec);
    })
    .catch((e) => {
      imageReleaseStats.failed++;
      rec.fails++;
      console.warn('[render] could not load a freed image again:', rec.name, e?.message || e);
      setTimeout(() => (rec.loading = false), 1500 * rec.fails);
    });
}

// ---------------------------------------------------------------- .glb files
const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

/** The picture `index` of a .glb, decoded exactly as GLTFLoader does. */
async function glbImage(url, index) {
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const v = new DataView(buf);
  let json = null, bin = null;
  for (let o = 12; o + 8 <= buf.byteLength; ) {
    const len = v.getUint32(o, true), type = v.getUint32(o + 4, true);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, len)));
    else if (type === BIN_CHUNK) bin = o + 8;
    o += 8 + len;
  }
  const im = json.images[index];
  const bv = json.bufferViews[im.bufferView];
  const blob = new Blob([new Uint8Array(buf, bin + (bv.byteOffset || 0), bv.byteLength)], { type: im.mimeType });
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

/** Register every texture of a .glb loaded from `url` (embedded images only) and let go of the parser (it holds the whole file). */
export function releaseGLTFImages(gltf, url) {
  const parser = gltf?.parser;
  if (!enabled || !parser || typeof createImageBitmap !== 'function') return gltf;
  gltf.parser = null;
  const json = parser.json;
  const bySource = new Map();
  const add = (t, i) => {
    if (i === undefined || json.images?.[i]?.bufferView === undefined) return;
    if (!t.name && json.images[i].name) t.name = json.images[i].name;
    bySource.set(t.source, i);
    releaseAfterUpload(t, () => glbImage(url, i));
  };
  for (const [o, ref] of parser.associations) {
    if (!o?.isTexture || ref?.textures === undefined) continue;
    const def = json.textures[ref.textures];
    add(o, def.extensions?.EXT_texture_webp?.source ?? def.extensions?.EXT_texture_avif?.source ?? def.source);
  }
  // copies the loader made for a second UV set share the picture but are not in `associations`
  const seen = new Set();
  for (const s of gltf.scenes || []) s.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const k in m) if (m[k]?.isTexture && bySource.has(m[k].source)) add(m[k], bySource.get(m[k].source));
    }
  });
  return gltf;
}
