import { create } from "zustand";
import { config } from "./config";

export type Theme = "light" | "dark";

const saved = (): Theme => {
  try {
    return localStorage.getItem(config.theme.storageKey) === "dark" ? "dark" : "light";
  } catch {
    return "light"; // storage can be blocked
  }
};

type State = { theme: Theme; toggleTheme: () => void };

export const useStore = create<State>((set, get) => ({
  theme: saved(),
  toggleTheme: () => {
    const theme = get().theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem(config.theme.storageKey, theme);
    } catch {
      // The choice still applies for this visit.
    }
    set({ theme });
  },
}));

const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => motion.matches;
