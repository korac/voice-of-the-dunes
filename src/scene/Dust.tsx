import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { config } from "../config";
import { nearness, onRound, round } from "../game/round";
import { height } from "../terrain/height";
import { clearGround, ground, mark } from "./ground";
import { grains, puffs } from "./particles";
import { ridgeSize } from "./ridge";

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

/** Turns a rate per second into whole specks per frame. */
const rate = () => {
  let owed = 0;
  return (perSecond: number, dt: number) => {
    owed += perSecond * dt;
    const n = Math.floor(owed);
    owed -= n;
    return n;
  };
};
const plume = rate();
const wake = rate();
const spray = rate();
const dance = rate();

/** Dust boiling off the moving ridge, and sand sliding down behind it. */
function followRidge(dt: number) {
  const c = round.creature!;
  const size = ridgeSize(c.length);
  const up = 1 - c.deep;
  const rise = Math.min(1, round.time / 2);
  const wide = config.approach.ridge.width * size;
  const on = (back: number, side: number) => {
    const [x, z] = c.path.at(c.s - back);
    const [bx, bz] = c.path.at(c.s - back - 4);
    const l = Math.max(Math.hypot(x - bx, z - bz), 0.01);
    const [dx, dz] = [(x - bx) / l, (z - bz) / l];
    return [x - dz * side, z + dx * side, dx, dz] as const;
  };
  puffs.emit(plume(74 * rise * up, dt), (s) => {
    const side = between(-1, 1) * wide * 1.25;
    const [x, z, dx, dz] = on(between(-14, 34), side);
    const y = height(x, z);
    s.x = x;
    s.z = z;
    s.y = y + between(0, 3) * size;
    s.floor = y;
    s.vx = dx * 7 - dz * side * 0.9;
    s.vz = dz * 7 + dx * side * 0.9;
    s.vy = Math.random() ** 2 * 10 * size + 1;
    s.weight = 0.03;
    s.life = between(2.6, 5.2);
    s.size = between(9, 21) * size;
    s.strength = between(0.14, 0.34);
  });
  puffs.emit(wake(16 * rise, dt), (s) => {
    const side = (Math.random() < 0.5 ? -1 : 1) * wide * between(0.5, 1.3);
    const [x, z] = on(between(20, 150), side);
    s.x = x;
    s.z = z;
    s.floor = height(x, z);
    s.y = s.floor + 1;
    s.vx = s.vz = 0;
    s.vy = between(0.4, 1.6);
    s.weight = 0;
    s.life = between(3, 6);
    s.size = between(10, 26);
    s.strength = 0.12;
  });
  grains.emit(spray(900 * rise * up, dt), (s) => {
    const side = between(-1, 1) * wide * 0.6;
    const [x, z, dx, dz] = on(between(-12, 6), side);
    const y = height(x, z);
    s.x = x;
    s.z = z;
    s.y = y + 4 * size;
    s.floor = y;
    s.vx = dx * between(4, 16) - dz * side * 0.9;
    s.vz = dz * between(4, 16) + dx * side * 0.9;
    s.vy = between(4, 15) * size;
    s.weight = 1;
    s.life = between(1.2, 2.6);
    s.size = between(0.05, 0.16);
    s.strength = 0.5;
  });
}

/** The sand in front of you starts to dance as the ground shakes. */
function danceSand(near: number, dt: number) {
  const k = Math.max(0, (near - 0.35) / 0.65);
  grains.emit(dance(900 * k * k, dt), (s) => {
    const a = between(-1, 1);
    const r = between(0.7, 5);
    s.x = Math.sin(a) * r;
    s.z = -Math.cos(a) * r;
    s.floor = height(s.x, s.z);
    s.y = s.floor + 0.003;
    s.vx = between(-0.1, 0.1);
    s.vz = between(-0.1, 0.1);
    s.vy = between(0.3, 0.5 + 0.9 * k);
    s.weight = 1;
    s.life = 0.45;
    s.size = between(0.002, 0.004);
    s.strength = 0.9;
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
    const dt = Math.min(delta, 0.1);
    ground.wave.value.z += dt;
    if (round.phase === "approach") {
      followRidge(dt);
      danceSand(nearness(), dt);
    }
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
