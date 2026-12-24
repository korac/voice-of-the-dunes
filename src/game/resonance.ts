import { config } from "../config";
import { noise } from "../terrain/height";

export type Point = { x: number; z: number };

const { reach, resonance: R } = config;
const SIDE = (reach.side * Math.PI) / 180;

/** Pulls a point back to the sand the player can touch. */
export function withinReach({ x, z }: Point): Point {
  const r = Math.min(Math.max(Math.hypot(x, z), reach.near), reach.far);
  const a = Math.min(Math.max(Math.atan2(x, -z), -SIDE), SIDE);
  return { x: r * Math.sin(a), z: -r * Math.cos(a) };
}

/** A new place for the strong spot, well away from the last one. */
export function pickSpot(last: Point | null, random = Math.random): Point {
  for (;;) {
    const a = (random() * 2 - 1) * SIDE * 0.86;
    const r = reach.near + 0.15 + random() * (reach.far - reach.near - 0.3);
    const spot = { x: r * Math.sin(a), z: -r * Math.cos(a) };
    if (!last || Math.hypot(spot.x - last.x, spot.z - last.z) > R.apart) return spot;
  }
}

/** How hollow the sand is, 0 to 1: gentle noise everywhere, rising to 1 at the spot. */
export function resonanceMap(spot: Point, seed: number) {
  return ({ x, z }: Point) => {
    const d = Math.hypot(x - spot.x, z - spot.z) / R.spot;
    // A narrow peak on a wide foot, so the sound leads you there from afar.
    const peak = 0.55 * Math.exp(-d * d) + 0.45 * Math.exp(-d * d * 0.16);
    const ground = noise(x * 1.7 + seed, z * 1.7 - seed) * R.elsewhere;
    return Math.min(1, peak + ground * (1 - peak));
  };
}
