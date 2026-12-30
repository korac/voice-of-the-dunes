import * as THREE from "three";
import { height, heightGLSL, noiseGLSL } from "./height";
import { env } from "../scene/env";

/**
 * The player never walks, so the sand is baked into polar maps centred on them:
 * angle across, log(distance) down. That spends texels evenly over the screen,
 * from the sand under your hands out to the horizon.
 *
 * - `surface`: height (relative to the player's feet), slope x, slope z, crest
 * - `shadow`:  height the sand must exceed to be lit, distance to what blocks it
 */

export const R_MIN = 0.35;
export const R_MAX = 3600;

export const polarGLSL = /* glsl */ `
const float LOG_MIN = ${Math.log(R_MIN).toFixed(8)};
const float LOG_SPAN = ${(Math.log(R_MAX) - Math.log(R_MIN)).toFixed(8)};
vec2 toPolar(vec2 p) {
  return vec2(atan(p.x, -p.y) / 6.28318530718 + 0.5, (0.5 * log(max(dot(p, p), 1e-6)) - LOG_MIN) / LOG_SPAN);
}
vec2 fromPolar(vec2 uv) {
  float a = (uv.x - 0.5) * 6.28318530718;
  return exp(uv.y * LOG_SPAN + LOG_MIN) * vec2(sin(a), -cos(a));
}
`;

export const groundY = height(0, 0);

const vertexShader = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

function target(w: number, h: number, mipmaps: boolean, format: THREE.PixelFormat) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format,
    depthBuffer: false,
    generateMipmaps: mipmaps,
    minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  if (mipmaps) t.texture.anisotropy = 8;
  return t;
}

/**
 * Behind the player nothing is shaded, because nobody looks there. The pictures of the round do:
 * call this right before one is taken. It holds until the light moves on.
 */
export let shadeAllAround = () => {};

export function createBake(gl: THREE.WebGLRenderer) {
  const surface = target(4096, 2048, true, THREE.RGBAFormat);
  const shadow = target(2048, 1024, false, THREE.RGFormat);

  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const camera = new THREE.Camera();

  const surfaceMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    vertexShader,
    fragmentShader: /* glsl */ `
      in vec2 vUv;
      out vec4 outColor;
      ${noiseGLSL}${heightGLSL}${polarGLSL}
      void main() {
        vec2 p = fromPolar(vUv);
        // Slopes are measured over about one texel, so detail matches resolution.
        float e = max(length(p) * 0.0016, 0.006);
        float h = terrainHeight(p);
        float hx = terrainHeight(p + vec2(e, 0.0)), hX = terrainHeight(p - vec2(e, 0.0));
        float hz = terrainHeight(p + vec2(0.0, e)), hZ = terrainHeight(p - vec2(0.0, e));
        // How sharply the ground folds here: 1 along a crest, 0 on open slopes.
        float k = max(e * 3.5, 0.25);
        float fold = (4.0 * h - terrainHeight(p + vec2(k, 0.0)) - terrainHeight(p - vec2(k, 0.0))
          - terrainHeight(p + vec2(0.0, k)) - terrainHeight(p - vec2(0.0, k))) / k;
        outColor = vec4(h - (${groundY.toFixed(6)}), (hx - hX) / (2.0 * e), (hz - hZ) / (2.0 * e), clamp(fold, 0.0, 2.0));
      }`,
  });

  const shadowMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    vertexShader,
    uniforms: { surface: { value: surface.texture }, keyDir: env.keyDir, all: { value: false } },
    fragmentShader: /* glsl */ `
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D surface;
      uniform vec3 keyDir;
      uniform bool all;
      ${polarGLSL}
      void main() {
        if (!all && abs(vUv.x - 0.5) > 0.35) { outColor = vec4(-100.0, 1.0, 0.0, 0.0); return; }
        vec2 p = fromPolar(vUv);
        float flatLen = max(length(keyDir.xz), 1e-4);
        vec2 dir = keyDir.xz / flatLen;
        float rise = keyDir.y / flatLen;
        float r = length(p);
        float t = max(r * 0.006, 0.02);
        float top = -100.0;
        float dist = 1.0;
        for (int i = 0; i < 110; i++) {
          vec2 q = p + dir * t;
          float h = textureLod(surface, toPolar(q), 0.0).r - t * rise;
          if (h > top) { top = h; dist = t; }
          t = t * 1.055 + r * 0.002;
          if (t > 1400.0) break;
        }
        // The steps can straddle a crest, so look again, closely, around the best one.
        float span = dist * 0.055 + r * 0.002;
        float from = dist - span;
        for (int i = 1; i < 16; i++) {
          float u = from + span * float(i) / 8.0;
          float h = textureLod(surface, toPolar(p + dir * u), 0.0).r - u * rise;
          if (h > top) { top = h; dist = u; }
        }
        outColor = vec4(top, dist, 0.0, 0.0);
      }`,
  });

  const mesh = new THREE.Mesh(triangle, surfaceMaterial);
  mesh.frustumCulled = false;

  const render = (material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => {
    const previous = gl.getRenderTarget();
    mesh.material = material;
    gl.setRenderTarget(to);
    gl.render(mesh, camera);
    gl.setRenderTarget(previous);
  };

  render(surfaceMaterial, surface);
  const baked = new THREE.Vector3(0, -2, 0);
  shadeAllAround = () => {
    shadowMaterial.uniforms.all.value = true;
    render(shadowMaterial, shadow);
    shadowMaterial.uniforms.all.value = false;
  };

  return {
    surface: surface.texture,
    shadow: shadow.texture,
    /** Cheap to call every frame: only redraws once the light has moved. */
    updateShadow() {
      if (baked.distanceToSquared(env.keyDir.value) < 1e-9) return;
      baked.copy(env.keyDir.value);
      render(shadowMaterial, shadow);
    },
    /** Largest gap between the GPU and CPU height functions, in metres. */
    measureParity(samples = 400) {
      const px = new Uint16Array(4);
      let worst = 0;
      for (let i = 0; i < samples; i++) {
        const cx = 700 + Math.floor((i * 7919) % 2700);
        const cy = Math.floor((i * 104729) % 1700);
        gl.readRenderTargetPixels(surface, cx, cy, 1, 1, px);
        const a = ((cx + 0.5) / 4096 - 0.5) * Math.PI * 2;
        const r = Math.exp(((cy + 0.5) / 2048) * (Math.log(R_MAX) - Math.log(R_MIN)) + Math.log(R_MIN));
        const cpu = height(r * Math.sin(a), -r * Math.cos(a)) - groundY;
        worst = Math.max(worst, Math.abs(cpu - THREE.DataUtils.fromHalfFloat(px[0])));
      }
      return worst;
    },
    dispose() {
      surface.dispose();
      shadow.dispose();
      surfaceMaterial.dispose();
      shadowMaterial.dispose();
      triangle.dispose();
    },
  };
}

export type Bake = ReturnType<typeof createBake>;
