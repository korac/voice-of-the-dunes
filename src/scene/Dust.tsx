import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { onRound, round } from "../game/round";
import { height } from "../terrain/height";
import { clearGround, ground, mark } from "./ground";
import { grains, puffs } from "./particles";

const between = (a: number, b: number) => a + (b - a) * Math.random();

/** A crown of sand thrown up around a point. `power` 0 to 1 sets how high it jumps. */
function kick(x: number, z: number, radius: number, power: number) {
  const y = height(x, z);
  grains.emit(Math.round(60 + 190 * power), (s) => {
    const a = Math.random() * Math.PI * 2;
    const out = between(0.6, 1.15) * radius;
    s.x = x + Math.cos(a) * out;
    s.z = z + Math.sin(a) * out;
    s.y = height(s.x, s.z) + 0.004;
    const speed = between(0.25, 1) * (0.35 + 0.5 * power);
    s.vx = Math.cos(a) * speed;
    s.vz = Math.sin(a) * speed;
    s.vy = Math.pow(Math.random(), 0.7) * (0.55 + 2.1 * power);
    s.floor = s.y - 0.004;
    s.weight = 1;
    s.life = between(0.5, 1.1) + power * 0.4;
    s.size = between(0.0018, 0.0042);
    s.strength = 1;
  });
  puffs.emit(3 + Math.round(4 * power), (s) => {
    const a = Math.random() * Math.PI * 2;
    s.x = x + Math.cos(a) * radius;
    s.z = z + Math.sin(a) * radius;
    s.y = y + 0.02;
    s.vx = Math.cos(a) * 0.4;
    s.vz = Math.sin(a) * 0.4;
    s.vy = between(0.1, 0.35) * (0.5 + power);
    s.floor = y;
    s.weight = 0.02;
    s.life = between(0.8, 1.7);
    s.size = between(0.1, 0.22) * (0.7 + 0.6 * power);
    s.strength = 0.16;
  });
}

/** Turns what happens in the round into sand in the air and marks on the ground. */
export function Dust() {
  useEffect(
    () =>
      onRound((e) => {
        if (e.type === "phase" && e.phase === "probe") {
          clearGround();
          grains.clear();
          puffs.clear();
        }
        if (e.type === "strike") {
          mark(e.at.x, e.at.z, 0.075, 0.022);
          kick(e.at.x, e.at.z, 0.07, e.resonance);
        }
        if (e.type === "plant") {
          mark(e.at.x, e.at.z, 0.11, -0.02);
          kick(e.at.x, e.at.z, 0.06, 0.25);
        }
        if (e.type === "beat") {
          const { x, z } = round.device!;
          ground.wave.value.set(x, z, 0, e.strength);
          kick(x, z, 0.1, 0.22 + 0.3 * e.strength);
        }
      }),
    [],
  );
  useFrame((_, delta) => {
    ground.wave.value.z += Math.min(delta, 0.1);
    grains.update();
    puffs.update();
  });
  return (
    <>
      <primitive object={puffs.object} />
      <primitive object={grains.object} />
    </>
  );
}
