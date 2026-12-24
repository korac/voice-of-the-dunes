import { useEffect, useState } from "react";
import { useStore } from "../state";

const IDLE_MS = 2500;

export function ThemeButton() {
  const theme = useStore((s) => s.theme);
  const toggle = useStore((s) => s.toggleTheme);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "t" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) toggle();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle]);

  // Steps out of the picture when the mouse rests.
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    window.addEventListener("pointermove", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
    };
  }, []);

  const next = theme === "light" ? "dark" : "light";
  return (
    <button type="button" className="theme" data-idle={idle} onClick={toggle} aria-label={`Switch to ${next}`} aria-keyshortcuts="T" title={`Switch to ${next} (T)`}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {theme === "light" ? (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        ) : (
          <path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M4.9 10.9l1.8 1.8M19.1 10.9l-1.8 1.8" />
        )}
      </svg>
      <kbd aria-hidden="true">T</kbd>
    </button>
  );
}
