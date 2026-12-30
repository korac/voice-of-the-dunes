import * as THREE from "three";
import type { Creature } from "../game/round";
import { creature, poseCreature } from "../scene/creatureModel";
import { env } from "../scene/env";
import { ground } from "../scene/ground";
import { puffs, type Speck } from "../scene/particles";
import { ridge } from "../scene/ridge";
import { height } from "../terrain/height";
import type { View } from "./card";
import { cloth, fromOutside } from "./outside";
import { picture } from "./shape";

/** The end of the round from outside: the player, tiny on the crest, and the creature at its true size. */

const TALL = 1.78;

/** Someone in a long robe with a hood, seen from behind. */
function createPerson() {
  const group = new THREE.Group();
  const outline = [[0.27, 0], [0.25, 0.2], [0.21, 0.6], [0.19, 0.95], [0.225, 1.28], [0.2, 1.42], [0.09, 1.5], [0.115, 1.58], [0.12, 1.66], [0.085, 1.75], [0, TALL]];
  const robe = new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 20);
  robe.scale(1, 1, 0.72);
  group.add(new THREE.Mesh(robe, cloth(0.16)));
  return group;
}

/** Dust that has already been hanging there for a while. */
function raiseDust(at: THREE.Vector3, facing: THREE.Vector3, R: number) {
  const across = new THREE.Vector3(-facing.z, 0, facing.x);
  puffs.emit(700, (s: Speck, i) => {
    const side = i % 2 ? 1 : -1;
    const back = Math.random() ** 0.8 * 9 * R;
    const out = (0.9 + 0.7 * Math.random()) * R;
    s.x = at.x - facing.x * back + across.x * side * out;
    s.z = at.z - facing.z * back + across.z * side * out;
    s.floor = s.y = Math.max(height(s.x, s.z), at.y - R);
    s.y += Math.random() ** 2 * 0.6 * R;
    s.vx = across.x * side * R * 0.25;
    s.vy = R * 0.35 * Math.random();
    s.vz = across.z * side * R * 0.25;
    s.weight = 0;
    s.life = 9;
    s.delay = -1.5 - 2.5 * Math.random();
    s.size = R * (0.12 + 0.3 * Math.random());
    s.strength = 0.42;
  });
}

const eye = new THREE.Vector3();
const head = new THREE.Vector3();
const facing = new THREE.Vector3();
const aim = new THREE.Vector3();
let person: THREE.Group | null = null;

export function withPoster(view: View, { ending, strike }: Creature, draw: () => void) {
  const { camera } = view;
  const R = strike.radius;
  const night = env.dayPhase.value > 0.5;
  // Close to the sun, or the moon, and across the crest, where the dune falls away on both sides.
  const towards = THREE.MathUtils.degToRad(night ? -28 : picture.tall ? 16.5 : 25);
  const ahead = new THREE.Vector3(Math.sin(towards), 0, -Math.cos(towards));
  const right = new THREE.Vector3(-ahead.z, 0, ahead.x);
  const crest = height(0, 0);

  // One that swallows comes straight at the player. One that misses goes by behind them.
  const missed = ending === "missed";
  // A giant is almost upon them: it fills the sky.
  const giant = ending === "below";
  const gap = 5 + (missed ? 2.4 : giant ? 1.2 : 1.9) * R;
  const y = crest + (missed ? 0.4 : 0.45) * R;
  head.copy(ahead).multiplyScalar(gap).addScaledVector(right, (missed ? 0 : night ? (giant ? -0.24 : -0.5) : 0.62) * R * (picture.tall && night ? 0.45 : 1) - (missed ? (picture.tall ? 0.2 : 0.5) * R : 0)).setY(y);
  facing.copy(ahead).multiplyScalar(missed ? -0.6 : -1).addScaledVector(right, missed ? -0.8 : -0.12).normalize();

  // Far enough back for its size, and as low as the dunes allow.
  // A giant need not fit, or the player would be lost.
  const back = 11 + 1.5 * Math.min(R, 20) + 0.85 * Math.max(R - 20, 0);
  eye.copy(ahead).multiplyScalar(-back).addScaledVector(right, -0.12 * back);
  let rise = -0.07;
  for (let d = 1.5; d <= back; d += 0.5) rise = Math.max(rise, (height((eye.x * d) / back, (eye.z * d) / back) - crest - 0.12) / d);
  eye.y = Math.max(crest + rise * back + 0.15, height(eye.x, eye.z) + 0.8);

  person ??= createPerson();
  fromOutside(view, person, () => {
    ground.post.value.set(0, 0, TALL, 0.24);
    // Behind the head its back slopes down into the sand.
    poseCreature((s, out) => out.copy(head).addScaledVector(facing, s).setY(y - 1.7 * R * THREE.MathUtils.smoothstep(-s, 2.2 * R, 13 * R)), 0, R);
    creature.sandy.value = 0.6;
    creature.gullet.value = 1.2;
    creature.lamp.value = night ? 1.3 : 1.8;
    ridge.mouth.value.set(head.x, head.y, head.z, R);
    ridge.mouthDir.value.copy(facing);
    raiseDust(head, facing, R);

    person!.position.set(0, crest - 0.03, 0);
    person!.rotation.y = -towards;

    camera.fov = picture.tall ? 40 : 27;
    camera.position.copy(eye);
    const wide = back * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.lookAt(aim.set(0, crest + wide * 0.36, 0).addScaledVector(right, wide * 0.1));
  }, draw);
}
