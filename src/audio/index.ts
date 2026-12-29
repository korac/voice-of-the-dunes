import * as THREE from "three";
import { config } from "../config";
import { crank, jawsAt, nearness, onRound, round, untilJaws } from "../game/round";
import { env } from "../scene/env";
import { useStore } from "../state";
import { groundY } from "../terrain/bake";
import { height } from "../terrain/height";
import { createMixer, type Mixer } from "./mixer";
import { createMusic } from "./music";

/** Connects the round to the mixer. Silent until the first click. */
let mixer: Mixer | null = null;
let music: ReturnType<typeof createMusic> | null = null;

/** Gets everything ready, in silence. */
export function loadAudio() {
  if (mixer) return;
  const ctx = new AudioContext({ latencyHint: "interactive" });
  // Some browsers would play at once. The desert is silent until the player enters, in all of them.
  void ctx.suspend();
  mixer = createMixer(ctx, ctx.destination);
  const on = useStore.getState();
  mixer.turn("music", on.music);
  mixer.turn("sounds", on.sounds);
  music = createMusic(mixer.kit, mixer.song);
  // The round stands still in a hidden tab, so its sound does too.
  document.addEventListener("visibilitychange", () => {
    if (useStore.getState().entered) void (document.hidden ? ctx.suspend() : ctx.resume());
  });
}

/** Must run inside a click or key press. On the title, the drums begin. */
export function unlockAudio() {
  loadAudio();
  const { ctx } = mixer!;
  if (ctx instanceof AudioContext) void ctx.resume();
  if (round.phase === "title") void music!.welcome();
}

/** The sound for a recording: all of it, whatever is switched off. */
let recording: MediaStreamAudioDestinationNode | null = null;
export function clipSound() {
  if (!mixer || !(mixer.ctx instanceof AudioContext)) return null;
  if (!recording) mixer.record((recording = mixer.ctx.createMediaStreamDestination()));
  return recording.stream.getAudioTracks()[0];
}

useStore.subscribe((s, before) => {
  if (s.music !== before.music) mixer?.turn("music", s.music);
  if (s.sounds !== before.sounds) mixer?.turn("sounds", s.sounds);
});

onRound((e) => {
  if (!mixer) return;
  if (e.type === "strike") {
    mixer.fist(e.resonance, THREE.MathUtils.clamp(e.at.x * 0.35, -0.6, 0.6));
    if (useStore.getState().sounds) music!.duck();
  }
  if (e.type === "plant") {
    mixer.placeDevice(e.at.x, height(e.at.x, e.at.z) - groundY - 1, e.at.z);
    mixer.sink();
  }
  if (e.type === "phase" && e.phase === "probe") {
    mixer.surface();
    music!.hush();
  }
  if (e.type === "phase" && e.phase === "strike") shut = false;
  if (e.type === "phase" && e.phase === "wait") crescendo = untilJaws()! - config.round.alone;
  if (e.type === "beat") {
    mixer.drum(round.device!.resonance);
    if (useStore.getState().sounds) music!.duck();
  }
  if (e.type === "haul") mixer.haul();
});

const forward = new THREE.Vector3();
const from = new THREE.Vector3(0, 0, -1);
/** Ticks so far, and whether the spring is tight. */
let ticked = 0;
let wound = false;
/** Seconds since the round began, until the device is wound. */
let preparing = 0;
/** How long the jaws are away when the music begins. */
let crescendo = 60;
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
  const count = Math.floor(crank().even * config.device.winding.ticks);
  if (round.winding && count > ticked) mixer.tick(round.wound);
  ticked = count;
  if (round.wound === 1 && !wound) mixer.latch(mixer.ctx.currentTime + 0.05);
  wound = round.wound === 1;

  const c = round.creature;
  // The growl carries the whole strike. Only the jaws have a sound of their own.
  if (round.phase === "strike" && c && c.ending !== "missed" && !shut && round.time >= jawsAt(c)) {
    shut = true;
    mixer.swallow();
  }
  preparing = round.phase === "probe" || round.phase === "wind" ? preparing + dt : 0;
  music!.idle(preparing > config.music.idle.after);
  const left = untilJaws();
  if (left !== null && left <= crescendo) music!.follow(left, crescendo);

  const settling = round.phase === "strike" || round.phase === "result";
  const wind = round.phase === "wait" || round.phase === "approach" ? 0.07 : settling ? 0.35 : 1;
  if (c) from.set(c.x, 0, c.z).normalize();
  mixer.update({ dayPhase: env.dayPhase.value, wind, near: nearness(), from }, dt);
}
