import * as THREE from "three";
import { height } from "../terrain/height";

/** What the round does to the sand: dents, the device's shadow, waves from its hits. */

const MARKS = 14;
export const ground = {
  /** Dents and mounds: x, z, radius, depth (negative rises). */
  marks: { value: Array.from({ length: MARKS }, () => new THREE.Vector4()) },
  /** The device: x, z, height above the sand, half width. */
  post: { value: new THREE.Vector4() },
  /** Hills and holes as wide as the creature: x, z, radius, height. A negative radius: steep sides, a flat top or floor. */
  swells: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  /** How wide the pit of a giant is. */
  pit: { value: 10 },
  /** 0 to 1: the sand shakes until it flows, and lies in gravel. */
  boil: { value: 0 },
  /** The latest hit: x, z, seconds since, strength. */
  wave: { value: new THREE.Vector4(0, 0, 99, 0) },
};

/** The baked height of the bare sand, once there is one. */
export const surface = { value: null as THREE.Texture | null };

let next = 0;
export function mark(x: number, z: number, radius: number, depth: number) {
  ground.marks.value[next].set(x, z, radius, depth);
  next = (next + 1) % MARKS;
}
export function clearGround() {
  for (const m of ground.marks.value) m.set(0, 0, 0, 0);
  for (const s of ground.swells.value) s.set(0, 0, 0, 0);
  ground.post.value.set(0, 0, 0, 0);
  ground.wave.value.set(0, 0, 99, 0);
}

/** How far the swells lift the sand here. The same sum as in the shader. */
export function swellAt(x: number, z: number) {
  let h = 0;
  for (const s of ground.swells.value) if (s.z) h += s.w * Math.exp(-Math.pow(((x - s.x) ** 2 + (z - s.y) ** 2) / (s.z * s.z), s.z < 0 ? 2 : 1));
  return h;
}

/** Where a ray first meets the sand, or null if it leaves for the sky. */
export function hitSand(from: THREE.Vector3, dir: THREE.Vector3, far = 60) {
  let t = 0.2;
  let step = 0.1;
  while (t < far) {
    const gap = from.y + dir.y * t - height(from.x + dir.x * t, from.z + dir.z * t);
    if (gap < 0) {
      if (step < 0.004) return { x: from.x + dir.x * t, z: from.z + dir.z * t };
      t -= step;
      step *= 0.25;
    }
    t += step;
    if (step >= 0.1) step = 0.1 + t * 0.03;
  }
  return null;
}

/** For the vertex and the fragment shader. Returns height, slope x, slope z. */
export const swellGLSL = /* glsl */ `
uniform vec4 swells[4];
vec3 swellAt(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 s = swells[i];
    if (s.z == 0.0) continue;
    vec2 q = p - s.xy;
    float k = dot(q, q) / (s.z * s.z);
    if (k > 12.0) continue;
    bool flat_ = s.z < 0.0;
    float h = s.w * exp(flat_ ? -k * k : -k);
    sum += vec3(h, (flat_ ? -4.0 * k : -2.0) * h * q / (s.z * s.z));
  }
  return sum;
}
`;

export const groundGLSL = /* glsl */ `
uniform vec4 marks[${MARKS}];
uniform vec4 post, wave;
uniform float boil;
/** Slope added by dents and by the ring running out from the device. */
vec2 markSlope(vec2 p) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < ${MARKS}; i++) {
    vec4 m = marks[i];
    vec2 q = p - m.xy;
    float r2 = dot(q, q) / max(m.z * m.z, 1e-6);
    if (m.z <= 0.0 || r2 > 9.0) continue;
    // A bowl with a soft raised rim.
    g += q / (m.z * m.z) * m.w * (3.4 - 1.5 * r2) * exp(-r2 * 1.15);
  }
  vec2 q = p - wave.xy;
  float r = length(q);
  float at = (r - 0.10 - wave.z * 2.2) / 0.05;
  g += q / max(r, 0.01) * at * exp(-at * at) * wave.w * 0.5 * exp(-wave.z * 3.2) * smoothstep(0.06, 0.16, r);
  return g;
}
/** The device's long shadow. 1 is lit. */
float postShadow(vec2 p, vec3 toLight) {
  if (post.z <= 0.0) return 1.0;
  vec2 q = p - post.xy;
  float flatLen = max(length(toLight.xz), 1e-3);
  vec2 away = -toLight.xz / flatLen;
  float along = dot(q, away);
  if (along < -0.08) return 1.0;
  float up = along * toLight.y / flatLen; // height at which light reaching p passes the device
  float across = abs(q.x * away.y - q.y * away.x);
  float wide = post.w * mix(0.62, 1.0, smoothstep(0.10, 0.30, up / post.z));
  float soft = 0.006 + max(along, 0.0) * 0.016;
  float s = (1.0 - smoothstep(wide - soft, wide + soft, across)) * (1.0 - smoothstep(post.z * 0.94, post.z * 1.05, up));
  return 1.0 - s * smoothstep(-0.08, 0.0, along);
}
`;
