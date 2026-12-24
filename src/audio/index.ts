import * as THREE from "three";
import { config } from "../config";
import { isSilent, nearness, onRound, round } from "../game/round";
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
  if (e.type === "phase" && e.phase === "strike") cue = 0;
  if (e.type === "beat") mixer.drum(e.strength, round.device!.resonance);
});

const forward = new THREE.Vector3();
const from = new THREE.Vector3(0, 0, -1);
let clicks = 0;
let cue = 0;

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

  const c = round.creature;
  if (round.phase === "strike" && c) {
    const S = config.strike;
    const end = S[c.ending];
    const below = c.ending === "below";
    // Each cue once, in order.
    const cues: [number, () => void][] = [
      [below ? 0.1 : S.breach - 0.1, () => mixer!.eruption((c.length - 120) / 280, end - (below ? 0.4 : S.breach))],
      c.ending === "missed" ? [c.strike.dive, () => mixer!.dive()] : [end - 0.2, () => mixer!.swallow()],
    ];
    if (cue < cues.length && round.time >= cues[cue][0]) cues[cue++][1]();
  }
  const settling = round.phase === "strike" || round.phase === "result";
  const wind = isSilent() ? 0 : round.phase === "wait" || round.phase === "approach" ? 0.07 : settling ? 0.35 : 1;
  if (c) from.set(c.x, 0, c.z).normalize();
  mixer.update({ dayPhase: env.dayPhase.value, wind, near: nearness(), from }, dt);
}
