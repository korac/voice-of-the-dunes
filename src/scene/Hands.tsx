import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { pointer } from "../game/controls";
import { round } from "../game/round";
import { groundY } from "../terrain/bake";
import { height } from "../terrain/height";
import { LIFT, standing } from "./Device";
import { createArm, hand, type Arm, type Curl } from "./handModel";
import { swellAt } from "./ground";
import { warmingUp } from "./shader";

/**
 * Five movements, idle, strike, plant, wind and brace, written as targets that the
 * hands spring towards. Only the strike is timed to the frame.
 */

/** `fore` is where the forearm goes from the wrist. */
type Pose = { wrist: THREE.Vector3; fore: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; curl: Curl; tuck: number; lay: number; spread: number };
const pose = (): Pose => ({ wrist: new THREE.Vector3(), fore: new THREE.Vector3(0, 0, 1), fingers: new THREE.Vector3(0, 0, -1), palm: new THREE.Vector3(0, -1, 0), curl: [0.2, 0.3, 0.3, 0.3, 0.3], tuck: 0.3, lay: 0, spread: 0 });

const { smoothstep: ramp, lerp } = THREE.MathUtils;

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();

/** Hands on the knees, out of sight unless you look down. */
function rest(p: Pose, side: number) {
  p.wrist.set(side * 0.2, groundY + 0.2 + swellAt(0, 0), -0.18);
  p.fingers.set(-side * 0.25, -0.5, -1);
  p.palm.set(-side * 0.2, -1, 0.3);
  p.fore.set(side * 0.5, 0.2, 1);
  p.curl = [0.2, 0.35, 0.4, 0.45, 0.5];
  p.tuck = 0.2;
}

/**
 * An open hand held flat over the sand. For the blow it closes, lifts and rolls until the
 * thumb is on top, and the bottom of the fist comes down like a hammer. Then it all goes back.
 */
const FALL = 0.07;
const struck = { x: 0, z: 0 };
/** Seconds since the button went down, for as long as blows keep coming. */
let busy = 0;
function knock(p: Pose, eye: THREE.Vector3, time: number, dt: number) {
  if (round.fist) Object.assign(struck, round.fist);
  const since = round.sinceStrike;
  // Stays where it hit for a moment, wherever the mouse is by then.
  const at = round.fist ?? (since < 0.14 ? struck : (round.next ?? pointer.sand));
  if (!at) return rest(p, 1);
  busy = pointer.down || round.fist || round.next ? busy + dt : 0;
  const tight = Math.max(ramp(busy, 0, 0.06), 1 - ramp(since, 0.28, 0.52));
  const roll = Math.max(ramp(busy, 0.02, 0.12), 1 - ramp(since, 0.12, 0.36));
  const lift = Math.max(ramp(busy, 0.02, 0.12), 1 - ramp(since, 0.2, 0.42));
  const down = round.fist ? ramp(1 - round.fist.in / FALL, 0, 1) : 1 - (busy ? ramp(since, 0.02, 0.08) : ramp(since, 0.09, 0.26));

  const y = height(at.x, at.z);
  const r = Math.hypot(at.x, at.z);
  const [dx, dz] = [at.x / r, at.z / r];
  // The arm comes in from the right, so the hand points a little to the left.
  const yaw = lerp(0.25, 0.2, roll);
  const [fx, fz] = [dx * Math.cos(yaw) + dz * Math.sin(yaw), dz * Math.cos(yaw) - dx * Math.sin(yaw)];
  const idle = (1 - tight) * Math.sin(time * 1.3);
  const aside = 0.03 * roll;
  // Open, it is held out between the eye and the sand, palm over the place it would hit.
  const near = 0.2 * (1 - Math.max(roll, lift));
  const behind = lerp(0.14, 0.085, roll);
  p.wrist.set(
    at.x + (eye.x - at.x) * near - fx * behind - fz * aside,
    y + (eye.y - y) * near + lerp(lerp(0.03, 0.24, lift), 0.048, down * Math.max(roll, lift)) + idle * 0.005,
    at.z + (eye.z - at.z) * near - fz * behind + fx * aside,
  );
  p.fingers.set(fx, lerp(0.2, lerp(0.5, 0, down), roll), fz);
  p.palm.set(lerp(fx * 0.2, fz, roll), lerp(-1, -0.12, roll), lerp(fz * 0.2, -fx, roll));
  // The blow swings from the elbow.
  p.fore.set(-dx - dz * 0.75, lerp(0.05, lerp(-0.35, 0.25, down), roll), -dz + dx * 0.75);
  const open = [0.12, 0.05, 0.04, 0.06, 0.1];
  p.curl = open.map((c, i) => lerp(c + 0.03 * (1 - tight) * Math.sin(time * 0.9 + i * 1.1), 1.1 - (i ? 0 : 0.1), tight)) as Curl;
  p.tuck = 0;
  p.lay = tight;
  p.spread = 0.42 * (1 - tight);
}

/**
 * How a hand holds the device. Solved against its outline, so that every fingertip touches the
 * iron and nothing goes into it. Metres up from the foot, back towards the wrist and out from the
 * middle; then how far the fingers point up and inwards, and how the palm rolls.
 */
type Grip = { up: number; back: number; out: number; rise: number; turn: number; roll: number; curl: Curl; tuck: number };
const BARREL: Grip = { up: 0.375, back: 0.048, out: 0.142, rise: 0.487, turn: -0.016, roll: -0.152, curl: [0, 0.412, 0.461, 0.442, 0.425], tuck: -0.291 };
const COLLAR: Grip = { up: 0.284, back: 0.061, out: 0.137, rise: 0.042, turn: -0.147, roll: 0.159, curl: [0.058, 0.556, 0.408, 0.332, 0.338], tuck: 0.426 };
const CAP: Grip = { up: 0.608, back: 0.069, out: 0.003, rise: 0.149, turn: 0.017, roll: 0.085, curl: [0.057, 0.421, 0.418, 0.38, 0.375], tuck: 0.105 };

const grip = new THREE.Vector3();
const across = new THREE.Vector3();
const over = pose();

/** Around the side of it, fingers pointing away from the player. */
function hold(p: Pose, side: number, g: Grip) {
  p.wrist.set(0, g.up, 0).addScaledVector(right, side * g.out).addScaledVector(forward, -g.back);
  p.fingers.copy(forward).addScaledVector(right, -side * g.turn).setY(g.rise);
  p.palm.copy(right).multiplyScalar(-side).setY(g.roll);
  p.fore.copy(right).multiplyScalar(side * 0.75).sub(forward).setY(0.1);
  p.curl = [...g.curl];
  p.tuck = g.tuck;
}

/** Laid across the cap from the right, where the eye sees the back of the hand and not the sleeve. */
function cap(p: Pose, angle: number) {
  grip.copy(forward).applyAxisAngle(up.set(0, 1, 0), angle);
  across.set(-grip.z, 0, grip.x);
  p.wrist.set(0, CAP.up + LIFT * round.wound, 0).addScaledVector(grip, -CAP.back).addScaledVector(across, CAP.out);
  p.fingers.copy(grip).setY(CAP.rise);
  p.palm.set(0, -1, 0).addScaledVector(grip, CAP.turn).addScaledVector(across, CAP.roll);
  p.fore.copy(grip).multiplyScalar(-1).addScaledVector(forward, -0.5).setY(0.12);
  p.curl = [...CAP.curl];
  p.tuck = CAP.tuck;
}

/** Seconds the hands take to come off it. */
const RELEASE = 0.22;

/** Both hands on the device: pushing it in, then turning its head against the spring. */
function work(p: Pose, side: number) {
  const { x, z } = round.device!;
  forward.set(x, 0, z).normalize();
  right.set(-forward.z, 0, forward.x);
  const done = round.phase !== "wind";
  const winding = done ? 1 : ramp(round.time, 0.75, 1.2);
  // One long pull, then a quick way back.
  const W = config.device.winding;
  const stroke = round.winding ? (round.time / W.stroke) % 1 : 0;
  const pull = stroke < W.pull ? stroke / W.pull : 1 - (stroke - W.pull) / (1 - W.pull);
  hold(p, side, BARREL);
  if (winding > 0) {
    if (side > 0) cap(over, lerp(1.5, 0.7, pull));
    else hold(over, side, COLLAR);
    p.wrist.lerp(over.wrist, winding);
    p.fingers.normalize().lerp(over.fingers.normalize(), winding);
    p.palm.normalize().lerp(over.palm.normalize(), winding);
    p.fore.normalize().lerp(over.fore.normalize(), winding);
    p.curl = p.curl.map((c, i) => lerp(c, over.curl[i], winding)) as Curl;
    p.tuck = lerp(p.tuck, over.tuck, winding);
  }
  // Off the iron while it changes its hold or lets go, and while the left one comes to help.
  const off = Math.max(done ? ramp(round.time, 0, RELEASE) : side > 0 ? 0 : 1 - ramp(round.time, 0.04, 0.26), Math.sin(Math.PI * winding));
  const above = side > 0 && winding > 0 ? 1 : 0;
  p.wrist.addScaledVector(right, side * 0.1 * off).setY(p.wrist.y + 0.11 * off * above);
  p.curl = p.curl.map((c) => c * (1 - 0.75 * off)) as Curl;
  for (const v of [p.wrist, p.fingers, p.palm, p.fore]) v.applyQuaternion(standing.lean);
  p.wrist.add(standing.at);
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
  p.fore.copy(right).multiplyScalar(side * 0.45).sub(up).addScaledVector(forward, -0.3);
  p.curl = [0.1, 0.3, 0.22, 0.26, 0.38];
  p.tuck = 0;
}

function bracing() {
  const c = round.creature;
  if (round.phase !== "strike" || !c) return 0;
  const t = round.time;
  const [from, to] = c.strike.brace;
  return ramp(t, from, from + 0.7) * (1 - ramp(t, to, to + 0.9));
}

function aim(p: Pose, side: number, camera: THREE.Camera, time: number, dt: number) {
  p.lay = p.spread = 0;
  const guard = bracing();
  if (guard > 0) return brace(p, side, guard, camera, time);
  if (round.phase === "wind" || (round.phase === "wait" && round.time < RELEASE)) return work(p, side);
  if (round.phase === "probe" && side > 0) return knock(p, camera.position, time, dt);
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

  const eye = useMemo(() => new THREE.Vector3(), []);
  const foot = useMemo(() => new THREE.Vector3(), []);
  const planted = useRef(false);

  useFrame(({ camera, clock }, delta) => {
    if (!arms) return;
    // Raised in front of the face, they go where the head goes, however fast it falls.
    eye.sub(camera.position).negate().multiplyScalar(bracing());
    // On the device, they go down with it. The right hand already has it when it appears.
    const planting = round.phase === "wind";
    const appears = planting && !planted.current;
    planted.current = planting;
    if (planting && !appears) eye.copy(standing.at).sub(foot);
    foot.copy(standing.at);
    const dt = Math.min(delta, 0.1);
    const shown = round.phase === "probe" || round.phase === "wind" || round.phase === "wait" || round.phase === "approach" || round.phase === "strike";
    state.forEach(({ side, now, to }, i) => {
      arms[i].group.visible = shown || warmingUp();
      if (!arms[i].group.visible) return;
      aim(to, side, camera, clock.elapsedTime, dt);
      const quick = round.phase === "probe" && (pointer.down || round.fist || round.sinceStrike < 0.6) ? 60 : round.phase === "strike" ? 16 : round.phase === "wind" ? (round.time > 0.7 ? 30 : side > 0 ? 60 : lerp(20, 60, ramp(round.time, 0.05, 0.25))) : round.phase === "wait" && round.time < RELEASE ? 30 : 10;
      const k = appears && side > 0 ? 1 : 1 - Math.exp(-quick * dt);
      now.wrist.add(eye).lerp(to.wrist, k);
      now.fore.lerp(to.fore, k);
      now.fingers.lerp(to.fingers, k);
      now.palm.lerp(to.palm, k);
      now.tuck = lerp(now.tuck, to.tuck, k);
      now.lay = lerp(now.lay, to.lay, k);
      now.spread = lerp(now.spread, to.spread, k);
      now.curl = now.curl.map((c, n) => lerp(c, to.curl[n], k)) as Curl;
      arms[i].curl(now.curl, now.tuck, now.lay, now.spread);
      arms[i].place(now.wrist, now.fingers, now.palm, now.fore);
    });
    eye.copy(camera.position);
  });

  return arms && arms.map((a, i) => <primitive key={i} object={a.group} />);
}
