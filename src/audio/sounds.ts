import type { Kit } from "./kit";

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Knuckles on sand: a dry, dead thud at 0, a deep ringing boom at 1. */
export function fist(kit: Kit, at: number, r: number, out: AudioNode, tail: AudioNode) {
  const body = kit.drive(mix(1.8, 3.4, r), out);
  // Skin and grains. Loudest when the sand is dead.
  kit.burst({ at, gain: mix(1, 0.4, r), decay: mix(0.075, 0.05, r), filter: "bandpass", freq: 1500, to: 500, q: 0.6, out });
  kit.burst({ at, gain: 0.5, decay: 0.09, filter: "lowpass", freq: 420, out: body, color: "brown" });
  kit.tone({ at, from: mix(150, 125, r), to: mix(88, 52, r), slide: 0.05, gain: mix(0.5, 0.75, r), decay: mix(0.085, 0.5, r), out: body });
  if (r < 0.04) return;
  // The hollow below answers: uneven overtones, each fading faster than the one under it.
  const root = mix(98, 61, r);
  const ring = kit.gain(Math.pow(r, 1.25), body);
  ring.connect(kit.gain(0.9 * r, tail));
  [1, 1.51, 2.02, 2.77, 3.86, 5.24].forEach((ratio, i) =>
    kit.tone({
      at: at + 0.004 * i, from: root * ratio * 1.03, to: root * ratio, slide: 0.12,
      gain: [0.5, 0.26, 0.24, 0.13, 0.08, 0.045][i], attack: 0.006, decay: mix(0.12, 3.2, r * r) / Math.pow(ratio, 0.65), out: ring,
    }),
  );
}

/** The device: iron on iron, driven into the ground, with a long low tail. */
export function drum(kit: Kit, at: number, strength: number, r: number, out: AudioNode, tail: AudioNode) {
  const level = kit.gain(strength, out);
  level.connect(kit.gain(0.55 + 0.5 * r, tail));
  const body = kit.drive(3.6, level);
  kit.tone({ at, from: 118, to: mix(56, 44, r), slide: 0.07, gain: 0.85, decay: mix(0.4, 0.75, r), out: body });
  kit.tone({ at, from: 176, to: 88, slide: 0.06, gain: 0.32, decay: 0.3, out: body });
  kit.burst({ at, gain: 0.7, decay: 0.13, filter: "lowpass", freq: 700, to: 160, out: body, color: "brown" });
  // Iron: short, damped, a little out of tune with itself.
  [211, 327, 508, 797, 1240].forEach((f, i) =>
    kit.tone({ at, from: f, gain: [0.12, 0.09, 0.07, 0.04, 0.025][i], decay: [0.32, 0.24, 0.16, 0.1, 0.06][i], type: "triangle", out: level }),
  );
  kit.burst({ at, gain: 0.16, decay: 0.03, filter: "highpass", freq: 2600, out: level });
  kit.burst({ at: at + 0.015, gain: 0.07, attack: 0.02, decay: 0.28, filter: "bandpass", freq: 3400, q: 0.5, out: level });
}

/** One click of the spring being wound; it tightens as `t` runs from 0 to 1. */
export function ratchet(kit: Kit, at: number, t: number, out: AudioNode) {
  const f = mix(520, 900, t);
  kit.burst({ at, gain: 0.6, decay: 0.022, filter: "bandpass", freq: f * 4, q: 2, out });
  kit.tone({ at, from: f, to: f * 0.8, gain: 0.16, decay: 0.05, type: "square", out });
  kit.tone({ at, from: mix(95, 150, t), gain: 0.22, decay: 0.07, type: "triangle", out });
}

/** The shaft pushed down into the sand. */
export function sink(kit: Kit, at: number, out: AudioNode, tail: AudioNode) {
  kit.burst({ at, gain: 0.3, attack: 0.18, decay: 0.5, filter: "bandpass", freq: 900, to: 2600, q: 0.6, out });
  kit.burst({ at: at + 0.32, gain: 0.7, decay: 0.2, filter: "lowpass", freq: 300, out, color: "brown" });
  kit.tone({ at: at + 0.32, from: 110, to: 55, slide: 0.08, gain: 0.5, decay: 0.3, out });
  kit.tone({ at: at + 0.32, from: 74, gain: 0.12, decay: 1.1, out: tail });
}
