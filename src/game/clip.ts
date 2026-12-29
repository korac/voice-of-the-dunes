import { clipSound } from "../audio";
import { config } from "../config";
import { names } from "../names";
import { useStore } from "../state";
import { onRound, round } from "./round";
import { approachSeconds } from "./strike";

/**
 * Records the last seconds of every round. The end of a strike is known before it
 * starts, so one recording per round, started at the right moment, is enough.
 */

const SECONDS = 8;
const TYPES = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
const type =
  typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)
    ? undefined
    : TYPES.find((t) => MediaRecorder.isTypeSupported(t));

let recorder: MediaRecorder | null = null;
export const recording = () => recorder?.state === "recording";
/** The browser could not do it after all: do not try again. */
let broken = false;

function record(canvas: HTMLCanvasElement) {
  const stream = canvas.captureStream(60);
  const sound = clipSound();
  if (sound) stream.addTrack(sound);
  const parts: Blob[] = [];
  const r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14e6, audioBitsPerSecond: 160e3 });
  r.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
  r.onstop = () => {
    stream.getVideoTracks().forEach((t) => t.stop());
    if (r === recorder && parts.length) useStore.setState({ clip: new Blob(parts, { type: type!.split(";")[0] }) });
  };
  r.start();
  return r;
}

/** Called every frame. */
export function updateClip(canvas: HTMLCanvasElement) {
  if (!type || broken || recorder || !round.creature) return;
  const { ending } = round.creature;
  const S = config.strike;
  // The slowest ending gets a longer clip.
  const lead = Math.max(SECONDS, S[ending] + S.after[ending] + 1) - S[ending] - S.after[ending];
  const due = (round.phase === "strike" && round.time >= -lead) || (round.phase === "approach" && round.time >= approachSeconds(ending) - lead);
  if (!due) return;
  try {
    recorder = record(canvas);
  } catch {
    broken = true;
  }
}

onRound((e) => {
  if (e.type !== "phase") return;
  if (e.phase === "result" && recording()) recorder!.stop();
  if (e.phase === "probe") {
    recorder = null;
    useStore.setState({ clip: null });
  }
});

export const saveClip = saveFile;
export function saveFile(file: Blob, line: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `${names.title}, ${line}.${file.type.includes("png") ? "png" : file.type.includes("mp4") ? "mp4" : "webm"}`.replace(/[\s,]+/g, "-").toLowerCase();
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
