import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { crestX, height, noiseGLSL } from "../terrain/height";
import { hazeGLSL, skyGLSL, WIND, windGLSL } from "./env";
import { airShader } from "./shader";
import { strikeTime } from "../game/round";

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Walk up and down wind from a random point and stop at the highest sand. Null if that is only part of a slope. */
function nearestCrest(x: number, z: number, reach: number) {
  let best = -Infinity;
  let bx = x;
  let bz = z;
  for (let i = -20; i <= 20; i++) {
    const px = x + WIND.x * (i / 20) * reach;
    const pz = z + WIND.z * (i / 20) * reach;
    const h = height(px, pz);
    if (h > best) [best, bx, bz] = [h, px, pz];
  }
  const end = Math.hypot(bx - x, bz - z) > Math.hypot(WIND.x, WIND.z) * reach * 0.97;
  return end ? null : ([bx, best, bz] as const);
}

const shared = /* glsl */ `
${windGLSL}uniform float time;
float gustAt(vec2 p) {
  float g = noise(vec2(dot(p, WIND.xz) * 0.018 - time * 0.16, dot(p, vec2(0.51, 0.86)) * 0.022));
  return smoothstep(0.34, 0.78, g);
}
`;

const plumeVertex = /* glsl */ `
in vec3 origin;
in vec4 seed;
out vec2 vUv;
out float vAlpha;
out vec3 vWorld;
out float vSeed;
uniform float lull;
${noiseGLSL}${shared}
void main() {
  float dist = length(origin.xz);
  float life = fract(time * mix(0.10, 0.19, seed.x) + seed.y);
  float size = mix(0.6, 1.6, seed.z) * (0.9 + dist * 0.022);
  vec3 at = origin + WIND * life * size * 6.5;
  // Lifts off the brink, then sinks into the lee.
  at.y += size * (0.10 + 0.75 * life - 0.95 * life * life);
  vec3 across = normalize(cross(at - cameraPosition, WIND));
  if (across.y < 0.0) across = -across;
  float grow = 0.35 + 1.1 * sqrt(life);
  vWorld = at + WIND * position.x * size * 4.6 * grow + across * position.y * size * 0.85 * grow;
  vUv = position.xy + 0.5;
  vSeed = seed.w * 40.0;
  vAlpha = smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.4) * gustAt(origin.xz);
  vAlpha *= mix(1.0, smoothstep(110.0, 220.0, dist), lull);
  // Far off they would only be smudges on the face of a dune.
  vAlpha *= 1.0 - smoothstep(360.0, 540.0, dist);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const plumeFragment = /* glsl */ `
in vec2 vUv;
in float vAlpha;
in vec3 vWorld;
in float vSeed;
out vec4 outColor;
uniform vec3 key, fill, sunDir, moonDir;
uniform float dayPhase;
${noiseGLSL}${shared}${skyGLSL}${hazeGLSL}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float edge = max(1.0 - dot(c, c), 0.0);
  float wisp = noise(vec2(vUv.x * 3.0 - time * 0.5 + vSeed, vUv.y * 7.0 + vSeed)) * 0.65
             + noise(vec2(vUv.x * 8.0 - time * 0.9, vUv.y * 17.0 + vSeed)) * 0.35;
  float a = edge * edge * smoothstep(0.28, 0.85, wisp) * vAlpha * 0.5;
  vec3 d = normalize(vWorld - cameraPosition);
  float through = pow(max(dot(d, mix(sunDir, moonDir, step(0.5, dayPhase))), 0.0), 7.0);
  vec3 air = skyColor(normalize(vec3(d.x, max(d.y, 0.02), d.z)));
  vec3 col = air * 0.85 + key * (0.05 + 0.30 * through) + fill * 0.5;
  outColor = vec4(applyHaze(col, vWorld, cameraPosition), a);
}`;

const grainVertex = /* glsl */ `
in vec3 origin;
in vec4 seed;
out float vAlpha;
uniform float pixelRatio;
${noiseGLSL}${shared}
void main() {
  float life = fract(time * mix(0.35, 0.8, seed.x) + seed.y);
  vec3 at = origin + WIND * life * mix(0.7, 2.6, seed.z);
  at += vec3(0.51, 0.0, 0.86) * (seed.w - 0.5) * life * 0.7;
  at.y += (life - life * life) * mix(0.15, 1.1, seed.w * seed.w) - life * life * 0.5 * seed.x;
  vec4 view = viewMatrix * vec4(at, 1.0);
  vAlpha = smoothstep(0.0, 0.1, life) * (1.0 - life) * gustAt(origin.xz) * smoothstep(0.7, 1.8, -view.z);
  gl_Position = projectionMatrix * view;
  gl_PointSize = pixelRatio * clamp(6.0 / max(-view.z, 0.5), 0.9, 1.7);
}`;

const grainFragment = /* glsl */ `
in float vAlpha;
out vec4 outColor;
uniform vec3 key, fill;
void main() {
  float a = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
  outColor = vec4(key * 0.22 + fill, a * vAlpha * 0.45);
}`;

/** 0 to 1: the wind near the player holds its breath, so nothing blows across the open mouth. */
const lull = { value: 0 };

const PLUMES = 420;
const GRAINS = 3600;

export function Drift() {
  const plumes = useMemo(() => {
    const rnd = seeded(7);
    const origin = new Float32Array(PLUMES * 3);
    const seed = new Float32Array(PLUMES * 4).map(rnd);
    for (let i = 0; i < PLUMES; i++) {
      let at: readonly [number, number, number];
      if (i < PLUMES * 0.45) {
        const t = 7 + 290 * Math.pow(rnd(), 1.5);
        at = [crestX(t), height(crestX(t), -t), -t];
      } else {
        let crest;
        do {
          const r = 70 + 620 * rnd();
          const a = (rnd() - 0.5) * 2.7;
          crest = nearestCrest(Math.sin(a) * r, -Math.cos(a) * r, 95);
        } while (!crest);
        at = crest;
      }
      origin.set(at, i * 3);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("origin", new THREE.InstancedBufferAttribute(origin, 3));
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = PLUMES;
    return new THREE.Mesh(g, airShader({ vertexShader: plumeVertex, fragmentShader: plumeFragment, side: THREE.DoubleSide, uniforms: { lull } }));
  }, []);

  const grains = useMemo(() => {
    const rnd = seeded(21);
    const origin = new Float32Array(GRAINS * 3);
    const seed = new Float32Array(GRAINS * 4).map(rnd);
    for (let i = 0; i < GRAINS; i++) {
      const onCrest = i < GRAINS * 0.7;
      const t = onCrest ? 1.5 + 45 * rnd() * rnd() : 2 + 16 * rnd();
      const x = onCrest ? crestX(t) + (rnd() - 0.3) * 0.5 : (rnd() - 0.5) * 2 * t;
      origin.set([x, height(x, -t) + 0.01, -t], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(origin, 3));
    g.setAttribute("origin", new THREE.BufferAttribute(origin, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    const m = airShader({ vertexShader: grainVertex, fragmentShader: grainFragment, uniforms: { pixelRatio: { value: 1 } } });
    const points = new THREE.Points(g, m);
    points.onBeforeRender = (gl) => {
      m.uniforms.pixelRatio.value = gl.getPixelRatio();
    };
    return points;
  }, []);

  useFrame((_, dt) => {
    const t = strikeTime();
    lull.value = THREE.MathUtils.damp(lull.value, t !== null && t > -5 ? 1 : 0, t === null ? 0.5 : 1.2, dt);
  });

  return (
    <group name="drift">
      <primitive object={plumes} frustumCulled={false} renderOrder={10} />
      <primitive object={grains} frustumCulled={false} renderOrder={11} />
    </group>
  );
}
