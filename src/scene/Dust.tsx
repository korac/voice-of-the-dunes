import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { nearness, onRound, round } from "../game/round";
import { height } from "../terrain/height";
import { clearGround, ground, mark, swellAt } from "./ground";
import { grains, puffs, type Speck } from "./particles";
import { ridgeSize } from "./ridge";

const S = config.strike;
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

/** The moment tonnes of sand go up: a wall of dust, and heavy sand thrown clear of it. */
function erupt(x: number, z: number, R: number, force: number) {
  const y = height(x, z);
  puffs.emit(Math.round(120 * force), (s, i) => {
    const a = Math.random() * Math.PI * 2;
    const low = i % 3 > 0;
    s.x = x + Math.cos(a) * R * between(0.7, 1.4);
    s.z = z + Math.sin(a) * R * between(0.7, 1.4);
    s.floor = y - 1;
    s.y = y + between(0, 0.4) * R;
    const out = R * (low ? between(0.8, 2.6) : between(0.1, 0.8));
    s.vx = Math.cos(a) * out;
    s.vz = Math.sin(a) * out;
    s.vy = R * (low ? between(0.2, 1.1) : between(1.2, 4.2));
    s.weight = low ? 0.02 : 0.1;
    s.delay = Math.random() * 0.35;
    s.life = between(2.4, 5.5);
    s.size = R * between(0.55, 1.3);
    s.strength = between(0.22, 0.5) * force;
  });
  grains.emit(Math.round(2600 * force), (s) => {
    const a = Math.random() * Math.PI * 2;
    const out = Math.pow(Math.random(), 0.6);
    s.x = x + Math.cos(a) * R * between(0.5, 1.2);
    s.z = z + Math.sin(a) * R * between(0.5, 1.2);
    s.floor = height(s.x, s.z) - 2;
    s.y = y + 0.2;
    s.vx = Math.cos(a) * out * R * 1.7;
    s.vz = Math.sin(a) * out * R * 1.7;
    s.vy = Math.sqrt(R) * between(1, 8.5) * (1.1 - 0.5 * out);
    s.weight = 1;
    s.delay = Math.random() * 0.25;
    s.life = between(1.6, 3.8);
    s.size = between(0.02, 0.1) * Math.sqrt(R / 5);
    s.strength = between(0.4, 0.9);
  });
}

const curtain = rate();
const veil = rate();
const rain = rate();
const linger = rate();
const near = new THREE.Vector3();

/** While it is out: sand pouring off the body, and what was thrown up coming down on the player. */
function followStrike(before: number, t: number, dt: number) {
  const { strike, ending } = round.creature!;
  const { radius: R, out, back, surface } = strike;
  const crossed = (at: number) => before < at && t >= at;
  if (ending === "below") {
    // Sand running down the funnel, and off the rim as it rises.
    grains.emit(rain(t < S.below ? 1500 : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = R * between(0.35, 1.05);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.y = height(s.x, s.z) + swellAt(s.x, s.z) + between(0, 1) * (r > R * 0.9 ? R * 0.6 : 0.3);
      s.floor = s.y - R;
      s.vx = -Math.cos(a) * between(1, 4);
      s.vz = -Math.sin(a) * between(1, 4);
      s.vy = between(0, 1.5);
      s.weight = 0.8;
      s.life = between(0.8, 1.6);
      s.size = between(0.008, 0.03);
      s.strength = 0.8;
    });
    puffs.emit(veil(t < S.below - 0.5 ? 22 : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      s.x = Math.cos(a) * R * 0.95;
      s.z = Math.sin(a) * R * 0.95;
      s.y = height(s.x, s.z) + 0.5;
      s.floor = s.y - R * 0.6;
      s.vx = -Math.cos(a) * R * 0.25;
      s.vz = -Math.sin(a) * R * 0.25;
      s.vy = between(0, 2);
      s.weight = 0.06;
      s.life = between(1.4, 2.8);
      s.size = R * between(0.3, 0.6);
      s.strength = 0.22;
    });
    return;
  }

  if (crossed(S.breach - 0.12)) erupt(out.x, out.z, R, 1);
  if (back && crossed(strike.dive)) erupt(back.x, back.z, R, 0.75);
  const head = strike.head(t);
  const shown = Math.min(head - surface, back ? R * 9 : R * 8);
  if (shown > 0 && t < S[ending]) {
    const from = (s: Speck, spread: number) => {
      strike.at(head - Math.random() * shown, near);
      const a = Math.random() * Math.PI * 2;
      s.x = near.x + Math.cos(a) * R * spread;
      s.z = near.z + Math.sin(a) * R * spread;
      s.y = near.y - Math.random() * R * 0.8;
      s.floor = height(s.x, s.z);
      s.vx = Math.cos(a) * between(0.2, 2.5);
      s.vz = Math.sin(a) * between(0.2, 2.5);
    };
    const thin = Math.min(1, 1.3 - (t - S.breach) * 0.25);
    grains.emit(curtain(3000 * thin, dt), (s) => {
      from(s, between(0.9, 1.1));
      s.vy = between(-3, 2);
      s.weight = 1;
      s.life = between(1.2, 2.6);
      s.size = between(0.02, 0.08);
      s.strength = 0.6;
    });
    puffs.emit(veil(34 * thin, dt), (s) => {
      from(s, 0.95);
      s.vy = between(-4, -1);
      s.weight = 0.14;
      s.life = between(1.4, 2.8);
      s.size = R * between(0.3, 0.7);
      s.strength = 0.2;
    });
  }
  if (back && t > strike.dive) {
    // The air stays thick for a while over the place it left.
    puffs.emit(linger(13, dt), (s) => {
      const a = between(-1.1, 1.1);
      const r = between(7, 26);
      s.x = Math.sin(a) * r;
      s.z = -Math.cos(a) * r;
      s.floor = height(s.x, s.z);
      s.y = s.floor + between(0.5, 3);
      s.vx = between(-1, 0);
      s.vz = between(0, 0.6);
      s.vy = between(0, 0.5);
      s.weight = 0;
      s.life = between(4, 7);
      s.size = between(4, 9);
      s.strength = 0.2;
    });
  }
  // It rains sand on the player for a while after the breach.
  const fall = t > S.breach + 0.7 && t < S[ending] + 0.8 ? Math.min(1, (t - S.breach - 0.7) * 1.5) * Math.min(1, (S[ending] + 0.8 - t) * 0.8) : 0;
  grains.emit(rain(1500 * fall, dt), (s) => {
    const a = Math.random() * Math.PI * 2;
    const r = between(0.5, 6);
    s.x = Math.sin(a) * r;
    s.z = -Math.cos(a) * r;
    s.floor = height(s.x, s.z);
    s.y = s.floor + between(3, 7);
    s.vx = between(-0.8, 0.2);
    s.vz = between(-0.2, 0.6);
    s.vy = -between(2, 5);
    s.weight = 1;
    s.life = between(0.9, 1.6);
    s.size = between(0.004, 0.011);
    s.strength = 0.75;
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
    if (round.phase === "strike") followStrike(round.time - dt, round.time, dt);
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
