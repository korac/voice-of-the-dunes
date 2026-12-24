import * as THREE from "three";
import { onRound, round } from "../game/round";
import { env } from "../scene/env";
import { useStore } from "../state";
import { groundY } from "../terrain/bake";
import { height } from "../terrain/height";
import { createMixer, type Mixer } from "./mixer";

/** Connects the round to the mixer. Silent until the first click unlocks audio. */
let mixer: Mixer | null = null;

export function unlockAudio() {
  if (!mixer) {
    const ctx = new AudioContext({ latencyHint: "interactive" });
    mixer = createMixer(ctx, ctx.destination);
    mixer.master.gain.value = useStore.getState().muted ? 0 : 1;
  }
  const { ctx } = mixer;
  if (ctx instanceof AudioContext && ctx.state === "suspended") void ctx.resume();
}

useStore.subscribe((s, before) => {
  if (mixer && s.muted !== before.muted) mixer.master.gain.setTargetAtTime(s.muted ? 0 : 1, mixer.ctx.currentTime, 0.03);
});

onRound((e) => {
  if (!mixer) return;
  if (e.type === "strike") mixer.fist(e.resonance, THREE.MathUtils.clamp(e.at.x * 0.35, -0.6, 0.6));
  if (e.type === "plant") {
    mixer.placeDevice(e.at.x, height(e.at.x, e.at.z) - groundY - 1, e.at.z);
    mixer.sink();
  }
  if (e.type === "beat") mixer.drum(e.strength, round.device!.resonance);
});

const forward = new THREE.Vector3();
let clicks = 0;

export function updateAudio(camera: THREE.Camera, dt: number) {
  if (!mixer) return;
  const { listener } = mixer.ctx;
  camera.getWorldDirection(forward);
  if (listener.forwardX) {
    listener.forwardX.value = forward.x;
    listener.forwardY.value = forward.y;
    listener.forwardZ.value = forward.z;
  } else listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);

  // The spring clicks fourteen times on its way to tight.
  const tight = Math.floor(round.wound * 14);
  if (tight > clicks) mixer.ratchet(round.wound);
  clicks = tight;

  const quiet = round.phase === "wait";
  mixer.update({ dayPhase: env.dayPhase.value, wind: quiet ? 0.07 : 1 }, dt);
}
