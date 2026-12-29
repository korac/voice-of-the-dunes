import { createKit } from "./kit";
import { config } from "../config";
import * as sounds from "./sounds";

export type Hearing = {
  /** 0 light, 1 dark. */
  dayPhase: number;
  /** 0 to 1: how much wind is left. */
  wind: number;
  /** 0 to 1: how close the creature is, and where, as seen from the listener. */
  near: number;
  from: { x: number; y: number; z: number };
};

/** The whole soundscape on one context. */
export function createMixer(ctx: BaseAudioContext, destination: AudioNode) {
  const kit = createKit(ctx);
  /** The last step before the ears, or before a recording: keeps the loudest moments in bounds. */
  const finish = (out: AudioNode) => {
    // Whatever the limiter is too slow for is rounded off instead of clipped.
    const round = ctx.createWaveShaper();
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 2;
      return Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((Math.abs(x) - 0.6) / 0.38));
    });
    round.connect(out);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    limiter.connect(kit.gain(0.5, round));
    return limiter;
  };
  // The desert and the music are switched on and off apart from each other.
  const heard = finish(destination);
  const switches = { sounds: kit.gain(1, heard), music: kit.gain(1, heard) };
  const sounding = kit.gain(1, switches.sounds);
  const playing = kit.gain(1, switches.music);
  // Swallowed: everything outside goes dull and far away.
  const muffles = [kit.filter("lowpass", 20000, 0.3, sounding), kit.filter("lowpass", 20000, 0.3, playing)];
  const main = kit.gain(0.72, muffles[0]);
  const song = kit.gain(0.72, muffles[1]);
  const inside = kit.gain(0.72, sounding);
  const tail = kit.hollow(3.2, kit.gain(1.5, main));

  // Wind. By day a wide, warm rush; at night a thin, cold whistle.
  const air = kit.gain(0, main);
  const day = kit.gain(0, air);
  const night = kit.gain(0, air);
  const bands = [
    kit.filter("bandpass", 310, 0.5, kit.gain(0.75, day)),
    kit.filter("bandpass", 900, 0.8, kit.gain(0.16, day)),
    kit.filter("bandpass", 210, 0.7, kit.gain(0.5, night)),
    kit.filter("bandpass", 640, 9, kit.gain(0.32, night)),
    kit.filter("bandpass", 1130, 14, kit.gain(0.14, night)),
  ];
  kit.loop("brown", bands[0], 0.9);
  kit.loop("white", bands[1]);
  kit.loop("brown", bands[2], 0.7);
  kit.loop("white", bands[3], 0.8);
  kit.loop("white", bands[4], 1.1);

  // The device sounds from where it stands.
  const post = ctx.createPanner();
  post.panningModel = "equalpower";
  post.refDistance = 1.6;
  post.rolloffFactor = 0.6;
  post.connect(main);

  // The approach: the ground growling, and sand pouring off something huge.
  const bearing = ctx.createPanner();
  bearing.panningModel = "equalpower";
  bearing.rolloffFactor = 0;
  bearing.connect(main);
  // Steps back for a moment under every hit, so the device is always heard over it.
  const under = kit.gain(1, bearing);
  const rumble = kit.gain(0, under);
  const growl = kit.drive(3, rumble);
  const deep = kit.filter("lowpass", 70, 0.9, growl);
  kit.loop("brown", deep, 0.6);
  const beating = [31, 33.4, 47.5].map((f) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    o.connect(kit.gain(0.16, growl));
    o.start();
    return o;
  });
  const hiss = kit.gain(0, under);
  const grit = kit.filter("bandpass", 2600, 0.45, hiss);
  kit.loop("white", grit);
  const pour = kit.filter("bandpass", 900, 0.5, hiss);
  kit.loop("white", pour, 0.6);

  const spring = kit.gain(0.9, post);

  /** What the last knock woke under the sand. */
  let ground: GainNode | null = null;

  let gust = 0;
  const ease = (p: AudioParam, v: number, seconds: number) => p.setTargetAtTime(v, ctx.currentTime, seconds);

  return {
    ctx,
    kit, main, tail,
    /** Where the music goes in. */
    song,
    turn(which: keyof typeof switches, on: boolean) {
      ease(switches[which].gain, on ? 1 : 0, 0.03);
    },
    /** Sends everything there, switched off or not. */
    record(out: AudioNode) {
      const all = finish(out);
      sounding.connect(all);
      playing.connect(all);
    },
    fist: (r: number, pan: number, at = ctx.currentTime) => {
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      side.connect(main);
      // A new knock hushes the rumble of the last one, or quick ones would pile up.
      ground?.gain.setTargetAtTime(0.3, at, 0.06);
      ground = kit.gain(1, main);
      sounds.fist(kit, at, r, side, ground);
    },
    drum: (r: number, at = ctx.currentTime) => {
      sounds.drum(kit, at, r, post, tail);
      under.gain.setTargetAtTime(0.35, at, 0.008);
      under.gain.setTargetAtTime(1, at + 0.16, 0.14);
    },
    haul: (at = ctx.currentTime) => sounds.haul(kit, at, config.device.haul, post),
    tick: (t: number, at = ctx.currentTime) => sounds.tick(kit, at, t, spring),
    latch: (at = ctx.currentTime) => sounds.latch(kit, at, spring),
    sink: (at = ctx.currentTime) => sounds.sink(kit, at, post, tail),
    /** Jaws shut: muffled, then nothing. */
    swallow(at = ctx.currentTime) {
      sounds.swallow(kit, at, inside);
      for (const { frequency } of muffles) {
        frequency.cancelScheduledValues(at);
        frequency.setValueAtTime(9000, at);
        frequency.exponentialRampToValueAtTime(140, at + 0.35);
      }
      for (const { gain } of [main, song]) gain.setTargetAtTime(0, at + 0.3, 0.7);
    },
    /** A new round, and air to breathe again. */
    surface(at = ctx.currentTime) {
      for (const { frequency } of muffles) {
        frequency.cancelScheduledValues(at);
        frequency.setTargetAtTime(20000, at, 0.35);
      }
      for (const { gain } of [main, song]) {
        gain.cancelScheduledValues(at);
        gain.setTargetAtTime(0.72, at, 0.5);
      }
    },
    placeDevice(x: number, y: number, z: number) {
      post.positionX.value = x;
      post.positionY.value = y;
      post.positionZ.value = z;
    },
    /** Called every frame. */
    update(h: Hearing, dt: number) {
      gust += dt;
      const swell = 0.62 + 0.24 * Math.sin(gust * 0.41) + 0.14 * Math.sin(gust * 1.07 + 2);
      ease(air.gain, h.wind * swell * 0.63, 1.3);
      ease(day.gain, (1 - h.dayPhase) * 0.5, 0.3);
      ease(night.gain, h.dayPhase, 0.3);
      ease(bands[1].frequency, 700 + 500 * swell, 0.8);
      ease(bands[3].frequency, 520 + 260 * swell, 0.9);
      const n = h.near;
      // Heavy things breathe unevenly.
      const heave = 0.8 + 0.2 * Math.sin(gust * 2.3) * Math.sin(gust * 0.9 + 1);
      ease(rumble.gain, Math.pow(n, 1.5) * 0.62 * heave, 0.12);
      ease(deep.frequency, 60 + 190 * n * n, 0.2);
      beating.forEach((o, i) => ease(o.frequency, [31, 33.4, 47.5][i] * (1 + 0.45 * n * n), 0.2));
      ease(hiss.gain, Math.pow(n, 1.9) * 0.42 * heave, 0.12);
      ease(grit.frequency, 1500 + 3000 * n, 0.3);
      bearing.positionX.value = h.from.x;
      bearing.positionY.value = h.from.y;
      bearing.positionZ.value = h.from.z;
      ease(bands[4].frequency, 980 + 380 * Math.sin(gust * 0.23), 1.2);
    },
  };
}

export type Mixer = ReturnType<typeof createMixer>;
