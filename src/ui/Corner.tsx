import { useEffect, useState } from "react";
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
const SOUND = "M4 9.5v5h3.5L12 18V6L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11";
const SILENT = "M4 9.5v5h3.5L12 18V6L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5";

/** Theme and mute, with their keys. Step out of the picture when the mouse rests. */
export function Corner() {
  const { theme, muted, toggleTheme, toggleMute } = useStore();
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "t") toggleTheme();
      if (k === "m") toggleMute();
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
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointermove", wake);
    };
  }, [toggleTheme, toggleMute]);

  const themeLabel = `Switch to ${theme === "light" ? "dark" : "light"}`;
  const soundLabel = muted ? "Unmute" : "Mute";
  return (
    <div className="corner" data-idle={idle}>
      <button type="button" onClick={toggleMute} aria-label={soundLabel} aria-keyshortcuts="M" title={`${soundLabel} (M)`}>
        <Icon d={muted ? SILENT : SOUND} />
        <kbd aria-hidden="true">M</kbd>
      </button>
      <button type="button" onClick={toggleTheme} aria-label={themeLabel} aria-keyshortcuts="T" title={`${themeLabel} (T)`}>
        <Icon d={theme === "light" ? MOON : SUN} />
        <kbd aria-hidden="true">T</kbd>
      </button>
    </div>
  );
}
