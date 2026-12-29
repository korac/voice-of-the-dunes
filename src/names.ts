import { config } from "./config";

export const names = {
  title: "The desert does not forgive",
  creature: "sandworm",
  /** One of the ancients: rare, and thousands of metres long. */
  giant: "grandfather worm",
  device: "thumper",
  place: "Arrakis/Dune",
} as const;

/** For search results and link previews. */
export const description = `Knock on the sand. Plant the ${names.device}. Wait for the ${names.creature}.`;

/** The line for the result screen and for sharing. */
export const resultLine = (length: number, missed: boolean) => {
  const giant = length >= config.creature.giant.length[0];
  return `${missed ? "Missed" : "Swallowed"} by a ${length.toLocaleString("en")} m ${giant ? names.giant : names.creature}`;
};
