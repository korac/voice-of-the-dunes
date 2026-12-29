import { create } from "zustand";
import { config } from "./config";
import { onRound, round, type Ending, type Phase } from "./game/round";
import type { Design } from "./share/design";

export type Theme = "light" | "dark";

const saved = (): Theme => {
  try {
    return localStorage.getItem(config.theme.storageKey) === "dark" ? "dark" : "light";
  } catch {
    return "light"; // storage can be blocked
  }
};

export type Card = { design: Design; blob: Blob; url: string };
export type Result = { length: number; ending: Ending };

type State = { theme: Theme; /** On or off. `sounds` is everything but the music. */ music: boolean; sounds: boolean; entered: boolean; phase: Phase; strikes: number; result: Result | null; clip: Blob | null; /** The pictures of the last round, once they are made. */ cards: Card[]; toggleTheme: () => void; toggleMusic: () => void; toggleSounds: () => void };

/** Only what the page itself shows. Everything that changes per frame lives in `round`. */
export const useStore = create<State>((set, get) => ({
  theme: saved(),
  music: true,
  sounds: true,
  /** The first click, or Enter, starts the drums. The next one starts the round. */
  entered: false,
  phase: "title",
  /** Fist strikes this round. */
  strikes: 0,
  result: null,
  /** The end of the last round, once recorded. */
  clip: null,
  cards: [],
  toggleTheme: () => {
    const theme = get().theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem(config.theme.storageKey, theme);
    } catch {
      // The choice still applies for this visit.
    }
    set({ theme });
  },
  toggleMusic: () => set({ music: !get().music }),
  toggleSounds: () => set({ sounds: !get().sounds }),
}));

onRound((e) => {
  if (e.type === "phase") {
    const { phase } = e;
    if (phase === "probe") useStore.setState({ phase, strikes: 0 });
    else if (phase === "result") useStore.setState({ phase, result: { length: round.creature!.length, ending: round.creature!.ending } });
    else useStore.setState({ phase });
  }
  if (e.type === "strike") useStore.setState((s) => ({ strikes: s.strikes + 1 }));
});

const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => motion.matches;
