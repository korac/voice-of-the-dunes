import { config } from "../config";
import { pickSpot, resonanceMap, type Point } from "./resonance";

/**
 * One round, as one explicit state machine. It knows nothing about pictures or
 * sound: they read `round` every frame and listen for its events.
 */

export type Phase = "title" | "probe" | "wind" | "wait" | "approach" | "strike" | "result";

export type RoundEvent =
  | { type: "phase"; phase: Phase }
  | { type: "strike"; at: Point; resonance: number }
  | { type: "plant"; at: Point; resonance: number }
  | { type: "beat"; strength: number };

const C = config.round;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const listeners = new Set<(e: RoundEvent) => void>();
export const onRound = (listener: (e: RoundEvent) => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const tell = (e: RoundEvent) => listeners.forEach((l) => l(e));

const fresh = (last: Point | null) => {
  const spot = pickSpot(last);
  return {
    spot,
    resonance: resonanceMap(spot, Math.random() * 500),
    device: null as (Point & { resonance: number }) | null,
    /** 0 to 1. */
    wound: 0,
    winding: false,
    waitSeconds: 0,
    /** The fist on its way down, and how long until it lands. */
    fist: null as (Point & { in: number }) | null,
    sinceStrike: 10,
    /** Seconds since the device started pounding. */
    pounding: 0,
  };
};

export const round = { phase: "title" as Phase, /** Seconds in this phase. */ time: 0, ...fresh(null) };

function enter(phase: Phase) {
  round.phase = phase;
  round.time = 0;
  tell({ type: "phase", phase });
}

/** Leave the title, or start over after a result. */
export function begin() {
  if (round.phase !== "title" && round.phase !== "result") return;
  Object.assign(round, fresh(round.spot));
  enter("probe");
}

export function strike(at: Point) {
  if (round.phase !== "probe" || round.fist || round.sinceStrike < C.strikePause) return;
  round.fist = { ...at, in: C.strikeDelay };
}

export function plant(at: Point) {
  if (round.phase !== "probe") return;
  const resonance = round.resonance(at);
  round.fist = null;
  round.device = { ...at, resonance };
  const [least, most] = [0, 1].map((i) => mix(C.waitPoor[i], C.waitGood[i], resonance));
  round.waitSeconds = mix(least, most, Math.random());
  enter("wind");
  tell({ type: "plant", at, resonance });
}

function pound(dt: number) {
  const { bar, hits } = config.device;
  const before = round.pounding;
  round.pounding += dt;
  for (const [at, strength] of hits) {
    if (Math.floor((before - at) / bar) < Math.floor((round.pounding - at) / bar)) tell({ type: "beat", strength });
  }
}

export function step(dt: number) {
  round.time += dt;
  round.sinceStrike += dt;
  if (round.fist && (round.fist.in -= dt) <= 0) {
    const { x, z } = round.fist;
    round.fist = null;
    round.sinceStrike = 0;
    tell({ type: "strike", at: { x, z }, resonance: round.resonance({ x, z }) });
  }
  switch (round.phase) {
    case "wind":
      if (round.winding) round.wound = Math.min(1, round.wound + dt / C.windSeconds);
      if (round.wound === 1) enter("wait");
      break;
    case "wait":
      pound(dt);
      break;
  }
}
