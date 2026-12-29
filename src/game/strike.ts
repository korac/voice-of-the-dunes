import * as THREE from "three";
import { config } from "../config";
import { height } from "../terrain/height";
import type { Path } from "./path";
import type { Creature } from "./round";

/**
 * How the creature comes out of the sand. It never leaves the ground: it follows
 * its path, and only how high it rides changes, from buried to half out.
 */
export type Strike = {
  radius: number;
  /** Metres along the path (or upwards, from below) of the head, at a moment. Before the strike, moments are negative. */
  head: (time: number) => number;
  /** 0 to 1: how far it has broken through. What is left of the ridge falls away as it does. */
  out: (time: number) => number;
  /** 0 to 1: how wide the mouth is. */
  open: (time: number) => number;
  /** The centre of the body, s metres along, at a moment. */
  at: (s: number, time: number, out: THREE.Vector3) => THREE.Vector3;
  /** Seconds at which the head is closest to the player. */
  close: number;
  /** From below: how far the player has fallen, and how far the sand under them is ahead. */
  fallen: (time: number) => number;
  loose: (time: number) => number;
  /** Seconds at which the arms go up, and down again. */
  brace: [number, number];
};

const S = config.strike;
const A = config.approach;
const { lerp, clamp, smoothstep: ramp } = THREE.MathUtils;

export const radiusOf = (length: number) =>
  length >= config.creature.giant.length[0] ? length * config.creature.giant.girth : 300 * config.creature.girth * (length / 300) ** config.creature.stout;

/** How long it is on its way before the strike. */
export const approachSeconds = (ending: Creature["ending"]) => (ending === "below" ? A.giant.seconds : A.seconds);

/** Metres along the path during the approach, `t` seconds before its end. `last` is the speed at the end over the average. */
export function approachAt(path: Path, last: number, t: number, seconds: number = A.seconds) {
  const k = clamp(1 + t / seconds, 0, 1);
  return path.rise * (0.9 * k + (1.2 - last) * k * k + (last - 1.1) * k * k * k);
}

export function planStrike(c: Pick<Creature, "length" | "ending">, path: Path): Strike {
  const R = radiusOf(c.length);
  if (c.ending === "below") {
    // It lies still under the player, upright, its mouth open and full of sand. The sand runs
    // down into it and takes the player along. Its lip stays below the lowest sand around.
    const ground = height(0, 0);
    let rim = ground;
    for (let i = 0; i < 48; i++) for (const r of [0.7, 0.9, 1.1]) rim = Math.min(rim, height(Math.sin(i / 48 * 2 * Math.PI) * r * R, Math.cos(i / 48 * 2 * Math.PI) * r * R));
    rim -= 0.12 * R;
    const depth = ground - rim + 1.45 * R;
    return {
      radius: R,
      head: () => rim,
      fallen: (t) => depth * clamp((t - S.fall) / (S.below - S.fall), 0, 1.2) ** 1.7,
      loose: (t) => 0.3 * R * ramp(t, S.fall, S.fall + 3.4),
      out: () => 0,
      open: (t) => 1 - ramp(t, S.below - 1.8, S.below - 0.1),
      at: (s, _, out) => out.set(0, s, 0),
      close: S.below,
      brace: [2.6, 99],
    };
  }

  const missed = c.ending === "missed";
  const [small, big] = config.creature.length;
  const gape = lerp(...config.creature.gape, (c.length - small) / (big - small));
  const seconds = S[c.ending];
  const go = missed ? path.length - path.rise : path.close - path.rise + R * 0.45;
  // It comes on without a break, faster and faster.
  const last = ((go * S.cruise) / seconds) * (A.seconds / path.rise);
  const head = (t: number) => {
    if (t < 0) return approachAt(path, last, t);
    const k = clamp(t / seconds, 0, 1.4);
    return path.rise + go * (S.cruise * k + (1 - S.cruise) * k * k * k);
  };
  let close = 0;
  while (close < seconds && head(close) < path.close) close += 0.02;

  // The ground under it, smoothed over its own width: something this heavy does not bob.
  // The player's dune is steep on one side. There it rides higher, so that half of the
  // mouth clears the crest all the way in instead of dropping out of sight below it.
  const summit = height(0, 0);
  const eye = summit + config.camera.eyeHeight;
  const footing = (x: number, z: number) => {
    const [y, r] = [height(x, z), Math.hypot(x, z)];
    if (r > 170) return y;
    let slope = -9;
    for (let d = 1.5; d < Math.min(r, 60); d *= 1.25) slope = Math.max(slope, (height((x / r) * d, (z / r) * d) - eye) / d);
    const clear = Math.max(y, eye + slope * r - 0.3 * R, r < 12 ? summit - 0.3 * r : -99);
    return lerp(clear, y, ramp(r, 90, 170));
  };
  const from = -20;
  const count = Math.ceil(path.length + 4 * R - from);
  const raw = Array.from({ length: count }, (_, i) => {
    const [x, z] = path.at(from + i);
    return [x, z, footing(x, z)] as const;
  });
  const smooth = (axis: 0 | 1 | 2, reach: number) =>
    raw.map((_, i) => {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - reach); j <= Math.min(count - 1, i + reach); j++, n++) sum += raw[j][axis];
      return sum / n;
    });
  const [X, Z, Y] = [smooth(0, 3), smooth(1, 3), smooth(2, Math.round(R * 1.1))];

  const up = (t: number) => {
    const out = lerp(-1.35, missed ? 0.12 : 0.26, ramp(t, -A.emerge, S.shown));
    return missed ? lerp(out, -1.7, ramp(t, close + 0.5, seconds + 0.4)) : out;
  };
  return {
    radius: R,
    head,
    out: (t) => ramp(t, -A.emerge, -A.emerge * 0.45),
    fallen: () => 0,
    loose: () => 0,
    // It opens as wide as it can for the device, and shuts once it has it.
    open: (t) => (missed ? lerp(gape, 1, ramp(t, close - 1.6, close - 0.2)) / gape : 1) * lerp(0.12, gape, ramp(t, -A.emerge * 0.6, S.shown + 0.6)) * (missed ? 1 - 0.75 * ramp(t, close + 0.15, close + 1) : 1 - 0.35 * ramp(t, seconds - 0.45, seconds)),
    at(s, t, out) {
      const k = clamp(s - from, 0, count - 1.001);
      const i = Math.floor(k);
      const f = k - i;
      // Behind the head the back slopes down into the sand again.
      const behind = head(t) - s;
      const ride = lerp(up(t), -1.75, ramp(behind, 1.6 * R, 10 * R));
      return out.set(lerp(X[i], X[i + 1], f), lerp(Y[i], Y[i + 1], f) + ride * R, lerp(Z[i], Z[i + 1], f));
    },
    close,
    brace: missed ? [close - 1.6, close + 1.6] : [seconds - 2.3, 99],
  };
}
