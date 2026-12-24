import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { pointer } from "../game/controls";
import { round } from "../game/round";
import { groundY } from "../terrain/bake";
import { height } from "../terrain/height";
import { createArm, hand, type Arm, type Curl } from "./handModel";
import { swellAt } from "./ground";
import { warmingUp } from "./shader";

/**
 * Five movements, idle, strike, plant, wind and brace, written as targets that the
 * hands spring towards. Only the strike is timed to the frame.
 */

type Pose = { wrist: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; curl: Curl; tuck: number };
const pose = (): Pose => ({ wrist: new THREE.Vector3(), fingers: new THREE.Vector3(0, 0, -1), palm: new THREE.Vector3(0, -1, 0), curl: [0.2, 0.3, 0.3, 0.3, 0.3], tuck: 0.3 });

const S = config.strike;
const { smoothstep: ramp, lerp } = THREE.MathUtils;

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();

/** Hands on the knees, out of sight unless you look down. */
function rest(p: Pose, side: number) {
  p.wrist.set(side * 0.2, groundY + 0.2 + swellAt(0, 0), -0.18);
  p.fingers.set(-side * 0.25, -0.5, -1);
  p.palm.set(-side * 0.2, -1, 0.3);
  p.curl = [0.2, 0.35, 0.4, 0.45, 0.5];
  p.tuck = 0.2;
}

/** The right fist over the sand, and its blow. */
function knock(p: Pose) {
  const at = round.fist ?? pointer.sand;
  if (!at) return rest(p, 1);
  const y = height(at.x, at.z);
  const r = Math.hypot(at.x, at.z);
  const [dx, dz] = [at.x / r, at.z / r];
  // Lifts for the first half of the blow, then drops; stays down a moment, then rises.
  const t = round.fist ? 1 - round.fist.in / config.round.strikeDelay : 0;
  const down = round.fist ? ramp(t, 0.42, 1) : 1 - ramp(round.sinceStrike, 0.07, 0.3);
  const lift = round.fist ? 0.07 * ramp(t, 0, 0.42) : 0;
  const tight = Math.max(round.fist ? 1 : 0, down);
  // The fist, not the wrist, lands on the spot.
  p.wrist.set(at.x - dx * 0.105 - dz * 0.04, y + lerp(0.19 + lift, 0.052, down), at.z - dz * 0.105 + dx * 0.04);
  p.fingers.set(dx, lerp(-0.42, 0.02, down), dz);
  p.palm.set(-1 + dz * 0.1, lerp(-0.75, -0.12, tight), 0);
  const c = lerp(0.72, 1, tight);
  p.curl = [lerp(0.6, 1.1, tight), c, c, c * 1.02, c * 1.02];
  p.tuck = lerp(0.6, 1, tight);
}

/** Both hands on the device: pushing it in, then turning its head against the spring. */
function work(p: Pose, side: number) {
  const { x, z } = round.device!;
  const y = height(x, z);
  const push = 0.24 * (1 - THREE.MathUtils.smootherstep(round.time, 0.05, 0.6));
  forward.set(x, 0, z).normalize();
  right.set(-forward.z, 0, forward.x);
  const winding = ramp(round.time, 0.75, 1.15);
  // One pull of the ratchet every third of a second, then a quicker way back.
  const stroke = round.winding ? (round.time * 3) % 1 : 0;
  const pull = stroke < 0.65 ? stroke / 0.65 : 1 - (stroke - 0.65) / 0.35;
  if (side > 0 && winding > 0) {
    // Over the cap, fingers hanging down its far side.
    const a = lerp(0.35, -0.75, pull);
    const grip = new THREE.Vector3().copy(forward).applyAxisAngle(up.set(0, 1, 0), a);
    p.wrist.set(x, y + 0.625 + 0.075 * round.wound, z).addScaledVector(grip, -0.085);
    p.fingers.copy(grip).setY(-0.18);
    p.palm.set(0, -1, 0).addScaledVector(grip, 0.1);
    p.curl = [0.35, 0.36, 0.34, 0.36, 0.4];
    p.tuck = 0.15;
    return;
  }
  const h = side > 0 ? 0.4 : lerp(0.4, 0.225, winding);
  p.wrist.set(x, y + h + push, z).addScaledVector(right, side * lerp(0.128, side < 0 ? 0.118 : 0.128, winding)).addScaledVector(forward, -0.075);
  p.fingers.copy(forward).addScaledVector(right, -side * 0.18).setY(0.05);
  p.palm.copy(right).multiplyScalar(-side);
  p.curl = [0.3, 0.42, 0.44, 0.46, 0.5];
  p.tuck = 0.25;
}

/** Arms thrown up in front of the face. `amount` 0 to 1. */
function brace(p: Pose, side: number, amount: number, camera: THREE.Camera, time: number) {
  camera.getWorldDirection(forward);
  up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const shiver = Math.sin(time * 31 + side) * 0.004 + Math.sin(time * 19 + side * 2) * 0.004;
  p.wrist.copy(camera.position).addScaledVector(forward, 0.4).addScaledVector(right, side * lerp(0.42, 0.21, amount) + shiver).addScaledVector(up, lerp(-0.55, side > 0 ? -0.13 : -0.17, amount) + shiver);
  p.fingers.copy(up).addScaledVector(right, -side * 0.5).addScaledVector(forward, 0.35);
  p.palm.copy(forward).addScaledVector(right, side * 0.15);
  p.curl = [0.1, 0.3, 0.22, 0.26, 0.38];
  p.tuck = 0;
}

function bracing() {
  const c = round.creature;
  if (round.phase !== "strike" || !c) return 0;
  const t = round.time;
  if (c.ending === "missed") return ramp(t, S.breach - 0.25, S.breach + 0.15) * (1 - ramp(t, S.breach + 1.9, S.breach + 2.8));
  if (c.ending === "below") return ramp(t, 1.6, 2.4);
  return ramp(t, S.breach + 0.9, S.breach + 1.6);
}

function aim(p: Pose, side: number, camera: THREE.Camera, time: number) {
  const guard = bracing();
  if (guard > 0) return brace(p, side, guard, camera, time);
  if (round.phase === "wind") return work(p, side);
  if (round.phase === "probe" && side > 0) return knock(p);
  rest(p, side);
}

export function Hands() {
  const [arms, setArms] = useState<Arm[] | null>(null);
  useEffect(() => {
    hand.then((h) => setArms([createArm(1, h), createArm(-1, h)])).catch(() => {
      // The game works without hands; better that than no game.
    });
  }, []);
  const state = useMemo(() => [1, -1].map((side) => ({ side, now: pose(), to: pose() })), []);
  const shoulder = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, clock }, delta) => {
    if (!arms) return;
    const dt = Math.min(delta, 0.1);
    const shown = round.phase === "probe" || round.phase === "wind" || round.phase === "wait" || round.phase === "approach" || round.phase === "strike";
    state.forEach(({ side, now, to }, i) => {
      arms[i].group.visible = shown || warmingUp();
      if (!arms[i].group.visible) return;
      aim(to, side, camera, clock.elapsedTime);
      const quick = round.fist ? 55 : round.phase === "strike" ? 16 : round.phase === "wind" ? 14 : 10;
      const k = 1 - Math.exp(-quick * dt);
      now.wrist.lerp(to.wrist, k);
      now.fingers.lerp(to.fingers, k);
      now.palm.lerp(to.palm, k);
      now.tuck = lerp(now.tuck, to.tuck, k);
      now.curl = now.curl.map((c, n) => lerp(c, to.curl[n], k)) as Curl;
      arms[i].curl(now.curl, now.tuck);
      // Shoulders follow the way you face, and stay below your eyes.
      camera.getWorldDirection(forward).setY(0).normalize();
      right.set(-forward.z, 0, forward.x);
      shoulder.copy(camera.position).addScaledVector(right, side * 0.2).addScaledVector(forward, -0.02);
      shoulder.y += -0.3;
      arms[i].place(now.wrist, now.fingers, now.palm, shoulder);
    });
  });

  return arms && arms.map((a, i) => <primitive key={i} object={a.group} />);
}
