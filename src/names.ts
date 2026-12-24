export const names = {
  title: "The desert does not forgive",
  creature: "sandworm",
  device: "thumper",
  place: "Arrakis/Dune",
} as const;

/** For search results and link previews. */
export const description = `Knock on the sand. Plant the ${names.device}. Wait for the ${names.creature}.`;

/** The line for the result screen and for sharing. */
export const resultLine = (length: number, missed: boolean) => `${missed ? "Missed" : "Swallowed"} by a ${length} m ${names.creature}`;
