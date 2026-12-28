import * as THREE from "three";
import { config } from "../config";
import { height } from "../terrain/height";
import type { Ending } from "./round";

const FAR_POINTS = 24;
const NEAR_POINTS = 22;
/** Enough for a smooth curve, few enough to test against every pixel of sand near it. */
export const PATH_POINTS = FAR_POINTS + NEAR_POINTS;

/** The creature's whole way over the ground, from first sight to the end of the strike. */
export type Path = {
  /** x, z and metres from the start. */
  points: [number, number, number][];
  length: number;
  /** Where the last stretch begins, before the player's dune. */
  rise: number;
  /** Where it is closest to the player. */
  close: number;
  at: (s: number) => [number, number];
};

const A = config.approach;
const EYE = height(0, 0) + config.camera.eyeHeight;
const rad = Math.PI / 180;
const between = (a: number, b: number) => a + (b - a) * Math.random();

/** Whether something a few metres tall at x, z shows over the dunes in between. */
function seen(x: number, z: number) {
  const top = height(x, z) + A.ridge.height * 0.8;
  for (let i = 1; i < 26; i++) {
    const t = i / 26;
    if (height(x * t, z * t) > EYE + (top - EYE) * t) return false;
  }
  return true;
}

/** The character of one way in: where it appears, where it comes from in the end, and how it winds in between. */
type Way = { start: number; last: number; bend: number; turns: number };

/** Where the last one came from. */
let before: Way | null = null;

function pickWay(): Way {
  for (;;) {
    const way = {
      start: between(-A.side, A.side),
      last: between(-A.last, A.last),
      // A wide sweep to one side, or a snake.
      bend: between(12, 34) * (Math.random() < 0.5 ? -1 : 1),
      turns: Math.random() < 0.5 ? 0.5 : between(1, 1.5),
    };
    if (Math.abs(way.start - way.last) > A.around) continue;
    if (!before || (Math.abs(way.start - before.start) > A.apart && Math.abs(way.last - before.last) > A.apart * 0.75)) return way;
  }
}

function curve(ending: Ending, radius: number, way: Way): Path {
  const flat = (angle: number, r: number) => new THREE.Vector3(r * Math.sin(angle), 0, -r * Math.cos(angle));
  const last = way.last * rad;
  const rise = ending === "below" ? 45 + radius : A.rise + radius * 1.4;
  const stop = flat(last, rise);

  // It winds in around the player, and is headed straight at them when the last stretch begins.
  const [nearest, furthest] = ending === "below" ? A.giant.from : A.from;
  const r = between(nearest, furthest);
  const bend = way.bend * between(0.7, 1.2);
  const far = new THREE.CatmullRomCurve3(
    Array.from({ length: 10 }, (_, i) => {
      const u = i / 9;
      const left = 1 - u;
      const angle = way.last + (way.start - way.last) * left ** 2 + bend * Math.sin(way.turns * 2 * Math.PI * left) * left ** 0.8 * Math.min(1, left * 3);
      return flat(THREE.MathUtils.clamp(angle, -A.side, A.side) * rad, THREE.MathUtils.lerp(r, rise, u));
    }),
    false, "centripetal",
  );

  let near: THREE.Curve<THREE.Vector3>;
  if (ending === "missed") {
    // Straight at the player, then it swerves and passes right in front.
    const pass = radius + 3.2;
    const turn = Math.abs(way.last) > 10 ? -Math.sign(last) : Math.random() < 0.5 ? -1 : 1;
    near = new THREE.CatmullRomCurve3(
      [stop, flat(last, pass + 15), flat(last - turn * 0.02, pass + 6), flat(last + turn * 0.62, pass), flat(last + turn * 1.3, pass + 6), flat(last + turn * 1.62, pass + 26), flat(last + turn * 1.72, pass + 50)],
      false, "centripetal",
    );
  } else near = new THREE.LineCurve3(stop, flat(last, -radius * 3));

  const points: Path["points"] = [];
  let s = 0;
  const add = (p: THREE.Vector3) => {
    const b = points[points.length - 1];
    if (b) s += Math.hypot(p.x - b[0], p.z - b[1]);
    points.push([p.x, p.z, s]);
  };
  for (let i = 0; i < FAR_POINTS; i++) add(far.getPointAt(i / (FAR_POINTS - 1)));
  const rises = s;
  for (let i = 1; i <= NEAR_POINTS; i++) add(near.getPointAt(i / NEAR_POINTS));

  const at: Path["at"] = (d) => {
    let i = 1;
    while (i < PATH_POINTS - 1 && points[i][2] < d) i++;
    const [ax, az, as] = points[i - 1];
    const [bx, bz, bs] = points[i];
    // Before the start and after the end it carries on straight.
    const t = (d - as) / (bs - as);
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  };
  let close = rises;
  for (let d = rises, best = 1e9; d < s; d += 0.5) {
    const l = Math.hypot(...at(d));
    if (l < best) [best, close] = [l, d];
  }
  return { points, length: s, rise: rises, close, at };
}

/** A new way in each time. How far out it starts and how wide it swings are tuned so the dunes hide little of it. */
export function findPath(ending: Ending, radius: number): Path {
  let best!: Path;
  let way!: Way;
  let bestSeen = -1;
  // Now and then a way lies behind a big dune from end to end; then take another.
  for (let tries = 0; tries < 8 && bestSeen < FAR_POINTS * 0.45; tries++) {
    const next = pickWay();
    for (let i = 0; i < 12; i++) {
      const path = curve(ending, radius, next);
      const shown = path.points.slice(0, FAR_POINTS).filter(([x, z]) => seen(x, z)).length;
      if (shown > bestSeen) [best, way, bestSeen] = [path, next, shown];
    }
  }
  before = way;
  return best;
}
