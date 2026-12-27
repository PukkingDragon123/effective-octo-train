// Rendering module public API (contract: docs/ARCHITECTURE.md "render").
//
// Internals:
//   uniforms.js   GLOBAL_UNIFORMS (+ dlb* aliases injected into every material)
//   Fog.js        ShaderChunk overrides (height fog, noise mist, headlight/lamp scattering)
//   Materials.js  paintedMaterial / foliageMaterial / skinMaterial (+ wind shadow helpers)
//   PostFX.js     scene RT -> glass (only in view) -> quarter-res bloom -> shafts -> grade -> CAS
//                 sharpen/upscale output (PostShaders.js); Perf.js dynamic resolution + first-run
//                 auto quality; pixel ratio capped at 1.0 x resolutionScale (installRendering)
//   Shadows.js    shadow budget: one sun caster, map size by preset, small casters excluded
//   textureStream.js  pictures stay compressed, are decoded near the camera at the size needed, then freed
//   caps.js       renderer caps, max-anisotropy helpers (applied to every material at compile)
//   Sky.js        sky dome, time of day, lights, weather, grade targets
//   LightPool.js  pooled real lights + glows + ground pools + flicker; Beams.js volumetric cones
//   Particles.js  GPU instanced particle emitters
//   Silhouette.js silhouetteMaterial: fog-aware painted 2D flats (distant tree lines)
//   Blood.js      bloodDecalMaterial (scanned stains), runs as geometry, gore level (settings.gore)
//   BloodSim.js   liquid blood on a pane: GPU height field + running drops (car glass, the player's eyes)
//   BloodFX.js    3D blood: sprays that fall, splash and pool; runs that creep down surfaces
import * as THREE from 'three';
import { GLOBAL_UNIFORMS, SHADER_GLOBALS, injectGlobals } from './uniforms.js';
import { installFogChunks, installMaterialInjection } from './Fog.js';
import { paintedMaterial, foliageMaterial, skinMaterial, glowMaterial, setPaintedParams, getWindDepthMaterial, applyWindShadows, setMaterialDebug } from './Materials.js';
import { postfx } from './PostFX.js';
import { sky } from './Sky.js';
import { lightPool, LIGHT_ACCENTS } from './LightPool.js';
import { particles } from './Particles.js';
import { createVolumetricBeam } from './Beams.js';
import { silhouetteMaterial } from './Silhouette.js';
import { bloodDecalMaterial, bloodLiquidMaterial, bloodRunMesh, GORE_UNIFORM, goreReduced } from './Blood.js';
import { BloodSim, BLOOD_SURFACE_GLSL, BLOOD_TILES, loadBloodScans, bloodAtlas } from './BloodSim.js';
import { bloodFX } from './BloodFX.js';
import { faceBlood } from './FaceBlood.js';
import { brushTexture, canvasTexture, glowTexture } from './noiseTex.js';
import { RENDER_CAPS, captureCaps, crispTexture, crispMaterialTextures } from './caps.js';
import { installShadowBudget } from './Shadows.js';
import { setHeadlightBeam } from './ShaderPatches.js';
import { streamingOn, streamTexture, streamVariant, streamGLTF, dropParser, forgetPictures, keepPictures, hideUntilReady, texturesReady, boostTextureStream, updateTextureStream, bindTextureStream, textureStreamStats, textureStreamList } from './textureStream.js';
import { slimScenery, slimStats, dropShaderSources } from './slimGeometry.js';
import '../core/packed.js';
import { fetchLaterFiles } from './laterFiles.js';
import { bindPrograms, warmPrograms, warmDraws, pinLights, programStats } from './programs.js';
import { clamp } from '../core/math.js';
import { bus } from '../core/Events.js';
import { settings } from '../core/Settings.js';

export {
  GLOBAL_UNIFORMS, SHADER_GLOBALS, injectGlobals,
  paintedMaterial, foliageMaterial, skinMaterial, glowMaterial, setPaintedParams, getWindDepthMaterial, applyWindShadows, setMaterialDebug,
  postfx, sky, lightPool, particles, createVolumetricBeam, silhouetteMaterial, bloodDecalMaterial, GORE_UNIFORM, LIGHT_ACCENTS,
  bloodLiquidMaterial, goreReduced, bloodRunMesh, BloodSim, BLOOD_SURFACE_GLSL, BLOOD_TILES, loadBloodScans, bloodAtlas, bloodFX, faceBlood,
  brushTexture, canvasTexture, glowTexture,
  warmPrograms, warmDraws, pinLights, programStats, fetchLaterFiles,
  RENDER_CAPS, crispTexture, crispMaterialTextures, setHeadlightBeam,
  slimScenery, streamingOn, streamTexture, streamVariant, streamGLTF, dropParser, forgetPictures, keepPictures, hideUntilReady, texturesReady, boostTextureStream, textureStreamStats, textureStreamList,
};

const _dir = new THREE.Vector3();

/** Push per-frame values into GLOBAL_UNIFORMS (called by installRendering's update hook). */
export function updateGlobalUniforms(engine) {
  GLOBAL_UNIFORMS.uTime.value = engine.time;
  GLOBAL_UNIFORMS.uCameraPos.value.copy(engine.camera.position);
  // keep three's own fog values in sync (anything reading scene.fog / fogColor)
  const f = engine.scene.fog;
  if (f) {
    f.color.copy(GLOBAL_UNIFORMS.uFogColor.value);
    if (f.isFogExp2) f.density = GLOBAL_UNIFORMS.uFogDensity.value;
  }
  // normalise the headlight direction set by vehicles
  const hd = GLOBAL_UNIFORMS.uHeadlightDir.value;
  if (Math.abs(hd.lengthSq() - 1) > 1e-4 && hd.lengthSq() > 0) hd.normalize();
}

/** Compile every visible material of the scene now (async where the driver allows). */
export function precompileScene(engine) {
  return engine.renderer ? warmPrograms({ timeout: 10 }) : Promise.resolve();
}

let _installed = false;
const textures = { slim: slimStats, stats: textureStreamStats, list: textureStreamList, ready: texturesReady };
textureStreamStats.covered = () => postfx.params?.fade > 0.97;

/**
 * Install the rendering stack: shader chunk overrides, post pipeline, sky, light pool,
 * particles. Called once at boot by main.js. Returns { postfx, sky, lightPool, particles }.
 */
export function installRendering(engine) {
  if (_installed) return { postfx, sky, lightPool, particles, bloodFX, textures };
  _installed = true;
  installFogChunks();
  installMaterialInjection();
  const { renderer, scene } = engine;
  dropShaderSources(renderer.getContext());
  bindPrograms(engine);
  bindTextureStream(renderer, engine); // pictures are decoded when something that wears them comes near
  hideUntilReady(scene);
  captureCaps(renderer); // max anisotropy for every material texture (see caps.js)
  // fog defines must be active for every built-in material: values are driven by Sky
  scene.fog = new THREE.FogExp2(GLOBAL_UNIFORMS.uFogColor.value.getHex(), GLOBAL_UNIFORMS.uFogDensity.value);
  scene.background = null; // the sky dome covers everything
  renderer.toneMapping = THREE.NoToneMapping; // PostFX does its own grade
  renderer.setClearColor(0x000000, 1);
  postfx.sky = sky;
  // headlight scattering ray-march steps by quality (the post / pixel-ratio savings buy
  // more steps: the beam's drifting mist resolves with less jitter)
  const applyQuality = () => {
    const preset = settings.get('graphicsPreset') || 'medium';
    const steps = { low: 5, medium: 8, high: 10, ultra: 12 }[preset] ?? 8;
    GLOBAL_UNIFORMS.uHeadlightCone.value.w = settings.get('volumetrics') === false ? Math.min(steps, 4) : steps;
  };
  applyQuality();
  settings.onChange(applyQuality);
  scene.add(sky.group, lightPool.group, particles.group);
  bloodFX.attach(scene);
  // Pixel ratio: native (devicePixelRatio, at most 2) x resolutionScale. Owner: the image must
  // be sharp at native resolution; never above 2x (a 3x phone would shade 9x the pixels).
  const capPixelRatio = () => {
    const scale = clamp(settings.get('resolutionScale') ?? 1, 0.25, 1);
    const pr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    if (Math.abs(renderer.getPixelRatio() - pr) > 1e-4) renderer.setPixelRatio(pr);
    engine.pixelRatio = pr;
  };
  capPixelRatio();
  bus.on('engine:resize', capPixelRatio);
  const viewportHeight = () => (postfx.enabled && postfx.renderHeight > 1 ? postfx.renderHeight : engine.height * engine.pixelRatio);
  particles.setViewportHeight(viewportHeight());
  installShadowBudget(engine);
  engine.onUpdate((dt) => updateTextureStream(dt), 95, { always: true }); // after everything has moved; also in the pause menu
  engine.onUpdate(
    (dt) => {
      updateGlobalUniforms(engine);
      sky.update(dt, engine.camera);
      lightPool.update(dt, engine.camera);
      // particles keep their minimum pixel size at the internal (dynamic) render height
      particles.setViewportHeight(viewportHeight());
      particles.update(dt, engine.camera);
      bloodFX.update(dt);
    },
    80,
  );
  engine.renderPipeline = (r, s, camera, dt) => postfx.render(r, s, camera, dt);
  // compile hitches: when a state with a new set of objects starts (garage, shift...), compile
  // every visible material in the background (KHR_parallel_shader_compile when available)
  bus.on('game:state', () => setTimeout(() => programStats.total && precompileScene(engine), 50));
  return { postfx, sky, lightPool, particles, bloodFX, textures };
}
