import { config } from "../config";
import type { Ending } from "../game/round";

/** The pictures on the result screen, to choose from: the last thing seen, the scene from outside, and a drawing to scale. */
export type Design = "still" | "poster" | "chart";
export const designs: Design[] = ["poster", "still", "chart"];
const designNames: Record<Design, string> = { poster: "Poster", still: "Last thing you saw", chart: "To scale" };
/** A giant is seen from above instead. */
export const designName = (design: Design, ending?: Ending) => (design === "still" && ending === "below" ? "From above" : designNames[design]);

const asked = new URLSearchParams(window.location.search);
const wanted = asked.get("card");
const KEY = "desert.card";
/** The one chosen last time comes first. */
export function favourite(): Design {
  let last = wanted;
  try {
    last ??= localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked.
  }
  return designs.find((d) => d === last) ?? "poster";
}
export function remember(design: Design) {
  try {
    localStorage.setItem(KEY, design);
  } catch {
    // Then the choice holds for this round only.
  }
}

/** For trying the pictures out: `/?card=poster&worm=308` goes straight to the end of a round with one of that length. */
const { large, giant } = config.creature;
const length = import.meta.env.DEV ? Math.round(Number(asked.get("worm"))) : 0;
export const staged: { length: number; ending: Ending } | null =
  length >= config.creature.length[0] ? { length, ending: length >= giant.length[0] ? "below" : length >= large ? "swallowed" : "missed" } : null;
