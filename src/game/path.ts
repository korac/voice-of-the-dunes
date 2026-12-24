import { config } from "../config";
import { height } from "../terrain/height";
import type { Point } from "./resonance";

/** Enough for a smooth curve, few enough to test against every pixel of sand near it. */
export const PATH_POINTS = 36;

export type Path = {
  /** x, z and metres from the start. */
  points: [number, number, number][];
  length: number;
  at: (s: number) => [number, number];
};

const A = config.approach;
const EYE = height(0, 0) + config.camera.eyeHeight;

/** Whether something a few metres tall at x, z shows over the dunes in between. */
function seen(x: number, z: number) {
  const top = height(x, z) + A.ridge.height * 0.8;
  for (let i = 1; i < 26; i++) {
    const t = i / 26;
    if (height(x * t, z * t) > EYE + (top - EYE) * t) return false;
  }
  return true;
}

function curve(to: Point, side: number): Path {
  const rad = Math.PI / 180;
  const a = side * Math.random() * A.side * rad;
  const r = A.from[0] + Math.random() * (A.from[1] - A.from[0]);
  const x0 = r * Math.sin(a);
  const z0 = -r * Math.cos(a);
  // Sets out across the view, then turns in towards the device.
  const turn = (Math.random() < 0.5 ? -1 : 1) * (0.7 + 0.6 * Math.random());
  const sweep = r * (0.3 + 0.25 * Math.random());
  const heading = Math.atan2(to.x - x0, -(to.z - z0)) + turn;
  const x1 = x0 + Math.sin(heading) * sweep;
  const z1 = z0 - Math.cos(heading) * sweep;
  const b = a * 0.4 + turn * 0.16;
  const x2 = to.x + Math.sin(b) * r * 0.42;
  const z2 = to.z - Math.cos(b) * r * 0.42;

  const points: Path["points"] = [];
  let s = 0;
  for (let i = 0; i < PATH_POINTS; i++) {
    const t = i / (PATH_POINTS - 1);
    const u = 1 - t;
    const [p, q, v, w] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const x = p * x0 + q * x1 + v * x2 + w * to.x;
    const z = p * z0 + q * z1 + v * z2 + w * to.z;
    if (i > 0) s += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
    points.push([x, z, s]);
  }
  return {
    points,
    length: s,
    at(d) {
      let i = 1;
      while (i < PATH_POINTS - 1 && points[i][2] < d) i++;
      const [ax, az, as] = points[i - 1];
      const [bx, bz, bs] = points[i];
      const t = Math.min(Math.max((d - as) / (bs - as), 0), 1);
      return [ax + (bx - ax) * t, az + (bz - az) * t];
    },
  };
}

/** A random way in, chosen so the dunes hide as little of it as possible. */
export function findPath(to: Point): Path {
  // Left or right first, or it would always choose the open valley.
  const side = Math.random() < 0.5 ? -1 : 1;
  let best = curve(to, side);
  let bestSeen = -1;
  for (let i = 0; i < 40; i++) {
    const path = curve(to, side);
    const shown = path.points.filter(([x, z, s]) => {
      const inView = Math.abs(Math.atan2(x, -z)) < 0.62;
      return s < path.length - A.dive && inView && seen(x, z);
    }).length;
    // Mostly visible is enough; past that, luck decides, so it varies.
    const score = Math.min(shown, PATH_POINTS * 0.7) + Math.random() * 5;
    if (score > bestSeen) [best, bestSeen] = [path, score];
  }
  return best;
}
