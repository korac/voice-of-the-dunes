import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { listen, pointer, updateControls } from "../game/controls";
import { debug, nearness, round } from "../game/round";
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
const target = new THREE.Vector3();

/** What nobody could look away from, and how strongly it pulls the eyes there, 0 to 1. */
function gaze(eye: THREE.Vector3) {
  const c = round.creature;
  if (round.phase !== "strike" || !c || !round.device) return null;
  const t = round.time;
  const { strike, ending } = c;
  const R = strike.radius;
  if (ending === "below") {
    // Down at the sand giving way, then up at what closes overhead.
    const { x, z } = round.device;
    const up = ramp(t, 1.1, S.below - 1.1);
    return { yaw: Math.atan2(-x, -z), pitch: lerp(-0.45, 1.32, up), pull: ramp(t, 0.1, 0.8) };
  }
  const { out, back } = strike;
  target.set(out.x, height(out.x, out.z) + R * 0.4, out.z);
  target.lerp(creatureHead, ramp(t, S.breach - 0.1, S.breach + 0.35));
  if (back) target.lerp(new THREE.Vector3(back.x, height(back.x, back.z) + R * 0.5, back.z), ramp(t, strike.dive - 0.5, strike.dive + 0.2));
  target.sub(eye);
  const pull = 0.92 * ramp(t, 0.1, 0.8) * (back ? 1 - ramp(t, S.missed, S.missed + 1.5) : 1);
  return { yaw: Math.atan2(-target.x, -target.z), pitch: Math.atan2(target.y, Math.hypot(target.x, target.z)), pull };
}

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const look = useRef({ yaw: 0, pitch: 0, lean: new THREE.Vector3(), to: new THREE.Vector3() });

  useEffect(() => listen(canvas), [canvas]);

  useFrame(({ clock }, delta) => {
    const l = look.current;
    const dt = Math.min(delta, 0.1);
    let yaw = -ease(pointer.x) * C.lookYaw;
    let pitch = -ease(pointer.y) * C.lookPitch;
    const g = gaze(camera.position);
    if (g) {
      yaw = lerp(yaw, radToDeg(g.yaw), g.pull);
      pitch = lerp(pitch, radToDeg(g.pitch) - C.restPitch, g.pull);
    }
    const follow = g ? lerp(C.lookDamping, 6.5, g.pull) : C.lookDamping;
    l.yaw = damp(l.yaw, yaw, follow, dt);
    l.pitch = damp(l.pitch, pitch, follow, dt);
    leanTarget(l.to);
    for (const k of ["x", "y", "z"] as const) l.lean[k] = damp(l.lean[k], l.to[k], round.fist ? 9 : 3.2, dt);
    const breath = reducedMotion() ? 0 : Math.sin((clock.elapsedTime / C.breathPeriod) * Math.PI * 2);
    camera.position.set(0, groundY + C.eyeHeight + breath * C.breathHeight + swellAt(0, 0), 0).add(l.lean);
    camera.rotation.set(rad(C.restPitch + l.pitch + breath * C.breathPitch), rad(l.yaw), 0, "YXZ");
    const shake = reducedMotion() ? 0 : Math.pow(nearness(), 2.2);
    if (shake > 0.001) {
      // Two layers of smooth noise: the ground rolling, and a finer rattle on top.
      const t = clock.elapsedTime;
      const jolt = (n: number) => (noise(t * 7, n) - 0.5) * 1.3 + (noise(t * 23, n + 40) - 0.5) * 0.7;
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
