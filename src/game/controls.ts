import * as THREE from "three";
import { unlockAudio } from "../audio";
import { config } from "../config";
import { hitSand } from "../scene/ground";
import { useStore } from "../state";
import { height } from "../terrain/height";
import { withinReach, type Point } from "./resonance";
import { begin, plant, round, strike } from "./round";

/** Mouse in, round actions out. Read every frame, never through React. */
export const pointer = {
  /** -1 to 1 across the window. */
  x: 0, y: 0,
  down: false,
  /** Seconds the button has been held. */
  held: 0,
  /** The sand under the pointer, if it can be touched. */
  sand: null as Point | null,
  /** 0 to 1 around the ring at the pointer. */
  progress: 0,
};

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const closest = new THREE.Vector3();
const foot = new THREE.Vector3();
const head = new THREE.Vector3();

/** Enters the title, or starts a round from there or from the result. Must run inside a click or key press. */
export function start() {
  const { entered } = useStore.getState();
  unlockAudio();
  if (round.phase === "title" && !entered) useStore.setState({ entered: true });
  else begin();
}

export function listen(canvas: HTMLElement) {
  const move = (e: PointerEvent) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (round.phase === "title" || round.phase === "result") return start();
    unlockAudio();
    pointer.down = true;
    pointer.held = 0;
  };
  const up = () => {
    if (pointer.down && pointer.held < config.round.plantHold && pointer.sand) strike(pointer.sand, pointer.held);
    pointer.down = false;
  };
  const cancel = () => (pointer.down = false);
  window.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", down);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  return () => {
    window.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerdown", down);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
  };
}

export function updateControls(camera: THREE.Camera, dt: number) {
  ray.setFromCamera(ndc.set(pointer.x, -pointer.y), camera);
  const { origin, direction } = ray.ray;
  if (pointer.down) pointer.held += dt;
  pointer.progress = 0;

  if (round.phase === "probe") {
    // Anywhere on the near dune counts; the hand goes as far as it can reach.
    const hit = hitSand(origin, direction, 9);
    pointer.sand = hit && withinReach(hit);
    if (pointer.down && pointer.sand) {
      pointer.progress = Math.max(0, (pointer.held - 0.14) / (config.round.plantHold - 0.14));
      if (pointer.held >= config.round.plantHold) plant(pointer.sand);
    }
  } else pointer.sand = null;

  round.winding = false;
  if (round.phase === "wind" && round.device) {
    const { x, z } = round.device;
    foot.set(x, height(x, z), z);
    head.copy(foot).setY(foot.y + config.device.height);
    const near = Math.sqrt(ray.ray.distanceSqToSegment(foot, head, undefined, closest)) < 0.22;
    round.winding = pointer.down && near && round.time > 0.7;
    pointer.progress = round.wound;
  }
}
