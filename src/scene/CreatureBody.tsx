import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { round, strikeTime } from "../game/round";
import { createCreature, creature, creatureFacing, creatureHead, poseCreature } from "./creatureModel";
import { env } from "./env";
import { ground } from "./ground";
import { ridge } from "./ridge";
import { warmingUp } from "./shader";

const S = config.strike;
const ramp = THREE.MathUtils.smoothstep;

/** What it does to the sand around it. */
function heave(t: number) {
  const { strike, ending } = round.creature!;
  const R = strike.radius;
  const [hill, hole, slump] = ground.swells.value;
  if (ending === "below") {
    ground.pit.value = R * 0.53;
    // The land lifts as it passes under. Then the sand at the player's feet gives way, the pit
    // spreads as wide as the mouth, and all around it the land leans in.
    hill.set(0, 0, R * 1.9, R * 0.06 * ramp(t, 0, 2.5));
    hole.set(0, 0, -R * THREE.MathUtils.lerp(0.14, 0.53, ramp(t, S.fall - 1, S.fall + 2.4)), -(strike.fallen(t) + strike.loose(t) + 0.02 * R * ramp(t, 2.2, S.fall)));
    slump.set(0, 0, R * 1.2, -R * 0.1 * ramp(t, S.fall - 1.5, S.fall + 3));
    return;
  }
  // The sand bulges a little under its lower lip. The player's own patch stays.
  const x = creatureHead.x + creatureFacing.x * R * 0.75;
  const z = creatureHead.z + creatureFacing.z * R * 0.75;
  hill.set(x, z, R * 1.2, R * 0.1 * strike.out(t) * ramp(Math.hypot(x, z), 1.2 * R, 3.2 * R));
  ridge.mouth.value.set(creatureHead.x, creatureHead.y, creatureHead.z, R);
  ridge.mouthDir.value.copy(creatureFacing);
  ridge.gulp.value = ramp(strike.open(t), 0.2, 0.6) * strike.out(t);
}

/** Breaks the surface on its way in; before that it is only sand. */
export function CreatureBody() {
  const body = useMemo(createCreature, []);
  useFrame(() => {
    const c = round.creature;
    if (warmingUp()) poseCreature((s, out) => out.set(0, s - 900, 0), 0, 1);
    const t = strikeTime();
    const out = !!c && t !== null && t > (c.ending === "below" ? 0 : -config.approach.emerge);
    body.visible = warmingUp() || out;
    if (!out) return;
    const { strike } = c;
    poseCreature((s, out) => strike.at(s, t, out), strike.head(t), strike.radius);
    creature.open.value = strike.open(t);
    creature.sandy.value = 1 - 0.55 * ramp(t, -4, 5);
    // From below the player ends up inside, and looks back up through it.
    creature.gullet.value = c.ending === "below" ? 3 : 1.2;
    creature.coarse.value = c.ending === "below" ? 0.5 : 1;
    creature.lamp.value = c.ending === "below" ? 1 + 2.4 * (1 - env.dayPhase.value) : 1;
    heave(t);
  });
  return <primitive object={body} />;
}
