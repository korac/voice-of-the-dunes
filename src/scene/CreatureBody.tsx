import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { round } from "../game/round";
import { createCreature, creature, poseCreature } from "./creatureModel";
import { ground } from "./ground";
import { warmingUp } from "./shader";

const S = config.strike;
const ramp = THREE.MathUtils.smoothstep;

/** The sand bulges, breaks open around the body, and lies in a ring afterwards. */
function heave(t: number) {
  const { strike, ending } = round.creature!;
  const { radius: R, out, back } = strike;
  const [hill, hole, hill2, hole2] = ground.swells.value;
  if (ending === "below") {
    // The ground gives way under the player, and is drawn down from all around.
    const sunk = ramp(t, 0.25, S.below - 0.6);
    hill.set(0, 0, R * 1.9, R * 0.16 * ramp(t, 0, 0.7) * (1 - 0.4 * sunk));
    hole.set(0, 0, R * 0.78, -R * 0.95 * sunk);
    return;
  }
  // A small one opens the sand wide enough for the device to slide in.
  const wide = back ? 1.7 : 1.05;
  const open = ramp(t, back ? 0.1 : S.breach - 0.12, S.breach + 0.3);
  // What is left slumps back in.
  const slump = 1 - 0.88 * ramp(t, S.missed - 1, S.missed + S.after.missed);
  hill.set(out.x, out.z, R * 1.75, R * 0.42 * ramp(t, 0, S.breach) * slump);
  hole.set(out.x, out.z, R * wide, -R * 0.75 * open * slump);
  if (back) {
    const again = ramp(t, strike.dive - 0.15, strike.dive + 0.35);
    hill2.set(back.x, back.z, R * 1.9, R * 0.45 * again * slump);
    hole2.set(back.x, back.z, R * 1.05, -R * 0.8 * again * slump);
  }
}

/** Seen for three or four seconds a round; the rest of the time it is only sand. */
export function CreatureBody() {
  const body = useMemo(createCreature, []);
  useFrame(() => {
    const c = round.creature;
    if (warmingUp()) poseCreature((s, out) => out.set(0, s - 900, 0), 0, 1);
    body.visible = warmingUp() || (round.phase === "strike" && !!c);
    if (round.phase !== "strike" || !c) return;
    const t = round.time;
    const { strike, ending } = c;
    poseCreature(strike.at, strike.head(t), strike.radius);
    creature.open.value =
      ending === "missed"
        ? 0.75 * ramp(t, 0.4, 0.9) * (1 - ramp(t, 1.0, 1.45))
        : ending === "below"
          ? 1 - ramp(t, S.below - 1.5, S.below - 0.1)
          : (0.25 + 0.75 * ramp(t, 1.6, 2.7)) * (1 - ramp(t, S.swallowed - 0.5, S.swallowed - 0.15));
    creature.sandy.value = 1 - 0.6 * ramp(t, 1, 4);
    heave(t);
  });
  return <primitive object={body} />;
}
