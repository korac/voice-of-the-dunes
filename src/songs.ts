import "./style.css";
import { config } from "./config";
import type { SongName } from "./song";

/** The list of songs, to listen to and to open in the game. For the development server only. */

const files = import.meta.glob<string>("./assets/music/*.aac", { query: "?url", import: "default", eager: true });
const main = document.querySelector("main")!;
const players: HTMLAudioElement[] = [];
const LEAD = 8;

for (const name of Object.keys(config.songs) as SongName[]) {
  const { title, peak } = config.songs[name];
  const url = files[`./assets/music/${name}.aac`];
  const row = document.createElement("article");
  row.innerHTML = `<div><h2>${title}</h2><button type="button" data-from="start">Play all</button><button type="button" data-from="peak">Play strongest part</button><a href="/?song=${name}">Open in the game</a></div><canvas width="1624" height="144"></canvas>`;
  main.append(row);
  const canvas = row.querySelector("canvas")!;
  const g = canvas.getContext("2d")!;
  void draw();

  async function draw() {
    const bytes = await (await fetch(url)).arrayBuffer();
    const sound = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(bytes);
    const audio = new Audio(URL.createObjectURL(await (await fetch(url)).blob()));
    players.push(audio);
    const jaws = sound.duration - config.music.jaws;
    const samples = sound.getChannelData(0);
    const bars = Array.from({ length: 406 }, (_, i) => {
      const size = Math.floor(samples.length / 406);
      let sum = 0;
      for (let k = 0; k < size; k += 4) sum += samples[i * size + k] ** 2;
      return Math.sqrt((sum * 4) / size);
    });
    const loudest = Math.max(...bars);
    const paint = () => {
      g.clearRect(0, 0, canvas.width, canvas.height);
      bars.forEach((b, i) => {
        const t = (i / bars.length) * sound.duration;
        g.globalAlpha = t < audio.currentTime ? 1 : 0.45;
        g.fillStyle = t >= jaws - peak && t < jaws ? "#ff8a1e" : "#fff";
        const tall = Math.max((b / loudest) * 140, 3);
        g.fillRect(i * 4, 72 - tall / 2, 3, tall);
      });
      if (!audio.paused) requestAnimationFrame(paint);
    };
    const buttons = row.querySelectorAll("button");
    const play = (from: number) => {
      for (const p of players) p.pause();
      audio.currentTime = from;
      void audio.play();
    };
    audio.onplay = paint;
    audio.onseeked = paint;
    audio.onpause = () => {
      paint();
      buttons[0].textContent = "Play all";
      buttons[1].textContent = "Play strongest part";
    };
    buttons.forEach((button) => {
      button.onclick = () => {
        if (button.textContent === "Stop") return audio.pause();
        play(button.dataset.from === "peak" ? jaws - peak - LEAD : 0);
        button.textContent = "Stop";
      };
    });
    canvas.onclick = (e) => play((e.offsetX / canvas.clientWidth) * sound.duration);
    paint();
  }
}
