import { count } from ".";
import { onRound, round, type Ending } from "../game/round";
import type { Design } from "../share/design";
import { songName } from "../song";
import { useStore, type Result } from "../state";

/** What is counted while playing. Apart from the rest, so a browser that cannot draw the game does not load it. */

const endings: Record<Ending, string> = { swallowed: "claimed", missed: "spared", below: "grandfather" };
const worm = ({ length, ending }: Result) => ({ worm_length: length, ending: endings[ending] });

let rounds = 0;
const soFar = () => ({
  round_number: rounds,
  knocks: useStore.getState().strikes,
  hollowness: Math.round(round.device!.resonance * 100) / 100,
});

useStore.subscribe((now, before) => {
  if (now.entered && !before.entered) count("game_entered");
});

onRound((e) => {
  if (e.type === "plant") count("device_planted", soFar());
  if (e.type !== "phase") return;
  if (e.phase === "probe") count("round_started", { round_number: ++rounds });
  if (e.phase === "wait") count("device_wound", { round_number: rounds });
  if (e.phase === "result") {
    const { theme, music, sounds } = useStore.getState();
    count("round_finished", {
      ...soFar(),
      ...worm(round.creature!),
      song: songName,
      time_of_day: theme === "dark" ? "night" : "day",
      music_on: music,
      sounds_on: sounds,
      duration: Math.round(round.seconds),
    });
  }
});

/** `picture` is null for a post without one. */
export const countPicture = (what: "shared" | "saved", picture: Design | null, result: Result) => count(`picture_${what}`, { picture, ...worm(result) });
