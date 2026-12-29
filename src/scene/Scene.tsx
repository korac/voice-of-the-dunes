import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { config } from "../config";
import { reducedMotion, type Theme, useStore } from "../state";
import { createBake } from "../terrain/bake";
import { height } from "../terrain/height";
import { updateClip } from "../game/clip";
import { pointer } from "../game/controls";
import { debug, plant, round, stage, step } from "../game/round";
import { CameraRig } from "./CameraRig";
import { CreatureBody } from "./CreatureBody";
import { Device } from "./Device";
import { Drift } from "./Drift";
import { Dust } from "./Dust";
import { updateEclipse } from "./eclipse";
import { env, setCycle } from "./env";
import { updateRidge } from "./ridge";
import { Finish } from "./Finish";
import { Hands } from "./Hands";
import { puffs } from "./particles";
import { countFrame, warmingUp } from "./shader";
import { staged } from "../share/design";
import { Quality } from "./Quality";
import { Sky } from "./Sky";
import { Terrain } from "./Terrain";

/** A move along the day cycle (see setCycle) with a soft start and stop. */
type Cycle = { theme: Theme; at: number; speed: number; from: number; to: number; push: number; elapsed: number; seconds: number };

const restingCycle = (theme: Theme): Cycle => {
  const at = theme === "dark" ? 1 : 0;
  return { theme, at, speed: 0, from: at, to: at, push: 0, elapsed: 0, seconds: 1 };
};

function advance(c: Cycle, theme: Theme, dt: number) {
  if (theme !== c.theme) {
    // Always the next light or dark ahead. Changing your mind half way carries on
    // through the night (or day) instead of running the sky backwards.
    const rest = theme === "dark" ? 1 : 0;
    c.theme = theme;
    c.from = c.at;
    c.to = rest + 2 * Math.ceil((c.at - rest) / 2);
    c.seconds = reducedMotion() ? config.theme.reducedMotionSeconds : config.theme.transitionSeconds;
    c.elapsed = 0;
    // Keep the current speed, but never enough to overshoot.
    c.push = Math.min(c.speed * c.seconds, 3 * (c.to - c.from));
  }
  if (c.at === c.to) return c.at;
  c.elapsed += dt;
  const t = Math.min(c.elapsed / c.seconds, 1);
  const before = c.at;
  c.at = c.from + (c.to - c.from) * t * t * (3 - 2 * t) + c.push * t * (1 - t) * (1 - t);
  c.speed = (c.at - before) / dt;
  if (t === 1) {
    c.at = c.to = c.to % 2;
    c.speed = 0;
  }
  return c.at;
}

export function Scene() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const bake = useMemo(() => createBake(gl), [gl]);
  useEffect(() => () => bake.dispose(), [bake]);

  const cycle = useRef<Cycle | null>(null);
  cycle.current ??= restingCycle(useStore.getState().theme);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    env.time.value += dt;
    step(dt * debug.speed);
    updateRidge();
    updateEclipse(dt * debug.speed);
    setCycle(advance(cycle.current!, useStore.getState().theme, dt));
    bake.updateShadow();
    countFrame();
    if (staged && round.phase === "title" && !warmingUp()) {
      useStore.setState({ entered: true });
      stage(staged.length, staged.ending);
    }
    updateClip(gl.domElement);
  });

  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { desert: { bake, env, gl, round, plant, stage, pointer, camera, height, debug, puffs } });
  }, [bake, gl, camera]);

  return (
    <>
      <CameraRig />
      <Terrain bake={bake} />
      <Sky />
      <Device />
      <CreatureBody />
      <Hands />
      <Drift />
      <Dust />
      <Finish />
      <Quality />
    </>
  );
}
