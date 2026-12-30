import { picture } from "./shape";

/** A thin frame of sand and sky, a little inside the edge of the picture. */

/** From the edge of the picture. Whatever is written stays further in. */
export const INSET = 32;
const CORNER = 46;
const GAP = 9;

export function drawFrame(g: CanvasRenderingContext2D, night: boolean) {
  const color = night ? "#c9d2ee" : "#ffd9a0";
  g.save();
  g.strokeStyle = g.fillStyle = color;
  g.shadowColor = "rgb(0 0 0 / 0.6)";
  g.shadowBlur = 8;
  const [r, b] = [picture.width - INSET, picture.height - INSET];
  const [cx, cy] = [picture.width / 2, picture.height / 2];

  /** Straight sides, corners scooped out. Open in the middle of the top and the bottom. */
  const line = (by: number, width: number, alpha: number, open: number) => {
    const [x0, y0, x1, y1] = [INSET + by, INSET + by, r - by, b - by];
    const c = CORNER;
    g.lineWidth = width;
    g.globalAlpha = alpha;
    g.beginPath();
    for (const [side, from] of [[-1, x0], [1, x1]] as const) {
      g.moveTo(cx + side * open, y0);
      g.lineTo(from - side * c, y0);
      g.arc(from, y0, c, side < 0 ? 0 : Math.PI, Math.PI / 2, side > 0);
      g.lineTo(from, y1 - c);
      g.arc(from, y1, c, -Math.PI / 2, side < 0 ? 0 : -Math.PI, side > 0);
      g.lineTo(cx + side * open, y1);
    }
    g.stroke();
  };
  line(0, 3, 0.95, 74);
  line(GAP, 1.2, 0.6, 74);

  g.globalAlpha = 0.95;
  // In every corner a moon, or the sun, behind the curve of a dune.
  for (const x of [INSET, r]) for (const y of [INSET, b]) {
    g.beginPath();
    g.arc(x + (x < cx ? 13 : -13), y + (y < cy ? 13 : -13), 5.5, 0, 7);
    g.fill();
  }
  // Top: the sun, with the two moons in front of it.
  g.save();
  g.translate(cx, INSET + 4);
  const own = document.createElement("canvas");
  own.width = own.height = 64;
  const o = own.getContext("2d")!;
  o.fillStyle = color;
  o.beginPath();
  o.arc(32, 32, 15, 0, 7);
  o.fill();
  o.globalCompositeOperation = "destination-out";
  for (const [x, y, size] of [[0.51, 0.58, 1.13], [-0.54, -0.76, 0.37]]) {
    o.beginPath();
    o.arc(32 + x * 15, 32 + y * 15, size * 15, 0, 7);
    o.fill();
  }
  g.drawImage(own, -28, -29);
  g.restore();
  for (const side of [-1, 1]) {
    // Rays of three lengths beside it,
    g.lineWidth = 2;
    for (const [i, long] of [18, 12, 6].entries()) {
      g.beginPath();
      g.moveTo(cx + side * (34 + i * 11), INSET + 4 - long / 2);
      g.lineTo(cx + side * (34 + i * 11), INSET + 4 + long / 2);
      g.stroke();
    }
  }
  // and at the bottom the crests of three dunes, one behind the other.
  g.lineWidth = 2.4;
  for (const [x, wide, high] of [[-30, 44, 11], [30, 44, 11], [0, 62, 19]]) {
    g.beginPath();
    g.moveTo(cx + x - wide / 2, b + 3);
    g.quadraticCurveTo(cx + x - wide * 0.12, b + 1, cx + x + wide * 0.06, b + 3 - high);
    g.quadraticCurveTo(cx + x + wide * 0.16, b - 1, cx + x + wide / 2, b + 3);
    g.stroke();
  }
  g.restore();
}
