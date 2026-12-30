import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { listen, pointer, updateControls } from "../game/controls";
import { debug, drowned, nearness, round, strikeTime } from "../game/round";
import { tilt } from "../game/tilt";
import { reducedMotion } from "../state";
import { groundY } from "../terrain/bake";
import { height, noise } from "../terrain/height";
import { creatureHead } from "./creatureModel";
import { swellAt } from "./ground";
import { updateAudio } from "../audio";

const C = config.camera;
const rad = THREE.MathUtils.degToRad;
const { damp, lerp, smoothstep: ramp, radToDeg } = THREE.MathUtils;
/** Gentle around the middle of the screen, faster towards the edges. */
const ease = (v: number) => Math.sign(v) * Math.pow(Math.min(Math.abs(v), 1), 1.4);

/** How far the player leans towards the sand they are working on. */
function leanTarget(out: THREE.Vector3) {
  const at = round.phase === "wind" ? round.device : round.phase === "probe" ? (round.fist ?? pointer.sand) : null;
  if (!at) return out.set(0, 0, 0);
  const effort = round.phase === "wind" ? 0.24 : round.fist ? 0.26 : 0.16;
  return out.set(at.x * effort, -effort * 0.5, at.z * effort);
}

const S = config.strike;
/** Degrees from the middle of the screen. */
const IN_VIEW = 25;
const target = new THREE.Vector3();
const taken = new THREE.Vector3();

/** One that passes makes the player shrink back from it. Metres. */
function recoil() {
  const c = round.creature;
  if (round.phase !== "strike" || c?.ending !== "missed") return 0;
  const { close, radius } = c.strike;
  return (0.55 + 0.12 * radius) * ramp(round.time, close - 1.2, close - 0.2) * (1 - ramp(round.time, close + 1.5, close + 3.2));
}

/** What nobody could look away from, how strongly it pulls the eyes there, and how firmly it is kept in view, 0 to 1. */
function gaze(eye: THREE.Vector3, narrow: boolean) {
  const c = round.creature;
  const t = strikeTime();
  if (t === null || !c || !round.device) return null;
  const { strike, ending } = c;
  if (ending === "below") {
    if (t < 0) {
      // At the hill of sand that comes rolling in, as long as there is one.
      const left = 1 - ramp(t, -1.5, 0);
      target.set(c.x, height(c.x, c.z) + strike.radius * 0.3, c.z).sub(eye);
      return { yaw: Math.atan2(-target.x, -target.z), pitch: Math.atan2(target.y, Math.hypot(target.x, target.z)), pull: 0.5 * ramp(t, -14, -7) * left, turn: ramp(t, -29, -22) * left };
    }
    // Down at the sand that swallows the legs, out over it as it slides away,
    const { x, z } = round.device;
    // then into the pit that opens. Halfway down, back up at the last of the sky.
    const out = ramp(t, 2.4, S.drown[1] - 0.6);
    const down = lerp(lerp(-0.42, -0.02, out), -0.8, ramp(t, S.fall + 0.1, S.fall + 1.6));
    return { yaw: Math.atan2(-x, -z) + 0.5 * ramp(t, S.fall + 1, S.below), pitch: lerp(down, 1.25, ramp(t, S.fall + 2.7, S.below - 2)), pull: 0.9 * ramp(t, 0.2, 1.2), turn: 0 };
  }
  if (t < -config.approach.emerge + 0.5) target.set(c.x, height(c.x, c.z), c.z).sub(eye);
  else {
    target.copy(creatureHead);
    if (ending === "missed") {
      // As the mouth gets to the device, that is what one stares at. Then after the head again.
      const { x, z } = round.device;
      const stare = ramp(t, strike.close - 1.1, strike.close - 0.45) * (1 - ramp(t, strike.close + 0.25, strike.close + 1));
      // Where only one of them fits, look in between.
      target.lerp(taken.set(x, height(x, z) + 0.45, z), stare * (narrow ? 0.55 : 1));
    }
    target.sub(eye);
  }
  // Follows one that passes until it is well to the side, then lets go.
  const left = ending === "missed" ? 1 - ramp(t, strike.close + 0.5, strike.close + 2.2) : 1;
  const pull = (0.45 * ramp(t, -7.5, -3.5) + 0.45 * ramp(t, -0.5, 1.5)) * left;
  return { yaw: Math.atan2(-target.x, -target.z), pitch: Math.atan2(target.y, Math.hypot(target.x, target.z)), pull, turn: ramp(t, -12, -7) * left };
}

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const look = useRef({ yaw: 0, pitch: 0, lean: new THREE.Vector3(), to: new THREE.Vector3() });

  useEffect(() => listen(canvas), [canvas]);

  useFrame(({ clock }, delta) => {
    const l = look.current;
    const dt = Math.min(delta, 0.1);
    const turned = tilt();
    let yaw = turned?.yaw ?? -ease(pointer.x) * C.lookYaw;
    let pitch = turned?.pitch ?? -ease(pointer.y) * C.lookPitch;
    const damping = turned ? config.tilt.damping : C.lookDamping;
    const g = gaze(camera.position, canvas.clientHeight > canvas.clientWidth);
    const t = strikeTime();
    if (g) {
      // There is no desert behind the player.
      const to = THREE.MathUtils.clamp(radToDeg(g.yaw), -95, 95);
      // Something coming from the side turns the head until it is in view.
      yaw = lerp(yaw, to, Math.max(g.pull, g.turn * (1 - IN_VIEW / Math.max(Math.abs(to - yaw), IN_VIEW))));
      pitch = lerp(pitch, radToDeg(g.pitch) - C.restPitch, g.pull);
    }
    const follow = g ? lerp(damping, 6.5, g.pull) : damping;
    l.yaw = damp(l.yaw, yaw, follow, dt);
    l.pitch = damp(l.pitch, pitch, follow, dt);
    leanTarget(l.to);
    for (const k of ["x", "y", "z"] as const) l.lean[k] = damp(l.lean[k], l.to[k], round.fist ? 9 : 3.2, dt);
    const breath = reducedMotion() ? 0 : Math.sin((clock.elapsedTime / C.breathPeriod) * Math.PI * 2);
    camera.position.set(0, groundY + C.eyeHeight + breath * C.breathHeight + swellAt(0, 0) - S.drowned * drowned(), 0).add(l.lean);
    if (t !== null) camera.position.y += round.creature!.strike.loose(t);
    const back = recoil();
    if (back) {
      const { x, z } = round.device!;
      const r = Math.hypot(x, z);
      camera.position.x -= (x / r) * back;
      camera.position.z -= (z / r) * back;
      camera.position.y -= 0.1 * back;
    }
    camera.rotation.set(rad(C.restPitch + l.pitch + breath * C.breathPitch), rad(l.yaw), 0, "YXZ");
    const shake = reducedMotion() ? 0 : Math.pow(nearness(), 2.2);
    if (shake > 0.001) {
      // Two layers of smooth noise: the ground rolling, and a finer rattle on top.
      const now = clock.elapsedTime;
      const jolt = (n: number) => (noise(now * 7, n) - 0.5) * 1.3 + (noise(now * 23, n + 40) - 0.5) * 0.7;
      camera.position.x += jolt(1.5) * shake * config.shake.metres;
      camera.position.y += jolt(7.5) * shake * config.shake.metres;
      camera.rotation.x += rad(jolt(13.5) * shake * config.shake.degrees);
      camera.rotation.y += rad(jolt(19.5) * shake * config.shake.degrees);
      camera.rotation.z = rad(jolt(25.5) * shake * config.shake.degrees);
    }
    if (debug.view) {
      camera.position.fromArray(debug.view.from);
      camera.lookAt(...(debug.view.to as [number, number, number]));
    }
    camera.updateMatrixWorld();
    updateControls(camera, dt);
    updateAudio(camera, dt);
  });
  return null;
}
