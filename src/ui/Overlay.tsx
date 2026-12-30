import { useEffect, useRef, useState } from "react";
import { loadAudio } from "../audio";
import { phone } from "../device";
import { pointer, start } from "../game/controls";
import { names, resultLine } from "../names";
import { designName, favourite, remember } from "../share/design";
import { fileName, saveFile } from "../share/save";
import { useStore } from "../state";
import { countPicture } from "../stats/rounds";
import { SongLabel } from "./SongLabel";

const Tap = phone ? "Tap" : "Click";
/** On a narrow screen it breaks before "of the Dunes", not in the middle of it. */
const title = names.title.replace(" of the ", " of\u00a0the\u00a0");

/** The ring at the pointer: small on touchable sand, filling while the button is held. Around a finger it is wider, and gone with it. */
function Ring() {
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const s = ring.current!.style;
      s.transform = `translate(${((pointer.x + 1) / 2) * window.innerWidth}px, ${((pointer.y + 1) / 2) * window.innerHeight}px)${phone ? " scale(2.4)" : ""}`;
      if (phone) s.opacity = pointer.down ? "1" : "0";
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
  strike: `${Tap} the sand to knock on it`,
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

function X() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

function Result() {
  const shown = useStore((s) => s.phase === "result");
  const result = useStore((s) => s.result);
  const cards = useStore((s) => s.cards);
  const [design, setDesign] = useState(favourite);
  const card = cards.find((c) => c.design === design) ?? cards[0];
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [card]);
  const line = result ? resultLine(result.length, result.ending === "missed") : "";
  const menu = phone && "canShare" in navigator;
  /** A page cannot attach a picture to a post. It can leave it in the clipboard. */
  const share = async (e: React.MouseEvent) => {
    countPicture("shared", card?.design ?? null, result!);
    // Phones can: they hand it to whichever app is chosen.
    const files = card && [new File([card.blob], fileName(line), { type: card.blob.type })];
    if (phone && files && navigator.canShare?.({ files })) {
      e.preventDefault();
      // Turning it down is no error.
      return void navigator.share({ files, text: line, url: window.location.origin + window.location.pathname }).catch(() => {});
    }
    if (!card || !("ClipboardItem" in window)) return;
    e.preventDefault();
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": card.blob })]);
      setCopied(true);
    } catch {
      // Then the post goes without it.
    }
    window.open(shareLink(line), "_blank", "noopener");
  };
  return (
    <section className="result" data-shown={shown} data-ending={result?.ending} data-card={!!card}>
      <h2>{line}</h2>
      {card && <img src={card.url} alt="" width={card.width} height={card.height} />}
      {card && (
        <div className="cards" role="group" aria-label="Pictures" inert={!shown}>
          {cards.map((c) => (
            <button key={c.design} type="button" aria-label={designName(c.design, result?.ending)} title={designName(c.design, result?.ending)} aria-pressed={c === card} onClick={() => { setDesign(c.design); remember(c.design); }}>
              <img src={c.url} alt="" width={c.width} height={c.height} />
            </button>
          ))}
        </div>
      )}
      <div className="actions" inert={!shown}>
        <a href={shareLink(line)} target="_blank" rel="noopener" aria-label={menu ? undefined : "Share on X"} onClick={share}>{menu ? "Share" : <>Share on<X /></>}</a>
        {card && <button type="button" onClick={() => { countPicture("saved", card.design, result!); saveFile(card.blob, line); }}>Save image</button>}
      </div>
      <p aria-live="polite">{copied ? "Image copied. Paste it into your post." : `${Tap} to try again`}</p>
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
        <h1>{title}</h1>
        <p className="headphones">Headphones recommended<Headphones /></p>
        <p className="begin">{entered ? `${Tap} to begin` : `${Tap} to enter`}</p>
      </header>
      <p className="hint" data-shown={!!hint} aria-live="polite">{hint && hints[hint]}</p>
      <Result />
      <SongLabel />
      {(phase === "probe" || phase === "wind") && <Ring />}
    </>
  );
}
