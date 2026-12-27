// Cost patches for three's built-in lighting chunk (installed with the fog chunks, before
// any material compiles). They never change the image: every skipped term would have
// been multiplied by a zero light colour.
//  * point / spot / directional lights: the BRDF (RE_Direct) is evaluated only where the
//    light actually reaches (point/spot beyond their range or outside the cone, the dark
//    sun at night, pooled lights that are fading or parked at zero intensity);
//  * directional shadows: the 16-tap PCF lookup is skipped while that light is dark
//    (the sun's shadow map at night costs nothing per pixel).
//  * headlamps: a SpotLight set up with setHeadlightBeam() gets a real low / high beam pattern
//    (dlbLampBeam in glsl.js) instead of a cone. The mode travels in the light's `decay`
//    (10 + high, + 2 for a single lamp), so no extra uniforms or light types are needed.
import * as THREE from 'three';
import { DLB_BEAM_FN } from './glsl.js';

/** Half distance between the two headlamps of a car (m). */
const LAMP_HALF_GAP = 0.56;
/** Distance falloff of a headlamp beam (gentler than 1/d^2: the eye adapts, the screen does not). */
const BEAM_DECAY = 1.3;
const BEAM_KNEE = 1.8; // irradiance where the shoulder starts

/**
 * Turn a SpotLight into a headlamp (pair). Aim it HORIZONTALLY (target at the lamp's height): the
 * pattern puts the light on the road. high 0..1, single = motorcycle. Call it whenever high changes.
 */
export function setHeadlightBeam(spot, high = 0, single = false) {
  spot.decay = 10 + THREE.MathUtils.clamp(high, 0, 1) + (single ? 2 : 0);
  spot.angle = 0.74; // only the shadow frustum still uses the cone
  spot.penumbra = 0;
  if (!single) spot.distance = THREE.MathUtils.lerp(130, 170, THREE.MathUtils.clamp(high, 0, 1)); // reach (m)
  return spot;
}

const RE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const RE_GATED = 'if ( directLight.visible && directLight.color != vec3( 0.0 ) ) ' + RE;
const DIR_SHADOW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
const DIR_SHADOW_GATED = 'directLight.color *= ( directLight.visible && receiveShadow && directLight.color != vec3( 0.0 ) ) ? getShadow( directionalShadowMap[ i ]';

let _installed = false;
export function installLightingPatches() {
  if (_installed) return;
  _installed = true;
  const SC = THREE.ShaderChunk;
  let src = SC.lights_fragment_begin;
  if (!src.includes(RE) || !src.includes(DIR_SHADOW)) {
    console.warn('[render] lights_fragment_begin changed; light gating disabled');
    return;
  }
  src = src.split(RE).join(RE_GATED);
  src = src.replace(DIR_SHADOW, DIR_SHADOW_GATED);
  SC.lights_fragment_begin = src;
  installBeam(SC);
  installMatte(SC);
}

/**
 * Owner: "I hate the weird shiny surface". Opaque things are matte: roughness never under 0.62 (bare metal
 * 0.42), whatever a texture or the rain says. Really polished things keep their gloss: anything see-through,
 * a constant roughness under 0.2 without a map (mirrors, eyes, lenses, liquids), and shaders that raise
 * `dlbGloss` (0..1: puddles, wet blood on a body) or ask for it with paintedMaterial({ gloss: 0..1 }) (raw flesh).
 */
function installMatte(SC) {
  const R = 'material.roughness = max( roughnessFactor, 0.0525 );';
  if (!SC.lights_physical_fragment.includes(R)) {
    console.warn('[render] lights_physical_fragment changed; matte floor disabled');
    return;
  }
  SC.common += '\nfloat dlbGloss = 0.0;\n';
  // crisp colour maps: read them half a step sharper than the default (cut-out leaves keep theirs, they would sparkle)
  SC.map_fragment = SC.map_fragment.replace(
    'texture2D( map, vMapUv )',
    '\n#ifdef USE_ALPHATEST\ntexture2D( map, vMapUv )\n#else\ntexture2D( map, vMapUv, -0.5 )\n#endif\n',
  );
  SC.lights_physical_fragment = SC.lights_physical_fragment.replace(
    R,
    /* glsl */ `float dlbFloor = 0.0525;
#ifdef OPAQUE
	dlbFloor = mix( 0.62, 0.42, metalnessFactor );
	#ifndef USE_ROUGHNESSMAP
	dlbFloor *= step( 0.2, roughness );
	#endif
	#ifdef DLB_SKIN
	dlbFloor = min( dlbFloor, 0.44 );
	#endif
	#ifdef DLB_GLOSS
	dlbGloss = max( dlbGloss, DLB_GLOSS );
	#endif
	dlbFloor = max( dlbFloor * ( 1.0 - clamp( dlbGloss, 0.0, 1.0 ) ), 0.0525 );
#endif
material.roughness = max( roughnessFactor, dlbFloor );`,
  );
}

function installBeam(SC) {
  const A = 'void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {';
  const B = 'float angleCos = dot( light.direction, spotLight.direction );';
  let src = SC.lights_pars_begin;
  if (!src.includes(A) || !src.includes(B)) {
    console.warn('[render] lights_pars_begin changed; headlamp beam pattern disabled');
    return;
  }
  src = src.replace(A, DLB_BEAM_FN + '\n' + A);
  src = src.replace(
    B,
    /* glsl */ `if ( spotLight.decay > 9.5 ) {
			light.color = vec3( 0.0 );
			light.visible = false;
			vec3 bF = - spotLight.direction;
			float bZ = - dot( lVector, bF );
			float bD = length( lVector );
			if ( bZ > 0.12 && bD < spotLight.distance ) {
				vec3 bUp = viewMatrix[ 1 ].xyz;
				vec3 bU = normalize( bUp - bF * dot( bUp, bF ) );
				vec3 bR = cross( bF, bU );
				float bCode = spotLight.decay - 10.0;
				float bSingle = step( 1.5, bCode );
				float bHi = bCode - 2.0 * bSingle;
				float bX = - dot( lVector, bR ) / bZ;
				float bY = - dot( lVector, bU ) / bZ;
				float bS = ( 1.0 - bSingle ) * ${LAMP_HALF_GAP.toFixed(3)} / bZ;
				float bI = bSingle > 0.5 ? dlbLampBeam( bX, bY, bHi ) : 0.5 * ( dlbLampBeam( bX - bS, bY, bHi ) + dlbLampBeam( bX + bS, bY, bHi ) );
				float bW = bD / spotLight.distance;
				bW = saturate( 1.0 - bW * bW * bW * bW );
				light.color = spotLight.color * ( bI * bW * bW * pow( max( bD, 0.6 ), - ${BEAM_DECAY.toFixed(2)} ) * smoothstep( 0.12, 0.5, bZ ) );
				light.visible = bI > 0.0001;
			}
			return;
		}
		${B}`,
  );
  // a lamp has a size: without it, skin or wood a few centimetres from one burns out to pure white
  const near = 'max( pow( lightDistance, decayExponent ), 0.01 )';
  if (src.includes(near)) src = src.replace(near, '( pow( lightDistance, decayExponent ) + 0.045 )');
  else console.warn('[render] light falloff changed; lamps have no size');
  SC.lights_pars_begin = src;
  // The film shoulder of the headlamps: a face turned square to the lamp (a body in the road, a wall) gets
  // 15 times what the grazed asphalt gets and would burn out to flat white, so its share grows only
  // logarithmically above BEAM_KNEE. Grazed surfaces (the road, bN < 0.1) are left alone.
  const C = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
  if (!SC.lights_fragment_begin.includes(C)) {
    console.warn('[render] lights_fragment_begin changed; headlamp shoulder disabled');
    return;
  }
  SC.lights_fragment_begin = SC.lights_fragment_begin.replace(
    C,
    /* glsl */ `${C}
		if ( spotLight.decay > 9.5 ) {
			float bN = saturate( dot( geometryNormal, directLight.direction ) );
			float bE = bN * dot( directLight.color, vec3( 0.3333 ) );
			if ( bE > ${BEAM_KNEE.toFixed(2)} ) directLight.color *= mix( 1.0, ${BEAM_KNEE.toFixed(2)} * ( 1.0 + 0.13 * log( bE / ${BEAM_KNEE.toFixed(2)} ) ) / bE, smoothstep( 0.10, 0.34, bN ) );
		}`,
  );
}
