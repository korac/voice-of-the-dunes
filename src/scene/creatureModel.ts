import * as THREE from "three";
import { shader, solidGLSL } from "./shader";

const TAU = Math.PI * 2;

/**
 * The creature. Every length here is in body radii, so one mesh serves all sizes.
 * The body is a straight tube that the vertex shader bends along `spine`, a small
 * texture holding where each part of it is and which way it faces.
 */

export const SPINE = 72;
/** Length over radius: a 400 m one is 22 m across. */
export const SLENDER = 36.4;

const spine = new THREE.DataTexture(new Float32Array(SPINE * 3 * 4), SPINE, 3, THREE.RGBAFormat, THREE.FloatType);

export const creature = {
  spine: { value: spine },
  radius: { value: 1 },
  /** 0 jaws shut, 1 wide open. */
  open: { value: 1 },
  /** How far the sand has run off it: 1 just out of the ground. */
  sandy: { value: 1 },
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

const skinGLSL = /* glsl */ `
/** Relief of the hide at angle a, d radii behind the lip. Also tells how deep in a seam we are. */
float relief(float a, float d, out float seam) {
  float turn = a / 6.28318530718;
  // Collars, each one overlapping the next, with torn edges.
  float torn = 0.16 * noise(vec2(cos(a), sin(a)) * 7.0 + floor(d * 0.95) * 3.1);
  float t = fract(d * 0.95 + torn);
  seam = 1.0 - smoothstep(0.0, 0.2, t);
  float grooves = noise(vec2(turn * 90.0, floor(d * 0.95) * 9.0 + d * 0.8));
  return 0.12 * smoothstep(0.0, 0.9, t) * (1.0 - smoothstep(0.96, 1.0, t)) + 0.028 * (grooves - 0.5);
}
float outerRadius(float d) {
  // The lip draws shut like a purse.
  float head = mix(mix(0.30, 1.10, open), 1.0, smoothstep(0.0, 1.9, d));
  return head * mix(1.0, 0.10, pow(smoothstep(17.0, SLENDER, d), 1.6));
}
float innerRadius(float d) {
  return outerRadius(0.0) * 0.93 * mix(1.0, 0.40, smoothstep(0.0, 3.4, d));
}
`;

const bodyVertex = /* glsl */ `
out vec3 vWorld;
out vec4 vSkin; // angle, distance behind the lip, 1 inside, height above the frame
out vec3 vAlong, vOut;
${solidGLSL}${bendGLSL}${skinGLSL}
void main() {
  float a = position.x, d = position.y, inside = position.z;
  Frame f = frameAt(d);
  vec3 dir = f.side * cos(a) + f.up * sin(a);
  float seam;
  float r = inside > 0.5 ? innerRadius(d) : outerRadius(d) * (1.0 + relief(a, d, seam) * smoothstep(0.0, 0.5, d));
  vWorld = f.at + dir * r * radius;
  vSkin = vec4(a, d, inside, r);
  vAlong = f.along;
  vOut = dir;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const bodyFragment = /* glsl */ `
in vec3 vWorld;
in vec4 vSkin;
in vec3 vAlong, vOut;
out vec4 outColor;
uniform float radius, open, sandy;
${solidGLSL}
const float SLENDER = ${SLENDER.toFixed(2)};
${skinGLSL}
void main() {
  float a = vSkin.x, d = vSkin.y;
  vec3 along = normalize(vAlong), away = normalize(vOut);
  vec3 around = cross(along, away);
  vec3 c;
  if (vSkin.z > 0.5) {
    // The gullet: wet, ribbed, and dark within a body's width.
    float rib = 0.5 + 0.5 * sin(d * 16.0 + 1.5 * noise(vec2(a * 3.0, d * 2.0)));
    vec3 N = normalize(-away + along * (0.35 + 0.5 * (rib - 0.5)) + around * 0.5 * (noise(vec2(a * 14.0, d * 5.0)) - 0.5));
    vec3 flesh = mix(vec3(0.085, 0.030, 0.024), vec3(0.20, 0.075, 0.055), rib);
    c = shade(flesh, N, vWorld, 0.35, 0.35) * exp(-d * 1.15);
  } else {
    float seam, unused;
    float h = relief(a, d, seam);
    float e = 0.012;
    float ha = (relief(a + e, d, unused) - h) / e;
    float hd = (relief(a, d + e, unused) - h) / e;
    // Hide that has been scoured for centuries: long scratches over fine pores.
    vec2 q = vec2(a * 52.0, d * 13.0);
    float fine = noise(q) * 0.5 + noise(q * 2.3 + 9.0) * 0.3 + noise(q * vec2(5.1, 7.0)) * 0.2;
    float beside = noise(q + vec2(0.35, 0.0)) * 0.5 + noise(q * 2.3 + 9.0 + vec2(0.35, 0.0)) * 0.3 + noise(q * vec2(5.1, 7.0) + vec2(0.35, 0.0)) * 0.2;
    vec3 N = normalize(away - around * ha + along * hd + around * (fine - beside) * 1.1);
    // Old hide the colour of the dunes at dusk, polished on the high parts.
    float worn = smoothstep(0.03, 0.11, h);
    vec3 hide = mix(vec3(0.105, 0.080, 0.066), vec3(0.27, 0.215, 0.175), worn * (0.55 + 0.45 * fine));
    hide *= 0.55 + 0.45 * (1.0 - seam);
    // Sand lies on top of it and streams out of the seams.
    float lying = smoothstep(0.25, 0.8, N.y + 0.5 * (fine - 0.5)) * (0.35 + 0.65 * sandy);
    float stream = smoothstep(0.55, 0.8, noise(vec2(a * 9.0, d * 1.3 - time * 2.4))) * sandy * 0.6;
    hide = mix(hide, vec3(0.45, 0.39, 0.33), clamp(lying + stream, 0.0, 0.9));
    c = shade(hide, N, vWorld, 0.72, 1.0);
    // Light thrown back by the lit dunes keeps the dark side readable.
    c += hide * (bounce * 4.5 + fill * mix(0.9, 2.6, dayPhase)) * (0.65 - 0.35 * N.y);
    c *= mix(0.4, 1.0, 1.0 - seam * 0.85);
  }
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

/** Needles: bent horns, rooted in the wall of the mouth and folding inwards as it shuts. */
const hornVertex = /* glsl */ `
in vec4 root; // angle, depth inside the mouth, length, lean when open
out vec3 vWorld, vNormal;
out float vTip;
const float SHUT = 1.2, CURL = 0.6, WIDE = 0.014;
${solidGLSL}${bendGLSL}${skinGLSL}
vec3 horn(vec2 q) {
  float a = root.x, v = q.y;
  Frame f = frameAt(root.y);
  vec3 dir = f.side * cos(a) + f.up * sin(a);
  // 0 leans straight ahead, a quarter turn points at the middle of the mouth.
  float lean = mix(SHUT, root.w, open);
  float bow = lean + CURL * v;
  float ahead = (sin(bow) - sin(lean)) / CURL * root.z;
  float inward = (cos(lean) - cos(bow)) / CURL * root.z;
  vec3 back = dir * cos(bow) + f.along * sin(bow);
  vec3 round = cross(f.along, dir) * cos(q.x) + back * sin(q.x);
  return f.at + (dir * (innerRadius(root.y) - inward) + f.along * ahead + round * WIDE * pow(1.0 - v, 0.85)) * radius;
}
void main() {
  vec3 p = horn(position.xy);
  vWorld = p;
  vNormal = cross(horn(position.xy + vec2(0.05, 0.0)) - p, horn(position.xy + vec2(0.0, -0.02)) - p);
  vTip = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const hornFragment = /* glsl */ `
in vec3 vWorld, vNormal;
in float vTip;
out vec4 outColor;
${solidGLSL}
void main() {
  vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
  vec3 c = shade(mix(vec3(0.16, 0.11, 0.08), vec3(0.62, 0.54, 0.43), smoothstep(0.0, 0.7, vTip)), N, vWorld, 0.35, 0.9);
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

function bodyGeometry() {
  const around = 144;
  const rings: [number, number][] = [];
  for (let i = 26; i >= 0; i--) rings.push([(i / 26) * 4.2, 1]);
  for (let i = 0; i <= 420; i++) rings.push([SLENDER * Math.pow(i / 420, 1.55), 0]);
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

function needleGeometry() {
  const [ROWS, EACH] = [11, 64];
  const root = new Float32Array(ROWS * EACH * 4);
  for (let k = 0; k < ROWS; k++)
    for (let i = 0; i < EACH; i++)
      root.set([(i / EACH) * TAU + k * 0.049, 0.03 + k * 0.17, 0.42 + 0.22 * Math.random(), 0.35 + k * 0.05], (k * EACH + i) * 4);
  const g = new THREE.InstancedBufferGeometry();
  const [U, V] = [6, 12];
  const position: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= V; j++)
    for (let i = 0; i <= U; i++) {
      position.push((i / U) * TAU, Math.min(j / V, 0.999), 0);
      if (j && i < U) {
        const p = j * (U + 1) + i;
        const q = p - U - 1;
        index.push(q, q + 1, p, q + 1, p + 1, p);
      }
    }
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.setAttribute("root", new THREE.InstancedBufferAttribute(root, 4));
  g.instanceCount = ROWS * EACH;
  return g;
}

export function createCreature() {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => {
    const mesh = new THREE.Mesh(geometry, shader({ vertexShader, fragmentShader, uniforms: creature, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  add(bodyGeometry(), bodyVertex, bodyFragment);
  add(needleGeometry(), hornVertex, hornFragment);
  return group;
}

const [p, q, t0, side, up] = Array.from({ length: 5 }, () => new THREE.Vector3());

/** Lays the body along a curve, head at `s` metres. `at` may be asked for points before the start. */
export function poseCreature(at: (s: number, out: THREE.Vector3) => THREE.Vector3, s: number, radius: number) {
  const data = spine.image.data as Float32Array;
  const gap = (SLENDER * radius) / (SPINE - 1);
  // Carry one sideways direction from tail to head, so the body never twists on itself.
  side.set(1, 0, 0);
  for (let i = SPINE - 1; i >= 0; i--) {
    at(s - i * gap, p);
    at(s - i * gap + 0.5, q);
    t0.subVectors(q, p).normalize();
    side.addScaledVector(t0, -side.dot(t0)).normalize();
    up.crossVectors(t0, side);
    data.set([p.x, p.y, p.z, 1], i * 4);
    data.set([side.x, side.y, side.z, 0], (SPINE + i) * 4);
    data.set([up.x, up.y, up.z, 0], (SPINE * 2 + i) * 4);
  }
  spine.needsUpdate = true;
  creature.radius.value = radius;
  // Where the head is now, for the camera.
  creatureHead.set(data[0], data[1], data[2]);
}
