import drumsUrl from "../assets/music/drums.aac?url";
import quietUrl from "../assets/music/quiet.aac?url";
import { MathUtils } from "three";
import { config } from "../config";
import { song, songName } from "../song";
import type { Kit } from "./kit";

const files = import.meta.glob<string>("../assets/music/*.aac", { query: "?url", import: "default", eager: true });
const M = config.music;
const { clamp } = MathUtils;
/** How loud a song is at its peak. */
const FULL = 1.2;

/**
 * Drums on the welcome screen. A song that follows the round: it is played from wherever it has
 * to start for its strongest part to fall together with the jaws. And something quiet for players
 * who take their time with the sand.
 */
export function createMusic(kit: Kit, out: AudioNode) {
  const { ctx } = kit;
  const load = async (url: string) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  /** The song of this round, once it is here. */
  let recording: AudioBuffer | null = null;
  let wanted: string | null = null;
  let quiet: AudioBuffer | null = null;
  let fetchingQuiet = false;
  // Without music the game is still the game.
  const drums = load(drumsUrl).catch(() => null);
  const fetchSong = async () => {
    const name = songName;
    if (name === wanted) return;
    wanted = name;
    recording = null;
    const buffer = await load(files[`../assets/music/${name}.aac`]).catch(() => null);
    if (name !== wanted) return;
    recording = buffer;
    // Another try next round.
    if (!buffer) wanted = null;
  };
  void drums.then(fetchSong);

  /** Steps back under every hit of the device. */
  const under = kit.gain(1, out);
  /** From far away, over the dunes, to right here. */
  const distance = kit.filter("lowpass", 1200, 0.3, under);
  const swell = kit.gain(0, distance);

  type Playing = { source: AudioBufferSourceNode; level: GainNode; /** What the context's clock said at the start of the recording. */ zero: number };
  const play = (buffer: AudioBuffer, from: number, to: AudioNode, fade: number): Playing => {
    const now = ctx.currentTime;
    const level = kit.gain(0, to);
    level.gain.setValueAtTime(0, now);
    level.gain.setTargetAtTime(1, now, fade / 4);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(level);
    source.start(now, from);
    return { source, level, zero: now - from };
  };
  const stop = (p: Playing | null, seconds: number) => {
    if (!p) return null;
    const now = ctx.currentTime;
    p.level.gain.cancelScheduledValues(now);
    p.level.gain.setTargetAtTime(0, now, seconds / 4);
    p.source.stop(now + seconds);
    return null;
  };

  let welcome: Playing | null = null;
  let playing: Playing | null = null;
  let idling: Playing | null = null;
  let welcoming = false;

  return {
    /** Two great swells, again and again, until the round begins. */
    async welcome() {
      if (welcoming) return;
      welcoming = true;
      const buffer = await drums;
      if (!buffer || !welcoming) return;
      welcome = play(buffer, 0, kit.gain(1.3, out), 0.01);
      welcome.source.loop = true;
    },
    /** A new round: quiet, for listening to the sand. Its song has until the worm comes to get here. */
    hush() {
      welcoming = false;
      welcome = stop(welcome, 3);
      playing = stop(playing, 0.6);
      if (!quiet) fetchingQuiet = false;
      void fetchSong();
    },
    /** Safe to call every frame. The quiet piece is the biggest of all files, so only those who may hear it load it. */
    async prepareIdle() {
      if (quiet || fetchingQuiet) return;
      fetchingQuiet = true;
      // After a failure the next round tries again, not the next frame.
      quiet = await load(quietUrl).catch(() => null);
    },
    /** Safe to call every frame. On: the player takes their time to get the device going. */
    idle(on: boolean) {
      if (on && !idling && quiet) {
        idling = play(quiet, 0, kit.gain(M.idle.gain, under), M.idle.fadeIn);
        idling.source.loop = true;
      } else if (!on) idling = stop(idling, M.idle.fadeOut);
    },
    /** Called every frame. `left`: seconds until the jaws meet. `whole`: how many there were when the music was to begin. */
    follow(left: number, whole: number) {
      if (!recording || ctx.state !== "running") return;
      const longest = recording.duration - M.jaws;
      const at = longest - left;
      if (at < 0 || at >= recording.duration) return;
      const now = ctx.currentTime;
      // The picture keeps the time. After a hiccup the song jumps to where it should be.
      if (!playing || Math.abs(now - playing.zero - at) > 0.12) {
        if (playing) stop(playing, 0.08);
        else swell.gain.cancelScheduledValues(now).setValueAtTime(0, now);
        playing = play(recording, at, swell, 0.03);
      }
      const grown = clamp((whole - left) / (whole - song.peak), 0, 1);
      const fade = clamp((Math.min(whole, longest) - left) / M.fadeIn, 0, 1) ** 2;
      swell.gain.setTargetAtTime(fade * song.quiet * (FULL / song.quiet) ** grown, now, 0.12);
      distance.frequency.setTargetAtTime(1200 * (20000 / 1200) ** (grown * grown), now, 0.12);
    },
    duck() {
      const now = ctx.currentTime;
      under.gain.setTargetAtTime(0.5, now, 0.008);
      under.gain.setTargetAtTime(1, now + 0.16, 0.14);
    },
  };
}
