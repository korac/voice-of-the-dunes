import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { config } from "../config";
import { nearness, onRound, round, strikeTime } from "../game/round";
import { height } from "../terrain/height";
import { creatureFacing, creatureHead } from "./creatureModel";
import { clearGround, ground, mark, swellAt } from "./ground";
import { grains, puffs, trails, type Speck } from "./particles";
import { hillAt, ridge, ridgeReach, ridgeSize } from "./ridge";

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
const trail = rate();
const fling = rate();
const dance = rate();
const skirt = rate();

/** Metres back from the head and beside it, and the seconds left, of the places where a giant's hill spouts right now. */
const spouts = Array.from({ length: 7 }, () => ({ back: 0, side: 0, left: 0, power: 0 }));

/** A place on the way of the creature, `back` metres behind its head and `side` metres beside it, and which way is forward there. */
function beside(back: number, side: number, step = 4) {
  const c = round.creature!;
  const [x, z] = c.path.at(c.s - back);
  const [bx, bz] = c.path.at(c.s - back - step);
  const l = Math.max(Math.hypot(x - bx, z - bz), 0.01);
  const [dx, dz] = [(x - bx) / l, (z - bz) / l];
  return [x - dz * side, z + dx * side, dx, dz] as const;
}

/**
 * What it leaves behind: a wall of dust on either side of its way, thrown outwards as it passes.
 * It hangs there until the round is over, so the whole way it came stays drawn in the air.
 */
function leaveTrail(dt: number, wide: number, tall: number, amount: number) {
  const throwUp = (s: Speck, back: number, out: number, up: number) => {
    const hand = Math.random() < 0.5 ? -1 : 1;
    const [x, z, dx, dz] = beside(back, hand * wide * between(0.75, 1.15));
    s.x = x;
    s.z = z;
    s.floor = height(x, z);
    s.y = s.floor + tall * between(0, 0.12);
    const on = between(0, 5);
    s.vx = dx * on - dz * hand * out;
    s.vz = dz * on + dx * hand * out;
    s.vy = up;
  };
  trails.emit(trail(44 * amount, dt), (s) => {
    throwUp(s, wide * between(-0.3, 3), wide * between(0.5, 1.7), tall * (0.2 + 2.2 * Math.random() ** 1.8));
    s.weight = 0;
    s.life = between(200, 320);
    s.size = tall * between(1, 2.4);
    s.strength = between(0.4, 0.75);
  });
  // Right beside the head it still flies.
  puffs.emit(fling(46 * amount, dt), (s) => {
    throwUp(s, wide * between(-0.6, 1), wide * between(0.8, 2.4), tall * between(1, 2.6));
    s.weight = 0.08;
    s.life = between(1.4, 2.8);
    s.size = tall * between(0.75, 1.3);
    s.strength = between(0.4, 0.75);
  });
}

/** A giant's hill smokes all over: spouts along the crest, sand pouring down the sides, a cloud rolling at its foot. */
function followHill(dt: number) {
  const c = round.creature!;
  const size = ridgeSize(c.length);
  const k = ridgeReach(size);
  const wide = config.approach.ridge.width * 1.3 * size;
  // Up close fewer are enough.
  const up = (1 - c.deep) * Math.min(1, (round.phase === "strike" ? 9 : round.time) / 3) * Math.min(1, 0.45 + c.distance / 700);
  const speed = c.path.rise / config.approach.giant.seconds;
  /** Puts a speck on the hill and returns which way is forward. */
  const place = (s: Speck, back: number, side: number) => {
    const [x, z, dx, dz] = beside(back, side, 6);
    s.x = x;
    s.z = z;
    s.y = height(s.x, s.z) + hillAt(back, side, size);
    return [dx, dz] as const;
  };
  for (const spout of spouts) {
    if ((spout.left -= dt) > 0) continue;
    spout.back = k * between(-4, 34);
    spout.side = wide * between(-0.75, 0.75);
    spout.left = between(0.4, 1.5);
    spout.power = between(0.4, 1) ** 2;
  }
  puffs.emit(plume(170 * up, dt), (s) => {
    const spout = spouts[Math.floor(Math.random() * spouts.length)];
    const loose = Math.random() < 0.45;
    const back = loose ? k * (-7 + 60 * Math.random() ** 1.6) : spout.back + between(-0.06, 0.06) * wide;
    const side = loose ? wide * between(-1, 1) : spout.side + between(-0.06, 0.06) * wide;
    const [dx, dz] = place(s, back, side);
    const power = loose ? 0.12 : spout.power;
    s.floor = s.y - 1;
    const v = between(0.1, 0.5) * speed;
    s.vx = dx * v + between(-2, 2);
    s.vz = dz * v + between(-2, 2);
    s.vy = wide * power * between(0.12, 0.75);
    s.weight = loose ? 0.02 : 0.12;
    s.life = between(1.8, 3.6);
    s.size = wide * between(0.18, 0.4);
    s.strength = between(0.5, 0.95);
  });
  // Down the sides and the front, close over the sand.
  puffs.emit(spray(85 * up, dt), (s) => {
    const back = k * between(-9, 40);
    const side = wide * between(0.25, 0.85) * (Math.random() < 0.5 ? -1 : 1);
    const run = wide * between(0.25, 0.5);
    const ahead = back < k * 6 ? 1 : 0;
    place(s, back - ahead * run, side * (1 + (1 - ahead) * 0.6));
    const low = s.y;
    const [dx, dz] = place(s, back, side);
    s.life = between(1.8, 3.2);
    s.floor = Math.min(low, s.y) - 1;
    const out = (Math.sign(side) * (1 - ahead) * run) / 1.4;
    const on = (ahead * run) / 1.4;
    s.vx = dx * on - dz * out;
    s.vz = dz * on + dx * out;
    s.vy = (Math.min(low, s.y) - s.y) / 1.4;
    s.weight = 0.03;
    s.size = wide * between(0.18, 0.36);
    s.strength = between(0.35, 0.65);
  });
  puffs.emit(skirt(34 * up, dt), (s) => {
    const a = between(-1.9, 1.9);
    const [dx, dz] = place(s, k * 4 - Math.cos(a) * k * 19, Math.sin(a) * wide * 1.35);
    s.floor = s.y;
    s.vx = dx * speed * 0.8 - dz * Math.sin(a) * 7;
    s.vz = dz * speed * 0.8 + dx * Math.sin(a) * 7;
    s.vy = between(0.5, 4);
    s.weight = 0.02;
    s.life = between(2, 4);
    s.size = wide * between(0.28, 0.55);
    s.strength = between(0.35, 0.6);
  });
  leaveTrail(dt, wide * 1.15, wide * 0.42, 0.75 * up);
  puffs.emit(wake(14 * up, dt), (s) => {
    place(s, k * between(25, 110), wide * between(-1.1, 1.1));
    s.floor = s.y;
    s.vx = s.vz = 0;
    s.vy = between(1, 5);
    s.weight = 0;
    s.life = between(4, 7);
    s.size = wide * between(0.16, 0.4);
    s.strength = 0.2;
  });
}

/** Small ones still raise a good deal of dust. */
function trailRidge(dt: number, amount: number) {
  const size = ridgeSize(round.creature!.length);
  leaveTrail(dt, config.approach.ridge.width * size, 11 * Math.sqrt(size), amount);
}

/** Dust boiling off the moving ridge, and sand sliding down behind it. */
function followRidge(dt: number) {
  const c = round.creature!;
  const size = ridgeSize(c.length);
  const up = (1 - c.deep) * (1 - 0.6 * c.strike.out(strikeTime() ?? 0));
  const rise = Math.min(1, round.time / 2);
  const wide = config.approach.ridge.width * size;
  trailRidge(dt, rise);
  puffs.emit(plume(110 * rise * up, dt), (s) => {
    const side = between(-1, 1) * wide * 1.25;
    const [x, z, dx, dz] = beside(between(-14, 34), side);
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
    s.strength = between(0.22, 0.45);
  });
  grains.emit(spray(900 * rise * up, dt), (s) => {
    const side = between(-1, 1) * wide * 0.6;
    const [x, z, dx, dz] = beside(between(-12, 6), side);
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
    s.floor = height(s.x, s.z) + swellAt(s.x, s.z);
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

const curtain = rate();
const veil = rate();
const rain = rate();
const stream = rate();
const linger = rate();
const cloud = rate();
const bow = rate();
const gulp = rate();
const breath = rate();
const roll = rate();

/** While it is out: the bank of sand it ploughs up, what pours off its lip, and the cloud it drags along. */
function followStrike(t: number, dt: number) {
  const { strike, ending } = round.creature!;
  const R = strike.radius;
  if (ending === "below") {
    // First it only dances and smokes, everywhere at once.
    const u = R / 10;
    puffs.emit(linger(t < S.fall ? 26 * Math.min(1, t) : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = between(5, 60);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.floor = height(s.x, s.z) + swellAt(s.x, s.z);
      s.y = s.floor + between(0, 0.6);
      s.vx = between(-1.5, 1.5);
      s.vz = between(-1.5, 1.5);
      s.vy = between(0.2, 1.4);
      s.weight = 0.02;
      s.life = between(1, 2.4);
      s.size = between(0.06, 0.16) * r;
      s.strength = 0.2;
    });
    // Then it runs together at the player, and down.
    grains.emit(curtain(t > 1.5 && t < S.fall + 1.5 ? 1400 : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = between(0.6, 9);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.floor = height(s.x, s.z) + swellAt(s.x, s.z) - 0.02;
      s.y = s.floor + between(0.02, 0.08);
      const pull = between(0.3, 1.1) * Math.sqrt(r);
      s.vx = -Math.cos(a) * pull;
      s.vz = -Math.sin(a) * pull;
      s.vy = between(0, 0.9);
      s.weight = 1;
      s.life = between(0.4, 0.8);
      s.size = between(0.002, 0.006) * (1 + r * 0.3);
      s.strength = 0.85;
    });
    if (t < S.fall - 0.8 || t > S.below) return;
    // Sand pours over the lip in curtains, all around and far down.
    grains.emit(rain(2600, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = R * between(0.3, 0.86);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.y = height(s.x, s.z) + swellAt(s.x, s.z) + between(0, 1) * u;
      s.floor = s.y - 4 * R;
      s.vx = -Math.cos(a) * between(0.5, 2.5) * u;
      s.vz = -Math.sin(a) * between(0.5, 2.5) * u;
      s.vy = between(-1, 0.5) * u;
      s.weight = 1;
      s.life = between(1.2, 3);
      s.size = between(0.01, 0.05) * u;
      s.strength = 0.8;
    });
    // What falls beside the player is a little slower, so it seems to drift up past them.
    const speed = (strike.fallen(t) - strike.fallen(t - 0.05)) * 20;
    const eye = height(0, 0) + config.camera.eyeHeight + swellAt(0, 0) + strike.loose(t);
    grains.emit(stream(t > S.fall + 0.6 ? 700 : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = between(0.7, 7);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.y = eye - between(0, 5) - speed * 0.15;
      s.floor = s.y - R;
      s.vx = between(-0.4, 0.4);
      s.vz = between(-0.4, 0.4);
      s.vy = -speed * between(0.55, 0.95);
      s.weight = 0.8;
      s.life = between(0.5, 1.1);
      s.size = between(0.003, 0.012) * (1 + r * 0.25);
      s.strength = 0.8;
    });
    puffs.emit(veil(t < S.below - 1.5 ? 30 : 0, dt), (s) => {
      const a = Math.random() * Math.PI * 2;
      const r = R * between(0.6, 0.95);
      s.x = Math.cos(a) * r;
      s.z = Math.sin(a) * r;
      s.y = height(s.x, s.z) + swellAt(s.x, s.z) + 0.04 * R;
      s.floor = s.y - 2 * R;
      s.vx = -Math.cos(a) * R * 0.1;
      s.vz = -Math.sin(a) * R * 0.1;
      s.vy = -between(0.05, 0.3) * R;
      s.weight = 0.15;
      s.life = between(2, 4);
      s.size = R * between(0.12, 0.32);
      s.strength = 0.3;
    });
    return;
  }

  const passed = ending === "missed" ? Math.max(0, t - strike.close) : 0;
  const force = strike.out(t) * Math.max(0, 1 - passed / 2.6);
  // Dust is carried along, and thins out right in front of the player.
  const speed = (strike.head(t + 0.05) - strike.head(t)) * 20;
  const near = Math.max(0, Math.min(1, Math.hypot(creatureHead.x, creatureHead.z) / (R * 1.6) - 1.2));
  const { x: hx, y: hy, z: hz } = creatureHead;
  const [fx, fz] = [creatureFacing.x, creatureFacing.z];
  /** A place `ahead` of the lip, at `angle` around it (0 is the top), `out` radii from the middle. */
  const place = (s: Speck, ahead: number, angle: number, out: number) => {
    const across = Math.sin(angle) * out * R;
    s.x = hx + fx * ahead + fz * across;
    s.z = hz + fz * ahead - fx * across;
    s.y = hy + Math.cos(angle) * out * R;
    s.floor = height(s.x, s.z) + swellAt(s.x, s.z);
    s.y = Math.max(s.y, s.floor + 0.2);
    return across / R;
  };
  if (t < S[ending]) {
    // The bank in front of the lower lip boils and jumps.
    grains.emit(bow(3200 * force, dt), (s) => {
      const across = place(s, R * between(0.05, 0.6), Math.PI * between(0.55, 1.45), 1);
      s.y = s.floor + between(0, 0.12) * R;
      const push = between(1, 5.5) + speed * 0.8;
      s.vx = fx * push + fz * across * between(1, 6);
      s.vz = fz * push - fx * across * between(1, 6);
      s.vy = between(1.5, 8) * Math.sqrt(R / 8);
      s.weight = 1;
      s.life = between(0.8, 1.9);
      s.size = between(0.02, 0.09) * Math.min(1, Math.hypot(s.x, s.z) / 26);
      s.strength = between(0.5, 0.9);
    });
    puffs.emit(roll(110 * force, dt), (s) => {
      const across = place(s, R * between(0.0, 0.5), Math.PI * between(0.5, 1.5), 1.05);
      s.y = s.floor + between(0, 0.1) * R;
      const push = between(0, 3) + speed * 1.2;
      s.vx = fx * push + fz * across * R * 0.7;
      s.vz = fz * push - fx * across * R * 0.7;
      s.vy = R * between(0.05, 0.45);
      s.weight = 0.03;
      s.life = between(0.8, 1.8);
      s.size = R * between(0.16, 0.42);
      s.strength = between(0.5, 0.95) * near;
    });
    // What lies before the mouth is drawn in: it lifts off the ground and flies down the throat.
    const drawn = force * ridge.gulp.value;
    const swallow = (s: Speck, seconds: number) => {
      const ahead = R * between(-0.3, 0.6);
      const across = R * between(-0.75, 0.75);
      s.x = hx + fx * ahead + fz * across;
      s.z = hz + fz * ahead - fx * across;
      s.y = Math.min(height(s.x, s.z), hy - 0.1 * R) + between(0, 0.05) * R;
      s.floor = s.y - 2 * R;
      // The throat comes to meet it.
      const [tx, ty, tz] = [hx + fx * (speed * seconds - 0.5 * R), hy - 0.15 * R, hz + fz * (speed * seconds - 0.5 * R)];
      s.vx = (tx - s.x) / seconds;
      s.vz = (tz - s.z) / seconds;
      s.vy = (ty - s.y) / seconds;
    };
    grains.emit(gulp(3000 * drawn, dt), (s) => {
      const seconds = between(0.5, 1);
      swallow(s, seconds);
      s.vy += 4.9 * seconds;
      s.weight = 1;
      s.life = seconds * 1.15;
      s.size = between(0.015, 0.06) * Math.min(1, Math.hypot(s.x, s.z) / 20);
      s.strength = between(0.5, 0.95);
    });
    puffs.emit(breath(90 * drawn, dt), (s) => {
      swallow(s, between(0.6, 1.1));
      s.weight = 0.3;
      s.life = between(0.7, 1.2);
      s.size = R * between(0.06, 0.16);
      s.strength = between(0.3, 0.6) * Math.max(near, 0.6);
    });
    // Sand that lay on it slides over the edge of the lip.
    const shed = Math.max(0, 1 - Math.max(0, t - S.shown) / 1.6);
    grains.emit(curtain(3400 * force * shed, dt), (s) => {
      place(s, R * between(-0.02, 0.05), between(-1.5, 1.5), between(0.93, 1.03));
      s.vx = fx * between(0, 1.5);
      s.vz = fz * between(0, 1.5);
      s.vy = between(-2, 0.5);
      s.weight = 0.9;
      s.life = between(0.7, 1.7);
      s.size = between(0.02, 0.08) * Math.min(1, Math.hypot(s.x, s.z) / 26);
      s.strength = 0.8;
    });
    puffs.emit(veil(20 * force * shed, dt), (s) => {
      place(s, -R * between(0, 0.2), between(-1.6, 1.6), between(0.98, 1.05));
      s.vx = s.vz = 0;
      s.vy = -between(1, 4);
      s.weight = 0.1;
      s.life = between(0.8, 1.6);
      s.size = R * between(0.15, 0.35);
      s.strength = 0.3;
    });
    // The cloud stands up behind the rim and frames the mouth.
    puffs.emit(cloud(120 * force, dt), (s) => {
      const across = place(s, -R * between(0.25, 2.6), between(-1.75, 1.75), between(0.95, 1.3));
      const rise = (s.y - hy) / R;
      s.vx = fz * across * R * between(0.3, 0.9) + fx * speed * 0.7;
      s.vz = -fx * across * R * between(0.3, 0.9) + fz * speed * 0.7;
      s.vy = R * between(0.15, 0.75) * (0.6 + Math.max(0, rise));
      s.weight = 0.01;
      s.life = between(2, 4.4);
      s.size = R * between(0.5, 1.25);
      s.strength = between(0.5, 0.95);
    });
  }
  if (passed > 0.4) {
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
  // It rains sand on the player as it comes close.
  const until = strike.close + 1.8;
  const fall = t > S.shown && t < until ? Math.min(1, t - S.shown) * Math.min(1, (until - t) * 0.7) : 0;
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
          trails.clear();
        }
        if (e.type === "strike") {
          mark(e.at.x, e.at.z, 0.075, 0.022);
          kick(e.at.x, e.at.z, 0.07, e.resonance);
        }
        if (e.type === "plant") {
          mark(e.at.x, e.at.z, 0.08, -0.016);
          kick(e.at.x, e.at.z, 0.06, 0.25);
        }
        if (e.type === "beat") {
          const { x, z } = round.device!;
          ground.wave.value.set(x, z, 0, 1);
          kick(x, z, 0.1, 0.52);
        }
      }),
    [],
  );
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    ground.wave.value.z += dt;
    const t = strikeTime();
    if (t !== null && (t > 0 || round.creature!.strike.out(t) > 0)) followStrike(t, dt);
    const giant = round.phase === "strike" && round.creature!.ending === "below";
    // Out of the sand it still ploughs through it. Close by it hides its own trail.
    if (round.phase === "strike" && !giant && t! < S.missed - 1) trailRidge(dt, Math.max(0, Math.min(0.7, round.creature!.distance / 50 - 0.7)));
    if (round.phase === "approach" || (giant && t! < 1)) (round.creature!.ending === "below" ? followHill : followRidge)(dt);
    if (round.phase === "approach" || (giant && t! < S.fall)) danceSand(nearness(), dt);
    grains.update();
    puffs.update();
    trails.update();
  });
  return (
    <>
      <primitive object={trails.object} />
      <primitive object={puffs.object} />
      <primitive object={grains.object} />
    </>
  );
}
