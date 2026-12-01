/**
 * The practice beat. The drum sounds are made in code, so there's no recording to
 * license. The beat decides when a sign starts, never how fast it moves.
 */

export const BEATS = 4;
export const ROUNDS = 4;
export type Stroke = "dum" | "tek" | null;
/** Maqsum, a common Arabic drum rhythm, as eight half-beats. */
export const PATTERN: Stroke[] = ["dum", "tek", null, "tek", "dum", null, "tek", null];

/** One round is a watch bar followed by a "your turn" bar, after one count-in bar. */
export type Phase = "ready" | "watch" | "turn" | "done";

export interface BeatState {
  phase: Phase;
  /** Round number, starting at 1 (0 during the count-in). */
  round: number;
  /** Beat within the bar, 1 to 4. */
  beat: number;
  /** Half-beat within the bar, 0 to 7. */
  step: number;
  /** Seconds since this bar began. */
  inBar: number;
}

export function beatAt(seconds: number, bpm: number): BeatState {
  const half = 30 / bpm;
  const bar = half * PATTERN.length;
  const at = Math.max(0, seconds);
  const n = Math.floor(at / bar);
  const inBar = at - n * bar;
  const step = Math.min(PATTERN.length - 1, Math.floor(inBar / half));
  const beat = Math.floor(step / 2) + 1;
  if (n === 0) return { phase: "ready", round: 0, beat, step, inBar };
  const round = Math.floor((n - 1) / 2) + 1;
  if (round > ROUNDS) return { phase: "done", round: ROUNDS, beat, step, inBar };
  return { phase: (n - 1) % 2 === 0 ? "watch" : "turn", round, beat, step, inBar };
}

/** The fastest tempo, in steps of 5, that leaves room for the whole sign in one bar. */
export function fastestTempo(signSeconds: number): number {
  return Math.min(120, Math.floor((BEATS * 60) / (signSeconds + 0.15) / 5) * 5);
}

/** Plays the drum pattern in time with `performance.now()`. */
export class Drums {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private next = 0;
  private timer = 0;

  /** Call this from a click, because browsers block sound until then. */
  start(startedAt: number, bpm: number, muted: boolean) {
    this.stop();
    const total = (1 + ROUNDS * 2) * PATTERN.length;
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
      this.out = this.ctx.createGain();
      this.out.gain.value = muted ? 0 : 0.8;
      this.out.connect(this.ctx.destination);
      this.noise ??= this.makeNoise(this.ctx);
    } catch {
      return; // no audio available; the visible beat still works
    }
    const half = 30 / bpm;
    this.next = 0;
    const fill = () => {
      const ctx = this.ctx;
      if (!ctx || ctx.state !== "running") return;
      const now = performance.now();
      while (this.next < total) {
        const wait = (startedAt - now) / 1000 + this.next * half;
        if (wait > 0.15) break;
        const stroke = PATTERN[this.next % PATTERN.length];
        if (stroke && wait > -0.03) this.hit(stroke, ctx.currentTime + Math.max(0, wait));
        this.next++;
      }
    };
    fill();
    this.timer = window.setInterval(fill, 40);
  }

  setMuted(muted: boolean) {
    if (this.ctx && this.out) {
      this.out.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.015);
    }
  }

  stop() {
    window.clearInterval(this.timer);
    this.out?.disconnect();
    this.out = null;
  }

  close() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private makeNoise(ctx: AudioContext) {
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.1), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private hit(stroke: "dum" | "tek", at: number) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const [from, to, level, length] = stroke === "dum" ? [165, 72, 0.9, 0.34] : [760, 520, 0.22, 0.08];
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + length * 0.5);
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + length);

    if (stroke === "tek") {
      const snap = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      const snapGain = ctx.createGain();
      snap.buffer = this.noise;
      band.type = "bandpass";
      band.frequency.value = 2600;
      snapGain.gain.setValueAtTime(0.5, at);
      snapGain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
      snap.connect(band).connect(snapGain).connect(out);
      snap.start(at);
      snap.stop(at + 0.08);
    }
  }
}
