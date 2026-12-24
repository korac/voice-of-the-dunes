import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { reducedMotion } from "../state";
import { groundY } from "../terrain/bake";

const C = config.camera;
const rad = THREE.MathUtils.degToRad;
/** Gentle around the middle of the screen, faster towards the edges. */
const ease = (v: number) => Math.sign(v) * Math.pow(Math.min(Math.abs(v), 1), 1.4);

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const aim = useRef({ x: 0, y: 0 });
  const look = useRef({ yaw: 0, pitch: 0 });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      aim.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      aim.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useFrame(({ clock }, delta) => {
    const l = look.current;
    const dt = Math.min(delta, 0.1);
    l.yaw = THREE.MathUtils.damp(l.yaw, -ease(aim.current.x) * C.lookYaw, C.lookDamping, dt);
    l.pitch = THREE.MathUtils.damp(l.pitch, -ease(aim.current.y) * C.lookPitch, C.lookDamping, dt);
    const breath = reducedMotion() ? 0 : Math.sin((clock.elapsedTime / C.breathPeriod) * Math.PI * 2);
    camera.position.set(0, groundY + C.eyeHeight + breath * C.breathHeight, 0);
    camera.rotation.set(rad(C.restPitch + l.pitch + breath * C.breathPitch), rad(l.yaw), 0, "YXZ");
  });
  return null;
}
