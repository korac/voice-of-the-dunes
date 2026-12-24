import { useEffect, useRef, useState } from "react";
import { pointer, start } from "../game/controls";
import { saveClip } from "../game/clip";
import { names, resultLine } from "../names";
import { useStore } from "../state";

/** The ring at the pointer: small on touchable sand, filling while the button is held. */
function Ring() {
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const s = ring.current!.style;
      s.transform = `translate(${((pointer.x + 1) / 2) * window.innerWidth}px, ${((pointer.y + 1) / 2) * window.innerHeight}px)`;
      s.setProperty("--progress", String(pointer.progress));
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div ref={ring} className="ring" aria-hidden="true">
      <svg viewBox="0 0 44 44" width="44" height="44">
        <circle cx="22" cy="22" r="2" />
        <circle cx="22" cy="22" r="18" pathLength="1" />
      </svg>
    </div>
  );
}

const hints = {
  strike: "Click the sand to knock on it",
  listen: "Listen for where it sounds hollow",
  plant: `Hold on the deepest spot to plant the ${names.device}`,
  wind: `Hold the ${names.device} to wind it`,
};
type Hint = keyof typeof hints;

/** Each hint shows once per visit, when it is first needed. */
const seen = new Set<Hint>();

function useHint() {
  const phase = useStore((s) => s.phase);
  const strikes = useStore((s) => s.strikes);
  const wanted: Hint | null =
    phase === "probe" ? (strikes === 0 ? "strike" : strikes < 4 ? "listen" : "plant") : phase === "wind" ? "wind" : null;
  const [hint, setHint] = useState<Hint | null>(null);
  useEffect(() => {
    if (!wanted || seen.has(wanted)) return setHint(null);
    // Let the player look first; the winding hint waits for the hands.
    const timer = setTimeout(() => {
      seen.add(wanted);
      setHint(wanted);
    }, wanted === "strike" || wanted === "wind" ? 900 : 200);
    return () => clearTimeout(timer);
  }, [wanted]);
  return hint === wanted ? hint : null;
}

const shareLink = (line: string) =>
  `https://x.com/intent/post?${new URLSearchParams({ text: line, url: window.location.origin + window.location.pathname })}`;

function Result() {
  const shown = useStore((s) => s.phase === "result");
  const result = useStore((s) => s.result);
  const clip = useStore((s) => s.clip);
  const line = result ? resultLine(result.length, result.ending === "missed") : "";
  return (
    <section className="result" data-shown={shown} data-ending={result?.ending}>
      <h2>{line}</h2>
      <div className="actions" inert={!shown}>
        <a href={shareLink(line)} target="_blank" rel="noopener">Share on X</a>
        {clip && <button type="button" onClick={() => saveClip(clip, line)}>Save clip</button>}
      </div>
      <p>Click to try again</p>
    </section>
  );
}

export function Overlay() {
  const phase = useStore((s) => s.phase);
  const hint = useHint();

  useEffect(() => {
    document.body.dataset.phase = phase;
  }, [phase]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && !(e.target instanceof Element && e.target.closest("a, button"))) start();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <>
      <header className="title" data-shown={phase === "title"}>
        <h1>{names.title}</h1>
        <p>Click to begin</p>
      </header>
      <p className="hint" data-shown={!!hint} aria-live="polite">{hint && hints[hint]}</p>
      <Result />
      {(phase === "probe" || phase === "wind") && <Ring />}
    </>
  );
}
