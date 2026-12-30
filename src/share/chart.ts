import { radiusOf } from "../game/strike";
import { inTwo, write } from "./card";
import { picture } from "./shape";

/** The creature under the sand, drawn to scale with things everybody knows standing on top of it. */

type Pen = CanvasRenderingContext2D;
/** Drawn from the ground up, in units of its own height. */
type Landmark = { name: string; tall: number; /** In heights. */ wide: number; draw: (g: Pen) => void };

const poly = (g: Pen, points: number[][]) => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, -y) : g.moveTo(x, -y)));
  g.closePath();
  g.fill();
};
/** The same on the left and on the right. */
const tower = (g: Pen, half: number[][]) => poly(g, [...half, ...half.map(([x, y]) => [-x, y]).reverse()]);

const person: Landmark = {
  name: "You", tall: 1.78, wide: 0.4,
  draw(g) {
    tower(g, [[0.15, 0], [0.12, 0.4], [0.13, 0.72], [0.05, 0.83]]);
    g.beginPath();
    g.arc(0, -0.91, 0.085, 0, 7);
    g.fill();
  },
};
const landmarks: Landmark[] = [
  {
    name: "Double-decker bus", tall: 4.4, wide: 2.55,
    draw(g) {
      g.beginPath();
      g.roundRect(-1.27, -1, 2.54, 0.88, 0.09);
      g.fill();
      for (const x of [-0.8, 0.8]) {
        g.beginPath();
        g.arc(x, -0.12, 0.12, 0, 7);
        g.fill();
      }
      g.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 6; i++) for (const y of [0.92, 0.5]) g.fillRect(-1.17 + i * 0.4, -y, 0.33, 0.2);
      g.globalCompositeOperation = "source-over";
    },
  },
  {
    name: "House", tall: 9, wide: 1.4,
    draw(g) {
      poly(g, [[-0.55, 0], [-0.55, 0.58], [-0.68, 0.55], [0, 1], [0.3, 0.8], [0.3, 0.95], [0.42, 0.95], [0.42, 0.72], [0.68, 0.55], [0.55, 0.58], [0.55, 0]]);
      g.globalCompositeOperation = "destination-out";
      for (const x of [-0.4, 0.18]) g.fillRect(x, -0.45, 0.22, 0.2);
      g.globalCompositeOperation = "source-over";
    },
  },
  {
    name: "Arc de Triomphe", tall: 50, wide: 0.92,
    draw(g) {
      g.fillRect(-0.42, -1, 0.84, 1);
      g.fillRect(-0.45, -0.76, 0.9, 0.05);
      g.globalCompositeOperation = "destination-out";
      g.fillRect(-0.145, -0.44, 0.29, 0.45);
      g.beginPath();
      g.arc(0, -0.44, 0.145, 0, 7);
      g.fill();
      g.globalCompositeOperation = "source-over";
    },
  },
  {
    name: "Leaning Tower of Pisa", tall: 56, wide: 0.4,
    draw(g) {
      g.save();
      g.rotate(0.07);
      g.fillRect(-0.14, -0.88, 0.28, 0.9);
      g.fillRect(-0.1, -1, 0.2, 0.13);
      g.globalCompositeOperation = "destination-out";
      for (let i = 1; i < 8; i++) g.fillRect(-0.14, -0.11 * i, 0.28, 0.012);
      g.restore();
      g.globalCompositeOperation = "source-over";
    },
  },
  {
    name: "Statue of Liberty", tall: 93, wide: 0.42,
    draw(g) {
      tower(g, [[0.21, 0], [0.21, 0.09], [0.13, 0.12], [0.11, 0.42], [0.13, 0.45], [0.13, 0.5]]);
      tower(g, [[0.085, 0.49], [0.075, 0.62], [0.062, 0.78], [0.02, 0.82]]);
      poly(g, [[0.03, 0.75], [0.062, 0.78], [0.092, 0.945], [0.07, 0.945]]);
      poly(g, [[0.06, 0.945], [0.105, 0.945], [0.095, 0.965], [0.085, 1], [0.072, 0.965]]);
      poly(g, [[-0.055, 0.78], [-0.1, 0.68], [-0.07, 0.65], [-0.03, 0.7]]);
      g.beginPath();
      g.arc(0, -0.845, 0.028, 0, 7);
      g.fill();
      for (let i = -3; i <= 3; i++) poly(g, [[Math.sin(i * 0.38) * 0.02 - 0.006, 0.86], [Math.sin(i * 0.38) * 0.065, 0.86 + Math.cos(i * 0.38) * 0.045], [Math.sin(i * 0.38) * 0.02 + 0.006, 0.86]]);
    },
  },
  {
    name: "Eiffel Tower", tall: 330, wide: 0.4,
    draw(g) {
      tower(g, [[0.19, 0], [0.135, 0.09], [0.1, 0.175], [0.062, 0.35], [0.03, 0.6], [0.014, 0.84], [0.014, 0.9], [0.003, 0.92], [0.002, 1]]);
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.ellipse(0, 0, 0.115, 0.125, 0, 0, 7);
      g.fill();
      tower(g, [[0.055, 0.2], [0.03, 0.335]]);
      tower(g, [[0.026, 0.37], [0.008, 0.62]]);
      g.globalCompositeOperation = "source-over";
      g.fillRect(-0.118, -0.182, 0.236, 0.022);
      g.fillRect(-0.07, -0.358, 0.14, 0.016);
    },
  },
  {
    name: "Burj Khalifa", tall: 828, wide: 0.24,
    draw(g) {
      tower(g, [[0.085, 0], [0.085, 0.12], [0.07, 0.12], [0.07, 0.26], [0.056, 0.26], [0.056, 0.4], [0.043, 0.4], [0.043, 0.52], [0.031, 0.52], [0.031, 0.62], [0.019, 0.62], [0.019, 0.72], [0.009, 0.72], [0.007, 0.8], [0.002, 0.86], [0.001, 1]]);
    },
  },
];

/** Landmarks have holes, so each is drawn on a sheet of its own. */
function stamp(g: Pen, { draw, tall, wide }: Landmark, x: number, ground: number, scale: number, color: string) {
  const h = Math.max(tall * scale, 1);
  const own = document.createElement("canvas");
  own.width = Math.ceil(h * wide * 1.3) + 8;
  own.height = Math.ceil(h) + 8;
  const o = own.getContext("2d")!;
  o.translate(own.width / 2, own.height - 2);
  o.scale(h, h);
  o.fillStyle = color;
  draw(o);
  g.drawImage(own, x - own.width / 2, ground - own.height + 2);
}

export function drawChart(g: Pen, { length, line, title, night }: { length: number; line: string; title: string; night: boolean }) {
  const sky = g.createLinearGradient(0, 0, 0, picture.height);
  const colors = night ? ["#070b1f", "#1a2040", "#3a3550"] : ["#5e1407", "#b8380b", "#f08a24"];
  colors.forEach((c, i) => sky.addColorStop(i * 0.33, c));
  g.fillStyle = sky;
  g.fillRect(0, 0, picture.width, picture.height);
  const ink = night ? "#05060f" : "#200a05";

  const left = 90;
  const long = picture.width - 2 * left;
  const scale = long / length;
  const thick = radiusOf(length) * scale;
  const { tall } = picture;
  const surface = tall ? 1040 : 548;

  if (night) {
    g.fillStyle = "#fff";
    // Always the same stars.
    for (let i = 0; i < 260; i++) {
      const [a, b, c] = [0.754877, 0.569841, 0.381966].map((k) => (i * k) % 1);
      g.globalAlpha = 0.15 + 0.6 * c * c;
      g.fillRect(a * picture.width, b * surface, 1.2 + 1.2 * c, 1.2 + 1.2 * c);
    }
    g.globalAlpha = 1;
  }
  g.fillStyle = night ? "#e4e6ee" : "#ffe9c4";
  g.beginPath();
  g.arc(tall ? 235 : 1475, tall ? 250 : 170, (night ? 34 : 70) * (tall ? 1.25 : 1), 0, 7);
  g.fill();

  // Dunes in the distance, then the sand, cut open.
  const dunes = (base: number, high: number, color: string, turn: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, picture.height);
    for (let x = 0; x <= picture.width; x += 8) g.lineTo(x, base - high * Math.abs(Math.sin(x / 260 + turn)) ** 1.6 - 0.4 * high * Math.sin(x / 610 + turn));
    g.lineTo(picture.width, picture.height);
    g.fill();
  };
  dunes(surface - 14, 70, night ? "#232743" : "#a5380f", 0.6);
  dunes(surface - 4, 34, night ? "#1c1f37" : "#872b0c", 2.2);
  const sand = g.createLinearGradient(0, surface, 0, picture.height);
  sand.addColorStop(0, night ? "#4a4c66" : "#c9762f");
  sand.addColorStop(1, night ? "#23243a" : "#6b2b10");
  g.fillStyle = sand;
  g.fillRect(0, surface, picture.width, picture.height - surface);

  // The biggest things that fit, spread over its length.
  // A wide one carries its name on itself, so it may reach higher.
  const inside = (l: Landmark) => l.wide > 0.8 && l.tall * scale > 400;
  const fitting = landmarks.filter((l) => l.tall * scale < (tall ? 830 : inside(l) ? 480 : 455) && l.tall * scale > 42).slice(tall ? -2 : -3);
  const places = tall ? [0.42, 0.78] : [0.3, 0.55, 0.79];
  const label = (text: string, x: number, y: number) => {
    g.fillStyle = "#fff";
    write(g, text, x, y, 420, tall ? 30 : 24, 0.4);
  };
  const tiny = person.tall * scale;
  const you = left + long * 0.1;
  if (tiny < 4) {
    // To scale as well, but never less than two pixels, or there would be nothing to point at.
    const tall = Math.max(tiny, 2);
    g.fillStyle = ink;
    g.fillRect(you - 1, surface - tall, 2, tall);
  } else stamp(g, person, you, surface + 1, scale, ink);
  const tip = surface - Math.max(tiny, 2) - 7;
  label(tiny < 6 ? "You (yes, that dot)" : "You", you, tip - 46);
  g.strokeStyle = "#fff";
  g.lineWidth = 2.5;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  g.moveTo(you, tip - 34);
  g.lineTo(you, tip);
  g.moveTo(you - 7, tip - 8);
  g.lineTo(you, tip);
  g.lineTo(you + 7, tip - 8);
  g.stroke();
  fitting.forEach((l, i) => {
    const x = left + long * places[i];
    stamp(g, l, x, surface + 1, scale, ink);
    label(`${l.name}, ${Math.round(l.tall)} m`, x, surface - l.tall * scale + (inside(l) ? 118 : -18));
  });

  // The creature: a thick body, tapering to the tail, its mouth open on the left.
  const middle = surface + 22 + thick;
  const half = (k: number) => thick * (k < 0.04 ? 1.06 - 2 * k : 1 - 0.02 * Math.sin(k * 150)) * Math.sqrt(1 - Math.max(0, (k - 0.35) / 0.65) ** 2.2);
  const wave = (k: number) => Math.sin(k * 9) * 5 * k;
  g.fillStyle = ink;
  g.beginPath();
  for (let i = 0; i <= 300; i++) g.lineTo(left + (i / 300) * long, middle + wave(i / 300) - half(i / 300));
  for (let i = 300; i >= 0; i--) g.lineTo(left + (i / 300) * long, middle + wave(i / 300) + half(i / 300));
  g.fill();
  g.strokeStyle = night ? "rgb(150 160 200 / 0.35)" : "rgb(255 170 90 / 0.35)";
  g.lineWidth = 1.5;
  for (let k = 0.03; k < 0.97; k += Math.max((thick * 0.3) / long, 0.004)) {
    const x = left + k * long;
    const h = half(k) * 0.94;
    g.beginPath();
    g.moveTo(x, middle + wave(k) - h);
    g.quadraticCurveTo(x + thick * 0.22, middle + wave(k), x, middle + wave(k) + h);
    g.stroke();
  }
  g.fillStyle = night ? "#8f8a92" : "#e0a469";
  g.beginPath();
  g.ellipse(left + 1, middle, thick * 0.3, thick * 1.02, 0, 0, 7);
  g.fill();
  g.fillStyle = "#050202";
  g.beginPath();
  g.ellipse(left - thick * 0.02, middle, thick * 0.2, thick * 0.72, 0, 0, 7);
  g.fill();

  // Its length, measured.
  const rule = middle + thick + 24;
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(left, rule);
  g.lineTo(left + long, rule);
  for (const x of [left, left + long]) {
    g.moveTo(x, rule - 9);
    g.lineTo(x, rule + 9);
  }
  g.stroke();
  if (tall) return inTwo(g, line, title);
  write(g, line, picture.width / 2, picture.height - 112, 420, 56, 0.8);
  g.globalAlpha = 0.85;
  write(g, title, picture.width / 2, picture.height - 68, 400, 23, 4);
  g.globalAlpha = 1;
}
