import type { DoodleExpression } from "../types";

const MUTE_STORAGE_KEY = "angels-tec-sound-muted";

class SoundEffectsEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastRubSoundAt = 0;

  constructor() {
    try {
      if (typeof window !== "undefined") {
        this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === "true";
      }
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
    } catch {
      // Ignore storage errors
    }
  }

  public unlock(): boolean {
    const ctx = this.getContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx.state === "running";
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNoiseBurst(options: {
    duration: number;
    delay?: number;
    gain: number;
    attack?: number;
    filterType?: BiquadFilterType;
    startFreq?: number;
    endFreq?: number;
    q?: number;
  }): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const {
      duration,
      delay = 0,
      gain,
      attack = 0.004,
      filterType = "bandpass",
      startFreq = 2400,
      endFreq = startFreq,
      q = 1.2,
    } = options;

    if (
      !Number.isFinite(duration) ||
      !Number.isFinite(gain) ||
      duration <= 0 ||
      gain <= 0
    ) {
      return;
    }

    const safeDuration = Math.max(0.02, Math.min(4, duration));
    const safeGain = Math.max(0.001, Math.min(0.45, gain));
    const safeStartFreq = Math.max(40, Math.min(18000, startFreq));
    const safeEndFreq = Math.max(40, Math.min(18000, endFreq));
    const now = ctx.currentTime + Math.max(0, delay);

    const frameCount = Math.max(1, Math.floor(ctx.sampleRate * safeDuration));
    const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(Math.max(0.1, Math.min(20, q)), now);
    filter.frequency.setValueAtTime(safeStartFreq, now);
    if (safeEndFreq !== safeStartFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        safeEndFreq,
        now + safeDuration
      );
    }

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(
      safeGain,
      now + Math.min(attack, safeDuration * 0.4)
    );
    amp.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);

    src.start(now);
    src.stop(now + safeDuration + 0.02);
  }

  private playTone(options: {
    type?: OscillatorType;
    startFreq: number;
    endFreq?: number;
    duration: number;
    delay?: number;
    gain: number;
    attack?: number;
    lowpassFreq?: number;
  }): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const {
      type = "sine",
      startFreq,
      endFreq = startFreq,
      duration,
      delay = 0,
      gain,
      attack = 0.008,
      lowpassFreq,
    } = options;

    if (
      !Number.isFinite(startFreq) ||
      !Number.isFinite(endFreq) ||
      !Number.isFinite(duration) ||
      !Number.isFinite(gain) ||
      duration <= 0 ||
      gain <= 0
    ) {
      return;
    }

    const safeStartFreq = Math.max(20, Math.min(18000, startFreq));
    const safeEndFreq = Math.max(20, Math.min(18000, endFreq));
    const safeDuration = Math.max(0.02, Math.min(4, duration));
    const safeGain = Math.max(0.001, Math.min(0.4, gain));
    const now = ctx.currentTime + Math.max(0, delay);

    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(safeStartFreq, now);
    if (safeEndFreq !== safeStartFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        safeEndFreq,
        now + safeDuration
      );
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(
      safeGain,
      now + Math.min(attack, safeDuration * 0.4)
    );
    amp.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

    if (lowpassFreq && Number.isFinite(lowpassFreq)) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(
        Math.max(80, Math.min(18000, lowpassFreq)),
        now
      );
      osc.connect(filter);
      filter.connect(amp);
    } else {
      osc.connect(amp);
    }

    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + safeDuration + 0.02);
  }

  private playWauPulse(options: {
    baseFreq: number;
    endFreq?: number;
    duration: number;
    delay?: number;
    gain: number;
    minFilterFreq?: number;
    peakFilterFreq?: number;
  }): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const {
      baseFreq,
      endFreq = baseFreq * 1.04,
      duration,
      delay = 0,
      gain,
      minFilterFreq = 260,
      peakFilterFreq = 1280,
    } = options;

    const safeDuration = Math.max(0.08, Math.min(2.5, duration));
    const safeGain = Math.max(0.001, Math.min(0.4, gain));
    const now = ctx.currentTime + Math.max(0, delay);

    const oscMain = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    oscMain.type = "sawtooth";
    oscSub.type = "triangle";

    oscMain.frequency.setValueAtTime(Math.max(40, baseFreq), now);
    oscMain.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreq),
      now + safeDuration
    );
    oscSub.frequency.setValueAtTime(Math.max(30, baseFreq * 0.5), now);
    oscSub.frequency.exponentialRampToValueAtTime(
      Math.max(30, endFreq * 0.5),
      now + safeDuration
    );

    // Resonant wah-wah formant filter sweep: low -> peak ("wau") -> low
    const wahFilter = ctx.createBiquadFilter();
    wahFilter.type = "lowpass";
    wahFilter.Q.setValueAtTime(5.2, now);
    wahFilter.frequency.setValueAtTime(minFilterFreq, now);
    wahFilter.frequency.exponentialRampToValueAtTime(
      peakFilterFreq,
      now + safeDuration * 0.36
    );
    wahFilter.frequency.exponentialRampToValueAtTime(
      Math.max(180, minFilterFreq * 0.9),
      now + safeDuration
    );

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(safeGain, now + safeDuration * 0.25);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);

    oscMain.connect(wahFilter);
    oscSub.connect(subGain);
    subGain.connect(wahFilter);
    wahFilter.connect(amp);
    amp.connect(ctx.destination);

    oscMain.start(now);
    oscSub.start(now);
    oscMain.stop(now + safeDuration + 0.02);
    oscSub.stop(now + safeDuration + 0.02);
  }

  public playClick(): void {
    this.playTone({
      type: "sine",
      startFreq: 560,
      endFreq: 380,
      duration: 0.05,
      gain: 0.038,
      attack: 0.004,
    });
  }

  public playSend(): void {
    this.playTone({
      type: "sine",
      startFreq: 420,
      endFreq: 700,
      duration: 0.09,
      gain: 0.048,
      attack: 0.006,
    });
  }

  public playReply(expression: DoodleExpression = "cheerful"): void {
    switch (expression) {
      case "excited":
      case "proud":
      case "joyous":
        this.playTone({ startFreq: 587.33, duration: 0.14, gain: 0.038 });
        this.playTone({ startFreq: 783.99, duration: 0.16, delay: 0.06, gain: 0.038 });
        this.playTone({ startFreq: 1046.5, duration: 0.22, delay: 0.12, gain: 0.032 });
        break;
      case "playful":
        this.playTone({ startFreq: 659.25, endFreq: 783.99, duration: 0.1, gain: 0.036 });
        this.playTone({ startFreq: 880, endFreq: 1046.5, duration: 0.14, delay: 0.07, gain: 0.034 });
        break;
      case "love":
        this.playTone({ startFreq: 523.25, duration: 0.18, gain: 0.034, attack: 0.015 });
        this.playTone({ startFreq: 659.25, duration: 0.22, delay: 0.08, gain: 0.034, attack: 0.015 });
        this.playTone({ startFreq: 783.99, duration: 0.28, delay: 0.16, gain: 0.028, attack: 0.02 });
        break;
      case "surprised":
        this.playTone({ startFreq: 440, endFreq: 987.77, duration: 0.14, gain: 0.04 });
        break;
      case "curious":
      case "focused":
        this.playTone({ startFreq: 493.88, duration: 0.15, gain: 0.035 });
        this.playTone({ startFreq: 659.25, duration: 0.2, delay: 0.08, gain: 0.035 });
        break;
      case "sleepy":
      case "shy":
        this.playTone({ startFreq: 392, duration: 0.22, gain: 0.026, attack: 0.025 });
        this.playTone({ startFreq: 493.88, duration: 0.26, delay: 0.11, gain: 0.022, attack: 0.03 });
        break;
      case "empathetic":
      case "calm":
        this.playTone({ startFreq: 440, duration: 0.22, gain: 0.032, attack: 0.02 });
        this.playTone({
          startFreq: 554.37,
          duration: 0.26,
          delay: 0.09,
          gain: 0.028,
          attack: 0.02,
        });
        break;
      case "angry":
        this.playDoodleAngry();
        break;
      case "sad":
        this.playDoodleSad();
        break;
      case "dizzy":
        this.playDoodleDizzy();
        break;
      default:
        this.playTone({ startFreq: 523.25, duration: 0.14, gain: 0.036 });
        this.playTone({ startFreq: 783.99, duration: 0.18, delay: 0.07, gain: 0.032 });
    }
  }

  public playVoiceStart(): void {
    this.playTone({
      type: "sine",
      startFreq: 523.25,
      endFreq: 535,
      duration: 0.16,
      gain: 0.05,
      attack: 0.01,
    });
    this.playTone({
      type: "triangle",
      startFreq: 783.99,
      duration: 0.22,
      delay: 0.08,
      gain: 0.04,
      attack: 0.012,
      lowpassFreq: 1800,
    });
  }

  public playVoiceStop(): void {
    this.playTone({
      type: "sine",
      startFreq: 659.25,
      duration: 0.13,
      gain: 0.042,
      attack: 0.008,
    });
    this.playTone({
      type: "sine",
      startFreq: 440,
      endFreq: 415,
      duration: 0.18,
      delay: 0.07,
      gain: 0.038,
      attack: 0.01,
    });
  }

  public playDoodleGrab(): void {
    this.playTone({
      type: "sine",
      startFreq: 310,
      endFreq: 460,
      duration: 0.075,
      gain: 0.042,
      attack: 0.005,
    });
  }

  public playDoodleRelease(): void {
    this.playTone({
      type: "sine",
      startFreq: 410,
      endFreq: 280,
      duration: 0.08,
      gain: 0.034,
      attack: 0.005,
    });
  }

  public playDoodleRubCalm(): void {
    const now = performance.now();
    if (now - this.lastRubSoundAt < 480) return;
    this.lastRubSoundAt = now;

    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880];
    const base = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    this.playTone({
      type: "sine",
      startFreq: base,
      duration: 0.28,
      gain: 0.032,
      attack: 0.03,
    });
    this.playTone({
      type: "sine",
      startFreq: base * 1.5,
      duration: 0.32,
      delay: 0.06,
      gain: 0.02,
      attack: 0.035,
    });
  }

  public playDoodleAngry(): void {
    this.playTone({
      type: "triangle",
      startFreq: 280,
      endFreq: 165,
      duration: 0.11,
      gain: 0.052,
      attack: 0.006,
      lowpassFreq: 950,
    });
    this.playTone({
      type: "triangle",
      startFreq: 240,
      endFreq: 135,
      duration: 0.14,
      delay: 0.09,
      gain: 0.048,
      attack: 0.006,
      lowpassFreq: 850,
    });
  }

  public playDoodleSad(): void {
    this.playTone({
      type: "triangle",
      startFreq: 185,
      endFreq: 95,
      duration: 0.09,
      gain: 0.052,
      attack: 0.004,
      lowpassFreq: 720,
    });
    this.playTone({
      type: "sine",
      startFreq: 440,
      endFreq: 311.13,
      duration: 0.28,
      delay: 0.05,
      gain: 0.04,
      attack: 0.015,
    });
  }

  public playDoodleDizzy(): void {
    const notes = [440, 523.25, 493.88, 587.33, 466.16, 392];
    notes.forEach((freq, i) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        endFreq: freq * 0.94,
        duration: 0.11,
        delay: i * 0.055,
        gain: 0.036,
        attack: 0.008,
      });
    });
  }

  public playCenter(): void {
    this.playTone({
      type: "sine",
      startFreq: 392,
      endFreq: 587.33,
      duration: 0.12,
      gain: 0.042,
      attack: 0.008,
    });
  }

  public playSensoryChime(pitchIndex = 0): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const freq = scale[Math.abs(pitchIndex) % scale.length];
    this.playTone({
      type: "sine",
      startFreq: freq,
      duration: 0.34,
      gain: 0.036,
      attack: 0.015,
    });
    this.playTone({
      type: "sine",
      startFreq: freq * 2,
      duration: 0.24,
      delay: 0.04,
      gain: 0.016,
      attack: 0.015,
    });
  }

  public playGameCollect(combo = 1): void {
    const pitchShift = Math.min(1.6, 1 + Math.max(0, combo - 1) * 0.05);
    this.playTone({
      type: "sine",
      startFreq: 540 * pitchShift,
      endFreq: 810 * pitchShift,
      duration: 0.11,
      gain: 0.046,
      attack: 0.005,
    });
  }

  public playGameDash(): void {
    this.playTone({
      type: "triangle",
      startFreq: 340,
      endFreq: 720,
      duration: 0.09,
      gain: 0.042,
      attack: 0.004,
      lowpassFreq: 1600,
    });
  }

  public playGameHit(): void {
    this.playTone({
      type: "triangle",
      startFreq: 190,
      endFreq: 68,
      duration: 0.19,
      gain: 0.068,
      attack: 0.004,
      lowpassFreq: 700,
    });
  }

  public playGameLevelUp(): void {
    this.playTone({ startFreq: 523.25, duration: 0.14, gain: 0.042 });
    this.playTone({ startFreq: 659.25, duration: 0.14, delay: 0.07, gain: 0.042 });
    this.playTone({ startFreq: 783.99, duration: 0.22, delay: 0.14, gain: 0.046 });
  }

  public playGameOver(): void {
    this.playTone({
      type: "triangle",
      startFreq: 440,
      endFreq: 330,
      duration: 0.18,
      gain: 0.048,
      lowpassFreq: 1200,
    });
    this.playTone({
      type: "triangle",
      startFreq: 330,
      endFreq: 220,
      duration: 0.28,
      delay: 0.14,
      gain: 0.045,
      lowpassFreq: 900,
    });
  }

  public playStaffSlam(): void {
    // Deep ground impact thud
    this.playTone({
      type: "triangle",
      startFreq: 160,
      endFreq: 48,
      duration: 0.28,
      gain: 0.095,
      attack: 0.004,
      lowpassFreq: 640,
    });
    // Resonant golden ring overtone
    this.playTone({
      type: "sine",
      startFreq: 587.33,
      endFreq: 523.25,
      duration: 0.55,
      delay: 0.02,
      gain: 0.045,
      attack: 0.008,
    });
    this.playTone({
      type: "sine",
      startFreq: 880,
      duration: 0.48,
      delay: 0.04,
      gain: 0.03,
      attack: 0.01,
    });
  }

  public playGroundBreak(): void {
    // Heavy seismic earth impact sub-drop
    this.playTone({
      type: "triangle",
      startFreq: 122,
      endFreq: 26,
      duration: 0.52,
      gain: 0.22,
      attack: 0.003,
      lowpassFreq: 340,
    });
    this.playTone({
      type: "sine",
      startFreq: 84,
      endFreq: 29,
      duration: 0.62,
      gain: 0.18,
      attack: 0.004,
    });

    // Deep subterranean tectonic rumble as ground splits
    this.playTone({
      type: "sawtooth",
      startFreq: 82,
      endFreq: 32,
      duration: 0.78,
      delay: 0.02,
      gain: 0.09,
      attack: 0.015,
      lowpassFreq: 185,
    });

    // Sharp crust-fracture snap bursts
    this.playNoiseBurst({
      duration: 0.14,
      gain: 0.2,
      attack: 0.001,
      filterType: "bandpass",
      startFreq: 1650,
      endFreq: 420,
      q: 1.1,
    });
    this.playNoiseBurst({
      duration: 0.11,
      delay: 0.035,
      gain: 0.16,
      attack: 0.002,
      filterType: "highpass",
      startFreq: 1900,
      endFreq: 750,
      q: 0.9,
    });

    // Cascading rock fissure cracks & crumbling stone debris
    const debrisHits = [
      { delay: 0.08, dur: 0.14, start: 1150, end: 280, gain: 0.15, tone: 108 },
      { delay: 0.16, dur: 0.16, start: 940, end: 240, gain: 0.13, tone: 88 },
      { delay: 0.25, dur: 0.18, start: 780, end: 190, gain: 0.11, tone: 72 },
      { delay: 0.36, dur: 0.19, start: 640, end: 160, gain: 0.085, tone: 58 },
      { delay: 0.49, dur: 0.22, start: 510, end: 130, gain: 0.06, tone: 48 },
    ];
    for (const hit of debrisHits) {
      this.playNoiseBurst({
        duration: hit.dur,
        delay: hit.delay,
        gain: hit.gain,
        attack: 0.003,
        filterType: "bandpass",
        startFreq: hit.start,
        endFreq: hit.end,
        q: 1.5,
      });
      this.playTone({
        type: "triangle",
        startFreq: hit.tone,
        endFreq: Math.max(24, hit.tone * 0.42),
        duration: 0.15,
        delay: hit.delay,
        gain: 0.075,
        attack: 0.004,
        lowpassFreq: 320,
      });
    }
  }

  public playAngelDemonBoundaryHit(): void {
    // Crisp wall bounce thud + dual Angel/Demon spark
    this.playTone({
      type: "triangle",
      startFreq: 165,
      endFreq: 54,
      duration: 0.16,
      gain: 0.085,
      attack: 0.003,
      lowpassFreq: 680,
    });
    this.playNoiseBurst({
      duration: 0.08,
      gain: 0.075,
      attack: 0.002,
      filterType: "bandpass",
      startFreq: 900,
      endFreq: 420,
      q: 1.4,
    });
    this.playTone({
      type: "sine",
      startFreq: 659.25,
      endFreq: 523.25,
      duration: 0.18,
      delay: 0.02,
      gain: 0.032,
      attack: 0.008,
    });
  }

  public playAngelDemonSplit(): void {
    // Boundary impact punch when Angels & Demons hits the wall
    this.playTone({
      type: "triangle",
      startFreq: 195,
      endFreq: 52,
      duration: 0.22,
      gain: 0.11,
      attack: 0.003,
      lowpassFreq: 740,
    });
    this.playNoiseBurst({
      duration: 0.12,
      gain: 0.11,
      attack: 0.003,
      filterType: "bandpass",
      startFreq: 1450,
      endFreq: 520,
      q: 1.5,
    });
    // Angel ascending golden shimmer
    this.playTone({
      type: "sine",
      startFreq: 523.25,
      endFreq: 1046.5,
      duration: 0.36,
      delay: 0.02,
      gain: 0.046,
      attack: 0.012,
    });
    // Demon descending obsidian rumble
    this.playTone({
      type: "sawtooth",
      startFreq: 210,
      endFreq: 86,
      duration: 0.4,
      delay: 0.02,
      gain: 0.048,
      attack: 0.01,
      lowpassFreq: 680,
    });
  }

  public playAngelDemonCirclingWau(): void {
    // Pulsing "wau - wau - wau" orbiting energy sweeps as Angel & Demon circle each other and spiral in to combine
    const pulses = [
      { delay: 0.0, baseFreq: 175, endFreq: 192, dur: 0.42, gain: 0.052, peak: 1120 },
      { delay: 0.46, baseFreq: 188, endFreq: 205, dur: 0.4, gain: 0.056, peak: 1220 },
      { delay: 0.9, baseFreq: 202, endFreq: 222, dur: 0.38, gain: 0.06, peak: 1360 },
      { delay: 1.32, baseFreq: 220, endFreq: 244, dur: 0.36, gain: 0.064, peak: 1480 },
      { delay: 1.72, baseFreq: 242, endFreq: 272, dur: 0.34, gain: 0.068, peak: 1620 },
      { delay: 2.1, baseFreq: 270, endFreq: 320, dur: 0.38, gain: 0.072, peak: 1850 },
    ];
    pulses.forEach((p) => {
      this.playWauPulse({
        baseFreq: p.baseFreq,
        endFreq: p.endFreq,
        duration: p.dur,
        delay: p.delay,
        gain: p.gain,
        minFilterFreq: 250,
        peakFilterFreq: p.peak,
      });
    });
  }

  public playAngelDemonRejoin(): void {
    // Final "wau" combine swell + radiant fusion chord
    this.playWauPulse({
      baseFreq: 260,
      endFreq: 440,
      duration: 0.36,
      gain: 0.065,
      minFilterFreq: 340,
      peakFilterFreq: 2100,
    });
    this.playTone({
      type: "sine",
      startFreq: 440,
      duration: 0.28,
      delay: 0.05,
      gain: 0.04,
      attack: 0.015,
    });
    this.playTone({
      type: "sine",
      startFreq: 554.37,
      duration: 0.34,
      delay: 0.1,
      gain: 0.038,
      attack: 0.015,
    });
    this.playTone({
      type: "sine",
      startFreq: 659.25,
      duration: 0.42,
      delay: 0.15,
      gain: 0.04,
      attack: 0.015,
    });
    this.playTone({
      type: "sine",
      startFreq: 880,
      duration: 0.48,
      delay: 0.2,
      gain: 0.034,
      attack: 0.02,
    });
  }

  public playUfoArrive(): void {
    // Classic sci-fi hovering saucer warble
    this.playTone({
      type: "sine",
      startFreq: 320,
      endFreq: 680,
      duration: 0.34,
      gain: 0.04,
      attack: 0.03,
    });
    this.playTone({
      type: "triangle",
      startFreq: 640,
      endFreq: 420,
      duration: 0.32,
      delay: 0.22,
      gain: 0.032,
      attack: 0.02,
      lowpassFreq: 1800,
    });
  }

  public playAlienBeamStrike(): void {
    // Tractor beam charge + transformation burst
    this.playTone({
      type: "sawtooth",
      startFreq: 190,
      endFreq: 960,
      duration: 0.28,
      gain: 0.036,
      attack: 0.01,
      lowpassFreq: 1900,
    });
    this.playTone({
      type: "sine",
      startFreq: 1046.5,
      endFreq: 523.25,
      duration: 0.42,
      delay: 0.22,
      gain: 0.048,
      attack: 0.008,
    });
    this.playTone({
      type: "triangle",
      startFreq: 140,
      endFreq: 55,
      duration: 0.26,
      delay: 0.22,
      gain: 0.07,
      attack: 0.005,
      lowpassFreq: 600,
    });
  }

  public playHaloSpinJoy(): void {
    // Shimmering ascending celestial halo-spin arpeggio
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? "sine" : "triangle",
        startFreq: freq,
        endFreq: freq * 1.015,
        duration: 0.24,
        delay: idx * 0.042,
        gain: 0.032,
        attack: 0.006,
        lowpassFreq: 3200,
      });
    });
  }

  public playHeavenHellDescent(): void {
    // Heavenly ascending chime chord + infernal deep rumble
    this.playTone({
      type: "sine",
      startFreq: 523.25,
      endFreq: 783.99,
      duration: 0.55,
      gain: 0.042,
      attack: 0.025,
    });
    this.playTone({
      type: "sine",
      startFreq: 659.25,
      endFreq: 1046.5,
      duration: 0.62,
      delay: 0.06,
      gain: 0.036,
      attack: 0.03,
    });
    this.playTone({
      type: "sawtooth",
      startFreq: 110,
      endFreq: 62,
      duration: 0.65,
      gain: 0.048,
      attack: 0.02,
      lowpassFreq: 380,
    });
  }

  public playHeavenHellClash(): void {
    // Fierce collision impact between God and Demon
    this.playTone({
      type: "triangle",
      startFreq: 210,
      endFreq: 52,
      duration: 0.28,
      gain: 0.095,
      attack: 0.004,
      lowpassFreq: 850,
    });
    this.playTone({
      type: "sawtooth",
      startFreq: 880,
      endFreq: 330,
      duration: 0.24,
      gain: 0.045,
      attack: 0.005,
      lowpassFreq: 2200,
    });
    this.playTone({
      type: "sine",
      startFreq: 1318.5,
      endFreq: 987.77,
      duration: 0.36,
      delay: 0.02,
      gain: 0.038,
      attack: 0.006,
    });
  }

  public playHeavenHellLightning(): void {
    // Electric lightning crack + blinding flash shimmer + thunder boom
    this.playTone({
      type: "sawtooth",
      startFreq: 1950,
      endFreq: 180,
      duration: 0.22,
      gain: 0.075,
      attack: 0.002,
      lowpassFreq: 4200,
    });
    this.playTone({
      type: "square",
      startFreq: 920,
      endFreq: 120,
      duration: 0.18,
      delay: 0.02,
      gain: 0.042,
      attack: 0.002,
      lowpassFreq: 2600,
    });
    this.playTone({
      type: "triangle",
      startFreq: 135,
      endFreq: 38,
      duration: 0.85,
      delay: 0.04,
      gain: 0.11,
      attack: 0.006,
      lowpassFreq: 320,
    });
    this.playTone({
      type: "sine",
      startFreq: 1567.98,
      endFreq: 2093,
      duration: 0.6,
      delay: 0.03,
      gain: 0.034,
      attack: 0.01,
    });
    // Crisp initial glass-crack impulse
    [3400, 4650, 2950].forEach((freq, idx) => {
      this.playTone({
        type: "triangle",
        startFreq: freq,
        endFreq: freq * 0.68,
        duration: 0.075,
        delay: 0.015 + idx * 0.028,
        gain: 0.044,
        attack: 0.002,
      });
    });
  }

  public playGlassCrackAndEarBuzz(): void {
    // 1) Sharp Glass Fracture & Splintering Shards
    this.playNoiseBurst({
      duration: 0.11,
      gain: 0.24,
      attack: 0.002,
      filterType: "highpass",
      startFreq: 2600,
      endFreq: 5400,
      q: 0.8,
    });
    this.playNoiseBurst({
      duration: 0.28,
      delay: 0.03,
      gain: 0.16,
      attack: 0.004,
      filterType: "bandpass",
      startFreq: 4800,
      endFreq: 2900,
      q: 1.8,
    });
    // Cascading brittle glass crack snaps & crystal shards
    const shardTimings = [
      { delay: 0.0, freq: 5200, dur: 0.06, gain: 0.07 },
      { delay: 0.035, freq: 3850, dur: 0.07, gain: 0.065 },
      { delay: 0.075, freq: 6150, dur: 0.065, gain: 0.06 },
      { delay: 0.12, freq: 4400, dur: 0.08, gain: 0.055 },
      { delay: 0.17, freq: 5600, dur: 0.075, gain: 0.05 },
      { delay: 0.23, freq: 3300, dur: 0.09, gain: 0.045 },
      { delay: 0.3, freq: 4950, dur: 0.085, gain: 0.04 },
      { delay: 0.38, freq: 4100, dur: 0.09, gain: 0.032 },
    ];
    shardTimings.forEach((shard, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? "triangle" : "sine",
        startFreq: shard.freq,
        endFreq: shard.freq * 0.72,
        duration: shard.dur,
        delay: shard.delay,
        gain: shard.gain,
        attack: 0.001,
      });
      this.playNoiseBurst({
        duration: 0.045,
        delay: shard.delay,
        gain: 0.095,
        attack: 0.001,
        filterType: "bandpass",
        startFreq: shard.freq,
        q: 3.2,
      });
    });

    // 2) Cinematic Ear Buzzing & High-Pitched Ringing (approx 3.7s across flash & crack)
    // High tinnitus ring with subtle dual-tone shimmer
    this.playTone({
      type: "sine",
      startFreq: 3780,
      endFreq: 3690,
      duration: 3.75,
      delay: 0.08,
      gain: 0.042,
      attack: 0.18,
    });
    this.playTone({
      type: "sine",
      startFreq: 3920,
      endFreq: 3840,
      duration: 3.45,
      delay: 0.12,
      gain: 0.022,
      attack: 0.22,
    });
    // Low-frequency ear buzz / pressure hum
    this.playTone({
      type: "sawtooth",
      startFreq: 138,
      endFreq: 112,
      duration: 3.1,
      delay: 0.06,
      gain: 0.036,
      attack: 0.12,
      lowpassFreq: 420,
    });
    this.playTone({
      type: "triangle",
      startFreq: 215,
      endFreq: 185,
      duration: 2.8,
      delay: 0.1,
      gain: 0.024,
      attack: 0.15,
      lowpassFreq: 520,
    });
    this.playNoiseBurst({
      duration: 2.4,
      delay: 0.12,
      gain: 0.022,
      attack: 0.2,
      filterType: "bandpass",
      startFreq: 1800,
      endFreq: 1300,
      q: 2.6,
    });
  }

  // Opening Heavenly Entrance Sound Effects
  public playIntroHeavensDescend(): void {
    // Airy cloud descent whoosh
    this.playNoiseBurst({
      duration: 1.65,
      gain: 0.055,
      attack: 0.35,
      filterType: "bandpass",
      startFreq: 950,
      endFreq: 320,
      q: 1.1,
    });
    // Warm celestial choir-like harmonic swell (G-D-G-B-D)
    [196, 293.66, 392, 493.88, 587.33].forEach((freq, idx) => {
      this.playTone({
        type: idx < 2 ? "triangle" : "sine",
        startFreq: freq,
        endFreq: freq * 1.006,
        duration: 1.85,
        delay: idx * 0.08,
        gain: idx < 2 ? 0.028 : 0.024,
        attack: 0.38,
        lowpassFreq: 2200,
      });
    });
  }

  public playIntroGateOpen(): void {
    // Metallic golden latch + heavy gate swing resonance
    this.playTone({
      type: "triangle",
      startFreq: 118,
      endFreq: 158,
      duration: 0.72,
      gain: 0.058,
      attack: 0.03,
      lowpassFreq: 520,
    });
    this.playNoiseBurst({
      duration: 0.55,
      delay: 0.03,
      gain: 0.042,
      attack: 0.04,
      filterType: "bandpass",
      startFreq: 540,
      endFreq: 1180,
      q: 2.4,
    });
    // Radiant golden harp / celestial bell arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        duration: 0.82,
        delay: 0.04 + idx * 0.065,
        gain: 0.034,
        attack: 0.012,
      });
    });
  }

  public playIntroDoodleEmerge(): void {
    // Buoyant azure droplet chime + sparkle twinkle
    this.playTone({
      type: "sine",
      startFreq: 587.33,
      endFreq: 880,
      duration: 0.28,
      gain: 0.046,
      attack: 0.012,
    });
    this.playTone({
      type: "sine",
      startFreq: 1174.66,
      duration: 0.48,
      delay: 0.09,
      gain: 0.036,
      attack: 0.014,
    });
    this.playTone({
      type: "sine",
      startFreq: 1567.98,
      duration: 0.55,
      delay: 0.16,
      gain: 0.028,
      attack: 0.016,
    });
  }

  public playIntroDissolve(): void {
    // Ascending cloud-lift shimmer as darkness fades away
    this.playNoiseBurst({
      duration: 1.35,
      gain: 0.045,
      attack: 0.18,
      filterType: "bandpass",
      startFreq: 340,
      endFreq: 1380,
      q: 1.3,
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        duration: 1.25,
        delay: idx * 0.05,
        gain: 0.026,
        attack: 0.14,
      });
    });
  }

  public playDoodleBoop(): void {
    // Cute bouncy bubble pop + curious upward chirp
    this.playTone({
      type: "sine",
      startFreq: 380,
      endFreq: 960,
      duration: 0.14,
      gain: 0.055,
      attack: 0.004,
    });
    this.playTone({
      type: "triangle",
      startFreq: 1120,
      endFreq: 1480,
      duration: 0.12,
      delay: 0.04,
      gain: 0.032,
      attack: 0.004,
    });
  }

  public playDoodleTickle(): void {
    // Playful rapid giggle arpeggio notes
    const notes = [587.33, 739.99, 659.25, 880, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? "sine" : "triangle",
        startFreq: freq,
        endFreq: freq * 1.08,
        duration: 0.11,
        delay: idx * 0.045,
        gain: 0.036,
        attack: 0.005,
      });
    });
  }

  public playDoodleHeartLove(): void {
    // Warm romantic chime triad (Fmaj7 shimmer)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        endFreq: freq * 1.01,
        duration: 0.56,
        delay: idx * 0.075,
        gain: 0.036,
        attack: 0.015,
      });
    });
  }

  public playDoodleSwipeUpBoost(): void {
    // Energetic upward whoosh + triumphant hero chord
    this.playNoiseBurst({
      duration: 0.24,
      gain: 0.045,
      attack: 0.01,
      filterType: "bandpass",
      startFreq: 420,
      endFreq: 1950,
      q: 1.4,
    });
    [440, 554.37, 659.25, 880].forEach((freq, idx) => {
      this.playTone({
        type: "triangle",
        startFreq: freq,
        endFreq: freq * 1.02,
        duration: 0.34,
        delay: idx * 0.04,
        gain: 0.034,
        attack: 0.008,
        lowpassFreq: 2400,
      });
    });
  }

  public playDoodleSleepyLullaby(): void {
    // Soft music-box lullaby descending cadence
    const notes = [783.99, 659.25, 587.33, 523.25];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        duration: 0.65,
        delay: idx * 0.16,
        gain: 0.028,
        attack: 0.022,
      });
    });
  }

  public playDoodleTripleParty(): void {
    // Sparkly celebratory party arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: idx % 2 === 0 ? "triangle" : "sine",
        startFreq: freq,
        endFreq: freq * 1.02,
        duration: 0.24,
        delay: idx * 0.045,
        gain: 0.036,
        attack: 0.006,
      });
    });
  }

  public playDoodleCheekSquish(): void {
    // Bouncy elastic cheek squish boing
    this.playTone({
      type: "sine",
      startFreq: 260,
      endFreq: 540,
      duration: 0.12,
      gain: 0.042,
      attack: 0.005,
    });
    this.playTone({
      type: "triangle",
      startFreq: 520,
      endFreq: 390,
      duration: 0.14,
      delay: 0.08,
      gain: 0.032,
      attack: 0.005,
    });
  }

  public playDoodleSwipeLeftShy(): void {
    // Gentle bashful flutter chime
    [659.25, 587.33, 739.99].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        endFreq: freq * 0.99,
        duration: 0.22,
        delay: idx * 0.065,
        gain: 0.028,
        attack: 0.012,
      });
    });
  }

  public playDoodleSwipeRightZoom(): void {
    // Turbo horizontal dash whoosh + bright spark
    this.playNoiseBurst({
      duration: 0.2,
      gain: 0.04,
      attack: 0.008,
      filterType: "bandpass",
      startFreq: 520,
      endFreq: 2400,
      q: 1.6,
    });
    [587.33, 783.99, 1174.66].forEach((freq, idx) => {
      this.playTone({
        type: "triangle",
        startFreq: freq,
        duration: 0.2,
        delay: idx * 0.035,
        gain: 0.034,
        attack: 0.006,
      });
    });
  }

  public playDoodleDiagonalStarburst(): void {
    // Crystalline starburst chord
    [659.25, 830.61, 987.77, 1318.51].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        endFreq: freq * 1.015,
        duration: 0.42,
        delay: idx * 0.03,
        gain: 0.034,
        attack: 0.008,
      });
    });
  }

  public playDoodleRightClickBlessing(): void {
    // Warm sanctuary halo chord
    [392.0, 493.88, 587.33, 783.99].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        duration: 0.62,
        delay: idx * 0.055,
        gain: 0.03,
        attack: 0.02,
      });
    });
  }

  public playDoodleWheelLevitate(): void {
    // Airy ascending harp shimmer
    [523.25, 659.25, 783.99, 987.77].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        endFreq: freq * 1.02,
        duration: 0.28,
        delay: idx * 0.04,
        gain: 0.028,
        attack: 0.01,
      });
    });
  }

  public playDoodleWheelFocus(): void {
    // Deep calming zen meditation bell
    this.playTone({
      type: "sine",
      startFreq: 329.63,
      duration: 0.72,
      gain: 0.036,
      attack: 0.015,
    });
    this.playTone({
      type: "triangle",
      startFreq: 659.25,
      duration: 0.48,
      delay: 0.04,
      gain: 0.018,
      attack: 0.012,
      lowpassFreq: 1800,
    });
  }

  public playDoodleDeepBreath(): void {
    // Slow warm aurora breathing pad
    [293.66, 440.0, 587.33].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq * 0.98,
        endFreq: freq * 1.01,
        duration: 0.95,
        delay: idx * 0.08,
        gain: 0.026,
        attack: 0.14,
      });
    });
  }

  public playDoodleHaloCrown(): void {
    // Radiant royal halo bell triad
    [587.33, 739.99, 880.0, 1174.66].forEach((freq, idx) => {
      this.playTone({
        type: "sine",
        startFreq: freq,
        duration: 0.54,
        delay: idx * 0.045,
        gain: 0.034,
        attack: 0.01,
      });
    });
  }
}

export const soundEffects = new SoundEffectsEngine();
