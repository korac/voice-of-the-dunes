import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { pointer } from "../game/controls";
import { crank, onRound, round } from "../game/round";
import { groundY } from "../terrain/bake";
import { height } from "../terrain/height";
import { LIFT, standing } from "./Device";
import { pickGuard } from "./guards";
import { createArm, hand, type Arm, type Curl } from "./handModel";
import { swellAt } from "./ground";
import { warmingUp } from "./shader";

/**
 * Five movements, idle, strike, plant, wind and brace, written as targets that the
 * hands spring towards. Only the strike is timed to the frame.
 */

/** `fore` is where the forearm goes from the wrist. */
type Pose = { wrist: THREE.Vector3; fore: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; curl: Curl; tuck: number; lay: number; spread: number; splay: number; /** Metres of the forearm. */ long: number };
const pose = (): Pose => ({ wrist: new THREE.Vector3(), fore: new THREE.Vector3(0, 0, 1), fingers: new THREE.Vector3(0, 0, -1), palm: new THREE.Vector3(0, -1, 0), curl: [0.2, 0.3, 0.3, 0.3, 0.3], tuck: 0.3, lay: 0, spread: 0, splay: 0, long: 0.27 });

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
 * How a hand holds the device. Solved against its outline, so that the fingertips touch the iron
 * and nothing goes into it. In metres or as directions: outwards to the side of the hand, up from
 * the foot, and away from the player.
 */
type Way = [out: number, up: number, away: number];
type Grip = { wrist: Way; fingers: Way; palm: Way; curl: Curl; tuck: number; spread: number };
/** A flat hand on either side. */
const BARREL: Grip = { wrist: [0.104, 0.25, -0.048], fingers: [0.013, 0.634, 0.829], palm: [-0.658, 0.127, 0.218], curl: [0, 0.406, 0.43, 0.432, 0.422], tuck: 0.09, spread: 0 };
/** Like a bottle: fingers around the far side, thumb around the near one. */
const RING: Grip = { wrist: [0.14, 0.264, 0.019], fingers: [-0.774, -0.734, 0.602], palm: [-0.302, -0.527, -0.7], curl: [0.02, 0.021, 0.228, 0.375, 0.519], tuck: 0.99, spread: -0.634 };
/** From above, fingertips over the edge. */
const CAP: Grip = { wrist: [-0.004, 0.407, -0.052], fingers: [0.031, -0.063, 0.767], palm: [-0.034, -0.953, 0.149], curl: [0.31, 0.477, 0.448, 0.378, 0.324], tuck: 0.154, spread: 0 };

const over = pose();
const UP = new THREE.Vector3(0, 1, 0);

/** `angle` is how far around the device, towards the far side. */
function hold(p: Pose, side: number, g: Grip, angle = 0) {
  for (const k of ["wrist", "fingers", "palm"] as const) {
    const [out, up, away] = g[k];
    p[k].set(0, up, 0).addScaledVector(right, side * out).addScaledVector(forward, away).applyAxisAngle(UP, side * angle);
  }
  p.curl = [...g.curl];
  p.tuck = g.tuck;
  p.spread = g.spread;
}

/** The hand on the ring starts on the near side and pulls round to its own. */
const REACH = -0.7;
/** Straight off the ring: the only way out for a hand that is around it. */
const out = new THREE.Vector3();

function turnRing(p: Pose, side: number) {
  const { hand, back } = crank();
  // On the way back it only just lets go, still around the ring.
  const loose = Math.sin(Math.PI * back);
  const angle = REACH + hand * config.device.winding.turn;
  hold(p, side, RING, angle);
  out.copy(right).multiplyScalar(side).applyAxisAngle(UP, side * angle);
  p.wrist.addScaledVector(out, 0.014 * loose);
  p.curl = p.curl.map((c) => c * (1 - 0.6 * loose)) as Curl;
  // From above and its own side, turned so that the eye does not look into the sleeve.
  p.fore.copy(right).multiplyScalar(side * 0.7).addScaledVector(forward, 0.05).setY(0.68).applyAxisAngle(UP, side * 0.3 * hand);
}

/** Laid across the cap, keeping it still. */
function cap(p: Pose, side: number) {
  hold(p, side, CAP, 1.1);
  p.wrist.y += LIFT * round.wound;
  p.fore.copy(p.fingers).setY(0).normalize().negate().addScaledVector(forward, -0.5).setY(0.12);
}

/** Seconds the hands take to come off it. */
const RELEASE = 0.22;

/** Both hands on the device: pushing it in, then the left holds it still while the right winds the ring. */
function work(p: Pose, side: number) {
  const { x, z } = round.device!;
  forward.set(x, 0, z).normalize();
  right.set(-forward.z, 0, forward.x);
  const done = round.phase !== "wind";
  const change = done ? 1 : THREE.MathUtils.clamp((round.time - 0.7) / 0.55, 0, 1);
  // The right hand is clear of the iron before it turns, and closes on the ring from the side.
  const winding = side > 0 ? ramp(change, 0.12, 0.6) : ramp(change, 0.1, 0.9);
  const clear = side > 0 ? ramp(change, 0, 0.3) * (1 - ramp(change, 0.55, 1)) : Math.sin(Math.PI * winding);
  hold(p, side, BARREL);
  out.copy(right).multiplyScalar(side);
  p.fore.copy(right).multiplyScalar(side * 0.75).sub(forward).setY(0.1);
  if (winding > 0) {
    if (side > 0) turnRing(over, side);
    else cap(over, side);
    p.wrist.lerp(over.wrist, winding);
    p.fingers.normalize().lerp(over.fingers.normalize(), winding);
    p.palm.normalize().lerp(over.palm.normalize(), winding);
    p.fore.normalize().lerp(over.fore.normalize(), winding);
    p.curl = p.curl.map((c, i) => lerp(c, over.curl[i], winding)) as Curl;
    p.tuck = lerp(p.tuck, over.tuck, winding);
    p.spread = lerp(p.spread, over.spread, winding);
  }
  // Off the iron while it changes its hold or lets go, and while the left one comes to help.
  const off = Math.max(done ? ramp(round.time, 0, RELEASE) : side > 0 ? 0 : 1 - ramp(round.time, 0.04, 0.26), clear);
  const above = side < 0 && winding > 0 ? 1 : 0;
  p.wrist.addScaledVector(out, 0.1 * off).setY(p.wrist.y + 0.11 * off * above);
  p.curl = p.curl.map((c) => c * (1 - 0.75 * off)) as Curl;
  for (const v of [p.wrist, p.fingers, p.palm, p.fore]) v.applyQuaternion(standing.lean);
  p.wrist.add(standing.at);
}

let stance = pickGuard();
onRound((e) => {
  if (e.type === "phase" && e.phase === "probe") stance = pickGuard();
});

/** Arms thrown up in front of the face. `amount` 0 to 1. */
function brace(p: Pose, side: number, amount: number, camera: THREE.PerspectiveCamera, time: number) {
  camera.getWorldDirection(forward);
  up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const { wrist, elbow, fingers, palm, curl, splay } = side === stance.lead ? stance.guard.lead : stance.guard.other;
  // A narrow screen shows less to the sides: there they are held further out, and closer together.
  const narrow = 1 - ramp(camera.aspect, 0.6, 1.3);
  const shiver = Math.sin(time * 31 + side) * 0.004 + Math.sin(time * 19 + side * 2) * 0.004;
  const sway = 0.006 * Math.sin(time * 2.3 + side);
  // They come up from below.
  const low = 1 - amount;
  const put = (v: THREE.Vector3, [out, high, far]: readonly [number, number, number]) =>
    v.set(0, 0, 0).addScaledVector(right, side * out).addScaledVector(up, high).addScaledVector(forward, far);
  put(p.wrist, [wrist[0] * (1 - 0.3 * narrow) + 0.1 * low + shiver * side, wrist[1] - 0.02 * narrow - 0.42 * low + shiver + sway, wrist[2] * (1 + 0.3 * narrow) - 0.06 * low]);
  put(p.fore, [elbow[0] * (1 - 0.15 * narrow), elbow[1] - 0.42 * low, elbow[2]]).sub(p.wrist);
  // All the way out of the picture, or one would look into an empty sleeve.
  p.long = lerp(0.27, 1.35 * p.fore.length(), amount);
  p.wrist.add(camera.position);
  put(p.fingers, fingers);
  put(p.palm, palm);
  p.curl = curl.map((c) => c + 0.25 * low) as Curl;
  p.splay = splay * amount;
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
  p.lay = p.spread = p.splay = 0;
  p.long = 0.27;
  const guard = bracing();
  if (guard > 0) return brace(p, side, guard, camera as THREE.PerspectiveCamera, time);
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
      const quick = round.phase === "probe" && (pointer.down || round.fist || round.sinceStrike < 0.6) ? 60 : round.phase === "strike" ? 16 : round.phase === "wind" ? (round.time > 0.7 ? 45 : side > 0 ? 60 : lerp(20, 60, ramp(round.time, 0.05, 0.25))) : round.phase === "wait" && round.time < RELEASE ? 30 : 10;
      const k = appears && side > 0 ? 1 : 1 - Math.exp(-quick * dt);
      now.wrist.add(eye).lerp(to.wrist, k);
      now.fore.lerp(to.fore, k);
      now.fingers.lerp(to.fingers, k);
      now.palm.lerp(to.palm, k);
      now.tuck = lerp(now.tuck, to.tuck, k);
      now.lay = lerp(now.lay, to.lay, k);
      now.spread = lerp(now.spread, to.spread, k);
      now.splay = lerp(now.splay, to.splay, k);
      now.long = lerp(now.long, to.long, k);
      now.curl = now.curl.map((c, n) => lerp(c, to.curl[n], k)) as Curl;
      arms[i].curl(now.curl, now.tuck, now.lay, now.spread, now.splay);
      arms[i].place(now.wrist, now.fingers, now.palm, now.fore, now.long);
    });
    eye.copy(camera.position);
  });

  return arms && arms.map((a, i) => <primitive key={i} object={a.group} />);
}
