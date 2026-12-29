import { config } from "../config";
import { picked, type SongName } from "../song";

const names = Object.keys(config.songs) as SongName[];
const step = (by: number) => names[(names.indexOf(picked!) + by + names.length) % names.length];

/** On the page of a single song: which one it is, and the way to the others. */
export function SongLabel() {
  if (!picked) return null;
  return (
    <nav className="song" aria-label="Songs">
      <a href={`/?song=${step(-1)}`} aria-label="Previous song">‹</a>
      <a href="/songs.html">{config.songs[picked].title}</a>
      <a href={`/?song=${step(1)}`} aria-label="Next song">›</a>
    </nav>
  );
}
