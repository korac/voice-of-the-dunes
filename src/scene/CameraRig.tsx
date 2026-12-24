import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { listen, pointer, updateControls } from "../game/controls";
import { debug, nearness, round } from "../game/round";
import { reducedMotion } from "../state";
import { groundY } from "../terrain/bake";
import { noise } from "../terrain/height";
import { updateAudio } from "../audio";

const C = config.camera;
const rad = THREE.MathUtils.degToRad;
const { damp } = THREE.MathUtils;
/** Gentle around the middle of the screen, faster towards the edges. */
const ease = (v: number) => Math.sign(v) * Math.pow(Math.min(Math.abs(v), 1), 1.4);

/** How far the player leans towards the sand they are working on. */
function leanTarget(out: THREE.Vector3) {
  const at = round.phase === "wind" ? round.device : round.phase === "probe" ? (round.fist ?? pointer.sand) : null;
  if (!at) return out.set(0, 0, 0);
  const effort = round.phase === "wind" ? 0.24 : round.fist ? 0.26 : 0.16;
  return out.set(at.x * effort, -effort * 0.5, at.z * effort);
}

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const look = useRef({ yaw: 0, pitch: 0, lean: new THREE.Vector3(), to: new THREE.Vector3() });

  useEffect(() => listen(canvas), [canvas]);

  useFrame(({ clock }, delta) => {
    const l = look.current;
    const dt = Math.min(delta, 0.1);
    l.yaw = damp(l.yaw, -ease(pointer.x) * C.lookYaw, C.lookDamping, dt);
    l.pitch = damp(l.pitch, -ease(pointer.y) * C.lookPitch, C.lookDamping, dt);
    leanTarget(l.to);
    for (const k of ["x", "y", "z"] as const) l.lean[k] = damp(l.lean[k], l.to[k], round.fist ? 9 : 3.2, dt);
    const breath = reducedMotion() ? 0 : Math.sin((clock.elapsedTime / C.breathPeriod) * Math.PI * 2);
    camera.position.set(0, groundY + C.eyeHeight + breath * C.breathHeight, 0).add(l.lean);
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
