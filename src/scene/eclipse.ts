import * as THREE from "three";
import { config } from "../config";
import { round } from "../game/round";
import { approachSeconds } from "../game/strike";
import { env } from "./env";

/**
 * By day, two moons cross the sun in every round: a big one and a small one. They
 * touch it when the device starts, and take until the strike to reach their deepest
 * point. With them the light turns dark red. The next round begins with a clear sun:
 * they are gone while the screen is black between the two.
 */

const E = config.eclipse;
const { smoothstep: ramp } = THREE.MathUtils;

/** 0 first touch, 1 deepest, and a little on from there. */
let way = 0;

export function updateEclipse(dt: number) {
  const { phase } = round;
  const approach = round.creature ? approachSeconds(round.creature.ending) : 0;
  const left = (phase === "wait" ? round.waitSeconds + approach : approach) - round.time;
  if (phase === "wait" || phase === "approach") way = Math.min(way + ((1 - way) * dt) / Math.max(left, dt), 1);
  else if (phase === "strike" || phase === "result") way = Math.min(Math.max(way, 1) + E.creep * dt, E.linger);
  else way = 0;

  E.moons.forEach(({ radius, from, deepest, to }, i) => {
    const k = Math.min(way, 1);
    const out = Math.max(way - 1, 0);
    const at = (n: 0 | 1) => from[n] + (deepest[n] - from[n]) * k + (to[n] - deepest[n]) * out;
    env.moons.value[i].set(at(0), at(1), radius);
  });
  env.eclipse.value = ramp(way, E.dims, 1);
}
