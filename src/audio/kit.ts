/** Small building blocks for synthesised sound. They take any context, so they can also be rendered offline. */

export type Kit = ReturnType<typeof createKit>;

type Tone = {
  at: number; from: number; to?: number; /** Seconds to slide between them. */ slide?: number;
  gain: number; attack?: number; decay: number; type?: OscillatorType; /** Ends here, however long the decay. */ stop?: number; out: AudioNode;
};
type Burst = {
  at: number; gain: number; attack?: number; decay: number; stop?: number; out: AudioNode; color?: "white" | "brown";
  filter: BiquadFilterType; freq: number; to?: number; q?: number;
};

export function createKit(ctx: BaseAudioContext) {
  const noise = (color: "white" | "brown", seconds: number) => {
    const buffer = ctx.createBuffer(1, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate);
    const d = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = color === "white" ? white : last * 3.5;
    }
    // Blend the end into the start, so loops have no seam.
    const n = Math.floor(0.05 * ctx.sampleRate);
    for (let i = 0; i < n; i++) d[d.length - n + i] = d[d.length - n + i] * (1 - i / n) + d[i] * (i / n);
    return buffer;
  };
  const buffers = { white: noise("white", 3.1), brown: noise("brown", 4.3) };

  const gain = (value: number, out?: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = value;
    if (out) g.connect(out);
    return g;
  };
  const filter = (type: BiquadFilterType, freq: number, q: number, out: AudioNode) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(out);
    return f;
  };
  /** Soft clipping. Adds the overtones that let small speakers suggest deep bass. */
  const drive = (amount: number, out: AudioNode) => {
    const s = ctx.createWaveShaper();
    // Slightly lopsided, for even overtones as well as odd ones.
    s.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i / 512 - 1) * amount;
      return (Math.tanh(x + 0.25) - Math.tanh(0.25)) / Math.tanh(amount);
    });
    // Lift the range that laptop speakers can still play.
    const voice = filter("peaking", 430, 0.45, out);
    voice.gain.value = 11;
    s.connect(voice);
    return s;
  };
  const loop = (color: "white" | "brown", out: AudioNode, rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = buffers[color];
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(out);
    s.start(0, Math.random() * 2);
    return s;
  };
  const envelope = (out: AudioNode, at: number, peak: number, attack: number, decay: number) => {
    const g = gain(0, out);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(peak * 0.001, 1e-5), at + attack + decay);
    return g;
  };
  const tone = (t: Tone) => {
    const o = ctx.createOscillator();
    const attack = t.attack ?? 0.002;
    o.type = t.type ?? "sine";
    o.frequency.setValueAtTime(t.from, t.at);
    if (t.to) o.frequency.exponentialRampToValueAtTime(t.to, t.at + (t.slide ?? t.decay));
    o.connect(envelope(t.out, t.at, t.gain, attack, t.decay));
    o.start(t.at);
    o.stop(t.stop ?? t.at + attack + t.decay + 0.05);
    return o;
  };
  const burst = (b: Burst) => {
    const s = ctx.createBufferSource();
    const attack = b.attack ?? 0.002;
    s.buffer = buffers[b.color ?? "white"];
    s.loop = true;
    const f = filter(b.filter, b.freq, b.q ?? 0.7, envelope(b.out, b.at, b.gain, attack, b.decay));
    if (b.to) {
      f.frequency.setValueAtTime(b.freq, b.at);
      f.frequency.exponentialRampToValueAtTime(b.to, b.at + attack + b.decay);
    }
    s.connect(f);
    s.start(b.at, Math.random() * 2);
    s.stop(b.stop ?? b.at + attack + b.decay + 0.05);
  };
  /** The hollow under the dune: a dark tail without distinct echoes. */
  const hollow = (seconds: number, out: AudioNode) => {
    const c = ctx.createConvolver();
    const n = Math.floor(seconds * ctx.sampleRate);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.22 * (1 - t) + 0.02);
        d[i] = low * Math.pow(1 - t, 2.6) * Math.min(1, i / (0.012 * ctx.sampleRate));
      }
    }
    c.buffer = b;
    c.connect(out);
    return c;
  };
  return { ctx, gain, filter, drive, loop, tone, burst, hollow, envelope };
}
