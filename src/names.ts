import { config } from "./config";

export const names = {
  title: "The Voice of the Dunes",
  creature: "sandworm",
  /** One of the ancients: rare, and thousands of metres long. */
  giant: "grandfather worm",
  device: "thumper",
  place: "Arrakis/Dune",
} as const;

/** Where the game lives. */
export const domain = "voiceofthedunes.art";

/** For search results and link previews. */
export const description = `Knock on the sand. Plant the ${names.device}. Wait for the ${names.creature}.`;

/** The line for the result screen and for sharing. */
export const resultLine = (length: number, missed: boolean) => {
  const size = `${length.toLocaleString("en")} m`;
  if (length >= config.creature.giant.length[0]) return `Woke a ${size} ${names.giant}`;
  return `${missed ? "Spared" : "Claimed"} by a ${size} ${names.creature}`;
};
