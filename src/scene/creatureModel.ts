import * as THREE from "three";
import { env } from "./env";
import { shader, solidGLSL } from "./shader";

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
#if DESIGN == 1
  // Armour wound around the body like the thread of a drill.
  float t = fract(d * 0.62 + turn * 3.0 + 0.05 * noise(vec2(cos(a), sin(a)) * 3.0 + d));
  float plate = smoothstep(0.0, 0.80, t) * (1.0 - smoothstep(0.93, 1.0, t));
  seam = 1.0 - smoothstep(0.0, 0.16, t) + smoothstep(0.95, 1.0, t);
  float crack = noise(vec2(turn * 60.0 + 7.0 * floor(d * 0.62 + turn * 3.0), d * 1.6));
  return 0.105 * plate + 0.030 * (crack - 0.5) * plate;
#elif DESIGN == 2
  // Cords drawn tight under a leather skin, wrinkled where it bends.
  float cord = abs(sin(turn * 3.14159265 * 13.0 + 0.8 * noise(vec2(turn * 13.0, d * 0.35))));
  float fold = noise(vec2(d * 3.1, turn * 9.0));
  seam = 1.0 - smoothstep(0.05, 0.4, cord);
  return 0.085 * pow(cord, 0.6) + 0.035 * fold;
#else
  // Collars, each one overlapping the next, with torn edges.
  float torn = 0.16 * noise(vec2(cos(a), sin(a)) * 7.0 + floor(d * 0.95) * 3.1);
  float t = fract(d * 0.95 + torn);
  seam = 1.0 - smoothstep(0.0, 0.2, t);
  float grooves = noise(vec2(turn * 90.0, floor(d * 0.95) * 9.0 + d * 0.8));
  return 0.12 * smoothstep(0.0, 0.9, t) * (1.0 - smoothstep(0.96, 1.0, t)) + 0.028 * (grooves - 0.5);
#endif
}
float outerRadius(float d) {
#if DESIGN == 2
  float head = mix(0.80, 1.0, smoothstep(0.0, 2.0, d)) + 0.10 * exp(-pow((d - 0.5) / 0.5, 2.0));
#elif DESIGN == 3
  float head = mix(mix(0.30, 1.10, open), 1.0, smoothstep(0.0, 1.9, d));
#else
  float head = mix(0.80, 1.0, smoothstep(0.0, 1.5, d));
#endif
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
    c += hide * (bounce * 2.2 + fill * mix(0.9, 2.6, dayPhase)) * (0.65 - 0.35 * N.y);
    c *= mix(0.4, 1.0, 1.0 - seam * 0.85);
  }
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

/** Jaws and teeth are all the same bent horn, placed around the mouth. */
const hornVertex = /* glsl */ `
in vec4 root;   // angle, depth inside the mouth, distance out (share of the wall), length
in vec4 swing;  // width, lean when open, lean when shut, curl
in vec3 shape;  // swirl, thickness, 0 tooth to 1 jaw
out vec3 vWorld, vNormal;
out vec3 vHorn; // along, across, jaw
${solidGLSL}${bendGLSL}${skinGLSL}
vec3 horn(vec2 q) {
  float a = root.x, v = q.y;
  Frame f = frameAt(root.y);
  vec3 dir = f.side * cos(a) + f.up * sin(a);
  vec3 around = cross(f.along, dir);
  float wall = root.y > 0.01 ? innerRadius(root.y) : outerRadius(0.0) * 0.96;
  // 0 leans straight ahead, a quarter turn points at the middle of the mouth.
  float lean = mix(swing.z, swing.y, open);
  float curl = swing.w;
  float ahead = (sin(lean + curl * v) - sin(lean)) / curl * root.w;
  float inward = (cos(lean) - cos(lean + curl * v)) / curl * root.w;
  float bow = lean + curl * v;
  vec3 back = dir * cos(bow) + f.along * sin(bow); // away from the mouth's middle
  float taper = pow(1.0 - v, shape.z > 0.5 ? 0.62 : 0.85) * (shape.z > 0.5 ? smoothstep(-0.35, 0.25, v) : 1.0);
  vec3 at = f.at + (dir * (wall * root.z - inward) + f.along * ahead) * radius;
  at += around * shape.x * v * v * root.w * radius;
  float w = cos(q.x), k = sin(q.x);
  // Blades are hollowed on the inside and keeled on the back.
  at += (around * w * swing.x + back * (k * shape.y + shape.z * 0.35 * swing.x * w * w * -1.0)) * taper * radius;
  return at;
}
void main() {
  vec3 p = horn(position.xy);
  vec3 px = horn(position.xy + vec2(0.05, 0.0)) - p;
  vec3 py = horn(position.xy + vec2(0.0, -0.02)) - p;
  vWorld = p;
  vNormal = cross(px, py);
  vHorn = vec3(position.y, cos(position.x), shape.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const hornFragment = /* glsl */ `
in vec3 vWorld, vNormal, vHorn;
out vec4 outColor;
${solidGLSL}
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  float v = vHorn.x;
  float grain = noise(vec2(vHorn.y * 9.0, v * 5.0)) * 0.6 + noise(vec2(vHorn.y * 30.0, v * 14.0)) * 0.4;
  float rings = noise(vec2(v * 26.0, vHorn.y * 1.5));
  vec3 tooth = mix(vec3(0.16, 0.11, 0.08), vec3(0.62, 0.54, 0.43), smoothstep(0.0, 0.7, v));
  vec3 jaw = mix(vec3(0.12, 0.092, 0.076), vec3(0.34, 0.275, 0.22), smoothstep(0.25, 1.0, v)) * (0.65 + 0.7 * grain);
  vec3 c = mix(tooth, jaw * (0.8 + 0.4 * rings), vHorn.z);
  N = normalize(N + (vec3(grain, rings, grain * rings) - 0.4) * 0.35 * vHorn.z);
  outColor = vec4(applyHaze(shade(c, N, vWorld, mix(0.35, 0.65, vHorn.z), 0.9), vWorld, cameraPosition), 1.0);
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
      position.set([(i / around) * Math.PI * 2, d, inside], n);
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

type Horn = { root: number[]; swing: number[]; shape: number[] };
const TAU = Math.PI * 2;

function horns(design: number) {
  const list: Horn[] = [];
  const jag = (i: number) => ((Math.sin(i * 127.1) * 43758.5) % 1 + 1) % 1;
  const ring = (n: number, make: (a: number, i: number) => Horn) => {
    for (let i = 0; i < n; i++) list.push(make((i / n) * TAU, i));
  };
  if (design === 1) {
    // Nine blades that turn as they shut, like the leaves of a lens.
    ring(9, (a) => ({ root: [a, 0, 1, 1.42], swing: [0.36, -0.42, 1.12, 0.62], shape: [0.62, 0.085, 1] }));
    for (let k = 0; k < 6; k++)
      ring(27 + k * 3, (a, i) => ({ root: [a + k * 0.09, 0.22 + k * 0.42, 1, 0.34 - k * 0.022 + 0.08 * jag(i + k * 50)], swing: [0.036, 0.75, 1.5, 0.7], shape: [0.35, 0.03, 0] }));
  } else if (design === 2) {
    // Five long fingers, one of them a thumb.
    const reach = [1.55, 1.95, 2.1, 1.95, 1.7];
    const places = [0.15, 1.5, 2.55, 3.6, 4.65];
    reach.forEach((l, i) => list.push({ root: [places[i], 0, 1, l], swing: [i ? 0.30 : 0.38, -0.55, 0.62, 1.15], shape: [0, 0.2, 1] }));
    for (let k = 0; k < 4; k++)
      ring(18, (a, i) => ({ root: [a + k * 0.17, 0.2 + k * 0.5, 1, 0.42 + 0.12 * jag(i + k * 31)], swing: [0.06, 0.8, 1.5, 0.5], shape: [0, 0.05, 0] }));
  } else {
    // No jaws at all: a round well lined with needles.
    for (let k = 0; k < 11; k++)
      ring(64, (a, i) => ({ root: [a + k * 0.049, 0.03 + k * 0.17, 1, 0.42 + 0.22 * jag(i + k * 77)], swing: [0.013, 0.35 + k * 0.05, 1.2, 0.6], shape: [0.05, 0.012, 0] }));
  }
  const g = new THREE.InstancedBufferGeometry();
  const [U, V] = [10, 14];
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
  g.setAttribute("root", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => h.root)), 4));
  g.setAttribute("swing", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => h.swing)), 4));
  g.setAttribute("shape", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => h.shape)), 3));
  g.instanceCount = list.length;
  return g;
}

export function createCreature(design: number) {
  const defines = { DESIGN: design };
  const uniforms = { ...env, ...creature };
  const mesh = (geometry: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => {
    const m = new THREE.Mesh(geometry, shader({ vertexShader, fragmentShader, defines, uniforms, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    return m;
  };
  const group = new THREE.Group();
  group.add(mesh(bodyGeometry(), bodyVertex, bodyFragment), mesh(horns(design), hornVertex, hornFragment));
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
}
