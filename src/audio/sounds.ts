import type { Kit } from "./kit";

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The side of a fist on sand: a short dry knock at 0. At 1 the hollow ground under it answers with a long, deep rumble. */
export function fist(kit: Kit, at: number, r: number, out: AudioNode, ground: AudioNode) {
  const knock = kit.gain(2.4, out);
  // The knock is over before it can sound like a note.
  kit.burst({ at, gain: mix(0.6, 0.5, r), attack: 0.001, decay: 0.05, filter: "bandpass", freq: 900, to: 350, q: 0.5, out: knock });
  kit.burst({ at, gain: 1.6, attack: 0.001, decay: 0.09, filter: "lowpass", freq: 320, to: 120, out: knock, color: "brown" });
  kit.tone({ at, from: 150, to: 105, slide: 0.05, gain: 0.5, decay: 0.09, out: knock });
  kit.tone({ at: at + 0.004, from: 62, to: 48, slide: 0.08, gain: 0.4, attack: 0.008, decay: 0.13, out: knock });
  // The sand gives, and settles.
  kit.burst({ at: at + 0.045, gain: 0.16, attack: 0.01, decay: 0.09, filter: "bandpass", freq: 260, q: 0.6, out: knock });
  if (r < 0.04) return;
  // The rumble has no pitch, which is what keeps it from being a drum. The deeper, the later it swells and the longer it lasts.
  const loud = Math.pow(r, 1.25);
  const long = mix(0.25, 1, r);
  // Darker and darker as it dies away.
  const dark = kit.filter("lowpass", 200, 0.4, kit.gain(1.8, ground));
  dark.frequency.setValueAtTime(200, at);
  dark.frequency.exponentialRampToValueAtTime(70, at + 1.5);
  for (const side of [-0.7, 0.7]) {
    const pan = kit.ctx.createStereoPanner();
    pan.pan.value = side;
    pan.connect(dark);
    for (const [freq, q, gain, attack, decay] of [[34, 1.1, 3, 0.11, 2.9], [56, 1.2, 2.4, 0.07, 2.6], [95, 1.2, 1, 0.02, 2.2], [185, 1.2, 0.45, 0.012, 1.6]])
      kit.burst({ at, gain: gain * loud, attack, decay: decay * long, filter: "bandpass", freq: freq * mix(1.5, 1, r), q, out: pan, color: "brown" });
  }
}

/** The hammer is hauled back up, rattling, then drops through its guides with a rush, `lead` seconds from `at`. */
export function haul(kit: Kit, at: number, lead: number, out: AudioNode) {
  const drop = at + lead;
  // Weight on the move: a low purr, pawls slipping over teeth, a dry squeal of iron.
  kit.burst({ at, gain: 1.9, attack: 0.1, decay: 0.75, filter: "bandpass", freq: 52, q: 1.6, out, color: "brown" });
  kit.tone({ at, from: 43, to: 54, slide: 0.3, gain: 0.2, attack: 0.08, decay: 0.6, out });
  for (let i = 0; i < 9; i++)
    kit.burst({ at: at + 0.24 + 0.047 * i, gain: 0.477 - 0.025 * Math.abs(i - 4), decay: 0.026, filter: "bandpass", freq: 430 + 60 * (i % 3), q: 1.4, out });
  kit.burst({ at: at + 0.24, gain: 0.1, attack: 0.05, decay: 0.4, filter: "highpass", freq: 7000, out });
  kit.tone({ at: at + 0.3, from: 2450, to: 1900, slide: 0.24, gain: 0.015, attack: 0.05, decay: 0.3, type: "triangle", out });
  // Let go: air and iron rushing down, all noise and no note, and the ground bracing under it.
  const from = drop - 0.2;
  const rush = kit.gain(0, out);
  rush.gain.setValueAtTime(0.05, from);
  rush.gain.exponentialRampToValueAtTime(1, drop);
  rush.gain.linearRampToValueAtTime(0, drop + 0.012);
  const held = { at: from, attack: 0.02, decay: 4, out: rush, stop: drop + 0.02 };
  for (const [freq, q, gain] of [[200, 0.9, 1.3], [430, 1.5, 0.45], [840, 2.5, 0.42], [1900, 0.8, 0.22], [6200, 2, 0.13]])
    kit.burst({ ...held, filter: "bandpass", freq, q, gain });
  kit.burst({ ...held, filter: "lowpass", freq: 95, gain: 3, color: "brown" });
}

/** The hammer lands: a crack, and under it the whole weight of the thing going into the sand. */
export function drum(kit: Kit, at: number, r: number, out: AudioNode, tail: AudioNode) {
  const level = kit.gain(1.3, out);
  // Open desert: only the low end comes back.
  level.connect(kit.filter("lowpass", 110, 0.5, kit.gain(0.03 + 0.07 * r, tail)));
  const body = kit.drive(1.9, level);
  // The boom swells for a moment after the contact, then is cut short by the sand.
  const boom = kit.gain(0, body);
  const g = boom.gain;
  g.setValueAtTime(0, at);
  g.linearRampToValueAtTime(0.7, at + 0.005);
  g.linearRampToValueAtTime(1, at + 0.04);
  g.setValueAtTime(1, at + 0.055);
  g.exponentialRampToValueAtTime(0.13, at + 0.12);
  g.exponentialRampToValueAtTime(0.0005, at + 0.32);
  const held = { at, attack: 0.001, decay: 6, out: boom, stop: at + 0.34 };
  kit.tone({ ...held, from: 96, to: 54, slide: 0.05, gain: 0.72 });
  kit.tone({ ...held, from: 40, to: 27, slide: 0.05, gain: 0.55 });
  kit.tone({ ...held, from: 150, to: 81, slide: 0.05, gain: 0.34 });
  kit.tone({ at, from: 250, to: 140, slide: 0.05, gain: 0.34, decay: 0.12, out: body });
  // Contact: everything at once, from the top down.
  kit.burst({ at, gain: 0.44, attack: 0.001, decay: 0.12, filter: "lowpass", freq: 2100, to: 130, out: body });
  kit.burst({ at, gain: 0.85, attack: 0.001, decay: 0.13, filter: "lowpass", freq: 900, to: 90, out: body, color: "brown" });
  [417, 452, 525, 770, 950].forEach((f, i) => kit.tone({ at, from: f, gain: [0.13, 0.13, 0.1, 0.08, 0.06][i], decay: 0.13, type: "triangle", out: level }));
  // The shaft settles. Felt more than heard: far below the hit, or it would count as a second beat.
  kit.tone({ at: at + 0.29, from: 50, to: 44, slide: 0.1, gain: 0.3, attack: 0.025, decay: 0.22, out: level });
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

/** One tick of the spring being wound: tiny, dry and very high. */
export function tick(kit: Kit, at: number, t: number, out: AudioNode) {
  const loud = mix(0.75, 1.1, t) * mix(0.8, 1.2, Math.random());
  const bright = mix(6200, 7600, t) * mix(0.94, 1.06, Math.random());
  kit.burst({ at, gain: 0.95 * loud, attack: 0.0004, decay: 0.012, filter: "bandpass", freq: bright, q: 1.6, out });
  kit.burst({ at, gain: 0.3 * loud, attack: 0.0004, decay: 0.006, filter: "highpass", freq: 9000, out });
  kit.burst({ at, gain: 0.12 * loud, attack: 0.0004, decay: 0.012, filter: "bandpass", freq: 2700, q: 1.5, out });
}

/** The spring is tight: the latch falls in. */
export function latch(kit: Kit, at: number, out: AudioNode) {
  kit.burst({ at, gain: 1.1, attack: 0.0004, decay: 0.022, filter: "bandpass", freq: 3300, q: 0.5, out });
  kit.burst({ at, gain: 0.5, attack: 0.0004, decay: 0.012, filter: "highpass", freq: 6500, out });
  kit.burst({ at, gain: 0.7, decay: 0.035, filter: "bandpass", freq: 1250, q: 1.5, out });
  kit.tone({ at, from: 165, to: 120, gain: 0.16, decay: 0.07, type: "triangle", out });
}

/** The shaft pushed down into the sand. */
export function sink(kit: Kit, at: number, out: AudioNode, tail: AudioNode) {
  kit.burst({ at, gain: 0.3, attack: 0.18, decay: 0.5, filter: "bandpass", freq: 900, to: 2600, q: 0.6, out });
  kit.burst({ at: at + 0.32, gain: 0.7, decay: 0.2, filter: "lowpass", freq: 300, out, color: "brown" });
  kit.tone({ at: at + 0.32, from: 110, to: 55, slide: 0.08, gain: 0.5, decay: 0.3, out });
  kit.tone({ at: at + 0.32, from: 74, gain: 0.12, decay: 1.1, out: tail });
}
