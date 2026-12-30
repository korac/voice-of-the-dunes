import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { config } from "../config";
import { phone } from "../device";

const Q = config.quality;
const STEP = 0.25;
/** A phone gets hot and slower all the time: there one bad second is enough. */
const SLOW = phone ? Q.phone.slowFps : Q.slowFps;
const SECONDS = phone ? 1 : 2;

/**
 * Lowers the resolution on slow machines, a step at a time. Some browsers hold the
 * frame rate down by themselves, to save power; there a lower resolution gains
 * nothing, so it is put back and left alone.
 */
export function Quality() {
  const setDpr = useThree((s) => s.setDpr);
  const gl = useThree((s) => s.gl);
  const s = useRef({ time: -2, frames: 0, slow: 0, before: 0, done: false }).current;

  useFrame((_, delta) => {
    // A hidden tab says nothing about speed.
    if (s.done || delta > 0.25) return void Object.assign(s, { time: Math.min(s.time, 0), frames: 0 });
    s.time += delta;
    if (s.time <= 0) return;
    s.frames++;
    if (s.time < 1) return;
    const fps = s.frames / s.time;
    Object.assign(s, { time: 0, frames: 0 });
    const now = gl.getPixelRatio();
    if (s.before && fps < SLOW && fps < s.before * 1.08) {
      s.done = true;
      return setDpr(now + STEP);
    }
    s.before = 0;
    s.slow = fps < SLOW ? s.slow + 1 : 0;
    if (s.slow < SECONDS) return;
    if (now - STEP < Q.minPixelRatio) return void (s.done = true);
    Object.assign(s, { before: fps, slow: 0, time: -0.5 });
    setDpr(now - STEP);
  });
  return null;
}
