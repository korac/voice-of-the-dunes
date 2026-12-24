import * as THREE from "three";
import handUrl from "../assets/hand.glb?url";
import { shader, solidGLSL } from "./shader";

/**
 * A rigged right hand (see CREDITS.md), restyled as a worn leather glove. In the
 * model the fingers point to -y, the thumb to -z and the palm to -x. The left hand
 * is its mirror image.
 */

export const JOINTS = 25;
/** Thumb, index, middle, ring, little: how far each is closed, 0 to 1. */
export type Curl = [number, number, number, number, number];

type HandData = { geometry: THREE.BufferGeometry; joints: THREE.Vector3[] };

/** Just enough of a glTF reader for this one file. */
async function load(): Promise<HandData> {
  const file = await (await fetch(handUrl)).arrayBuffer();
  const size = new DataView(file).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, size)));
  const start = 28 + size;
  const read = (i: number) => {
    const { bufferView, byteOffset = 0, componentType, count, type } = json.accessors[i];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type as "VEC3"];
    const Type = ({ 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const)[componentType as 5126];
    const at = start + (json.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
    return new THREE.BufferAttribute(new Type(file.slice(at, at + count * width * Type.BYTES_PER_ELEMENT)), width);
  };
  const { attributes, indices } = json.meshes[0].primitives[0];
  const skin = json.skins[0].joints as number[];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", read(attributes.POSITION));
  geometry.setAttribute("normal", read(attributes.NORMAL));
  geometry.setAttribute("joint", new THREE.Float32BufferAttribute(Float32Array.from(read(attributes.JOINTS_0).array, (j) => skin[j]), 4));
  geometry.setAttribute("weight", read(attributes.WEIGHTS_0));
  geometry.setIndex(read(indices));
  // The nodes are listed joint by joint, wrist first, and all hang off one parent.
  const joints = json.nodes.slice(0, JOINTS).map((n: { translation: [number, number, number] }) => new THREE.Vector3(...n.translation));
  return { geometry, joints };
}

export const hand = load();

const vertexShader = /* glsl */ `
in vec4 joint, weight;
uniform mat4 bones[${JOINTS}];
out vec3 vWorld, vNormal, vLocal;
void main() {
  mat4 skin = bones[int(joint.x)] * weight.x + bones[int(joint.y)] * weight.y + bones[int(joint.z)] * weight.z + bones[int(joint.w)] * weight.w;
  // Leather is thicker than skin, and gathers at the cuff.
  float cuff = smoothstep(0.018, 0.052, position.y);
  vec3 p = position + normal * (0.0016 + 0.004 * cuff);
  vec4 w = modelMatrix * skin * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(modelMatrix) * mat3(skin) * normal;
  vLocal = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
in vec3 vWorld, vNormal, vLocal;
out vec4 outColor;
${solidGLSL}
float hideNoise(vec2 p) { return noise(p) * 0.55 + noise(p * 2.3 + 11.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.15; }
void main() {
  vec3 N = normalize(vNormal);
  vec3 p = vLocal * 1000.0; // millimetres
  vec2 q = vec2(p.z, p.y);
  // Creased leather, rubbed pale where it has been used.
  float grain = hideNoise(q * 0.55);
  float crease = hideNoise(vec2(p.y * 0.42 + p.x * 0.2, p.z * 0.10));
  float e = 0.8;
  vec2 bump = vec2(hideNoise((q + vec2(e, 0.0)) * 0.55) - grain, hideNoise((q + vec2(0.0, e)) * 0.55) - grain);
  N = normalize(N + vec3(bump.x, bump.y, bump.x - bump.y) * 1.1 + vec3(0.0, crease - 0.5, 0.0) * 0.35);
  float rubbed = smoothstep(0.52, 0.78, hideNoise(q * 0.09 + 20.0) * 0.6 + grain * 0.4);
  vec3 leather = mix(vec3(0.058, 0.044, 0.036), vec3(0.17, 0.125, 0.092), rubbed);
  // Cloth bound around the palm and wrist.
  float turn = p.y - p.z * 0.16 + 1.5 * sin(p.z * 0.08);
  float band = fract(turn / 11.0);
  float bound = smoothstep(-22.0, -19.0, turn) * (1.0 - smoothstep(11.0, 12.5, turn)) + smoothstep(33.0, 34.0, turn);
  float weave = 0.82 + 0.18 * sin(p.z * 3.1) * sin(p.y * 3.1);
  vec3 cloth = vec3(0.105, 0.092, 0.080) * weave * (0.75 + 0.5 * hideNoise(q * 0.2 + 40.0)) * smoothstep(0.0, 0.10, band) * mix(0.72, 1.0, smoothstep(0.0, 0.5, band));
  vec3 albedo = mix(leather, cloth, bound);
  // Sand caught in it.
  float dust = smoothstep(0.45, 0.8, grain * 0.5 + 0.5 * hideNoise(q * 0.05 + 7.0)) * 0.35;
  albedo = mix(albedo, vec3(0.36, 0.31, 0.26), dust * (0.5 + 0.5 * max(N.y, 0.0)));
  vec3 c = shade(albedo, N, vWorld, mix(0.62, 1.0, max(bound, dust)), 1.0);
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

const sleeveVertex = /* glsl */ `
uniform vec3 from, to;   // wrist, elbow
uniform vec2 girth;      // radius at each end
out vec3 vWorld, vNormal, vLocal;
/** Strips of cloth wound around the arm, each lying over the edge of the last. */
float wrap(float a, float v) {
  float turn = v * 13.0 + a / 6.2831853 + 0.10 * sin(a * 2.0 + v * 20.0);
  float t = fract(turn);
  return smoothstep(0.0, 0.24, t) * (1.0 - 0.8 * t) * 0.0042 * smoothstep(1.0, 0.86, t) + 0.0018 * sin(a * 3.0 + v * 31.0);
}
vec3 surface(float a, float v, vec3 along, vec3 side, vec3 up) {
  float swell = 1.0 + 0.22 * sin(3.14159 * min(v * 1.15, 1.0)); // the muscle of the forearm
  float r = mix(girth.x, girth.y, v) * swell + wrap(a, v);
  return mix(from, to, v) + (side * cos(a) * 0.92 + up * sin(a)) * r;
}
void main() {
  vec3 along = normalize(to - from);
  vec3 side = normalize(cross(along, abs(along.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, along);
  float a = position.x, v = position.y;
  vec3 p = surface(a, v, along, side, up);
  vec3 pa = surface(a + 0.03, v, along, side, up) - p;
  vec3 pv = surface(a, v + 0.004, along, side, up) - p;
  vWorld = p;
  vNormal = normalize(cross(pv, pa));
  vLocal = vec3(a, v, wrap(a, v));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const sleeveFragment = /* glsl */ `
in vec3 vWorld, vNormal, vLocal;
out vec4 outColor;
${solidGLSL}
void main() {
  float a = vLocal.x, v = vLocal.y;
  float turn = v * 13.0 + a / 6.2831853 + 0.10 * sin(a * 2.0 + v * 20.0);
  float t = fract(turn);
  // The weave fades before it gets too fine to draw.
  float weave = sin(a * 150.0) * sin(turn * 85.0) * (1.0 - smoothstep(0.5, 1.6, fwidth(a * 150.0) + fwidth(turn) * 85.0));
  // Stretched along the strip, so it reads as threads and folds instead of patches.
  float worn = noise(vec2(a * 1.6, turn * 5.0)) * 0.45 + noise(vec2(a * 4.0, turn * 23.0)) * 0.35 + noise(vec2(a * 30.0, turn * 30.0)) * 0.2;
  vec3 N = normalize(normalize(vNormal) + vec3(weave, worn - 0.5, -weave) * 0.10);
  vec3 cloth = mix(vec3(0.066, 0.055, 0.047), vec3(0.118, 0.100, 0.084), worn) * (0.9 + 0.1 * weave);
  cloth *= mix(0.35, 1.0, smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.95, t)); // the dark gap under each edge
  float dust = smoothstep(0.35, 1.0, worn * 0.7 + 0.3 * N.y) * 0.28;
  cloth = mix(cloth, vec3(0.36, 0.31, 0.26), dust);
  outColor = vec4(applyHaze(shade(cloth, N, vWorld, 1.0, 1.0), vWorld, cameraPosition), 1.0);
}`;

/** Which joints make up each finger, thumb first, and how far each one bends when it is shut, in degrees. */
const FINGERS: { joints: number[]; bend: number[] }[] = [
  { joints: [1, 2, 3, 4], bend: [18, 38, 62, 0] },
  { joints: [5, 6, 7, 8, 9], bend: [0, 78, 98, 62, 0] },
  { joints: [10, 11, 12, 13, 14], bend: [0, 82, 100, 62, 0] },
  { joints: [15, 16, 17, 18, 19], bend: [3, 84, 100, 62, 0] },
  { joints: [20, 21, 22, 23, 24], bend: [7, 84, 98, 62, 0] },
];

const PALM = new THREE.Vector3(-1, 0, 0);
const [axis, along] = [new THREE.Vector3(), new THREE.Vector3()];
const [turn, step] = [new THREE.Matrix4(), new THREE.Matrix4()];

/** Turn by `angle` about a line through `at`. */
function about(at: THREE.Vector3, direction: THREE.Vector3, angle: number, out: THREE.Matrix4) {
  out.makeRotationAxis(direction, angle);
  const m = out.elements;
  const { x, y, z } = at;
  m[12] = x - (m[0] * x + m[4] * y + m[8] * z);
  m[13] = y - (m[1] * x + m[5] * y + m[9] * z);
  m[14] = z - (m[2] * x + m[6] * y + m[10] * z);
  return out;
}

export function createArm(side: 1 | -1, { geometry, joints }: HandData) {
  const bones = Array.from({ length: JOINTS }, () => new THREE.Matrix4());
  const mesh = new THREE.Mesh(geometry, shader({ vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: { bones: { value: bones } } }));
  mesh.matrixAutoUpdate = false;

  const tube = new THREE.CylinderGeometry(1, 1, 1, 48, 220, true);
  const p = tube.getAttribute("position");
  const uv = tube.getAttribute("uv");
  for (let i = 0; i < p.count; i++) p.setXYZ(i, uv.getX(i) * Math.PI * 2, uv.getY(i), 0);
  const sleeve = (girth: [number, number]) => {
    const uniforms = { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, girth: { value: new THREE.Vector2(...girth) } };
    return { uniforms, mesh: new THREE.Mesh(tube, shader({ vertexShader: sleeveVertex, fragmentShader: sleeveFragment, side: THREE.DoubleSide, uniforms })) };
  };
  const lower = sleeve([0.031, 0.047]);
  const upper = sleeve([0.05, 0.066]);

  const group = new THREE.Group();
  group.add(mesh, lower.mesh, upper.mesh);
  group.traverse((o) => void (o.frustumCulled = false));

  const [x, y, z, elbow, pole] = Array.from({ length: 5 }, () => new THREE.Vector3());
  return {
    group,
    /** Closes the fingers. `tuck` lays the thumb across them. */
    curl(curl: Curl, tuck: number) {
      bones[0].identity();
      FINGERS.forEach((f, i) => {
        turn.identity();
        f.joints.forEach((j, k) => {
          const next = joints[f.joints[Math.min(k + 1, f.joints.length - 1)]];
          along.subVectors(next, joints[j]);
          if (along.lengthSq() > 0) axis.crossVectors(along.normalize(), PALM).normalize();
          if (i === 0 && k === 0) {
            // The thumb first swings in front of the palm.
            about(joints[j], along.set(0, 1, 0), tuck * 0.95, step);
            turn.multiply(step);
          }
          about(joints[j], axis, (f.bend[k] * curl[i] * Math.PI) / 180, step);
          turn.multiply(step);
          bones[j].copy(turn);
        });
      });
    },
    /** Puts the wrist at `wrist`, fingers towards `fingers`, palm facing `palm`, and an arm behind it. */
    place(wrist: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, shoulder: THREE.Vector3) {
      y.copy(fingers).normalize().negate();
      x.copy(palm).multiplyScalar(-1);
      x.addScaledVector(y, -x.dot(y)).normalize();
      z.crossVectors(x, y);
      if (side < 0) z.negate(); // mirrored
      // The model's wrist is not at its origin.
      const j = joints[0];
      const m = mesh.matrix.makeBasis(x, y, z);
      m.setPosition(wrist.x - (x.x * j.x + y.x * j.y + z.x * j.z), wrist.y - (x.y * j.x + y.y * j.y + z.y * j.z), wrist.z - (x.z * j.x + y.z * j.y + z.z * j.z));

      // Two bones from shoulder to wrist, the elbow hanging down and out.
      const reach = wrist.distanceTo(shoulder);
      const grow = Math.max(1, reach / 0.57);
      const [a, b] = [0.3 * grow, 0.28 * grow];
      const d = Math.min(reach, (a + b) * 0.999);
      const k = (a * a - b * b + d * d) / (2 * d);
      const out = Math.sqrt(Math.max(a * a - k * k, 0));
      elbow.subVectors(wrist, shoulder).normalize();
      pole.set(side * 0.55, -1, 0.25);
      pole.addScaledVector(elbow, -pole.dot(elbow)).normalize();
      elbow.multiplyScalar(k).add(shoulder).addScaledVector(pole, out);
      // The sleeve starts inside the cuff.
      lower.uniforms.from.value.copy(wrist).addScaledVector(y, -0.012);
      lower.uniforms.to.value.copy(elbow);
      upper.uniforms.from.value.copy(elbow);
      upper.uniforms.to.value.copy(shoulder);
    },
  };
}

export type Arm = ReturnType<typeof createArm>;
