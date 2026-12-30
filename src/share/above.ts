import * as THREE from "three";
import type { Creature } from "../game/round";
import { creature, poseCreature, unevenGLSL } from "../scene/creatureModel";
import { env } from "../scene/env";
import { ground } from "../scene/ground";
import { puffs, type Speck } from "../scene/particles";
import { shader, solidGLSL } from "../scene/shader";
import { height, noiseGLSL } from "../terrain/height";
import type { View } from "./card";
import { cloth, fromOutside } from "./outside";
import { picture } from "./shape";

/** A giant takes the player from below. Seen by a bird: the open mouth in the sand, full of sand, and somebody going under in it. */

const { degToRad, lerp } = THREE.MathUtils;

/** Someone up to the shoulders in sand, which lies at height 0: the head thrown back, one arm up for somebody to grab. */
function createDrowning() {
  const group = new THREE.Group();
  const material = cloth(0);
  const add = (geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const limb = (from: [number, number, number], to: [number, number, number], thick: number) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const mesh = add(new THREE.CapsuleGeometry(thick, a.distanceTo(b), 4, 8));
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  };
  limb([-0.02, -0.5, 0.16], [-0.01, 0, 0.09], 0.2);
  limb([-0.15, 0.02, 0.05], [0.15, 0.05, 0.03], 0.105);
  limb([-0.01, 0.06, 0.03], [-0.03, 0.18, -0.03], 0.065);
  add(new THREE.SphereGeometry(0.115, 14, 12), -0.05, 0.29, -0.1).scale.set(0.9, 1.12, 1);
  // The arm that reaches, and its open hand.
  limb([0.18, 0.05, 0.02], [0.3, 0.22, -0.18], 0.068);
  limb([0.3, 0.22, -0.18], [0.35, 0.4, -0.37], 0.048);
  limb([0.352, 0.42, -0.39], [0.36, 0.45, -0.43], 0.04);
  for (const [x, long] of [[-0.03, 0.075], [-0.01, 0.09], [0.012, 0.085], [0.034, 0.07]])
    limb([0.36 + x, 0.465, -0.455], [0.36 + 1.7 * x, 0.465 + 0.5 * long, -0.455 - 0.85 * long], 0.011);
  limb([0.33, 0.43, -0.41], [0.275, 0.455, -0.455], 0.013);
  // The other one is going under.
  limb([-0.19, 0.01, 0.05], [-0.4, 0.07, 0.15], 0.066);
  limb([-0.4, 0.07, 0.15], [-0.57, 0, -0.03], 0.048);
  return group;
}

/**
 * The sand around the mouth, all of it in sizes of the mouth. The dunes themselves are made to be
 * seen from the ground: from up here they are dim and coarse, and none of them pours over a lip.
 */
const sandGLSL = /* glsl */ `
uniform vec3 sunk; // where the player is, and how wide
${unevenGLSL}
/** 0 to 1: where the sand comes down over the lip. */
float tongue(vec2 dir) {
  return smoothstep(0.34, 0.74, 0.86 * noise(dir * 2.3 + 7.0) + 0.14 * noise(dir * 6.0 + 2.0));
}
/** Distance from the middle, 1 at the lip. */
float outTo(vec2 q) { return length(q) / uneven(atan(q.x, q.y), 0.0); }
float fullAt(vec2 q) {
  float from = length(q - sunk.xy) / sunk.z;
  // It closes in on the player: a hollow around the body, a low wall around that.
  float hollow = -0.05 * exp(-from * from * 1.3) + 0.04 * exp(-(from - 2.0) * (from - 2.0) * 1.6);
  return -0.46 - 0.09 * exp(-dot(q - sunk.xy, q - sunk.xy) * 13.0) - 0.25 * smoothstep(0.42, 0.56, length(q)) + 0.012 * (noise(q * 5.0 + 90.0) - 0.5) + hollow * sunk.z;
}
float sandAt(vec2 q) {
  float k = outTo(q);
  float pours = tongue(q / length(q));
  float off = max(k - 1.0, 0.0);
  float land = 0.05 + 0.16 * (noise(q * 1.1 + 3.0) - 0.5) * smoothstep(1.0, 2.2, k);
  // It leans in, and slides in slabs, each with a step at its upper edge.
  land -= 0.14 * exp(-off * 4.0);
  float slab = fract(off * 3.6 + 2.6 * noise(q * 2.2 + 11.0) + 0.5 * noise(q * 7.0) + 0.12 * noise(q * 26.0));
  land += 0.022 * smoothstep(0.0, 0.7, slab) * (1.0 - smoothstep(0.7, 1.0, slab)) * smoothstep(0.35, 0.7, noise(q * 3.1 + 80.0)) * exp(-off * 1.5) * smoothstep(0.02, 0.2, off);
  land += pours * 0.11 * smoothstep(1.4, 1.0, k);
  // Over the lip it follows the teeth, and is lost between them.
  float v = 1.0 - pow(1.0 - clamp((0.78 - k) / 0.5, 0.0, 1.0), 0.74);
  float teeth = -0.05 - 0.55 * v * v + 0.09 * sin(3.14159 * v) + 0.035 - 0.05 * smoothstep(0.80, 0.45, k);
  land = mix(land, teeth, smoothstep(1.0, 0.84, k));
  land -= 0.34 * (1.0 - pours) * smoothstep(1.16, 0.86, k);
  // The mouth is full: a dish of sand that turns as it sinks, up to the bend of the teeth.
  float full = fullAt(q);
  float s = max(0.03 - abs(land - full), 0.0) / 0.03;
  return k < 0.86 ? max(land, full) + s * s * 0.0075 : land;
}
/** What the mesh is too coarse for: ripples further out, streaks where it runs. */
float fineAt(vec2 q) {
  float k = outTo(q);
  float runs = smoothstep(1.75, 1.05, k);
  vec2 dir = q / length(q);
  float a = dot(q, vec2(0.83, 0.56)) / 0.02 + 5.0 * noise(q * 2.1) + 1.6 * noise(q * 7.0);
  float ripple = 0.5 + 0.5 * sin(6.2832 * a + 0.6 * sin(6.2832 * a));
  float streak = 0.6 * noise(dir * 34.0 + k * 1.3) + 0.4 * noise(dir * 90.0 + k * 3.0);
  float clods = noise(q * 21.0) * 0.6 + noise(q * 55.0) * 0.4;
  if (k < 0.8) {
    // Loose, churned sand. It slips towards the player in rings that never quite close.
    vec2 to = q - sunk.xy;
    float from = length(to);
    float bent = from + 0.10 * (noise(q * 5.0 + 20.0) - 0.5) + 0.035 * (noise(q * 14.0) - 0.5);
    float ring = fract(bent * 13.0);
    float slips = smoothstep(0.0, 0.75, ring) * (1.0 - smoothstep(0.75, 1.0, ring)) * smoothstep(0.38, 0.62, noise(q * 6.0 + 50.0));
    float lumps = 0.013 * noise(q * 7.0 + 30.0) + 0.0065 * noise(q * 19.0) + 0.0038 * noise(q * 43.0) + 0.0024 * noise(q * 97.0);
    // Between the rings it runs down to them in fine threads.
    vec2 way = to / max(from, 1e-4) + 0.35 * (vec2(noise(q * 6.0 + 70.0), noise(q * 6.0 + 95.0)) - 0.5);
    lumps += (0.006 * noise(way * 13.0 + from * 7.0) + 0.0035 * noise(way * 31.0 + from * 15.0)) * smoothstep(0.08, 0.4, from) * smoothstep(0.3, 0.7, noise(q * 4.0 + 33.0));
    float near = lumps + 0.0075 * slips * smoothstep(0.13, 0.24, from) * smoothstep(0.62, 0.3, from);
    return mix(near, 0.0045 * streak + 0.0065 * clods, smoothstep(0.55, 0.75, k));
  }
  return mix(0.0013 * ripple * (0.4 + 0.9 * noise(q * 3.3 + 40.0)), 0.0045 * streak + 0.0065 * clods, runs);
}`;

const sunk = { value: new THREE.Vector3() };

function createSand() {
  const rings: number[] = [];
  for (let r = 0.0004; r < 6; r += r < 1.7 ? 0.007 : 0.05 * r) rings.push(r);
  const around = 720;
  const position = new Float32Array(rings.length * (around + 1) * 3);
  const index: number[] = [];
  let n = 0;
  rings.forEach((r, j) => {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * 2 * Math.PI;
      position.set([Math.sin(a) * r, 0, Math.cos(a) * r], n);
      n += 3;
      if (j && i < around) {
        const p = j * (around + 1) + i;
        const q = p - around - 1;
        index.push(q, p, q + 1, q + 1, p, p + 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  const material = shader({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: { sunk },
    vertexShader: /* glsl */ `
      out vec3 vWorld;
      out vec2 vAt;
      ${noiseGLSL}${sandGLSL}
      void main() {
        vAt = position.xz;
        vWorld = (modelMatrix * vec4(position.x, sandAt(vAt), position.z, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      in vec3 vWorld;
      in vec2 vAt;
      out vec4 outColor;
      ${solidGLSL}${sandGLSL}
      void main() {
        const float e = 0.0016;
        float h = sandAt(vAt) + fineAt(vAt);
        vec2 slope = vec2(sandAt(vAt + vec2(e, 0.0)) + fineAt(vAt + vec2(e, 0.0)) - h, sandAt(vAt + vec2(0.0, e)) + fineAt(vAt + vec2(0.0, e)) - h) / e;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        float k = outTo(vAt);
        vec2 dir = vAt / length(vAt);
        float pours = tongue(dir);
        vec3 albedo = mix(vec3(0.45, 0.40, 0.355), vec3(0.43, 0.43, 0.45), dayPhase);
        albedo *= 0.88 + 0.24 * noise(vAt * 2.0 + 60.0);
        // In the shade of the lip, where nothing pours over it.
        float full = smoothstep(-0.02, 0.0, fullAt(vAt) - sandAt(vAt) + 0.012) * step(k, 0.8);
        float shut = mix(1.0, 0.25, (1.0 - pours) * smoothstep(1.14, 0.97, k) * (1.0 - full));
        vec3 c = shade(albedo, N, vWorld, 0.95, shut) * mix(1.0, shut, 0.7);
        // It comes apart into threads on its way down.
        float threads = 0.6 * noise(dir * 60.0 + k * 1.5) + 0.4 * noise(dir * 170.0 + k * 4.0);
        float there = smoothstep(0.30, 0.75, threads + 1.0 * pours * pours - 0.5 - 0.75 * smoothstep(0.96, 0.42, k));
        // Darker where it goes under the teeth. Freshly turned, it is pale.
        c *= mix(1.0, 0.36 + 0.68 * smoothstep(0.39, 0.15, k), full);
        outColor = vec4(applyHaze(c, vWorld, cameraPosition), max(full, mix(1.0, there, smoothstep(1.10, 0.98, k))));
      }`,
  });
  const sand = new THREE.Mesh(geometry, material);
  sand.frustumCulled = false;
  return sand;
}

/** Sand in the air: a little over the full mouth, and more all around the lip. */
function pourDust(rim: number, R: number) {
  puffs.emit(430, (s: Speck, i) => {
    const a = Math.random() * 2 * Math.PI;
    const over = i < 60;
    const r = over ? R * lerp(0.3, 0.6, Math.random()) : R * lerp(0.8, 1.35, Math.random());
    s.x = Math.sin(a) * r;
    s.z = Math.cos(a) * r;
    s.y = rim + R * 0.05 * Math.random();
    s.floor = rim - 4 * R;
    const inwards = R * (over ? 0.03 : 0.12);
    s.vx = -Math.sin(a) * inwards;
    s.vz = -Math.cos(a) * inwards;
    s.vy = 0;
    s.weight = 0;
    s.life = 9;
    s.delay = -1.5 - 2.5 * Math.random();
    s.size = R * (0.08 + 0.16 * Math.random());
    s.strength = over ? 0.14 : 0.24;
  });
}

let drowning: THREE.Group | null = null;
let sand: THREE.Mesh | null = null;
const scenery = new THREE.Group();

export function withAbove(view: View, { strike }: Creature, draw: () => void) {
  const { camera, scene } = view;
  const R = strike.radius;
  const night = env.dayPhase.value > 0.5;
  const rim = height(0, 0);
  if (!drowning || !sand) scenery.add((drowning = createDrowning()), (sand = createSand()));
  // The dunes, and what the wind blows off their crests.
  const dunes = ["terrain", "drift"].map((name) => scene.getObjectByName(name)!);
  const light = env.keyDir.value.clone();

  fromOutside(view, scenery, () => {
    for (const o of dunes) o.visible = false;
    poseCreature((s, out) => out.set(0, s, 0), rim, R);
    creature.sandy.value = 1;
    creature.gullet.value = 1.2;
    creature.lamp.value = night ? 1 : 1.3;
    // The dunes are not there: nothing for the dust to rest on.
    ground.swells.value[0].set(0, 0, -9 * R, -9 * R);
    pourDust(rim, R);
    sand!.position.set(0, rim, 0);
    sand!.scale.setScalar(R);
    // Light as low as it is would leave everything in the dark from up here.
    const up = Math.sin(degToRad(30));
    env.keyDir.value.setY(0).setLength(Math.sqrt(1 - up ** 2)).setY(up);

    // High up, and not quite straight above, or the mouth would be a flat ring.
    camera.fov = 34;
    const tilt = degToRad(24);
    const towards = degToRad(night ? -28 : 25);
    const wide = (picture.tall ? 1.02 : 1.24) * R; // half of what the picture shows across: the mouth is too big for it
    const far = wide / (Math.tan(degToRad(camera.fov / 2)) * (picture.width / picture.height));
    const back = Math.sin(tilt) * far;
    camera.position.set(-Math.sin(towards) * back, rim + Math.cos(tilt) * far, Math.cos(towards) * back);
    camera.lookAt(0, rim - 0.1 * R, 0);

    // Never smaller than can be made out in a post.
    const size = Math.max(1, R / 31);
    const [x, z] = [Math.sin(towards + 2.2) * 0.05, -Math.cos(towards + 2.2) * 0.05];
    sunk.value.set(x, z, (0.75 * size) / R);
    drowning!.scale.setScalar(size);
    // The level of the sand there, as in the shader.
    drowning!.position.set(x * R, rim - R * 0.55 - 0.02 * size, z * R);
    drowning!.rotation.y = 0.2 - towards;
  }, draw);

  for (const o of dunes) o.visible = true;
  env.keyDir.value.copy(light);
}
