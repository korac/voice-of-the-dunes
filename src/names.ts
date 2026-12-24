export const names = {
  title: "The desert does not forgive",
  creature: "sandworm",
  device: "thumper",
  place: "Arrakis/Dune",
} as const;

/** The line for the result screen and for sharing. */
export const resultLine = (length: number, missed: boolean) => `${missed ? "Missed" : "Swallowed"} by a ${length} m ${names.creature}`;
