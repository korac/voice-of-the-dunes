import { useEffect, useRef, useState } from "react";
import { loadAudio } from "../audio";
import { pointer, start } from "../game/controls";
import { saveClip } from "../game/clip";
import { names, resultLine } from "../names";
import { useStore } from "../state";
import { SongLabel } from "./SongLabel";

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

function Headphones() {
  return (
    <svg viewBox="0 0 234 182" fill="currentColor" aria-hidden="true">
      <path d="M20 96C20 41 63 1 117 1s97 40 97 95h-9C201 50 163 18 117 18S33 50 29 96Z" />
      <path d="M15 105v55q0 2-2 2h-1a12 12 0 0 1-12-12v-35a12 12 0 0 1 12-12h1q2 0 2 2ZM219 105v55q0 2 2 2h1a12 12 0 0 0 12-12v-35a12 12 0 0 0-12-12h-1q-2 0-2 2Z" />
      <rect x="20" y="93" width="24" height="79" rx="9" />
      <rect x="190" y="93" width="24" height="79" rx="9" />
      <path stroke="currentColor" strokeWidth="7" strokeLinecap="round" d="M57 128v8M69 126v12M81 118.5v27M93 101.5v61M105 111.5v41M117 87v90M129 111.5v41M141 101.5v61M153 118.5v27M165 126v12M177 128v8" />
    </svg>
  );
}

export function Overlay() {
  const phase = useStore((s) => s.phase);
  const entered = useStore((s) => s.entered);
  const hint = useHint();

  // Once the scene is up, so that the drums start right with the first click.
  useEffect(() => {
    const timer = setTimeout(loadAudio, 700);
    return () => clearTimeout(timer);
  }, []);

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
        <p className="headphones">Headphones recommended<Headphones /></p>
        <p className="begin">{entered ? "Click to begin" : "Click to enter"}</p>
      </header>
      <p className="hint" data-shown={!!hint} aria-live="polite">{hint && hints[hint]}</p>
      <Result />
      <SongLabel />
      {(phase === "probe" || phase === "wind") && <Ring />}
    </>
  );
}
