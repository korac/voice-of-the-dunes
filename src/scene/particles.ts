import * as THREE from "three";
import { config } from "../config";
import { phone } from "../device";
import { groundY, polarGLSL } from "../terrain/bake";
import { noiseGLSL } from "../terrain/height";
import { env, hazeGLSL, skyGLSL, windGLSL } from "./env";
import { ground, surface, swellGLSL } from "./ground";
import { ridge } from "./ridge";
import { airShader, warmingUp } from "./shader";

/**
 * Sand in the air. The CPU only writes a particle once, when it leaves the
 * ground; flight, landing and fading happen in the vertex shader.
 */

export type Speck = {
  x: number; y: number; z: number;
  /** Height at which it lands. */
  floor: number;
  vx: number; vy: number; vz: number;
  /** 0 floats, 1 falls. */
  weight: number;
  delay: number; life: number; size: number; strength: number;
};

const flightGLSL = /* glsl */ `
in vec4 start;    // position, floor
in vec4 velocity; // velocity, weight
in vec4 info;     // birth, life, size, strength
uniform float time;
${windGLSL}
/** Seconds as the dust feels them. What is meant to last comes almost to rest. */
float calm(float t) {
#ifdef LASTING
  return 7.0 * (1.0 - exp(-t / 7.0)) + 0.12 * t;
#else
  return t;
#endif
}
/** Position after t seconds. Light dust is stopped by the air and taken by the wind. */
vec3 fly(float t) {
  float drag = mix(1.7, 0.25, velocity.w);
  vec3 at = start.xyz + velocity.xyz * (1.0 - exp(-drag * t)) / drag;
  at.y -= 4.9 * velocity.w * t * t;
  at += WIND * (1.0 - velocity.w) * calm(t) * 0.9;
  return at;
}
`;

const grainVertex = /* glsl */ `
${flightGLSL}
out float vAlpha;
uniform float pixels;
void main() {
  float t = time - info.x;
  vec3 at = fly(max(t, 0.0));
  float landed = step(at.y, start.w);
  at.y = max(at.y, start.w);
  vec4 view = viewMatrix * vec4(at, 1.0);
  float size = info.z * pixels / max(-view.z, 0.1);
  vAlpha = info.w * step(0.0, t) * (1.0 - smoothstep(0.6, 1.0, t / info.y)) * (1.0 - 0.75 * landed) * min(size, 1.0) * min(1.0, 9.0 / size);
  gl_Position = vAlpha > 0.0 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(size, 1.0, 18.0);
}`;

const grainFragment = /* glsl */ `
in float vAlpha;
out vec4 outColor;
uniform vec3 key, fill, bounce;
void main() {
  float a = 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));
  outColor = vec4(key * 0.30 + fill * 1.5 + bounce, a * vAlpha);
}`;

const puffVertex = /* glsl */ `
${flightGLSL}
out vec2 vUv;
out vec3 vWorld;
out float vAlpha, vSeed, vSize, vFloor, vRaised, vClock;
uniform sampler2D surface;
uniform vec4 mouth;
uniform vec3 mouthDir;
${polarGLSL}
void main() {
  float t = time - info.x;
  float life = t / info.y;
  if (t < 0.0 || life > 1.0 || info.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 at = fly(t);
  vClock = info.x + calm(t);
#ifdef LASTING
  // It opens up quickly, then hangs there: it sinks and thins out too slowly to see.
  float size = info.z * (0.6 + 0.9 * (1.0 - exp(-t / 2.2)) + 0.5 * life);
  float shown = smoothstep(0.0, 0.7, t) * pow(1.0 - life, 1.3);
  at.y = mix(at.y, start.w, 0.7 * life);
#else
  float size = info.z * (0.35 + 1.65 * sqrt(life));
  float shown = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.3);
#endif
  vSeed = fract(info.x * 7.31 + start.x * 3.7 + start.z * 1.9 + velocity.x);
  at.y = max(at.y, start.w + size * 0.12);
  vec4 view = viewMatrix * vec4(at, 1.0);
  float turn = (vSeed - 0.5) * (2.0 + 1.4 * life);
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy;
  view.xy += q * size;
  // Dust that starts high up on a hill of raised sand hangs in front of it, not half inside.
  float raised = smoothstep(1.0, 6.0, start.w - textureLod(surface, toPolar(start.xz), 0.0).x - ${groundY.toFixed(6)});
  vRaised = raised;
  vFloor = mix(-1e3, start.w - size * 0.8, raised);
  vUv = position.xy * 2.0;
  vWorld = (inverse(viewMatrix) * view).xyz;
  vSize = size;
  // Very close dust would only be a flat veil that costs a lot to draw, cut to pieces by what it hangs on.
  vAlpha = info.w * shown * smoothstep(0.2 + size * 0.3, 1.0 + size * 0.85, -view.z);
  // The big cloud thins out before it reaches the player, or it would hide everything.
  vAlpha *= mix(1.0, smoothstep(0.7, 2.2, -view.z / size), raised);
  if (vAlpha < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (mouth.w > 0.0) {
    // What gets into the mouth is gone, so the throat stays black.
    vec3 q = (at - mouth.xyz) / mouth.w;
    float depth = dot(q, mouthDir);
    q -= depth * mouthDir;
    vAlpha *= mix(1.0, smoothstep(-0.55, 0.05, depth), 1.0 - smoothstep(0.6, 0.85, length(q)));
  }
  view.z = min(view.z + raised * size * 1.4, -0.5);
  vec4 nearer = projectionMatrix * view;
  view.z -= raised * size * 1.4;
  gl_Position = projectionMatrix * view;
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const puffFragment = /* glsl */ `
in vec2 vUv;
in vec3 vWorld;
in float vAlpha, vSeed, vSize, vFloor, vRaised, vClock;
out vec4 outColor;
uniform vec3 key, fill, bounce, keyDir, sunDir;
uniform float time, dayPhase;
uniform sampler2D surface;
uniform vec4 worm;
${noiseGLSL}${skyGLSL}${hazeGLSL}${polarGLSL}${swellGLSL}
void main() {
  float r = dot(vUv, vUv);
  if (r > 1.0 || (1.0 - r) * (1.0 - r) * vAlpha < 0.01) discard;
  float billow = noise(vUv * 2.1 + vSeed * 91.0 + vClock * 0.12) * 0.62;
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  vec3 up = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
  // Any big cloud has folds of its own, lighter and darker, or it would look cut out of paper.
  float big = smoothstep(4.0, 9.0, vSize) * (1.0 - vRaised);
  float tone = 1.0;
  if (big < 1.0) billow += noise(vUv * 5.3 - vSeed * 57.0) * 0.38 * (1.0 - big);
  if (big > 0.0) {
    vec2 q = vec2(dot(vWorld, right), dot(vWorld, up) - vClock * 1.6) / max(1.0, 0.6 + 0.32 * worm.z);
    q += 1.7 * sin(q.yx / 4.1 + vec2(vClock * 0.2, 2.0)) + 0.8 * sin(q.yx / 1.9 + 4.0);
    float fine = noise(q / 2.9 + 11.0);
    float fold = noise(q / 7.5) * 0.6 + fine * 0.4;
    billow = mix(billow, billow * 0.55 + fold * 0.45 + fine * 0.21, big);
    tone = mix(1.0, (0.5 + 0.95 * smoothstep(0.22, 0.75, fold)) * (0.84 + 0.32 * fract(vSeed * 13.0)), big);
  }
  if (vRaised > 0.0) {
    // Off the hill of a giant many of them make one cloud: they share its billows, which climb.
    vec2 q = vec2(dot(vWorld, right), dot(vWorld, up) - time * 5.0);
    vec2 bend = vec2(noise(q / 23.0 + time * 0.2), noise(q / 23.0 + 40.0)) - 0.5;
    float shared = noise(q / vec2(15.0, 21.0) + bend * 1.6) * 0.5 + noise(q / vec2(5.6, 8.0) + bend * 2.6) * 0.32 + noise(q / vec2(2.1, 3.0) + bend * 3.0) * 0.18;
    billow = mix(billow, shared * 1.25 - 0.13, vRaised * 0.85);
  }
  float body = (1.0 - r) * (1.0 - r);
  float a = smoothstep(0.14, 0.62, body * (0.10 + 1.75 * billow)) * vAlpha * mix(1.0, 1.4, dayPhase);
  // In the big cloud no single one may show its round edge.
  a = mix(a, body * smoothstep(0.26, 0.68, billow + 0.22 * body) * vAlpha * 1.15, vRaised);
  a = mix(a, smoothstep(0.02, 0.5, body) * smoothstep(0.24, 0.62, billow + 0.3 * body - 0.06) * vAlpha, big * smoothstep(1.4, 2.2, worm.z));
  // It thins out towards the sand, so no straight edge shows where the two meet.
  float sand = textureLod(surface, toPolar(vWorld.xz), 0.0).x + ${groundY.toFixed(6)} + swellAt(vWorld.xz).x;
  sand = max(sand, vFloor);
  a *= smoothstep(0.0, vSize * mix(0.35, 0.9, vRaised) + 0.01, vWorld.y - sand);
  if (a < 0.003) discard;
  vec3 d = normalize(vWorld - cameraPosition);
  // Lit like a rough ball, and glowing when the sun is behind it.
  vec3 n = normalize(right * vUv.x + up * vUv.y - d * sqrt(1.0 - r) + (billow - 0.5) * 0.8);
  n = normalize(mix(n, vec3(0.0, 0.6, 0.0) - d * 0.6 + right * (billow - 0.5) * 2.0, 0.75 * vRaised));
  float lit = 0.30 + 0.70 * smoothstep(-0.5, 0.9, dot(n, keyDir));
  float through = pow(max(dot(d, sunDir), 0.0), 6.0) * (1.0 - dayPhase);
  vec3 c = vec3(0.45, 0.40, 0.355) * (key * (0.42 * lit + 0.7 * through) + fill * mix(1.3, 2.6, dayPhase) + bounce * 1.6);
  // Little light gets down to its foot.
  c *= tone * mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 1.1 * vSize, vWorld.y - sand), big);
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), a);
}`;

/** Clouds overlap many times over, which is what a phone is slowest at. There they are fewer and thicker. */
const DUST = phone ? config.quality.phone.dust : 1;

function pool(count: number, soft: boolean, lasting = false) {
  const define = lasting ? "#define LASTING\n" : "";
  const attributes = { start: 0, velocity: 1, info: 2 };
  const data = Object.keys(attributes).map(() => new Float32Array(count * 4));
  const geometry = soft ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  const buffers = Object.keys(attributes).map((name, i) => {
    const b = soft ? new THREE.InstancedBufferAttribute(data[i], 4) : new THREE.BufferAttribute(data[i], 4);
    b.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, b);
    return b;
  });
  if (soft) {
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    (geometry as THREE.InstancedBufferGeometry).instanceCount = count;
  } else geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));

  const material = soft
    ? airShader({ vertexShader: define + puffVertex, fragmentShader: puffFragment, uniforms: { surface, swells: ground.swells, mouth: ridge.mouth, mouthDir: ridge.mouthDir, worm: ridge.worm } })
    : airShader({ vertexShader: grainVertex, fragmentShader: grainFragment, uniforms: { pixels: { value: 1 } } });
  const object = soft ? new THREE.Mesh(geometry, material) : new THREE.Points(geometry, material);
  object.frustumCulled = false;
  if (!soft) {
    const size = new THREE.Vector2();
    object.onBeforeRender = (gl, _, camera) => {
      // Pixels covered by one metre, one metre away.
      material.uniforms.pixels.value = gl.getDrawingBufferSize(size).y * 0.5 * camera.projectionMatrix.elements[5];
    };
  }

  let next = 0;
  let newest = 0;
  const speck: Speck = { x: 0, y: 0, z: 0, floor: 0, vx: 0, vy: 0, vz: 0, weight: 1, delay: 0, life: 1, size: 1, strength: 1 };
  return {
    object,
    /** Throws `n` specks; `set` fills in each one. The oldest are reused first. */
    emit(n: number, set: (s: Speck, i: number) => void) {
      const first = next;
      let made = 0;
      for (let i = 0; i < n; i++) {
        if (soft && DUST < 1 && Math.random() > DUST) continue;
        made++;
        speck.delay = 0;
        set(speck, i);
        const s = speck;
        const o = next * 4;
        const birth = env.time.value + s.delay;
        newest = Math.max(newest, birth + s.life);
        data[0].set([s.x, s.y, s.z, s.floor], o);
        data[1].set([s.vx, s.vy, s.vz, s.weight], o);
        data[2].set([birth, s.life, s.size, soft ? 1 - (1 - Math.min(s.strength, 1)) ** (1 / DUST) : s.strength], o);
        next = (next + 1) % count;
      }
      if (!made) return;
      for (const b of buffers) {
        b.addUpdateRange(first * 4, Math.min(made, count - first) * 4);
        if (first + made > count) b.addUpdateRange(0, next * 4);
        b.needsUpdate = true;
      }
    },
    /** Skips drawing when nothing is in the air. */
    update() {
      object.visible = env.time.value < newest || warmingUp();
    },
    clear() {
      data[2].fill(0);
      buffers[2].addUpdateRange(0, count * 4);
      buffers[2].needsUpdate = true;
      newest = 0;
    },
  };
}

export const grains = pool(9000, false);
export const puffs = pool(1800, true);
/** The trail. It has a place of its own, so nothing else uses it up before the round is over. */
export const trails = pool(1800, true, true);
grains.object.renderOrder = 21;
puffs.object.renderOrder = 20;
trails.object.renderOrder = 19;
