import { create } from "zustand";
import { config } from "./config";
import { onRound, type Phase } from "./game/round";

export type Theme = "light" | "dark";

const saved = (): Theme => {
  try {
    return localStorage.getItem(config.theme.storageKey) === "dark" ? "dark" : "light";
  } catch {
    return "light"; // storage can be blocked
  }
};

type State = { theme: Theme; muted: boolean; phase: Phase; strikes: number; toggleTheme: () => void; toggleMute: () => void };

/** Only what the page itself shows. Everything that changes per frame lives in `round`. */
export const useStore = create<State>((set, get) => ({
  theme: saved(),
  muted: false,
  phase: "title",
  /** Fist strikes this round. */
  strikes: 0,
  toggleTheme: () => {
    const theme = get().theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem(config.theme.storageKey, theme);
    } catch {
      // The choice still applies for this visit.
    }
    set({ theme });
  },
  toggleMute: () => set({ muted: !get().muted }),
}));

onRound((e) => {
  if (e.type === "phase") useStore.setState(e.phase === "probe" ? { phase: e.phase, strikes: 0 } : { phase: e.phase });
  if (e.type === "strike") useStore.setState((s) => ({ strikes: s.strikes + 1 }));
});

const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => motion.matches;
