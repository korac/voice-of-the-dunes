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

/**
 * The eruption: the ground splitting, a throat the size of a hall, and tonnes of
 * sand coming down. `size` 0 to 1 makes it lower and longer.
 */
export function eruption(kit: Kit, at: number, size: number, seconds: number, out: AudioNode, tail: AudioNode) {
  const { ctx } = kit;
  // The split.
  const hit = kit.drive(4, out);
  kit.tone({ at, from: 110, to: 27, slide: 0.5, gain: 0.95, decay: 1.6, out: hit });
  kit.tone({ at, from: 190, to: 52, slide: 0.35, gain: 0.4, decay: 0.8, out: hit });
  kit.burst({ at, gain: 1, decay: 1.3, filter: "lowpass", freq: 1500, to: 110, out: hit, color: "brown" });
  kit.burst({ at, gain: 0.5, attack: 0.01, decay: 0.7, filter: "bandpass", freq: 2600, to: 500, q: 0.4, out });
  hit.connect(kit.gain(0.5, tail));

  // The roar: rough low voices through a changing throat.
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(0.75, at + 0.35);
  level.gain.setValueAtTime(0.75, at + seconds * 0.35);
  level.gain.linearRampToValueAtTime(0.4, at + seconds * 0.6);
  level.gain.linearRampToValueAtTime(0.9, at + seconds * 0.92);
  level.gain.linearRampToValueAtTime(0, at + seconds + 0.5);
  level.connect(out);
  level.connect(kit.gain(0.6, tail));
  const rough = ctx.createGain();
  rough.gain.value = 0.62;
  const voice = kit.drive(5, rough);
  const low = mix(1.25, 0.85, size);
  [43, 44.7, 65.2, 87.5].forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    const p = o.frequency;
    p.setValueAtTime(f * low * 0.7, at);
    p.linearRampToValueAtTime(f * low * 1.55, at + 0.6);
    p.linearRampToValueAtTime(f * low * 1.0, at + seconds * 0.55);
    p.linearRampToValueAtTime(f * low * 1.3, at + seconds * 0.9);
    p.linearRampToValueAtTime(f * low * 0.6, at + seconds + 0.5);
    o.connect(kit.gain([0.3, 0.3, 0.18, 0.12][i], voice));
    o.start(at);
    o.stop(at + seconds + 0.6);
  });
  const breath = kit.loop("brown", kit.gain(0.5, voice), 1.4);
  breath.stop(at + seconds + 0.6);
  // A flutter in the throat, too fast to count and too slow to be a note.
  const flutter = ctx.createOscillator();
  flutter.frequency.setValueAtTime(17, at);
  flutter.frequency.linearRampToValueAtTime(27, at + seconds);
  flutter.connect(kit.gain(0.36, undefined)).connect(rough.gain);
  flutter.start(at);
  flutter.stop(at + seconds + 0.6);
  for (const [from, to, q, g] of [[190, 330, 1.6, 1], [520, 900, 2.6, 0.55], [1300, 1900, 3, 0.2]] as const) {
    const f = kit.filter("bandpass", from, q, kit.gain(g, level));
    f.frequency.setValueAtTime(from, at);
    f.frequency.linearRampToValueAtTime(to, at + 0.8);
    f.frequency.linearRampToValueAtTime(from * 0.8, at + seconds * 0.6);
    f.frequency.linearRampToValueAtTime(to * 1.1, at + seconds);
    rough.connect(f);
  }

  // Sand coming down, first in sheets and then in trickles.
  kit.burst({ at: at + 0.15, gain: 0.3, attack: 0.5, decay: seconds + 1.5, filter: "bandpass", freq: 1800, to: 4200, q: 0.35, out });
  kit.burst({ at: at + 0.1, gain: 0.5, attack: 0.4, decay: seconds, filter: "lowpass", freq: 380, to: 160, out, color: "brown" });
}

/** Something that big going back under. */
export function dive(kit: Kit, at: number, out: AudioNode, tail: AudioNode) {
  const body = kit.drive(3.4, out);
  body.connect(kit.gain(0.4, tail));
  kit.tone({ at, from: 85, to: 30, slide: 0.4, gain: 0.7, decay: 1.3, out: body });
  kit.burst({ at, gain: 0.8, attack: 0.05, decay: 1.8, filter: "lowpass", freq: 900, to: 120, out: body, color: "brown" });
  kit.burst({ at, gain: 0.22, attack: 0.3, decay: 3, filter: "bandpass", freq: 2400, to: 4600, q: 0.4, out });
}

/** The jaws meeting around you: a wet slam, then a heartbeat, then less of it. */
export function swallow(kit: Kit, at: number, out: AudioNode) {
  const body = kit.drive(3, out);
  kit.tone({ at, from: 95, to: 38, slide: 0.12, gain: 0.95, decay: 0.7, out: body });
  kit.burst({ at, gain: 0.9, decay: 0.35, filter: "lowpass", freq: 500, to: 90, out: body, color: "brown" });
  [0.95, 1.25, 2.15, 2.45, 3.5, 3.82].forEach((t, i) =>
    kit.tone({ at: at + t, from: 62, to: 44, slide: 0.08, gain: [0.6, 0.4, 0.42, 0.28, 0.24, 0.14][i], decay: 0.22, out: body }),
  );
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
