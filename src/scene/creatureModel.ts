import * as THREE from "three";
import { config } from "../config";
import { shader, solidGLSL } from "./shader";

const TAU = Math.PI * 2;

/**
 * The creature. Every length here is in body radii, so one mesh serves all sizes.
 * The body is a straight tube that the vertex shader bends along `spine`, a small
 * texture holding where each part of it is and which way it faces.
 */

export const SPINE = 72;
/** Length over radius: a 400 m one is 25 m across. */
export const SLENDER = 1 / config.creature.girth;

const spine = new THREE.DataTexture(new Float32Array(SPINE * 3 * 4), SPINE, 3, THREE.RGBAFormat, THREE.FloatType);

export const creature = {
  spine: { value: spine },
  radius: { value: 1 },
  /** 0 jaws shut, 1 wide open. */
  open: { value: 1 },
  /** How far the sand has run off it: 1 just out of the ground. */
  sandy: { value: 1 },
  /** Length of the throat behind the funnel. */
  gullet: { value: 1.2 },
  /** Light in the mouth: by day the player would fall into plain black. */
  lamp: { value: 1 },
  /** How thick the bristles are for its size. */
  coarse: { value: 1 },
};

export const creatureHead = new THREE.Vector3();

const bendGLSL = /* glsl */ `
uniform highp sampler2D spine;
uniform float radius, open;
const float LAST = ${(SPINE - 1).toFixed(1)};
const float SLENDER = ${SLENDER.toFixed(2)};
struct Frame { vec3 at, along, side, up; };
/** The frame d radii behind the head. In front of it, straight on. */
Frame frameAt(float d) {
  float k = clamp(d / SLENDER, 0.0, 1.0) * LAST;
  int i = int(min(floor(k), LAST - 1.0));
  float t = k - float(i);
  Frame f;
  f.at = mix(texelFetch(spine, ivec2(i, 0), 0).xyz, texelFetch(spine, ivec2(i + 1, 0), 0).xyz, t);
  f.side = normalize(mix(texelFetch(spine, ivec2(i, 1), 0).xyz, texelFetch(spine, ivec2(i + 1, 1), 0).xyz, t));
  f.up = normalize(mix(texelFetch(spine, ivec2(i, 2), 0).xyz, texelFetch(spine, ivec2(i + 1, 2), 0).xyz, t));
  f.along = cross(f.side, f.up);
  f.at -= f.along * min(d, 0.0) * radius;
  return f;
}
`;

/** Needs `noiseGLSL` before it. */
export const unevenGLSL = /* glsl */ `
/** The mouth is no perfect circle: broad corners, and a chipped edge. */
float uneven(float a, float d) {
  vec2 c = vec2(cos(a), sin(a));
  return 1.0 + (0.15 * (noise(c * 1.5 + 4.0) - 0.5) + 0.075 * (noise(c * 5.0 + 9.0) - 0.5) + 0.03 * (noise(c * 17.0) - 0.5)) * (1.0 - smoothstep(0.3, 5.0, d));
}
`;

const formGLSL = /* glsl */ `
uniform float gullet;
${unevenGLSL}/** Shut, it draws together like a purse. */
float drawn(float d) { return mix(mix(0.42, 1.0, open), 1.0, smoothstep(0.0, 2.8, d)); }

/** Hide like weathered rock: layers lying over each other, split by cracks. */
float relief(float a, float d) {
  float warp = 0.55 * noise(vec2(a * 1.6, d * 0.7)) + 0.16 * noise(vec2(a * 6.0, d * 2.0));
  float layer = fract((d + warp) * 1.25);
  float strata = smoothstep(0.0, 0.75, layer) * (1.0 - smoothstep(0.90, 1.0, layer));
  float lumps = noise(vec2(a * 2.4, d * 1.5 + 5.0)) - 0.5;
  float crack = 1.0 - abs(2.0 * noise(vec2(a * 4.2 + 0.6 * d, d * 1.1 + 30.0)) - 1.0);
  return 0.085 * strata + 0.12 * lumps - 0.075 * smoothstep(0.86, 1.0, crack);
}
float outside(float a, float d) {
  float e = 1.0 - min(d / 0.22, 1.0);
  float edge = 0.90 + 0.10 * sqrt(max(1.0 - e * e, 0.0));
  float r = edge * uneven(a, d) * drawn(d) * mix(1.0, 0.10, pow(smoothstep(17.0, SLENDER, d), 1.6));
  return r + relief(a, d) * smoothstep(0.0, 0.35, d);
}
/** From the edge of the lip (0) over the funnel down the throat (1): radius, depth. */
vec2 inside(float a, float w) {
  float lip = clamp(w / 0.25, 0.0, 1.0), cone = clamp((w - 0.25) / 0.5, 0.0, 1.0), throat = clamp((w - 0.75) / 0.25, 0.0, 1.0);
  float hole = 0.27 * mix(0.10, 1.0, open);
  float r = mix(0.90, 0.755, lip);
  // The last ring closes the throat.
  r = (mix(r, hole, cone) - 0.04 * throat) * step(w, 0.999);
  float rough = noise(vec2(a * 5.0, w * 14.0)) + 0.6 * noise(vec2(a * 15.0, w * 30.0)) - 0.8;
  float depth = 0.09 * lip * lip - 0.07 * rough * sin(3.14159 * lip) + 0.85 * pow(cone, 1.35) + gullet * throat;
  return vec2(r * uneven(a, 0.0) * drawn(0.0), depth);
}
/** Angle 0 is underneath, where the sand hides the seam. */
vec3 outwards(Frame f, float a) { return f.side * sin(a) - f.up * cos(a); }
`;

const bodyVertex = /* glsl */ `
out vec3 vWorld, vNormal, vAround, vAlong, vFacing;
out vec3 vSkin; // angle; distance behind the lip, or way down the mouth; 1 inside
${solidGLSL}${bendGLSL}${formGLSL}
vec3 skin(float a, float d, float within) {
  vec2 q = within > 0.5 ? inside(a, d) : vec2(outside(a, d), d);
  Frame f = frameAt(q.y);
  return f.at + outwards(f, a) * q.x * radius;
}
void main() {
  float a = position.x, d = position.y, within = position.z;
  vWorld = skin(a, d, within);
  vAround = skin(a + 0.02, d, within) - vWorld;
  vAlong = skin(a, d + (within > 0.5 ? 0.008 : 0.02), within) - vWorld;
  vNormal = cross(vAround, vAlong) * (within > 0.5 ? 1.0 : -1.0);
  vFacing = frameAt(0.0).along;
  vSkin = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const bodyFragment = /* glsl */ `
in vec3 vWorld, vNormal, vAround, vAlong, vSkin, vFacing;
out vec4 outColor;
uniform float radius, open, sandy, lamp;
${solidGLSL}
const float SLENDER = ${SLENDER.toFixed(2)};
float ridged(vec2 q) { return 1.0 - abs(2.0 * noise(q) - 1.0); }
/** Wrinkles around the body, cracks across them, and grain: too fine for the mesh. */
float folds(vec2 q) {
  q += 0.10 * vec2(noise(q * 5.0), noise(q * 5.0 + 20.0));
  float wrinkles = ridged(q * vec2(3.0, 9.0)) * 0.5 + ridged(q * vec2(8.0, 21.0) + 7.0) * 0.3;
  float cracks = smoothstep(0.80, 1.0, ridged(q * vec2(7.0, 3.5) + 3.0)) * 0.30;
  return 0.72 - 0.45 * wrinkles - cracks;
}
float stone(vec2 q) {
  return 0.16 * ridged(q * 17.0 + noise(q * 11.0)) + 0.055 * noise(q * 47.0) + 0.02 * noise(q * 130.0);
}
void main() {
  float a = vSkin.x, d = vSkin.y;
  bool within = vSkin.z > 0.5;
  vec2 q = within ? vec2(a, d * 2.2 + 40.0) : vec2(a, d);
  float e = 0.012;
  float h = folds(q), ha = folds(q + vec2(e, 0.0)) - h, hd = folds(q + vec2(0.0, e)) - h;
  // Coarse stone up close: pits and chips.
  float f = 0.003;
  float s = stone(q);
  ha += (stone(q + vec2(f, 0.0)) - s) * e / f;
  hd += (stone(q + vec2(0.0, f)) - s) * e / f;
  h += 1.6 * s;
  float top = normalize(vNormal).y;
  vec3 T = normalize(vAround), B = normalize(vAlong);
  vec3 N = normalize(normalize(vNormal) - (T * ha + B * hd) / e * (within ? 0.14 : 0.055));
  float cone = within ? clamp((d - 0.25) / 0.5, 0.0, 1.0) : 0.0;
  // Old hide the colour of rock, pale where it is worn.
  vec3 hide = mix(vec3(0.045, 0.034, 0.028), vec3(0.225, 0.178, 0.142), smoothstep(0.12, 1.0, h));
  float shut = 1.0;
  if (within) {
    // The lip turns to raw brown flesh, and then to nothing.
    hide = mix(hide, vec3(0.115, 0.066, 0.045) * (0.08 + 1.4 * h), smoothstep(0.02, 0.22, d));
    shut = mix(1.0, 0.36, smoothstep(0.05, 0.27, d)) * exp(-cone * 3.4) * (1.0 - smoothstep(0.74, 0.82, d));
  }
  // Sand lies on top of it and streams down its sides.
  float lying = smoothstep(0.25, 0.95, top + 0.35 * (h - 0.5)) * (0.30 + 0.60 * sandy);
  float stream = smoothstep(0.52, 0.80, noise(vec2(a * 1.2 - time * 0.6, d * 26.0)) * 0.6 + noise(vec2(a * 3.0 - time * 1.4, d * 60.0)) * 0.4) * sandy * 0.6;
  if (!within) hide = mix(hide, vec3(0.36, 0.31, 0.265), clamp(lying + stream, 0.0, 0.92));
  vec3 c = shade(hide, N, vWorld, 0.92, within ? 0.75 * smoothstep(0.0, 0.4, dot(vFacing, keyDir)) : 1.0);
  // Light thrown back by the lit dunes keeps the dark side readable.
  c += hide * (bounce * 4.5 + fill * mix(0.9, 2.6, dayPhase)) * (0.65 - 0.35 * N.y) * (within ? 1.35 : 1.15);
  outColor = vec4(applyHaze(c * shut * (within ? lamp : 1.0), vWorld, cameraPosition), 1.0);
}`;

/** The bristles: hundreds of long, thin blades that lie in the funnel and point at the throat. */
const hornVertex = /* glsl */ `
uniform float coarse;
in vec4 root; // angle, layer, where the tip ends, a random number
out vec3 vWorld, vNormal, vFacing;
out float vRidge; // 1 along its middle, 0 at its edges
out vec4 vBlade; // along the blade, random, how far back it stands, its tuft
${solidGLSL}${bendGLSL}${formGLSL}
void main() {
  float v = position.y;
  // They stir, in slow waves around the mouth.
  float sway = sin(time * 1.7 + root.x * 3.0 + root.w * 2.0);
  // They gather in tufts, with dark gaps between them.
  vec2 round_ = vec2(cos(root.x), sin(root.x));
  float tuft = noise(round_ * 13.0 + 3.0);
  float lean = noise(round_ * 9.0 + 20.0) - 0.5;
  // Each has a bend of its own, like long grass.
  float own = fract(root.w * 37.7), other = fract(root.w * 91.3);
  float a = root.x + (0.26 * (root.w - 0.5) + 0.36 * lean + 0.022 * sway) * v * v + 0.04 * (own - 0.5) * sin(3.14159 * v);
  float tip = mix(0.22, 0.54, root.z) * mix(0.10, 1.0, open);
  // They stand in rows, one behind the other down the funnel. Each one arches out of the flesh,
  // over those further in, and bends down the throat. The short ones reach less deep.
  float gum = 0.79 - 0.16 * root.y;
  float from = 0.05 + 0.85 * pow(clamp((0.755 - gum) / 0.485, 0.0, 1.0), 1.35);
  float reach = max(mix(0.62, 0.26, root.z) + 0.12 * root.y - from + 0.05, 0.16);
  float arch = 0.09 * mix(0.75, 1.35, other);
  float wide = uneven(root.x, 0.0) * drawn(0.0);
  float r = mix(gum, tip, 1.0 - pow(1.0 - v, 1.35)) * wide;
  float buried = pow(1.0 - v, 7.0);
  float depth = from + 0.08 * buried + reach * v * v - arch * sin(3.14159 * v) + 0.02 * sway * v;
  Frame f = frameAt(depth);
  vec3 dir = outwards(f, a), around = f.side * cos(a) + f.up * sin(a);
  // Its upper side turns with the bend: towards you on the arch, towards the middle of the throat at the tip.
  float inwards = 1.35 * (gum - tip) * pow(1.0 - v, 0.35) * wide;
  float down = 2.0 * reach * v - 3.14159 * arch * cos(3.14159 * v);
  vec3 upper = normalize(f.along * (inwards + 0.001) - dir * down);
  vec3 n = around * cos(position.x) + upper * sin(position.x);
  float thick = mix(0.0070, 0.0016, v) * mix(0.75, 1.3, own) * coarse;
  vWorld = f.at + (dir * r + n * thick) * radius;
  vNormal = n;
  vFacing = f.along;
  vRidge = sin(position.x);
  vBlade = vec4(v, root.w, root.y, tuft);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const hornFragment = /* glsl */ `
in vec3 vWorld, vNormal, vFacing;
in float vRidge;
in vec4 vBlade;
uniform float lamp;
out vec4 outColor;
${solidGLSL}
void main() {
  vec3 N = normalize(vNormal);
  float v = vBlade.x;
  vec3 horn = mix(vec3(0.17, 0.125, 0.092), vec3(0.50, 0.42, 0.33), smoothstep(0.05, 0.55, v)) * mix(0.35, 1.25, vBlade.y);
  // Each one stands in the shade of its neighbours, more so further in.
  float shade0 = mix(0.31, 1.0, smoothstep(0.0, 0.37, v)) * mix(1.0, 0.34, smoothstep(0.5, 1.0, v));
  // The front ones catch the light, those behind them hardly any.
  shade0 *= mix(1.9, 0.55, smoothstep(0.1, 0.9, vBlade.z)) * mix(0.52, 1.3, smoothstep(0.25, 0.7, vBlade.w));
  shade0 *= mix(0.34, 1.15, smoothstep(0.05, 0.75, abs(vRidge)));
  // Deeper shade all over, but for the brightest. Most of all in the cold light of the moon.
  shade0 = 2.0 * pow(shade0 / 2.0, mix(1.34, 1.58, dayPhase)) * mix(1.0, 0.85, dayPhase);
  vec3 c = shade(horn, N, vWorld, 0.6, 0.8 * smoothstep(0.0, 0.4, dot(vFacing, keyDir)));
  c += horn * (bounce * 3.6 + fill * mix(1.3, 2.6, dayPhase)) * (0.10 + 1.25 * pow(max(dot(N, normalize(cameraPosition - vWorld)), 0.0), 2.5));
  outColor = vec4(applyHaze(c * shade0 * lamp, vWorld, cameraPosition), 1.0);
}`;

/** Rows of rings, each a distance and whether it is inside the mouth. */
function bodyGeometry() {
  const around = 192;
  const rings: [number, number][] = [];
  for (let i = 60; i >= 0; i--) rings.push([i / 60, 1]);
  for (let i = 0; i <= 420; i++) rings.push([SLENDER * Math.pow(i / 420, 1.75), 0]);
  const position = new Float32Array(rings.length * (around + 1) * 3);
  const index: number[] = [];
  let n = 0;
  rings.forEach(([d, inside], j) => {
    for (let i = 0; i <= around; i++) {
      position.set([(i / around) * TAU, d, inside], n);
      n += 3;
      if (j && i < around) {
        const p = j * (around + 1) + i;
        const q = p - around - 1;
        index.push(q, p, q + 1, q + 1, p, p + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

function bristleGeometry() {
  const COUNT = 820;
  const root = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) root.set([((i + Math.random()) / COUNT) * TAU, Math.random(), Math.random() ** 1.2, Math.random()], i * 4);
  const g = new THREE.InstancedBufferGeometry();
  const [U, V] = [5, 22];
  const position: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= V; j++)
    for (let i = 0; i <= U; i++) {
      position.push((i / U) * TAU, j / V, 0);
      if (j && i < U) {
        const p = j * (U + 1) + i;
        const q = p - U - 1;
        index.push(q, q + 1, p, q + 1, p + 1, p);
      }
    }
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.setAttribute("root", new THREE.InstancedBufferAttribute(root, 4));
  g.instanceCount = COUNT;
  return g;
}

export function createCreature() {
  const group = new THREE.Group();
  group.name = "creature";
  const add = (geometry: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => {
    const mesh = new THREE.Mesh(geometry, shader({ vertexShader, fragmentShader, uniforms: creature, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  add(bodyGeometry(), bodyVertex, bodyFragment);
  add(bristleGeometry(), hornVertex, hornFragment);
  return group;
}

const [p, q, t0, side, up] = Array.from({ length: 5 }, () => new THREE.Vector3());
const Y = new THREE.Vector3(0, 1, 0);
export const creatureFacing = new THREE.Vector3(0, 0, 1);

/** Lays the body along a curve, head at `s` metres. `at` may be asked for points before the start. */
export function poseCreature(at: (s: number, out: THREE.Vector3) => THREE.Vector3, s: number, radius: number) {
  const data = spine.image.data as Float32Array;
  const gap = (SLENDER * radius) / (SPINE - 1);
  side.set(1, 0, 0);
  for (let i = SPINE - 1; i >= 0; i--) {
    at(s - i * gap - 0.5, p);
    at(s - i * gap + 0.5, q);
    t0.subVectors(q, p).normalize();
    p.lerp(q, 0.5);
    // Lying down, its back is up. Upright, carry the last direction on, so it never twists.
    if (Math.abs(t0.y) < 0.9) side.crossVectors(Y, t0).normalize();
    else side.addScaledVector(t0, -side.dot(t0)).normalize();
    up.crossVectors(t0, side);
    data.set([p.x, p.y, p.z, 1], i * 4);
    data.set([side.x, side.y, side.z, 0], (SPINE + i) * 4);
    data.set([up.x, up.y, up.z, 0], (SPINE * 2 + i) * 4);
  }
  spine.needsUpdate = true;
  creature.radius.value = radius;
  // Where the head is now and where it faces, for the camera, the sand and the dust.
  creatureHead.copy(p);
  creatureFacing.copy(t0);
}
