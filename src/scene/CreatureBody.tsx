import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { config } from "../config";
import { round } from "../game/round";
import { createCreature, creature, poseCreature } from "./creatureModel";

const S = config.strike;
const { min, max } = Math;
const ramp = (from: number, to: number, t: number) => {
  const k = min(1, max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** Seen for three or four seconds a round; the rest of the time it is only sand. */
export function CreatureBody() {
  const body = useMemo(() => createCreature(Number(new URLSearchParams(location.search).get("design") ?? 1)), []);
  useFrame(() => {
    const c = round.creature;
    body.visible = round.phase === "strike" && !!c;
    if (!body.visible || !c) return;
    const t = round.time;
    const { strike, ending } = c;
    poseCreature(strike.at, strike.head(t), strike.radius);
    creature.open.value =
      ending === "missed"
        ? 0.75 * ramp(0.4, 0.9, t) * (1 - ramp(1.0, 1.45, t))
        : ending === "below"
          ? 1 - ramp(S.below - 1.7, S.below, t)
          : (0.25 + 0.75 * ramp(1.6, 2.7, t)) * (1 - ramp(S.swallowed - 0.42, S.swallowed, t));
    creature.sandy.value = 1 - 0.6 * ramp(1, 4, t);
  });
  return <primitive object={body} />;
}
