import * as THREE from "three";
import { config } from "../config";
import { nearness, onRound, round } from "../game/round";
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

/** The sound for a recording, mute or not. */
let recording: MediaStreamAudioDestinationNode | null = null;
export function clipSound() {
  if (!mixer || !(mixer.ctx instanceof AudioContext)) return null;
  if (!recording) mixer.full.connect((recording = mixer.ctx.createMediaStreamDestination()));
  return recording.stream.getAudioTracks()[0];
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
  if (e.type === "phase" && e.phase === "probe") mixer.surface();
  if (e.type === "phase" && e.phase === "strike") shut = false;
  if (e.type === "beat") mixer.drum(round.device!.resonance);
  if (e.type === "haul") mixer.haul();
});

const forward = new THREE.Vector3();
const from = new THREE.Vector3(0, 0, -1);
/** Ticks so far, and whether the spring is tight. */
let ticked = 0;
let wound = false;
/** Whether the jaws have closed. */
let shut = false;

export function updateAudio(camera: THREE.Camera, dt: number) {
  if (!mixer) return;
  const { listener } = mixer.ctx;
  camera.getWorldDirection(forward);
  if (listener.forwardX) {
    listener.forwardX.value = forward.x;
    listener.forwardY.value = forward.y;
    listener.forwardZ.value = forward.z;
  } else listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);

  // The spring ticks through every pull, quick and even, and the latch falls in at the end.
  const { stroke, pull, ticks } = config.device.winding;
  const place = round.winding ? round.time / stroke : 0;
  const count = Math.floor(place) * ticks + Math.min(Math.floor(((place % 1) / pull) * ticks), ticks);
  if (round.winding && ticked && count > ticked) mixer.tick(round.wound);
  ticked = count;
  if (round.wound === 1 && !wound) mixer.latch(mixer.ctx.currentTime + 0.05);
  wound = round.wound === 1;

  const c = round.creature;
  // The growl carries the whole strike. Only the jaws have a sound of their own.
  if (round.phase === "strike" && c && c.ending !== "missed" && !shut && round.time >= config.strike[c.ending] - 0.2) {
    shut = true;
    mixer.swallow();
  }
  const settling = round.phase === "strike" || round.phase === "result";
  const wind = round.phase === "wait" || round.phase === "approach" ? 0.07 : settling ? 0.35 : 1;
  if (c) from.set(c.x, 0, c.z).normalize();
  mixer.update({ dayPhase: env.dayPhase.value, wind, near: nearness(), from }, dt);
}
