import { config } from "../config";

/**
 * The one height function, in TypeScript and GLSL. Both are generated from the
 * same constants and use the same integer hash, so anything placed on the sand
 * by the CPU sits on the sand the GPU draws. Edit the two halves together.
 */

const T = config.terrain;
const DEG = Math.PI / 180;

const starArms = T.stars.flatMap(([x, z, h, r, rot]) =>
  [0, 1, 2].map((i) => {
    const a = (rot + i * 120 + (i === 1 ? 14 : 0)) * DEG;
    return { x, z, h, along: h / r, ax: Math.cos(a), az: Math.sin(a), bend: (i - 1) * 0.0007 + 0.0005 };
  }),
);

// ---------------------------------------------------------------- TypeScript

function hash(ix: number, iy: number) {
  let h = Math.imul(ix, 0x27d4eb2f) ^ Math.imul(iy, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

export function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ss = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smax = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

type Layer = { dir: readonly [number, number]; length: number; height: number; warp: number; seed: number };

function dunes(x: number, z: number, l: Layer) {
  const w =
    (noise(x / (l.length * 1.7) + l.seed, z / (l.length * 1.7)) - 0.5) * 2 * l.warp +
    (noise(x / (l.length * 0.55), z / (l.length * 0.55) + l.seed) - 0.5) * 0.36 * l.warp;
  const u = (x * l.dir[0] + z * l.dir[1]) / l.length + w;
  const s = u - Math.floor(u);
  const a = s / 0.66;
  const b = (1 - s) / 0.34;
  const profile = s < 0.66 ? a * a * (2.35 - 1.35 * a) : b * b * (2 - b);
  const amp = ss(0.12, 0.85, noise(x / (l.length * 1.25) + l.seed * 3, z / (l.length * 1.25) - l.seed));
  return profile * amp * l.height;
}

/** Sideways position of the near crest, `t` metres ahead of the player. */
export function crestX(t: number) {
  return (
    -1.9 +
    15 * ss(3, 58, t) -
    118 * ss(42, 235, t) +
    95 * ss(225, 430, t) +
    (noise(t / 17, 3.5) - 0.5) * 3 * ss(8, 40, t)
  );
}

/** Height of the near crest, `t` metres ahead of the player. */
export function crestY(t: number) {
  return 25 - 11.5 * ss(3, 72, t) + 29 * ss(80, 250, t) - 30 * ss(320, 640, t);
}

function nearCrest(x: number, z: number) {
  const t = -z;
  const slope = (crestX(t + 0.5) - crestX(t - 0.5));
  const d = (x - crestX(t)) / Math.sqrt(1 + slope * slope);
  const drop = d > 0 ? 0.34 * (Math.sqrt(d * d + 49) - 7) : 0.6 * (Math.sqrt(d * d + 0.02) - 0.1414);
  return crestY(t) - drop;
}

function starDunes(x: number, z: number) {
  let h = -50;
  for (const s of starArms) {
    const qx = x - s.x;
    const qz = z - s.z;
    const along = qx * s.ax + qz * s.az;
    const across = -qx * s.az + qz * s.ax + s.bend * along * Math.max(along, 0) + 10 * Math.sin(along * 0.019 + s.x) * clamp01(along / 120);
    const back = Math.min(along, 0);
    h = smax(h, s.h - s.along * Math.max(along, 0) - 0.5 * Math.sqrt(across * across + back * back + 60), 3);
  }
  return h;
}

export function height(x: number, z: number) {
  const near = ss(T.fieldNear, T.fieldFar, Math.sqrt(x * x + z * z));
  const small = dunes(x, z, T.small);
  const field = (dunes(x, z, T.big) + small) * (0.16 + 0.84 * near);
  return smax(smax(field, nearCrest(x, z), T.blend), starDunes(x, z) + small * 0.6 * near, T.blend);
}

// ---------------------------------------------------------------------- GLSL

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const layer = (l: Layer) =>
  `dunes(p, vec2(${f(l.dir[0])}, ${f(l.dir[1])}), ${f(l.length)}, ${f(l.height)}, ${f(l.warp)}, ${f(l.seed)})`;

export const noiseGLSL = /* glsl */ `
float hash21(ivec2 p) {
  uint h = (uint(p.x) * 0x27d4eb2fu) ^ (uint(p.y) * 0x165667b1u);
  h ^= h >> 15; h *= 0x85ebca6bu;
  h ^= h >> 13; h *= 0xc2b2ae35u;
  h ^= h >> 16;
  return float(h >> 8) / 16777216.0;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 w = p - i;
  vec2 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  float a = hash21(c);
  float b = hash21(c + ivec2(1, 0));
  float d = hash21(c + ivec2(0, 1));
  float e = hash21(c + ivec2(1, 1));
  return a + (b - a) * u.x + (d - a + (a - b - d + e) * u.x) * u.y;
}
`;

/** Needs `noiseGLSL` before it. */
export const heightGLSL = /* glsl */ `
float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
float dunes(vec2 p, vec2 dir, float len, float hgt, float warp, float seed) {
  float w = (noise(vec2(p.x / (len * 1.7) + seed, p.y / (len * 1.7))) - 0.5) * 2.0 * warp
          + (noise(vec2(p.x / (len * 0.55), p.y / (len * 0.55) + seed)) - 0.5) * 0.36 * warp;
  float s = fract(dot(p, dir) / len + w);
  float a = s / 0.66;
  float b = (1.0 - s) / 0.34;
  float profile = s < 0.66 ? a * a * (2.35 - 1.35 * a) : b * b * (2.0 - b);
  float amp = smoothstep(0.12, 0.85, noise(vec2(p.x / (len * 1.25) + seed * 3.0, p.y / (len * 1.25) - seed)));
  return profile * amp * hgt;
}
float crestX(float t) {
  return -1.9 + 15.0 * smoothstep(3.0, 58.0, t) - 118.0 * smoothstep(42.0, 235.0, t) + 95.0 * smoothstep(225.0, 430.0, t)
    + (noise(vec2(t / 17.0, 3.5)) - 0.5) * 3.0 * smoothstep(8.0, 40.0, t);
}
float crestY(float t) {
  return 25.0 - 11.5 * smoothstep(3.0, 72.0, t) + 29.0 * smoothstep(80.0, 250.0, t)
    - 30.0 * smoothstep(320.0, 640.0, t);
}
float nearCrest(vec2 p) {
  float t = -p.y;
  float slope = crestX(t + 0.5) - crestX(t - 0.5);
  float d = (p.x - crestX(t)) / sqrt(1.0 + slope * slope);
  float drop = d > 0.0 ? 0.34 * (sqrt(d * d + 49.0) - 7.0) : 0.6 * (sqrt(d * d + 0.02) - 0.1414);
  return crestY(t) - drop;
}
float starArm(float h, vec2 q, float phase, float top, float slope, vec2 a, float bend) {
  float along = dot(q, a);
  float across = -q.x * a.y + q.y * a.x + bend * along * max(along, 0.0)
    + 10.0 * sin(along * 0.019 + phase) * clamp(along / 120.0, 0.0, 1.0);
  float back = min(along, 0.0);
  return smax(h, top - slope * max(along, 0.0) - 0.5 * sqrt(across * across + back * back + 60.0), 3.0);
}
float starDunes(vec2 p) {
  float h = -50.0;
${starArms
  .map(
    (s) =>
      `  h = starArm(h, p - vec2(${f(s.x)}, ${f(s.z)}), ${f(s.x)}, ${f(s.h)}, ${f(s.along)}, vec2(${s.ax.toFixed(9)}, ${s.az.toFixed(9)}), ${s.bend.toFixed(7)});`,
  )
  .join("\n")}
  return h;
}
float terrainHeight(vec2 p) {
  float near = smoothstep(${f(T.fieldNear)}, ${f(T.fieldFar)}, length(p));
  float small = ${layer(T.small)};
  float field = (${layer(T.big)} + small) * (0.16 + 0.84 * near);
  return smax(smax(field, nearCrest(p), ${f(T.blend)}), starDunes(p) + small * 0.6 * near, ${f(T.blend)});
}
`;
