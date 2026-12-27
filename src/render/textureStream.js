// Texture streaming: pictures stay as their small compressed files (WebP / JPG / PNG bytes) and are decoded
// only when something that wears them comes near, at the size the screen can show from there; then they go to
// the GPU, a couple per frame, and the decoded copy is freed. What has not been near for a while leaves the GPU.
//
//   streamGLTF(loader)                 a GLTFLoader keeps embedded pictures compressed (call before loading)
//   dropParser(gltf)                   lets go of the parser (it holds the whole file)
//   forgetPictures(materials)          the file is unloaded: its pictures too
//   streamVariant(texture, draw)       a second texture of the same picture, changed by draw(bitmap) -> canvas after decoding
//   keepPictures(object)               its pictures stay on the GPU at full need, wherever it is; returns a function that ends it
//   hideUntilReady(parent)             whatever is added to `parent` later is drawn only once its pictures are there
//   streamTexture(texture, opts)       one texture from a Blob: { blob, flip, alpha, full, half, width, height }
//   texturesReady({ object, radius, timeout })   Promise: everything near the camera (or on `object`) is on the GPU
//   bindTextureStream(renderer, engine)          the game's renderer (installRendering calls it)
//
// opts.full: never reduced within FULL_NEAR metres (hands, faces, paper, monsters, dashboard). opts.half: at most half size on low / medium.
// Pictures with alpha (leaves, hair, flowers) stay at 2048 at least where that is needed; reducing keeps the colour
// bled under their transparent texels (measured in Chrome: createImageBitmap resizes unpremultiplied data as it is).
//
// Nothing in JavaScript may read the pixels of a streamed texture (texture.image is only { width, height }).
// Another renderer (the loading screen has its own) may use the textures: it gets the full picture a moment later.
// Drawn before it is there: a stand-in that does nothing (no glow, no shine), counted in textureStreamStats.late;
// that must stay 0 once a scene is on screen. ?keepImages=1 turns streaming off (everything decoded at load), for comparisons; it is
// also off in sandboxes stepped by a script. The whole game in stepped mode draws again when its pictures are in.
import { startPrograms, programsReady } from './programs.js';
import * as THREE from 'three';
import { crispTexture } from './caps.js';
import { settings } from '../core/Settings.js';

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const SUPPORTED = (() => {
  if (typeof createImageBitmap !== 'function' || typeof Blob === 'undefined' || typeof document === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/^((?!chrome|android).)*safari/i.test(ua)) return Number(ua.match(/Version\/(\d+)/)?.[1] || 0) >= 17;
  return true;
})();
// a sandbox stepped by a script (tools/shot.mjs) takes its frame at once: there every picture is decoded with its
// file, as three.js does by itself (?stream=1 streams there too)
const STEPPED = query.get('manual') === '1';
const PLAIN = query.get('keepImages') === '1' || (STEPPED && query.has('sandbox') && query.get('stream') !== '1');
/** False when the browser cannot decode with options, or in the modes above: loaders then decode as before. */
export const streamingOn = SUPPORTED && !PLAIN;

const FLOOR = 128; // smallest size worth keeping (px, longest side)
const DECODES = 6; // at the same time (the download of a picture that was not fetched yet counts too)
const READY_MAX = 48 << 20; // decoded bytes that may wait for their upload
const RANGE = 300; // metres: pictures of things nearer than this are kept, hidden or not; further off only what is drawn
const KEEP_S = 45; // seconds without need before a picture may leave the GPU
const BUDGET = { low: 160, medium: 340, high: 620, ultra: 1100 }; // MB of streamed textures on the GPU
const CAP = { low: 512, medium: 1024, high: 2048, ultra: 4096 }; // longest side unless opts.full
const FULL_NEAR = 12; // metres: opts.full pictures are at full size from here on
const SCAN_MS = 0.7; // per frame, looking for who needs what
const NEAR = 0.45; // the eye never gets closer to a surface than this

export const textureStreamStats = {
  pictures: 0, onGPU: 0, gpuMB: 0, fullMB: 0, decodes: 0, uploads: 0, evicted: 0, failed: 0, waiting: 0, late: 0, lateSeen: 0, lateNames: [], held: [], biggestUploadMB: 0, passMs: 0,
  covered: () => false, // set by installRendering: true while the screen is black (a stand-in then counts in late, not in lateSeen)
  // lateNames: [name, when, camera x, z, covered]; held: [spawned thing, pictures missing, when, metres from the eye, screen covered, seconds until shown]
};

const BY = new WeakMap(); // THREE.Source -> rec
const all = new Set();
let renderer = null, engine = null, drawing = 0, passNo = 0, now = 0, boostUntil = 0;
const preset = () => settings.get('graphicsPreset') || 'medium';

// ---------------------------------------------------------------- pictures
/** Size and alpha from the first bytes of a WebP, PNG or JPG. */
export function imageHeader(buffer) {
  const v = buffer instanceof ArrayBuffer ? new DataView(buffer) : new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const tag = (o) => v.getUint32(o);
  if (v.byteLength < 30) return null;
  if (tag(0) === 0x52494646 && tag(8) === 0x57454250) {
    const kind = tag(12);
    if (kind === 0x56503820) return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, alpha: false };
    if (kind === 0x5650384c) {
      const b = v.getUint32(21, true);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, alpha: !!((b >> 28) & 1) };
    }
    if (kind === 0x56503858) return { width: 1 + (v.getUint32(24, true) & 0xffffff), height: 1 + (v.getUint32(26, true) >>> 8), alpha: !!(v.getUint8(20) & 0x10) };
    return null;
  }
  if (tag(0) === 0x89504e47) return { width: tag(16), height: tag(20), alpha: v.getUint8(25) === 4 || v.getUint8(25) === 6 };
  if (v.getUint16(0) === 0xffd8) {
    for (let o = 2; o + 9 < v.byteLength; ) {
      const m = v.getUint16(o);
      if (m >= 0xffc0 && m <= 0xffcf && m !== 0xffc4 && m !== 0xffc8 && m !== 0xffcc) return { width: v.getUint16(o + 7), height: v.getUint16(o + 5), alpha: false };
      o += 2 + v.getUint16(o + 2);
    }
  }
  return null;
}

function gpuKey(t) {
  // three.js keeps one GPU texture per Source and per set of these (WebGLTextures getTextureCacheKey)
  return [t.wrapS, t.wrapT, t.wrapR || 0, t.magFilter, t.minFilter, t.anisotropy, t.internalFormat, t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.flipY, t.unpackAlignment, t.colorSpace].join();
}

/**
 * Give `texture` a streamed picture. blob: Blob, or a function -> Promise<Blob>. width / height / alpha: from
 * imageHeader() when known, otherwise read from the blob before the first decode.
 */
export function streamTexture(texture, { blob, width = 0, height = 0, alpha = false, flip = false, full = false, half = false, name = '', slots = [], draw = null }) {
  const source = new THREE.Source(null);
  const rec = {
    source, blob, width, height, alpha, flip, full, half, draw, name: name || texture.name || '?',
    size: 0, // longest side on the GPU now (0: not there)
    want: 0, prio: 1e9, seen: 0, seenPass: 0, needPx: 0, near: 1e9, // from the last scan
    loading: 0, bitmap: null, held: null, heldUntil: 0, fails: 0, retryAt: 0, bytes: 0, pins: 0, soft: 0, slots: new Set(slots), // slots: the material slots it is worn in
    textures: new Set(), keys: new Set(), stub: null, waiters: [],
  };
  rec.sticky = rec.missing = false;
  rec.stub = {
    width, height,
    // another renderer wants it: three.js waits while this is false and asks again on its next frame
    get complete() {
      hold(rec);
      return false;
    },
  };
  source.data = rec.stub;
  source.toJSON = () => ({ uuid: source.uuid, url: '' }); // (Material.clone writes its userData to JSON, textures included)
  BY.set(source, rec);
  all.add(rec);
  textureStreamStats.pictures++;
  textureStreamStats.fullMB += (width * height * 4) / 1048576;
  texture.source = source;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A streamed texture's picture with something done to it: draw(bitmap) -> canvas, run on every decoded copy.
 * Returns a new texture with the same settings, or null when `texture` is not streamed (then use its image).
 */
export function streamVariant(texture, draw) {
  const r = BY.get(texture?.source);
  if (!r) return null;
  const t = texture.clone();
  return streamTexture(t, { ...r, draw, slots: r.slots });
}

// What three.js gets when it uploads a texture. Everything else about Texture stays as it is.
if (streamingOn) {
  Object.defineProperty(THREE.Texture.prototype, 'image', {
    configurable: true,
    get() {
      const r = BY.get(this.source);
      if (!r) return this.source.data;
      if (!drawing) return r.held || r.stub;
      this.source.dataReady = true;
      track(r, this);
      if (r.bitmap) return r.bitmap; // being uploaded right now
      if (r.size && r.keys.has(gpuKey(this))) {
        this.source.dataReady = false; // another texture of this picture already sent it with the same settings
        return r.stub.width ? { width: r.gpuW, height: r.gpuH } : r.stub;
      }
      late(r, this);
      return standIn(r, this);
    },
    set(v) {
      this.source.data = v;
    },
  });
}

let ownDispose = false;
const tracked = new WeakMap(); // texture -> rec
function track(rec, t) {
  if (rec.textures.has(t)) return;
  rec.textures.add(t);
  if (!drawing) {
    crispTexture(t); // (its material would do this when it compiles, and send the picture a second time)
    if (rec.size && !rec.keys.has(gpuKey(t))) rec.missing = true; // another wrapping or colour space: needs its own copy
  }
  if (tracked.has(t)) return void tracked.set(t, rec);
  tracked.set(t, rec);
  t.addEventListener('dispose', () => {
    if (ownDispose) return;
    // thrown away by its owner: the GPU copy stays only while another texture uses it
    const r = tracked.get(t);
    r.textures.delete(t);
    if (!r.textures.size) r.sticky = false, (r.want = 0);
    const k = gpuKey(t);
    if (![...r.textures].some((o) => gpuKey(o) === k)) r.keys.delete(k);
    if (!r.keys.size) gone(r);
  });
}

function late(rec, t) {
  const why = !rec.seenPass ? 'never found' : !rec.size ? (rec.loading ? 'decoding' : rec.gone ? 'was removed' : 'not asked for') : 'another form';
  rec.sticky = !rec.seenPass; // no scan has found it (a screen quad, say): it stays once it is there
  rec.seen = now;
  rec.want = Math.max(rec.want, limitOf(rec));
  rec.missing = true;
  rec.prio = -1;
  textureStreamStats.late++;
  const covered = !engine?.time || textureStreamStats.covered();
  if (!covered) textureStreamStats.lateSeen++;
  if (textureStreamStats.lateNames.length < 300) textureStreamStats.lateNames.push(`${rec.name}@${(engine?.time ?? 0).toFixed(1)} ${eye.x.toFixed(0)},${eye.z.toFixed(0)}${covered ? ' covered' : ''} (${why}, ${rec.near < 1e8 ? Math.round(rec.near) + ' m' : 'distance unknown'})`);
}

// What a map does nothing with, by the slot it is worn in. Anything that adds light or lets it through: black.
const BLACK = ['emissiveMap', 'alphaMap', 'transmissionMap', 'clearcoatMap', 'sheenColorMap', 'lightMap', 'displacementMap', 'thicknessMap', 'iridescenceMap', 'envMap'];
const STAND_COLOUR = { clear: 'rgba(0,0,0,0)', black: '#000000', normal: '#8080ff', orm: '#ffd000', grey: '#808080', white: '#ffffff', colour: '#0b0b0c' };
function standKind(rec, t) {
  const has = (k) => rec.slots.has(k);
  if (BLACK.some(has) || /emis|glow/i.test(rec.name)) return 'black';
  if (rec.alpha) return 'clear';
  if (has('normalMap') || has('clearcoatNormalMap')) return 'normal';
  if (has('roughnessMap') || has('metalnessMap') || has('aoMap')) return 'orm'; // no occlusion, rough, no metal
  if (has('bumpMap')) return 'grey';
  if (has('specularMap')) return 'white';
  if (t.colorSpace === THREE.SRGBColorSpace) return 'colour';
  return /nor/i.test(rec.name) ? 'normal' : 'grey';
}
const STAND = new Map();
function standIn(rec, t) {
  const kind = standKind(rec, t);
  let c = STAND.get(kind);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 4;
    const g = c.getContext('2d');
    g.fillStyle = STAND_COLOUR[kind];
    g.fillRect(0, 0, 4, 4);
    STAND.set(kind, c);
  }
  return c;
}

/** Longest side this picture may have now. */
const UNKNOWN = 4096;
function limitOf(rec) {
  const p = preset(), own = Math.max(rec.width, rec.height);
  if (!own) return UNKNOWN; // not measured yet: ask for all of it, start() reads the size first
  if (rec.full) return own;
  if (rec.alpha) return Math.min(own, Math.max(2048, CAP[p] ?? 1024));
  if (rec.half && (p === 'low' || p === 'medium') && own > 512) return Math.min(own >> 1, CAP.high);
  // medium: a surface right in front of the eye may use its 2K picture while there is room for it (crisp up close)
  if (p === 'medium' && rec.near < 3 && textureStreamStats.gpuMB < BUDGET.medium * 0.8) return Math.min(own, 2048);
  return Math.min(own, CAP[p] ?? 1024);
}
/** `px` texels along the longest side -> the size to decode (own size halved a number of times). */
function levelFor(rec, px) {
  const own = Math.max(rec.width, rec.height), top = limitOf(rec);
  if (!own) return UNKNOWN;
  let s = own;
  while (s > top || (s / 2 >= px && s / 2 >= FLOOR)) s /= 2;
  return Math.max(1, Math.round(s));
}

/** Its own size, when the loader did not know it. */
async function measure(rec) {
  const blob = typeof rec.blob === 'function' ? await rec.blob() : rec.blob;
  const h = blob && imageHeader(await blob.slice(0, 262144).arrayBuffer());
  if (h) Object.assign(rec, h, { alpha: rec.alpha || h.alpha }), (rec.stub.width = h.width), (rec.stub.height = h.height);
  if (h) rec.want = Math.min(rec.want, limitOf(rec));
}

async function decode(rec, size) {
  if (!rec.width) await measure(rec);
  const blob = typeof rec.blob === 'function' ? await rec.blob() : rec.blob;
  if (!blob) throw new Error('no file');
  const own = Math.max(rec.width, rec.height);
  const opts = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (rec.flip) opts.imageOrientation = 'flipY';
  if (size && size < own) {
    opts.resizeWidth = Math.max(1, Math.round((rec.width * size) / own));
    opts.resizeHeight = Math.max(1, Math.round((rec.height * size) / own));
    opts.resizeQuality = 'high';
  }
  textureStreamStats.decodes++;
  const bmp = await createImageBitmap(blob, opts);
  if (!rec.draw) return bmp;
  try {
    return await createImageBitmap(rec.draw(bmp), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } finally {
    bmp.close();
  }
}

/** Another renderer draws it: the full picture stays in memory for a few seconds. */
function hold(rec) {
  rec.heldUntil = performance.now() + 5000;
  if (rec.held || rec.holding) return;
  rec.holding = true;
  decode(rec, 0).then((b) => {
    rec.held = b;
    const check = () => (performance.now() > rec.heldUntil ? (rec.held?.close?.(), (rec.held = null)) : setTimeout(check, 1500));
    setTimeout(check, 5000);
  }).catch((e) => console.error('[render] picture', rec.name, e?.message || e)).finally(() => (rec.holding = false));
}

// ---------------------------------------------------------------- decode queue and uploads
const ready = []; // recs with a decoded picture
let active = 0, readyBytes = 0;

function start(rec, size) {
  rec.loading = size;
  active++;
  (rec.width ? Promise.resolve() : measure(rec).then(() => rec.width && (size = levelFor(rec, size)))).then(() => decode(rec, size)).then((bmp) => {
    active--;
    if (!rec.width) (rec.width = rec.stub.width = bmp.width), (rec.height = rec.stub.height = bmp.height), (size = Math.max(bmp.width, bmp.height)), (rec.want = Math.min(rec.want, size));
    rec.fails = 0;
    rec.next = { bmp, size, bytes: bmp.width * bmp.height * 4 };
    readyBytes += rec.next.bytes;
    ready.push(rec);
  }).catch((e) => {
    active--;
    rec.loading = 0;
    rec.retryAt = performance.now() + 2000 * ++rec.fails;
    textureStreamStats.failed++;
    if (rec.fails === 1) console.error('[render] picture could not be decoded:', rec.name, e?.message || e);
    if (rec.fails > 3) settleWaiters(rec);
  });
}

const settleWaiters = (rec) => rec.waiters.splice(0).forEach((f) => f());

function upload(rec) {
  const { bmp, size, bytes } = rec.next;
  rec.next = null;
  readyBytes -= bytes;
  rec.loading = 0;
  if (!rec.textures.size) return bmp.close(), settleWaiters(rec); // nobody wears it any more
  const s = rec.source;
  ownDispose = true; // the size changes, and texture storage cannot: the old copy (or stand-in) goes first
  for (const t of rec.textures) t.dispose();
  ownDispose = false;
  rec.keys.clear();
  textureStreamStats.gpuMB -= rec.bytes / 1048576;
  rec.bytes = 0;
  rec.gpuW = bmp.width;
  rec.gpuH = bmp.height;
  rec.bitmap = s.data = bmp;
  s.needsUpdate = true;
  drawing++;
  try {
    for (const t of [...rec.textures]) {
      if (BY.get(t.source) !== rec) {
        rec.textures.delete(t); // shows something else now
        continue;
      }
      crispTexture(t);
      t.version++;
      const k = gpuKey(t);
      if (!rec.keys.has(k)) rec.bytes += bytes * (t.generateMipmaps ? 1.334 : 1);
      rec.keys.add(k);
      renderer.initTexture(t);
    }
  } finally {
    drawing--;
    rec.bitmap = null;
    s.data = rec.stub;
    bmp.close();
  }
  if (!rec.size) textureStreamStats.onGPU++;
  rec.size = size;
  rec.missing = false;
  rec.since = now;
  textureStreamStats.gpuMB += rec.bytes / 1048576;
  textureStreamStats.uploads++;
  textureStreamStats.biggestUploadMB = Math.max(textureStreamStats.biggestUploadMB, bytes / 1048576);
  settleWaiters(rec);
}

let sentBytes = 0;
/** Off the GPU (its bytes stay): the next need decodes it again. */
function gone(rec) {
  if (!rec.size) return;
  textureStreamStats.onGPU--;
  textureStreamStats.gpuMB -= rec.bytes / 1048576;
  rec.bytes = 0;
  rec.size = 0;
  rec.gone = true;
  rec.keys.clear();
}
function evict(rec) {
  ownDispose = true;
  for (const t of rec.textures) t.dispose();
  ownDispose = false;
  gone(rec);
  rec.textures.clear(); // the next scan finds the ones still in use
  textureStreamStats.evicted++;
}

const short = (r) => r.want > r.size || (r.missing && r.want > 0); // not on the GPU, too small, or not in every form in use
const needs = (r) => short(r) && !r.loading && performance.now() > r.retryAt && r.fails < 6;

function pump() {
  const boost = performance.now() < boostUntil;
  // uploads: one or two per frame; many while the screen is covered
  let left = boost ? 1e9 : 17 << 20, n = boost ? 24 : 2;
  // while playing a big one is followed by frames without any: a steady stream, never a row of slow frames
  if (!boost && sentBytes > 0) {
    sentBytes -= 6 << 20;
    n = 0;
  }
  if (ready.length > 1) ready.sort((a, b) => a.prio - b.prio);
  while (ready.length && n > 0) {
    const r = ready[0];
    if (left < (17 << 20) && r.next.bytes > left && !boost) break;
    ready.shift();
    left -= r.next.bytes;
    n--;
    if (!boost) sentBytes = r.next.bytes - (6 << 20);
    try {
      upload(r);
    } catch (e) {
      r.fails = 9;
      settleWaiters(r);
      console.error('[render] upload', r.name, e);
    }
  }
  // decodes: nearest first
  const slots = (boost ? DECODES * 2 : DECODES) - active;
  if (slots <= 0 || readyBytes > (boost ? READY_MAX * 3 : READY_MAX)) return;
  const list = [];
  for (const r of all) if (needs(r)) list.push(r);
  textureStreamStats.waiting = list.length + active + ready.length;
  if (!list.length) return;
  list.sort((a, b) => a.prio - b.prio);
  for (let i = 0; i < slots && i < list.length; i++) start(list[i], Math.max(list[i].want, list[i].size));
}

// ---------------------------------------------------------------- who needs what
const SLOTS = [
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap',
  'specularMap', 'lightMap', 'clearcoatMap', 'clearcoatNormalMap', 'sheenColorMap', 'transmissionMap', 'displacementMap', 'envMap', 'gradientMap', 'matcap',
];
const BUILTIN = new Set(Object.values(THREE.ShaderLib).flatMap((s) => Object.keys(s.uniforms || {})));
const extraNames = new WeakMap(); // uniforms object -> names that are not three's own

/** [[texture, rec, slot | null]] of a material: its own slots, then every texture in a shader uniform. */
function picturesOf(m, out = []) {
  const add = (t, slot) => {
    const r = t?.isTexture && BY.get(t.source);
    if (r) out.push([t, r, slot]);
  };
  for (const k of SLOTS) if (m[k]) add(m[k], k);
  const from = (u) => {
    if (!u) return;
    let names = extraNames.get(u);
    const count = Object.keys(u).length;
    if (!names || names.count !== count) {
      names = Object.keys(u).filter((k) => !BUILTIN.has(k));
      names.count = count;
      extraNames.set(u, names);
    }
    for (const k of names) {
      const v = u[k]?.value;
      if (v?.isTexture) add(v, null);
      else if (Array.isArray(v) && v[0]?.isTexture) for (const t of v) add(t, null);
    }
  };
  from(m.uniforms);
  from(m.userData?.uniforms);
  // what onBeforeCompile adds: from the compiled material, or asked for beforehand
  const made = renderer?.properties.has(m) && renderer.properties.get(m).uniforms;
  from(made || uniformsToCome(m));
  return out;
}

const SHADER_ID = {
  MeshDepthMaterial: 'depth', MeshDistanceMaterial: 'distanceRGBA', MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong',
  MeshToonMaterial: 'toon', MeshStandardMaterial: 'physical', MeshPhysicalMaterial: 'physical', PointsMaterial: 'points', SpriteMaterial: 'sprite', LineBasicMaterial: 'basic',
};
const toCome = new WeakMap(); // material -> uniforms its onBeforeCompile will add
/** The pictures of a material that was never drawn must be known too (skin and cloth of a new passenger, say). */
function uniformsToCome(m) {
  if (toCome.has(m)) return toCome.get(m);
  let u = null;
  const lib = THREE.ShaderLib[SHADER_ID[m.type]];
  if (lib && renderer && Object.hasOwn(m, 'onBeforeCompile')) {
    try {
      const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} };
      m.onBeforeCompile(shader, renderer);
      u = shader.uniforms;
    } catch (e) {
      console.warn('[render] pictures of', m.name || m.type, 'are only known once it is drawn:', e?.message || e);
    }
    pass && (pass.asked = true);
  }
  toCome.set(m, u);
  return u;
}

const density = new WeakMap(); // geometry -> Map(uv attribute -> uv units per local metre, a low estimate)
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
function uvPerMetre(geo, channel) {
  let m = density.get(geo);
  if (!m) density.set(geo, (m = new Map()));
  const name = channel ? 'uv' + channel : 'uv';
  if (m.has(name)) return m.get(name);
  const p = geo.attributes.position, u = geo.attributes[name], ix = geo.index;
  let out = 0;
  if (p?.array?.length && u?.array?.length) {
    const tris = Math.floor((ix ? ix.count : p.count) / 3), step = Math.max(1, Math.floor(tris / 240));
    const d = [];
    let total = 0;
    for (let t = 0; t < tris; t += step) {
      const i = ix ? ix.getX(t * 3) : t * 3, j = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, k = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
      A.fromBufferAttribute(p, i);
      B.fromBufferAttribute(p, j).sub(A);
      C.fromBufferAttribute(p, k).sub(A);
      const area = B.cross(C).length();
      const u0 = u.getX(i), v0 = u.getY(i);
      const uv = Math.abs((u.getX(j) - u0) * (u.getY(k) - v0) - (u.getX(k) - u0) * (u.getY(j) - v0));
      if (area > 1e-10 && uv > 1e-12) d.push([Math.sqrt(uv / area), area]), (total += area);
    }
    // the most stretched fifth of the surface decides: that is where a texel would show first
    d.sort((a, b) => a[0] - b[0]);
    let sum = 0;
    for (const [x, area] of d) if ((sum += area) >= total * 0.2) { out = x; break; }
  }
  m.set(name, out);
  return out;
}

/** Measures the UV density of a geometry now (its arrays may go later: slimGeometry.js). */
export const measureUV = (geo, channel = 0) => void uvPerMetre(geo, channel);

const eye = new THREE.Vector3(), local = new THREE.Vector3(), inv = new THREE.Matrix4();
/** [distance eye -> mesh (0 inside its box), world scale] */
function reach(o) {
  const e = o.matrixWorld.elements;
  const s = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
  const g = o.geometry;
  const bones = o.isSkinnedMesh && o.skeleton?.bones;
  if (bones?.length) {
    // where its bones are; its size: the first bone from its bind pose
    let d = 1e9;
    for (let i = 0; i < bones.length; i += 3) d = Math.min(d, local.setFromMatrixPosition(bones[i].matrixWorld).distanceToSquared(eye));
    inv.multiplyMatrices(bones[0].matrixWorld, o.skeleton.boneInverses[0]).multiply(o.bindMatrix);
    return [Math.max(0, Math.sqrt(d) - 0.5), inv.getMaxScaleOnAxis() || 1];
  }
  if (o.isInstancedMesh || o.isBatchedMesh) {
    const b = o.boundingSphere; // (three.js fills it in the first time it culls the mesh)
    return [b ? Math.max(0, local.copy(b.center).applyMatrix4(o.matrixWorld).distanceTo(eye) - b.radius * s) : 0, s || 1];
  }
  if (o.isPoints || o.isSprite || !g || !(s > 1e-9)) return [local.setFromMatrixPosition(o.matrixWorld).distanceTo(eye), s || 1];
  if (!g.boundingBox) {
    if (!g.attributes.position?.array?.length) return [0, s];
    g.computeBoundingBox();
  }
  inv.copy(o.matrixWorld).invert();
  local.copy(eye).applyMatrix4(inv);
  const d = g.boundingBox.distanceToPoint(local) * s;
  return [d, s];
}

let pxPerMetreAt1 = 900;
function visit(o, pass, near = false, shown = true) {
  if (!o.material || (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine)) return;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  let r = null;
  for (const m of o.customDepthMaterial ? [...mats, o.customDepthMaterial] : mats) {
    let pics = pass.mats.get(m);
    if (!pics) pass.mats.set(m, (pics = picturesOf(m)));
    if (!pics.length) continue;
    r ||= reach(o);
    if (r[0] > RANGE && !near && !shown) return;
    // what the eye could be looking at from less than half as far
    const d = near ? NEAR : Math.max(NEAR, r[0] * 0.45 - 0.6);
    for (const [t, rec, slot] of pics) {
      let px = 1e9;
      if (slot && o.isMesh && !o.isBatchedMesh) {
        const u = uvPerMetre(o.geometry, t.channel) * Math.max(Math.abs(t.repeat.x), Math.abs(t.repeat.y), 1e-3);
        if (u > 0) px = ((pxPerMetreAt1 / d) * r[1]) / u;
      }
      if (rec.full && r[0] < FULL_NEAR) px = 1e9;
      track(rec, t);
      if (slot) rec.slots.add(slot);
      if (rec.seenPass !== pass.no) (rec.seenPass = pass.no), (rec.needPx = 0), (rec.near = 1e9);
      if (px > rec.needPx) rec.needPx = px;
      if (r[0] < rec.near) rec.near = near ? 0 : r[0];
      pass.recs.add(rec);
    }
  }
}

function newPass() {
  const cam = engine.camera;
  cam.getWorldPosition(eye);
  const h = Math.max(1, engine.height * (engine.pixelRatio || 1));
  pxPerMetreAt1 = h / (2 * Math.tan(THREE.MathUtils.degToRad((cam.fov || 60) / 2)));
  // everything that is not part of the world (vehicles, people, creatures) counts wherever it is, hidden or not
  const stack = [];
  for (const o of engine.scene.children) stack.push(o, o.name === 'world' ? o.visible : 2);
  return { no: ++passNo, mats: new Map(), recs: new Set(), stack };
}
function endPass(pass) {
  for (const r of pass.recs) {
    r.want = levelFor(r, r.needPx);
    r.prio = r.near;
    r.seen = now;
  }
  const budget = BUDGET[preset()] ?? 420;
  // pictures nobody near needs: gone after a while, sooner when the GPU is filling up
  const idle = [];
  for (const r of all) {
    if (r.pins > 0 || r.soft > 0) {
      r.seen = now;
      if (r.seenPass !== pass.no) r.want = 0, (r.prio = 1);
      r.want = Math.max(r.want, pinned(r));
    } else if (r.seenPass === pass.no) r.sticky = false;
    else if (r.sticky) continue;
    else r.want = 0;
    if (r.size && r.seen < now - (textureStreamStats.gpuMB > budget ? 6 : KEEP_S)) idle.push(r);
  }
  idle.sort((a, b) => a.seen - b.seen);
  for (const r of idle.slice(0, 40)) evict(r);
  // still too full: pictures that are larger than needed from here are sent again smaller
  if (textureStreamStats.gpuMB > budget) {
    const big = [...pass.recs].filter((r) => r.size >= r.want * 2 && !r.loading && !r.next && now - (r.since || 0) > 10).sort((a, b) => b.near - a.near);
    for (const r of big.slice(0, 6)) start(r, r.want);
  }
}

const recsOf = (object, out = new Map()) => {
  object.traverse((o) => {
    for (const m of o.material ? [].concat(o.material) : []) for (const [t, r, slot] of picturesOf(m)) {
      if (slot) r.slots.add(slot);
      out.set(t, r);
    }
  });
  return out;
};

const pinned = (r) => (r.pins > 0 ? limitOf(r) : Math.min(limitOf(r), preset() === 'low' || preset() === 'medium' ? 1024 : 2048));
/**
 * Keep the pictures of `object` on the GPU, wherever it is. soft: it is needed later, a smaller size is enough
 * until then. Returns a function that ends it.
 */
export function keepPictures(object, { soft = false } = {}) {
  if (!streamingOn || !object) return () => {};
  const list = new Set(), k = soft ? 'soft' : 'pins';
  for (const [t, r] of recsOf(object)) {
    track(r, t);
    if (!list.has(r)) r[k]++;
    list.add(r);
    r.seen = now;
    r.want = Math.max(r.want, pinned(r));
    r.prio = 1;
  }
  let on = true;
  return () => {
    if (on) for (const r of list) r[k]--;
    on = false;
  };
}

// ---- spawned things: never drawn with a stand-in
const OWN = new Set(['taxi', 'motorcycle']); // what Ton sits in or on: held only while the screen is black, or his hands would float over an empty road
const newcomers = [], hidden = []; // hidden: { root, recs, masks: [[mesh, its layers]], left }
/** Whatever is added to `parent` from now on is drawn only when all its pictures are on the GPU (3 s at most). */
export function hideUntilReady(parent) {
  if (streamingOn) parent.addEventListener('childadded', (e) => newcomers.push(e.child));
}
function checkNewcomers(dt) {
  while (newcomers.length) {
    const root = newcomers.pop();
    if (!root.parent || root.name === 'world' || hidden.some((h) => h.root === root)) continue; // (the world is waited for as a whole, texturesReady)
    const recs = new Set();
    for (const [t, r] of recsOf(root)) {
      track(r, t);
      if (r.size && !r.missing) continue;
      recs.add(r);
      r.want = Math.max(r.want, limitOf(r));
      r.prio = 0;
      r.seen = now;
    }
    startPrograms(root);
    if (!recs.size && programsReady(root)) continue;
    const masks = [];
    root.traverse((o) => {
      if (o.isMesh || o.isPoints || o.isSprite) masks.push([o, o.layers.mask]), (o.layers.mask = 0);
    });
    let entry = null;
    if (textureStreamStats.held.length < 200) textureStreamStats.held.push((entry = [root.name || root.type, recs.size, +(engine.time ?? 0).toFixed(1), Math.round(local.setFromMatrixPosition(root.matrixWorld).distanceTo(eye)), !engine.time || textureStreamStats.covered(), 0]));
    hidden.push({ root, recs, masks, entry, t0: now, left: 3 });
  }
  for (let i = hidden.length - 1; i >= 0; i--) {
    const h = hidden[i];
    const open = [];
    for (const r of h.recs) if ((!r.size || r.missing) && r.fails < 4) open.push(r), (r.seen = now), (r.want ||= limitOf(r)), (r.prio = 0);
    // behind the loading screen or a full fade nobody sees it missing: that time does not count (20 s at most)
    const dark = !engine.time || textureStreamStats.covered();
    if (!dark && OWN.has(h.root.name)) h.left = 0;
    const wait = open.length || !programsReady(h.root);
    if (wait && (dark && (h.dark = (h.dark || 0) + dt) < 20 ? true : (h.left -= dt) > 0)) continue;
    if (open.length) console.error(`[render] shown without all its pictures: ${h.root.name || h.root.type}, ${open.length} of ${h.recs.size}:`, open.slice(0, 6).map((r) => `${r.name} ${r.size}/${r.want}${r.loading ? ' decoding' : ''}${r.missing ? ' other form' : ''}`).join(', '));
    for (const [o, mask] of h.masks) if (o.layers.mask === 0) o.layers.mask = mask;
    hidden.splice(i, 1);
    if (h.entry) h.entry[5] = +Math.max(0.01, now - h.t0).toFixed(2);
  }
}

let pass = null, rest = 0, lastReal = 0;
/** Once per frame, after everything has moved and before the frame is drawn. */
export function updateTextureStream(dt = 1 / 60) {
  if (!streamingOn || !renderer || !engine) return;
  now += dt;
  const real = performance.now(), passed = Math.min(dt, 1 / 30, (real - lastReal) / 1000); // (a stalled frame, or a script stepping faster than time, is not waiting)
  lastReal = real;
  if (newcomers.length || hidden.length) checkNewcomers(passed);
  if (!pass) {
    if ((rest -= dt) <= 0) pass = newPass();
  } else {
    const st = pass.stack, t0 = performance.now(), ms = t0 < boostUntil ? 8 : SCAN_MS;
    for (let n = 1; st.length; n++) {
      if ((n % 32 === 0 || pass.asked) && performance.now() - t0 > ms) break;
      pass.asked = false;
      const shown = st.pop(), o = st.pop(), vis = shown === 2 ? 2 : shown && o.visible;
      visit(o, pass, false, vis);
      for (let i = o.children.length - 1; i >= 0; i--) st.push(o.children[i], vis);
    }
    pass.ms = (pass.ms || 0) + performance.now() - t0;
    if (!st.length) {
      textureStreamStats.passMs = +pass.ms.toFixed(1);
      endPass(pass);
      pass = null;
      rest = 0.2;
    }
  }
  pump();
}

/** Upload as fast as possible for `s` seconds (the screen is covered: loading, a cut to black). */
export function boostTextureStream(s = 1) {
  boostUntil = Math.max(boostUntil, performance.now() + s * 1000);
}

/**
 * Resolves (true, or false after `timeout` s) once the pictures of everything within `radius` metres of the
 * camera, or all of `object` at full need, are on the GPU. Also works while the engine is not running.
 */
export async function texturesReady({ object = null, radius = 60, timeout = 8, boost = true } = {}) {
  if (!streamingOn || !renderer || !engine) return true;
  const t0 = performance.now(), left = () => timeout * 1000 - (performance.now() - t0);
  let last = -1, engineRuns = false;
  for (let round = 0; round < 3; round++) { // (a compiled material can show pictures the first look could not see)
    const p = newPass();
    if (object) {
      object.updateWorldMatrix(true, true);
      object.traverse((o) => visit(o, p, true));
    } else {
      engine.scene.updateMatrixWorld();
      engine.scene.traverse((o) => visit(o, p));
    }
    const list = [];
    for (const r of p.recs) {
      if (!object && r.near > radius) continue;
      r.want = Math.max(r.want, levelFor(r, r.needPx));
      r.prio = object ? 0 : r.near;
      r.seen = now;
      if (short(r) && r.fails < 4) list.push(r);
    }
    if (!object) for (const r of all) if (r.want > 0 && !p.recs.has(r) && short(r) && r.fails < 4) list.push(r); // drawn by something no scan sees
    if (!list.length) return true;
    if (list.length === last && round) break;
    last = list.length;
    const done = Promise.all(list.map((r) => new Promise((ok) => r.waiters.push(ok))));
    let over = false;
    done.then(() => (over = true));
    const f0 = engine.frame;
    while (!over && left() > 0) {
      if (boost) boostTextureStream(0.3);
      await new Promise((r) => setTimeout(r, 12));
      engineRuns = engine.frame !== f0;
      for (const r of list) if (short(r) || !r.want) r.seen = now, (r.want ||= levelFor(r, r.needPx)); // the running scan must not forget them
      if (!engineRuns) pump();
    }
    if (!over) return false;
  }
  return true;
}

export function bindTextureStream(r, e) {
  if (!streamingOn || renderer || !r) return;
  renderer = r;
  engine = e;
  for (const name of ['render', 'initTexture']) {
    const f = r[name];
    r[name] = function (...a) {
      drawing++;
      try {
        return f.apply(this, a);
      } finally {
        drawing--;
      }
    };
  }
  settings.onChange?.(() => (rest = 0)); // another preset: other sizes
  if (STEPPED) {
    // nobody steps right now: bring in what is missing and draw the same moment again
    let frame = -1, drawn = 0;
    setInterval(() => {
      const still = engine.frame === frame && !engine.running;
      frame = engine.frame;
      if (!still || !engine.frame) return;
      let open = active + ready.length;
      if (!open) for (const x of all) if (needs(x)) open++;
      if (open) boostTextureStream(0.2), pump();
      else if (drawn !== textureStreamStats.uploads) (drawn = textureStreamStats.uploads), engine.render(0);
    }, 60);
  }
}

/** For tests: every picture with its state. */
export const textureStreamList = () => [...all].map((r) => ({ name: r.name, own: [r.width, r.height], size: r.size, want: r.want, near: r.near, mb: r.bytes / 1048576, full: r.full, alpha: r.alpha, textures: r.textures.size, fails: r.fails }));

/** Drop the pictures of these materials for good (their file is being unloaded). */
export function forgetPictures(materials) {
  for (const m of materials) for (const [t, r] of picturesOf(m)) {
    t.dispose();
    if (!all.delete(r)) continue;
    ownDispose = true;
    for (const o of r.textures) o.dispose();
    ownDispose = false;
    gone(r);
    r.want = 0;
    r.blob = null;
    r.textures.clear();
    textureStreamStats.pictures--;
    textureStreamStats.fullMB -= (r.width * r.height * 4) / 1048576;
  }
}

// ---------------------------------------------------------------- .glb files
const FILTER = { 9728: THREE.NearestFilter, 9729: THREE.LinearFilter, 9984: THREE.NearestMipmapNearestFilter, 9985: THREE.LinearMipmapNearestFilter, 9986: THREE.NearestMipmapLinearFilter, 9987: THREE.LinearMipmapLinearFilter };
const WRAP = { 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping, 10497: THREE.RepeatWrapping };

class StreamedPictures {
  constructor(parser, opts) {
    this.parser = parser;
    this.opts = opts;
    this.name = 'EXT_texture_webp'; // takes the place of the loader's own, which decodes at once
    this.sources = new Map();
    this.textures = new Map();
    this.slots = new Map(); // image -> the material slots that use it
    const json = parser.json;
    const use = (info, ...names) => {
      const d = info && json.textures?.[info.index];
      if (!d) return;
      const src = d.extensions?.EXT_texture_webp?.source ?? d.source;
      if (!this.slots.has(src)) this.slots.set(src, new Set());
      for (const n of names) this.slots.get(src).add(n);
    };
    for (const m of json.materials || []) {
      const p = m.pbrMetallicRoughness || {}, x = m.extensions || {};
      use(p.baseColorTexture, 'map');
      use(p.metallicRoughnessTexture, 'roughnessMap', 'metalnessMap');
      use(m.normalTexture, 'normalMap');
      use(m.occlusionTexture, 'aoMap');
      use(m.emissiveTexture, 'emissiveMap');
      use(x.KHR_materials_transmission?.transmissionTexture, 'transmissionMap');
      use(x.KHR_materials_clearcoat?.clearcoatTexture, 'clearcoatMap');
      use(x.KHR_materials_sheen?.sheenColorTexture, 'sheenColorMap');
    }
  }

  loadTexture(index) {
    const p = this.parser, json = p.json, def = json.textures[index];
    const src = def.extensions?.EXT_texture_webp?.source ?? def.source;
    const im = json.images?.[src];
    if (!im) return null;
    if (im.bufferView === undefined) return p.loadTextureImage(index, src, p.textureLoader);
    const key = src + ':' + def.sampler;
    if (!this.textures.has(key)) this.textures.set(key, this.make(index, def, src, im));
    return this.textures.get(key);
  }

  async make(index, def, src, im) {
    const p = this.parser, sampler = p.json.samplers?.[def.sampler] || {};
    const name = def.name || im.name || '';
    const t = new THREE.Texture();
    t.name = name;
    if (!this.sources.has(src)) {
      this.sources.set(src, p.getDependency('bufferView', im.bufferView).then((bytes) => {
        const o = typeof this.opts === 'function' ? this.opts(name) : this.opts;
        streamTexture(t, { blob: new Blob([bytes], { type: im.mimeType }), name, slots: this.slots.get(src), ...(imageHeader(bytes) || {}), ...o });
        return t.source;
      }));
    }
    t.source = await this.sources.get(src);
    t.flipY = false;
    t.magFilter = FILTER[sampler.magFilter] || THREE.LinearFilter;
    t.minFilter = FILTER[sampler.minFilter] || THREE.LinearMipmapLinearFilter;
    t.wrapS = WRAP[sampler.wrapS] || THREE.RepeatWrapping;
    t.wrapT = WRAP[sampler.wrapT] || THREE.RepeatWrapping;
    t.needsUpdate = true;
    p.associations.set(t, { textures: index });
    return t;
  }
}

/** opts: { full } for every picture of the file, or (pictureName) => opts. Returns the loader. */
export function streamGLTF(loader, opts = {}) {
  if (streamingOn && loader?.register) loader.register((parser) => new StreamedPictures(parser, opts));
  return loader;
}

/** The parser keeps the whole file and every decoded part: let it go once the scene is out. */
export function dropParser(gltf) {
  if (streamingOn && gltf?.parser) gltf.parser = null;
  return gltf;
}
