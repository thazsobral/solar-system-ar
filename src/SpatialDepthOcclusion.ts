import * as THREE from 'three';
import type * as xb from 'xrblocks';

export type DepthOcclusionMode = 'soft' | 'precise' | 'off';

export interface DepthOcclusionConfig {
  mode: DepthOcclusionMode;
  calibrationCm: number;
}

interface SharedDepthOcclusionUniforms {
  uDepthOcclusionEnabled: {value: boolean};
  uDepthTex: {value: THREE.Texture | null};
  uDepthTexArray: {value: THREE.Texture | null};
  uDepthIsArray: {value: boolean};
  uDepthIsFloat: {value: boolean};
  uDepthRawToMeters: {value: number};
  uDepthNear: {value: number};
  uDepthTexSize: {value: THREE.Vector2};
  uOcclusionBias: {value: number};
  uOcclusionSoftness: {value: number};
  uDepthViewMatrix: {value: THREE.Matrix4};
  uDepthProjectionMatrix: {value: THREE.Matrix4};
  uNormDepthFromView: {value: THREE.Matrix4};
}

const sharedUniforms: SharedDepthOcclusionUniforms = {
  uDepthOcclusionEnabled: {value: false},
  uDepthTex: {value: null},
  uDepthTexArray: {value: null},
  uDepthIsArray: {value: false},
  uDepthIsFloat: {value: false},
  uDepthRawToMeters: {value: 0},
  uDepthNear: {value: 0},
  uDepthTexSize: {value: new THREE.Vector2(160, 120)},
  uOcclusionBias: {value: 0.015},
  uOcclusionSoftness: {value: 0.065},
  uDepthViewMatrix: {value: new THREE.Matrix4()},
  uDepthProjectionMatrix: {value: new THREE.Matrix4()},
  uNormDepthFromView: {value: new THREE.Matrix4()},
};

const currentConfig: DepthOcclusionConfig = {
  mode: 'soft',
  calibrationCm: 0,
};

function syncOcclusionTuningUniforms(): void {
  const baseBias = currentConfig.mode === 'precise' ? 0.005 : 0.015;
  const softness = currentConfig.mode === 'precise' ? 0.024 : 0.065;
  sharedUniforms.uOcclusionBias.value =
    baseBias + currentConfig.calibrationCm * 0.01;
  sharedUniforms.uOcclusionSoftness.value = softness;
}

export function setDepthOcclusionMode(mode: DepthOcclusionMode): void {
  currentConfig.mode = mode;
  syncOcclusionTuningUniforms();
}

export function setDepthCalibrationCm(cm: number): void {
  currentConfig.calibrationCm = THREE.MathUtils.clamp(Math.round(cm), -12, 12);
  syncOcclusionTuningUniforms();
}

export function getDepthOcclusionConfig(): DepthOcclusionConfig {
  return {...currentConfig};
}

const VERTEX_PARS = /* glsl */ `
uniform mat4 uDepthViewMatrix;
uniform mat4 uDepthProjectionMatrix;
varying highp vec4 vXbDepthClipPos;
varying highp float vXbDepthVirtualZ;
#include <common>
`;

const VERTEX_MAIN = /* glsl */ `
#include <fog_vertex>
vec4 xbDepthWorldPos = modelMatrix * vec4( transformed, 1.0 );
vec4 xbDepthViewPos = uDepthViewMatrix * xbDepthWorldPos;
vXbDepthVirtualZ = -xbDepthViewPos.z;
vXbDepthClipPos = uDepthProjectionMatrix * xbDepthViewPos;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform bool uDepthOcclusionEnabled;
uniform sampler2D uDepthTex;
uniform sampler2DArray uDepthTexArray;
uniform bool uDepthIsArray;
uniform bool uDepthIsFloat;
uniform float uDepthRawToMeters;
uniform float uDepthNear;
uniform vec2 uDepthTexSize;
uniform float uOcclusionBias;
uniform float uOcclusionSoftness;
uniform mat4 uNormDepthFromView;
varying highp vec4 vXbDepthClipPos;
varying highp float vXbDepthVirtualZ;

float xbDecodeDepthTexelMeters(in vec2 uv) {
  vec2 clampedUv = clamp(uv, vec2(0.0), vec2(1.0));
  vec2 rg = texture2D(uDepthTex, clampedUv).rg;
  if (uDepthIsFloat) {
    return rg.r * uDepthRawToMeters;
  }
  // WebXR luminance-alpha stores uint16 in (R, G); RG8 normalizes bytes by 1/255.
  return dot(rg, vec2(255.0, 65280.0)) * uDepthRawToMeters;
}

float xbSampleRealDepthMeters(in vec2 ndcUv) {
  if (uDepthIsArray) {
    float rawArr = texture(uDepthTexArray, vec3(ndcUv.x, ndcUv.y, 0.0)).r;
    return uDepthRawToMeters * uDepthNear / max(0.00001, 1.0 - rawArr);
  }
  vec2 viewUv = vec2(ndcUv.x, 1.0 - ndcUv.y);
  vec4 mapped = uNormDepthFromView * vec4(viewUv, 0.0, 1.0);
  vec2 depthUv = mapped.xy / max(0.00001, mapped.w);
  if (depthUv.x < 0.0 || depthUv.x > 1.0 || depthUv.y < 0.0 || depthUv.y > 1.0) {
    return 0.0;
  }

  // Decode 2x2 neighborhood to meters BEFORE interpolating so RG8 byte-carries
  // stay exact while eliminating NearestFilter stair-step silhouettes.
  vec2 texSize = max(uDepthTexSize, vec2(1.0));
  vec2 texelPos = depthUv * texSize - 0.5;
  vec2 f = fract(texelPos);
  vec2 invSize = 1.0 / texSize;
  vec2 baseUv = (floor(texelPos) + 0.5) * invSize;

  float d00 = xbDecodeDepthTexelMeters(baseUv);
  float d10 = xbDecodeDepthTexelMeters(baseUv + vec2(invSize.x, 0.0));
  float d01 = xbDecodeDepthTexelMeters(baseUv + vec2(0.0, invSize.y));
  float d11 = xbDecodeDepthTexelMeters(baseUv + invSize);

  float w00 = (d00 > 0.04) ? (1.0 - f.x) * (1.0 - f.y) : 0.0;
  float w10 = (d10 > 0.04) ? f.x * (1.0 - f.y) : 0.0;
  float w01 = (d01 > 0.04) ? (1.0 - f.x) * f.y : 0.0;
  float w11 = (d11 > 0.04) ? f.x * f.y : 0.0;
  float wSum = w00 + w10 + w01 + w11;
  if (wSum <= 0.0001) {
    return 0.0;
  }
  return (d00 * w00 + d10 * w10 + d01 * w01 + d11 * w11) / wSum;
}

float xbBayer4x4(in vec2 fragCoord) {
  vec2 c = floor(mod(fragCoord, 4.0));
  float bx0 = mod(c.x, 2.0);
  float by0 = mod(c.y, 2.0);
  float bx1 = floor(c.x * 0.5);
  float by1 = floor(c.y * 0.5);
  float l0 = mod(bx0 + by0, 2.0) * 2.0 + by0;
  float l1 = mod(bx1 + by1, 2.0) * 2.0 + by1;
  return (l0 * 4.0 + l1 + 0.5) / 16.0;
}

float xbComputeDepthVisibility() {
  if (!uDepthOcclusionEnabled || vXbDepthVirtualZ <= 0.0 || vXbDepthClipPos.w <= 0.00001) {
    return 1.0;
  }
  vec2 ndcUv = 0.5 + 0.5 * (vXbDepthClipPos.xy / vXbDepthClipPos.w);
  if (ndcUv.x < 0.0 || ndcUv.x > 1.0 || ndcUv.y < 0.0 || ndcUv.y > 1.0) {
    return 1.0;
  }
  highp float realDepth = xbSampleRealDepthMeters(ndcUv);
  // 0.0 means ARCore/depth sensor has no measurement at this pixel; keep virtual objects visible.
  if (realDepth <= 0.04) {
    return 1.0;
  }
  float diff = (realDepth + uOcclusionBias) - vXbDepthVirtualZ;
  return smoothstep(-uOcclusionSoftness, uOcclusionSoftness * 0.25, diff);
}
#include <common>
`;

const FRAGMENT_OPAQUE_DISCARD = /* glsl */ `
#include <clipping_planes_fragment>
float xbDepthVis = xbComputeDepthVisibility();
if (xbDepthVis <= 0.005 || (xbDepthVis < 0.995 && xbDepthVis < xbBayer4x4(gl_FragCoord.xy))) discard;
`;

const FRAGMENT_TRANSPARENT_ALPHA = /* glsl */ `
diffuseColor.a *= xbComputeDepthVisibility();
#include <opaque_fragment>
`;

const patchedMaterials = new WeakSet<THREE.Material>();

/**
 * Adds format-aware, meter-space bilinear, orientation-corrected WebXR spatial
 * depth occlusion to Three.js materials with smooth ordered-dither transitions
 * on opaque objects and alpha feathering on transparent objects.
 */
export function applySpatialDepthOcclusion(material: THREE.Material): void {
  if (patchedMaterials.has(material)) return;
  patchedMaterials.add(material);

  const isTransparent = material.transparent;
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = previousCacheKey ? previousCacheKey() : '';
    return `${base}|xbSpatialOccV2:${isTransparent ? 'alpha' : 'discard'}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, sharedUniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_PARS)
      .replace('#include <fog_vertex>', VERTEX_MAIN);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      FRAGMENT_PARS
    );

    if (isTransparent) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        FRAGMENT_TRANSPARENT_ALPHA
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        FRAGMENT_OPAQUE_DISCARD
      );
    }
  };
  material.needsUpdate = true;
}

export function updateSpatialDepthOcclusion(
  depth: xb.Depth | undefined,
  active: boolean
): void {
  if (
    !active ||
    currentConfig.mode === 'off' ||
    !depth ||
    !depth.enabled ||
    depth.rawValueToMeters <= 0
  ) {
    sharedUniforms.uDepthOcclusionEnabled.value = false;
    return;
  }

  const depthTexture = depth.getTexture(0);
  const viewMatrix = depth.depthViewMatrices[0];
  const projMatrix = depth.depthProjectionMatrices[0];
  if (!depthTexture || !viewMatrix || !projMatrix) {
    sharedUniforms.uDepthOcclusionEnabled.value = false;
    return;
  }

  const isArray = depthTexture instanceof THREE.ExternalTexture;
  sharedUniforms.uDepthIsArray.value = isArray;
  sharedUniforms.uDepthIsFloat.value = depth.depthDataFormat === 'float32';
  sharedUniforms.uDepthRawToMeters.value = depth.rawValueToMeters;
  sharedUniforms.uDepthNear.value =
    (depth.gpuDepthData[0] as unknown as {depthNear?: number} | undefined)
      ?.depthNear ?? 0;

  const texImage = (depthTexture as THREE.DataTexture).image as
    | {width?: number; height?: number}
    | undefined;
  const texWidth = texImage?.width ?? depth.width ?? 160;
  const texHeight = texImage?.height ?? depth.height ?? 120;
  sharedUniforms.uDepthTexSize.value.set(
    Math.max(1, texWidth),
    Math.max(1, texHeight)
  );
  syncOcclusionTuningUniforms();

  if (isArray) {
    sharedUniforms.uDepthTexArray.value = depthTexture;
    sharedUniforms.uDepthTex.value = null;
  } else {
    sharedUniforms.uDepthTex.value = depthTexture;
    sharedUniforms.uDepthTexArray.value = null;
  }

  sharedUniforms.uDepthViewMatrix.value.copy(viewMatrix);
  sharedUniforms.uDepthProjectionMatrix.value.copy(projMatrix);
  if (depth.normDepthBufferFromNormViewMatrices[0]) {
    sharedUniforms.uNormDepthFromView.value.copy(
      depth.normDepthBufferFromNormViewMatrices[0]
    );
  } else {
    sharedUniforms.uNormDepthFromView.value.identity();
  }

  sharedUniforms.uDepthOcclusionEnabled.value = true;
}
