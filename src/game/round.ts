import { config } from "../config";
import { findPath, type Path } from "./path";
import { approachAt, approachSeconds, planStrike, radiusOf, type Strike } from "./strike";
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
  | { type: "haul" }
  | { type: "beat" };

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
  /** To the player, in metres. */
  distance: number;
};

/** Size decides the ending. */
export function pickCreature(resonance: number, random = Math.random): { length: number; ending: Ending } {
  const { length, skew, large, giant } = config.creature;
  if (random() < mix(giant.odds[0], giant.odds[1], resonance) || (import.meta.env.DEV && location.search.includes("giant")))
    return { length: Math.round(mix(giant.length[0], giant.length[1], Math.pow(random(), giant.skew))), ending: "below" };
  const size = Math.round(mix(length[0], length[1], Math.pow(random(), mix(skew[0], skew[1], resonance))));
  return { length: size, ending: size < large ? "missed" : "swallowed" };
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
    /** A click that came while the fist was busy: it falls there next. */
    next: null as (Point & { held: number }) | null,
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

/** `held`: how long the button was down, time in which the hand was already closing and rising. */
export function strike(at: Point, held = 0) {
  if (round.phase === "probe") round.next = { ...at, held };
}

function summon(kind: { length: number; ending: Ending }): Creature {
  const path = findPath(kind.ending, radiusOf(kind.length));
  const [x, z] = path.points[0];
  return { ...kind, path, strike: planStrike(kind, path), s: 0, deep: 0, x, z, distance: Math.hypot(x, z) };
}

export function plant(at: Point) {
  if (round.phase !== "probe") return;
  const resonance = round.resonance(at);
  round.fist = round.next = null;
  round.device = { ...at, resonance };
  const [least, most] = [0, 1].map((i) => mix(C.waitPoor[i], C.waitGood[i], resonance));
  round.waitSeconds = mix(least, most, Math.random());
  round.creature = summon(pickCreature(resonance));
  enter("wind");
  tell({ type: "plant", at, resonance });
}

/** It pounds until the creature has it, `ahead` seconds from now. */
export function deviceStands(ahead = 0) {
  const c = round.creature;
  if (round.phase === "result") return false;
  return !(c?.ending === "missed" && round.phase === "strike" && round.time + ahead > c.strike.close);
}

function pound(dt: number) {
  const { every, first, haul } = config.device;
  const before = round.pounding;
  round.pounding += dt;
  const passed = (at: number) => Math.floor((before - at) / every) < Math.floor((round.pounding - at) / every);
  if (passed(first)) tell({ type: "beat" });
  // No hauling up for a hit that will not come any more.
  if (passed(first - haul) && deviceStands(haul)) tell({ type: "haul" });
}

/** It comes in at an even pace, and passes on to the strike at the speed it has there. The rare one goes under instead. */
function approach() {
  const c = round.creature!;
  const t = round.time - approachSeconds(c.ending);
  if (c.ending === "below") burrow(c, t);
  else c.s = c.strike.head(t);
  locate(c);
}
/** It keeps coming while it goes under. */
function burrow(c: Creature, t: number) {
  const seconds = A.giant.seconds;
  const speed = (0.5 * c.path.rise) / seconds;
  c.s = approachAt(c.path, 0.5, t, seconds) + (t > 0 ? speed * 1.5 * (1 - Math.exp(-t / 1.5)) : 0);
  c.deep = ramp(-1.2, 2.6, t);
}
function locate(c: Creature) {
  [c.x, c.z] = c.path.at(c.s);
  c.distance = Math.hypot(c.x, c.z);
}

const ramp = (from: number, to: number, t: number) => {
  const k = clamp01((t - from) / (to - from));
  return k * k * (3 - 2 * k);
};
/** A bigger one shakes the ground harder. */
const closeness = ({ distance, length, ending }: Creature) => clamp01(1 - distance / (ending === "below" ? 1700 : 640)) * mix(0.8, 1, clamp01((length - 120) / 280));
/** Seconds from the start of the strike, negative while it is still on its way. Null without a creature. */
export function strikeTime() {
  if (!round.creature) return null;
  return round.phase === "approach" ? round.time - approachSeconds(round.creature.ending) : round.phase === "strike" ? round.time : null;
}
/** How hard the strike shakes the world. */
function violence(c: Creature, t: number) {
  const { ending } = c;
  if (ending === "below") return (0.6 + 0.12 * ramp(0, 2, t) + 0.2 * ramp(S.fall, S.fall + 1, t)) * (1 - ramp(S.below, S.below + 0.3, t));
  return closeness(c) * (1 - ramp(S[ending] - (ending === "missed" ? 1 : 0), S[ending] + 0.4, t));
}

/** 0 to 1: how far the player and everything else has sunk into the liquid sand. */
export function drowned() {
  const below = round.phase === "strike" && round.creature?.ending === "below";
  return below ? ramp(S.drown[0], S.drown[1], round.time) : 0;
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
  if (c && round.phase === "strike") return violence(c, round.time);
  if (!c || round.phase !== "approach") return 0;
  return closeness(c) * (1 - (c.ending === "below" ? 0.1 : 0.5) * c.deep) * clamp01(round.time / 2.5);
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
  if (round.next && !round.fist && round.sinceStrike >= C.strikePause) {
    // A single blow has time to be raised. In a quick series the fist is still up.
    const { x, z, held } = round.next;
    round.fist = { x, z, in: round.sinceStrike < 0.4 ? C.strikeDelay : Math.min(C.strikeRaise, Math.max(C.strikeDelay, C.strikeRaise + 0.04 - held)) };
    round.next = null;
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
      pound(dt);
      approach();
      if (round.time >= approachSeconds(round.creature!.ending)) enter("strike");
      break;
    case "strike": {
      const c = round.creature!;
      const { ending } = c;
      if (ending !== "below") {
        c.s = c.strike.head(round.time);
        locate(c);
      } else burrow(c, round.time);
      if (deviceStands()) pound(dt);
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
  round.creature = summon({ length, ending });
  round.wound = 1;
  enter("strike");
  round.time = time;
}
