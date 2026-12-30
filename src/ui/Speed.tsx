import { useEffect, useState } from "react";

/** For trying the game on a slow device: `/?fps` on the development server. Frames a second, the worst frame, and the size of the canvas. */
export function Speed() {
  const [text, setText] = useState("");
  useEffect(() => {
    let frame = 0;
    let [frames, worst, since, last] = [0, 0, performance.now(), performance.now()];
    const count = () => {
      const now = performance.now();
      frames++;
      worst = Math.max(worst, now - last);
      last = now;
      if (now - since > 1000) {
        const canvas = document.querySelector("canvas");
        setText(`${Math.round((frames * 1000) / (now - since))} fps, worst ${Math.round(worst)} ms, ${canvas?.width} x ${canvas?.height}`);
        [frames, worst, since] = [0, 0, now];
      }
      frame = requestAnimationFrame(count);
    };
    frame = requestAnimationFrame(count);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <output style={{ position: "fixed", left: 20, bottom: 20, padding: "4px 8px", background: "rgb(0 0 0 / 0.6)", font: "14px/1.3 system-ui, sans-serif", pointerEvents: "none" }}>{text}</output>;
}
