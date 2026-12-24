import { config } from "../config";
import { findPath, type Path } from "./path";
import { planStrike, type Strike } from "./strike";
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
const A = config.approach;
const S = config.strike;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export type Ending = "swallowed" | "missed" | "below";

export type Creature = {
  length: number;
  ending: Ending;
  path: Path;
  strike: Strike;
  /** How far along the path its head is, in metres. */
  s: number;
  /** 0 at the surface, 1 gone deep. */
  deep: number;
  x: number;
  z: number;
  /** To the device, in metres. */
  distance: number;
};

/** Size decides the ending; there is no other dice roll, only how a large one strikes. */
export function pickCreature(resonance: number, random = Math.random): { length: number; ending: Ending } {
  const { length, skew, large, below } = config.creature;
  const size = Math.round(mix(length[0], length[1], Math.pow(random(), mix(skew[0], skew[1], resonance))));
  return { length: size, ending: size < large ? "missed" : random() < below ? "below" : "swallowed" };
}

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
    creature: null as Creature | null,
    /** Not the first round of this visit. */
    again: false,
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
  Object.assign(round, fresh(round.spot), { again: round.phase === "result" });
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
  const path = findPath(at);
  const [x, z] = path.points[0];
  const kind = pickCreature(resonance);
  round.creature = { ...kind, path, strike: planStrike(kind, at), s: 0, deep: 0, x, z, distance: path.length };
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

/** The ridge gathers speed on its way in, then dives and is gone. */
function approach() {
  const c = round.creature!;
  const t = clamp01(round.time / A.seconds);
  c.s = (c.path.length - A.dive) * (0.45 * t + 0.55 * t * t);
  c.deep = clamp01((round.time - A.seconds + 1.3) / 1.3);
  [c.x, c.z] = c.path.at(c.s);
  c.distance = Math.hypot(c.x - round.device!.x, c.z - round.device!.z);
}

/** Nothing moves and nothing sounds: the last seconds before it erupts. */
export const isSilent = () => round.phase === "approach" && round.time > A.seconds;

const ramp = (from: number, to: number, t: number) => {
  const k = clamp01((t - from) / (to - from));
  return k * k * (3 - 2 * k);
};
/** How hard the strike shakes the world: the breach, a held breath, then the end. */
function violence(ending: Ending, t: number) {
  if (ending === "below") return 0.75 * ramp(0, 1.4, t) * (1 - ramp(S.below, S.below + 0.3, t));
  const breach = ramp(0, S.breach, t) * (1 - 0.6 * ramp(S.breach + 0.3, S.breach + 1.5, t));
  if (ending === "missed") return breach * (1 - ramp(S.missed - 1, S.missed + 0.6, t));
  return Math.max(breach, ramp(S.breach + 2.2, S.swallowed, t) * 0.9) * (1 - ramp(S.swallowed, S.swallowed + 0.3, t));
}

/** 1 when the player sees nothing: jaws shut, or the cut between two rounds. */
export function darkness() {
  const c = round.creature;
  if (round.phase === "probe" && round.again) return 1 - ramp(0.15, 1.5, round.time);
  if (!c || c.ending === "missed" || (round.phase !== "strike" && round.phase !== "result")) return 0;
  return round.phase === "result" ? 1 : ramp(S[c.ending] - 0.24, S[c.ending] - 0.08, round.time);
}

/** 0 far or gone, 1 right here. Sound, shake and dancing sand all follow it. */
export function nearness() {
  const c = round.creature;
  if (c && round.phase === "strike") return violence(c.ending, round.time);
  if (!c || round.phase !== "approach") return 0;
  return clamp01(1 - c.distance / 640) * (1 - c.deep) * clamp01(round.time / 2.5);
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
      if (round.time >= round.waitSeconds) enter("approach");
      break;
    case "approach":
      if (isSilent()) round.pounding = 0;
      else pound(dt);
      approach();
      if (round.time >= A.seconds + A.silence) enter("strike");
      break;
    case "strike": {
      const { ending } = round.creature!;
      if (round.time >= S[ending] + S.after[ending]) enter("result");
      break;
    }
  }
}

/** For development only: slow time down, or jump straight to a chosen strike. */
export const debug = { speed: 1, view: null as null | { from: number[]; to: number[] } };
export function stage(length: number, ending: Ending, time = 0, at: Point = { x: 0.5, z: -1.35 }) {
  round.phase = "probe";
  plant(at);
  Object.assign(round.creature!, { length, ending, strike: planStrike({ length, ending }, at) });
  round.wound = 1;
  enter("strike");
  round.time = time;
}
