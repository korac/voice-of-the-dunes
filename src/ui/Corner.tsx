import { useEffect, useState } from "react";
import { phone } from "../device";
import { useStore } from "../state";

const IDLE_MS = 2500;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const MOON = "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z";
const SUN = "M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M4.9 10.9l1.8 1.8M19.1 10.9l-1.8 1.8";
const MUSIC = "M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0ZM19 15.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0Z";
const NO_MUSIC = "M8.5 17.5V5c.4 2.4 3.6 2.8 3.6 6M8.5 17.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0ZM16 9.5l5 5M21 9.5l-5 5";
const SOUND = "M4 9.5v5h3.5L12 18V6L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11";
const SILENT = "M4 9.5v5h3.5L12 18V6L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5";

/** Music, sounds and theme, with their keys. Step out of the picture when the mouse rests. */
export function Corner() {
  const { theme, music, sounds, toggleTheme, toggleMusic, toggleSounds } = useStore();
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "t") toggleTheme();
      if (k === "m") toggleMusic();
      if (k === "s") toggleSounds();
    };
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    window.addEventListener("keydown", key);
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, [toggleTheme, toggleMusic, toggleSounds]);

  const buttons = [
    { key: "M", label: `Turn music ${music ? "off" : "on"}`, icon: music ? MUSIC : NO_MUSIC, toggle: toggleMusic },
    { key: "S", label: `Turn sounds ${sounds ? "off" : "on"}`, icon: sounds ? SOUND : SILENT, toggle: toggleSounds },
    { key: "T", label: `Switch to ${theme === "light" ? "dark" : "light"}`, icon: theme === "light" ? MOON : SUN, toggle: toggleTheme },
  ];
  return (
    <div className="corner" data-idle={idle}>
      {buttons.map(({ key, label, icon, toggle }) => (
        <button key={key} type="button" onClick={toggle} aria-label={label} aria-keyshortcuts={key} title={`${label} (${key})`}>
          <Icon d={icon} />
          {!phone && <kbd aria-hidden="true">{key}</kbd>}
        </button>
      ))}
    </div>
  );
}
