import { config } from "./config";

export type SongName = keyof typeof config.songs;

const names = Object.keys(config.songs) as SongName[];
const LAST = "desert.song";

/** Each song has its own page, `/?song=song-2`. All of them: `/songs.html`, on the development server. */
const asked = new URLSearchParams(window.location.search).get("song");
export const picked = names.find((name) => name === asked) ?? null;

/** The one the worm comes to. */
export let songName: SongName;
export let song: (typeof config.songs)[SongName];

/** Another one for the next round, never the same twice in a row, not even after a reload. */
export function nextSong() {
  let last: string | null = songName ?? null;
  try {
    last ??= localStorage.getItem(LAST);
  } catch {
    // Without storage any song may come first.
  }
  const others = names.filter((name) => name !== last);
  songName = picked ?? others[Math.floor(Math.random() * others.length)];
  song = config.songs[songName];
  try {
    localStorage.setItem(LAST, songName);
  } catch {
    // Then it is only remembered until the page closes.
  }
}
nextSong();
