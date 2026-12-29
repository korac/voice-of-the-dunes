import type * as THREE from "three";
import { config } from "../config";
import { names, resultLine } from "../names";
import { onRound, round } from "../game/round";
import { useStore } from "../state";
import { withAbove } from "./above";
import { drawChart } from "./chart";
import { type Design, designs } from "./design";
import { drawFrame } from "./frame";
import { withPoster } from "./poster";

/**
 * The pictures on the result screen, to be saved and posted. They are taken from the running
 * scene: right after a frame is drawn, the canvas still holds it.
 */

export const WIDTH = 1600;
export const HEIGHT = 900;
export type View = { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; /** Draws a frame, as the player sees it or with this much light. */ draw: (light?: number) => void };

/** When the last thing seen is at its best, in seconds of the strike, counted from its end or its closest. */
const MOMENT = { swallowed: -0.75, missed: -0.06 };

let still: HTMLCanvasElement | null = null;
let made = false;

function sheet() {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

/** The middle of the game's canvas, as much of it as fits the picture's shape. `extra`: light added to it, as a share of its own. */
function copy(from: HTMLCanvasElement, extra = 0) {
  const to = sheet();
  const g = to.getContext("2d")!;
  const scale = Math.max(WIDTH / from.width, HEIGHT / from.height);
  const [w, h] = [from.width * scale, from.height * scale];
  g.imageSmoothingQuality = "high";
  g.drawImage(from, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
  if (extra) {
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = extra;
    g.drawImage(from, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
  }
  return to;
}

export const face = (weight: number, size: number) => `${weight} ${size}px "Josefin Sans", Futura, sans-serif`;
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, weight: number, size: number, spacing = 0, align: CanvasTextAlign = "center") {
  g.font = face(weight, size);
  g.textAlign = align;
  g.textBaseline = "alphabetic";
  // Safari draws without the spacing until version 18.
  if ("letterSpacing" in g) g.letterSpacing = `${spacing}px`;
  g.fillText(text, align === "center" ? x + spacing / 2 : x, y);
}
const title = names.title.replace(/\b\w/g, (c) => c.toUpperCase());

/** Like a frame of a film, with its subtitle. */
function captionStill(g: CanvasRenderingContext2D, line: string) {
  const [above, below] = [66, 172];
  g.fillStyle = "#000";
  g.fillRect(0, 0, WIDTH, above);
  g.fillRect(0, HEIGHT - below, WIDTH, below);
  g.fillStyle = "#fff";
  write(g, line, WIDTH / 2, HEIGHT - 104, 400, 46, 0.8);
  g.globalAlpha = 0.75;
  write(g, title, WIDTH / 2, HEIGHT - 64, 400, 24, 4);
  g.globalAlpha = 1;
}

/** Like the bottom of a film poster. */
function captionPoster(g: CanvasRenderingContext2D, line: string) {
  const shade = g.createLinearGradient(0, HEIGHT - 360, 0, HEIGHT);
  shade.addColorStop(0, "rgb(0 0 0 / 0)");
  shade.addColorStop(1, "rgb(0 0 0 / 0.72)");
  g.fillStyle = shade;
  g.fillRect(0, HEIGHT - 360, WIDTH, 360);
  g.fillStyle = "#fff";
  write(g, line, WIDTH / 2, HEIGHT - 122, 420, 66, 1);
  g.globalAlpha = 0.85;
  write(g, title, WIDTH / 2, HEIGHT - 72, 400, 27, 5);
  g.globalAlpha = 1;
}

async function finish(sheets: Record<Design, HTMLCanvasElement>) {
  const c = round.creature!;
  const { length, ending } = c;
  const line = resultLine(length, ending === "missed");
  const night = useStore.getState().theme === "dark";
  await Promise.all([document.fonts.load(face(400, 40)), document.fonts.load(face(600, 40))]).catch(() => {});
  const pictures = await Promise.all(
    designs.map(async (design) => {
      const g = sheets[design].getContext("2d")!;
      if (design === "chart") drawChart(g, { length, line, title, night });
      else (design === "still" ? captionStill : captionPoster)(g, line);
      drawFrame(g, night);
      const blob = await new Promise<Blob | null>((done) => sheets[design].toBlob(done, "image/png"));
      return blob && { design, blob, url: URL.createObjectURL(blob) };
    }),
  );
  const cards = pictures.filter((p) => p !== null);
  // Someone may be on to the next round already.
  if (round.phase === "result" && round.creature === c) useStore.setState({ cards });
  else for (const { url } of cards) URL.revokeObjectURL(url);
}

/** Called right after every frame. */
export function takeCard(view: View) {
  const c = round.creature;
  if (!c || made) return;
  // Whoever falls into a giant sees next to nothing of it. That one is taken from above, afterwards.
  if (!still && round.phase === "strike" && c.ending !== "below") {
    const end = c.ending === "missed" ? c.strike.close : config.strike[c.ending];
    if (round.time >= end + MOMENT[c.ending]) still = copy(view.gl.domElement, useStore.getState().theme === "dark" ? 0.35 : 0.6);
  }
  if (round.phase !== "result") return;
  made = true;
  let poster = sheet();
  // Posts are looked at small, and by daylight.
  const light = useStore.getState().theme === "dark" ? 1.5 : 1.9;
  withPoster(view, c, () => {
    view.draw(light);
    poster = copy(view.gl.domElement);
  });
  if (c.ending === "below")
    withAbove(view, c, () => {
      view.draw(light);
      still = copy(view.gl.domElement);
    });
  // The player never sees it happen: the same frame is drawn again as it was.
  view.draw();
  void finish({ poster, still: still ?? sheet(), chart: sheet() });
}

onRound((e) => {
  if (e.type !== "phase" || e.phase !== "probe") return;
  still = null;
  made = false;
  const { cards } = useStore.getState();
  setTimeout(() => cards.forEach(({ url }) => URL.revokeObjectURL(url)), 2000);
  useStore.setState({ cards: [] });
});
