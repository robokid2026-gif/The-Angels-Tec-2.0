import type { ZenSoundPreset } from "../types";

export interface ZenCadenceConfig {
  id: "coherent" | "box" | "478";
  label: string;
  subtitle: string;
  inhale: number;
  holdIn: number;
  exhale: number;
  holdOut: number;
}

export const ZEN_CADENCES: Record<"coherent" | "box" | "478", ZenCadenceConfig> = {
  coherent: {
    id: "coherent",
    label: "Coherent 5·5",
    subtitle: "Balanced nervous system calm",
    inhale: 5.5,
    holdIn: 0.5,
    exhale: 5.5,
    holdOut: 0.5,
  },
  box: {
    id: "box",
    label: "Box 4·4·4·4",
    subtitle: "Steady focus & grounding",
    inhale: 4,
    holdIn: 4,
    exhale: 4,
    holdOut: 4,
  },
  "478": {
    id: "478",
    label: "Calm 4·7·8",
    subtitle: "Deep evening unwind",
    inhale: 4,
    holdIn: 7,
    exhale: 8,
    holdOut: 0,
  },
};

export interface BreathState {
  phase: "inhale" | "holdIn" | "exhale" | "holdOut";
  label: string;
  secondsRemaining: number;
  /** Normalized lung/expansion depth from 0 (exhaled) to 1 (inhaled) */
  expansion: number;
}

export function evaluateBreathCycle(
  elapsedSec: number,
  cadence: ZenCadenceConfig
): BreathState {
  const total =
    cadence.inhale + cadence.holdIn + cadence.exhale + cadence.holdOut;
  const safeElapsed = Math.max(0, elapsedSec);
  const t = total > 0 ? safeElapsed % total : 0;

  if (t < cadence.inhale) {
    const p = t / Math.max(0.01, cadence.inhale);
    return {
      phase: "inhale",
      label: "Breathe In",
      secondsRemaining: Math.ceil(cadence.inhale - t),
      expansion: 0.5 - 0.5 * Math.cos(Math.PI * p),
    };
  }

  const afterInhale = t - cadence.inhale;
  if (afterInhale < cadence.holdIn) {
    return {
      phase: "holdIn",
      label: "Hold Gently",
      secondsRemaining: Math.ceil(cadence.holdIn - afterInhale),
      expansion: 1,
    };
  }

  const afterHoldIn = afterInhale - cadence.holdIn;
  if (afterHoldIn < cadence.exhale) {
    const p = afterHoldIn / Math.max(0.01, cadence.exhale);
    return {
      phase: "exhale",
      label: "Breathe Out",
      secondsRemaining: Math.ceil(cadence.exhale - afterHoldIn),
      expansion: 0.5 + 0.5 * Math.cos(Math.PI * p),
    };
  }

  const afterExhale = afterHoldIn - cadence.exhale;
  return {
    phase: "holdOut",
    label: "Rest",
    secondsRemaining: Math.max(1, Math.ceil(cadence.holdOut - afterExhale)),
    expansion: 0,
  };
}

class ZenSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private breathFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private chimeTimer: number | null = null;
  private playing = false;
  private muted = false;
  private volume = 0.55;
  private preset: ZenSoundPreset = "celestial";

  public isPlaying(): boolean {
    return this.playing;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted || !this.playing ? 0.0001 : this.volume * 0.28;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && this.playing && !this.muted) {
      this.masterGain.gain.setTargetAtTime(
        this.volume * 0.28,
        this.ctx.currentTime,
        0.15
      );
    }
  }

  public setBreathFactor(expansion: number): void {
    if (!this.ctx || !this.playing || this.muted) return;
    const clamped = Math.max(0, Math.min(1, expansion));
    if (this.breathFilter) {
      const baseFreq =
        this.preset === "ocean"
          ? 240
          : this.preset === "rain"
            ? 950
            : 340;
      const span =
        this.preset === "ocean"
          ? 420
          : this.preset === "rain"
            ? 680
            : 280;
      this.breathFilter.frequency.setTargetAtTime(
        baseFreq + clamped * span,
        this.ctx.currentTime,
        0.18
      );
    }
    if (this.noiseGain) {
      const baseNoise =
        this.preset === "ocean"
          ? 0.09
          : this.preset === "rain"
            ? 0.14
            : 0.035;
      const noiseBoost =
        this.preset === "ocean"
          ? 0.18
          : this.preset === "rain"
            ? 0.06
            : 0.045;
      this.noiseGain.gain.setTargetAtTime(
        baseNoise + clamped * noiseBoost,
        this.ctx.currentTime,
        0.22
      );
    }
  }

  public setPreset(preset: ZenSoundPreset): void {
    if (this.preset === preset) return;
    this.preset = preset;
    if (this.playing) {
      this.stopNodesOnly();
      this.startNodes();
    }
  }

  public start(preset?: ZenSoundPreset, volume?: number): void {
    if (preset) this.preset = preset;
    if (typeof volume === "number") this.volume = Math.max(0, Math.min(1, volume));
    if (typeof window === "undefined") return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }

    if (this.playing) {
      this.setVolume(this.volume);
      return;
    }

    this.playing = true;
    this.startNodes();
  }

  private startNodes(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(
      this.muted ? 0.0001 : this.volume * 0.28,
      now + 1.1
    );
    master.connect(ctx.destination);
    this.masterGain = master;

    // Warm harmonic pad
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(
      this.preset === "rain" ? 420 : 520,
      now
    );
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(
      this.preset === "celestial" ? 0.36 : this.preset === "ocean" ? 0.22 : 0.16,
      now
    );
    padFilter.connect(padGain);
    padGain.connect(master);
    this.padGain = padGain;

    // Soothing Cmaj9 / Fmaj7 harmonic drone frequencies (432-friendly gentle intervals)
    const freqs =
      this.preset === "ocean"
        ? [110, 164.81, 220, 277.18]
        : this.preset === "rain"
          ? [130.81, 196, 261.63, 392]
          : [130.81, 196, 246.94, 293.66, 392];

    this.oscillators = freqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * (1.8 + idx * 0.7), now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.38 : 0.2, now);
      osc.connect(g);
      g.connect(padFilter);
      osc.start(now);
      return osc;
    });

    // Procedural brown/pink breath & mist noise buffer (4s seamless loop)
    const bufferSize = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.028 * white) / 1.028;
      data[i] = lastOut * 2.8;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = this.preset === "rain" ? "bandpass" : "lowpass";
    filter.frequency.setValueAtTime(
      this.preset === "rain" ? 1100 : 380,
      now
    );
    filter.Q.setValueAtTime(this.preset === "rain" ? 0.65 : 0.7, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(
      this.preset === "rain" ? 0.16 : this.preset === "ocean" ? 0.12 : 0.04,
      now
    );

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    noise.start(now);

    this.noiseSource = noise;
    this.breathFilter = filter;
    this.noiseGain = nGain;

    // Gentle singing-bowl chime loop
    const bowlNotes = [523.25, 587.33, 659.25, 783.99, 987.77];
    const triggerSoftBowl = () => {
      if (!this.playing || !this.ctx || !this.masterGain || this.muted) return;
      const c = this.ctx;
      const t = c.currentTime;
      const f = bowlNotes[Math.floor(Math.random() * bowlNotes.length)];
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 4.3);

      this.chimeTimer = window.setTimeout(
        triggerSoftBowl,
        4600 + Math.random() * 3400
      );
    };

    this.chimeTimer = window.setTimeout(triggerSoftBowl, 1600);
  }

  private stopNodesOnly(): void {
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    const ctx = this.ctx;
    if (!ctx) return;

    const oldOscs = this.oscillators;
    const oldNoise = this.noiseSource;
    const oldMaster = this.masterGain;

    this.oscillators = [];
    this.noiseSource = null;
    this.masterGain = null;
    this.breathFilter = null;
    this.noiseGain = null;
    this.padGain = null;

    if (oldMaster) {
      const now = ctx.currentTime;
      try {
        oldMaster.gain.cancelScheduledValues(now);
        oldMaster.gain.setValueAtTime(oldMaster.gain.value, now);
        oldMaster.gain.linearRampToValueAtTime(0.0001, now + 0.45);
      } catch {
        // Ignore ramp error
      }
      window.setTimeout(() => {
        for (const osc of oldOscs) {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // Ignore
          }
        }
        if (oldNoise) {
          try {
            oldNoise.stop();
            oldNoise.disconnect();
          } catch {
            // Ignore
          }
        }
        try {
          oldMaster.disconnect();
        } catch {
          // Ignore
        }
      }, 500);
    }
  }

  public stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.stopNodesOnly();
  }
}

export const zenAudio = new ZenSoundscapeEngine();
