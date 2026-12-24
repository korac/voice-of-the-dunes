import * as THREE from "three";
import { config } from "../config";
import { height } from "../terrain/height";
import type { Creature } from "./round";
import type { Point } from "./resonance";

/** How the creature moves through the air: one curve, and how far along it the head is at each moment. */
export type Strike = {
  radius: number;
  /** Where the sand breaks open, and where it goes back under, if it does. */
  out: Point;
  back: Point | null;
  /** Metres along the curve at which the head meets the surface. */
  surface: number;
  /** Seconds at which it goes back under. */
  dive: number;
  at: (s: number, out: THREE.Vector3) => THREE.Vector3;
  head: (time: number) => number;
};

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** A smooth curve through the points, straight before the first and after the last. */
function through(points: THREE.Vector3[]) {
  const c = new THREE.CatmullRomCurve3(points, false, "centripetal");
  c.arcLengthDivisions = 400;
  const length = c.getLength();
  const start = c.getTangentAt(0);
  const end = c.getTangentAt(1);
  return {
    length,
    at(s: number, out: THREE.Vector3) {
      if (s < 0) return out.copy(points[0]).addScaledVector(start, s);
      if (s > length) return out.copy(points[points.length - 1]).addScaledVector(end, s - length);
      return c.getPointAt(s / length, out);
    },
    /** Distance along the curve to the first point at height y. */
    rise(y: number) {
      const p = v(0, 0, 0);
      for (let s = 0; s < length; s += 0.5) if (c.getPointAt(s / length, p).y > y) return s;
      return length;
    },
  };
}

/** Eases between [time, value] stops. */
function track(stops: [number, number, ((t: number) => number)?][]) {
  return (time: number) => {
    let i = 1;
    while (i < stops.length - 1 && stops[i][0] < time) i++;
    const [t0, a] = stops[i - 1];
    const [t1, b, ease = (t: number) => t] = stops[i];
    return a + (b - a) * ease(clamp01((time - t0) / (t1 - t0)));
  };
}
const slowEnd = (t: number) => 1 - Math.pow(1 - t, 2.2);
const slowStart = (t: number) => Math.pow(t, 2.1);

export function planStrike(c: Pick<Creature, "length" | "ending">, device: Point): Strike {
  const radius = c.length * config.creature.girth;
  const R = radius;
  const eye = height(0, 0) + config.camera.eyeHeight;
  const S = config.strike;
  const l = Math.hypot(device.x, device.z);
  // Ahead, through the device; and to one side, the one with more room in view.
  const ahead = v(device.x / l, 0, device.z / l);
  const side = v(-ahead.z, 0, ahead.x).multiplyScalar(ahead.x > 0 ? -1 : 1);
  const spot = (forward: number, aside: number) => v(0, 0, 0).addScaledVector(ahead, forward).addScaledVector(side, aside);
  const on = (p: THREE.Vector3, up: number) => p.setY(height(p.x, p.z) + up);

  if (c.ending === "missed") {
    // Up just behind the device, over, and down again off to the side.
    const near = l + R + 4;
    const base = spot(near, 0);
    const down = spot(near + R * 2.6, R * 7.4);
    const ground = on(base.clone(), 0).y;
    const path = through([
      v(base.x, ground - R * 5, base.z), v(base.x, ground, base.z),
      spot(near + R * 0.1, R * 0.5).setY(ground + R * 2.7), spot(near + R * 0.8, R * 3.1).setY(ground + R * 4.9),
      spot(near + R * 1.8, R * 6.0).setY(ground + R * 3.2), on(down.clone(), -R * 0.6), on(spot(near + R * 2.9, R * 7.7), -R * 5),
    ]);
    const surface = path.rise(ground);
    const head = track([[0, surface - R * 5], [S.breach, surface - R * 0.2, slowStart], [S.breach + 1.5, surface + R * 8.5, slowEnd], [S.missed, path.length + c.length * 1.02, (t) => Math.pow(t, 1.45)]]);
    const p = v(0, 0, 0);
    let dive = S.breach + 0.5;
    while (dive < S.missed && path.at(head(dive), p).y > height(p.x, p.z)) dive += 0.02;
    return { radius, out: { x: base.x, z: base.z }, back: { x: down.x, z: down.z }, surface, dive, at: path.at, head };
  }
  if (c.ending === "below") {
    // Straight up, mouth first, around the player.
    const ground = height(0, 0);
    const path = through([v(0, ground - R * 8, 0), v(0, ground - R * 4, 0), v(0, ground, 0), v(0, ground + R * 4, 0)]);
    const surface = path.rise(ground);
    return {
      radius, out: { x: 0, z: 0 }, back: null, surface, dive: 99, at: path.at,
      head: track([[0, surface - R * 3], [1.0, surface - R * 0.9], [S.below - 0.7, surface + R * 1.45, slowEnd]]),
    };
  }
  // Rears up out of the dune ahead, hangs there, and comes down on the player.
  const far = R * 2.7 + 5;
  const base = spot(far, 0);
  const ground = on(base.clone(), 0).y;
  const path = through([
    v(base.x, ground - R * 5, base.z), v(base.x, ground, base.z), spot(far + R * 0.25, 0).setY(ground + R * 2.4),
    spot(far - R * 0.35, 0).setY(ground + R * 4.1), spot(far - R * 1.5, 0).setY(ground + R * 4.2),
    spot(R * 0.34, 0).setY(eye + R * 1.9), v(0, eye, 0), spot(-R * 0.35, 0).setY(eye - R * 1.6),
  ]);
  const surface = path.rise(ground);
  const p = v(0, 0, 0);
  // The lip stops where the shut jaws just about touch the player's face.
  let meet = path.length;
  while (path.at(meet, p).distanceTo(v(0, eye, 0)) < R * 1.05 && meet > 0) meet -= 0.25;
  const hang = surface + (meet - surface) * 0.6;
  return {
    radius, out: { x: base.x, z: base.z }, back: null, surface, dive: 99, at: path.at,
    head: track([[0, surface - R * 5], [S.breach, surface - R * 0.2, slowStart], [S.breach + 1.45, hang, slowEnd], [S.breach + 2.1, hang + R * 0.25], [S.swallowed, meet, slowStart]]),
  };
}
