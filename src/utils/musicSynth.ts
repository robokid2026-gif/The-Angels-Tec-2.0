import type {
  CompanionMode,
  GeneratedTrack,
  MusicChordEvent,
  MusicNoteEvent,
} from "../types";
import { selectSpeechVoiceConfig } from "./voiceSelection";

function clamp(n: number, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function midiToFreq(midi: number): number {
  const safeMidi = clamp(midi, 24, 108, 60);
  return 440 * Math.pow(2, (safeMidi - 69) / 12);
}

export function sanitizeTrack(track: GeneratedTrack): GeneratedTrack {
  const bpm = clamp(track.bpm, 60, 180, 108);
  const bars = Math.round(clamp(track.bars, 2, 32, 8));
  const totalSteps = bars * 16;

  const sanitizeNotes = (
    list: unknown,
    minMidi: number,
    maxMidi: number
  ): MusicNoteEvent[] => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object")
      )
      .map((n) => ({
        step: Math.round(clamp(Number(n.step), 0, totalSteps - 1, 0)),
        midi: Math.round(clamp(Number(n.midi), minMidi, maxMidi, 64)),
        durationSteps: Math.max(1, Math.round(clamp(Number(n.durationSteps), 1, 32, 2))),
        velocity: clamp(Number(n.velocity), 0.15, 1, 0.75),
      }));
  };

  const sanitizeChords = (list: unknown): MusicChordEvent[] => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object")
      )
      .map((c, idx) => ({
        bar: Math.round(clamp(Number(c.bar), 0, bars - 1, idx % bars)),
        name: String(c.name || "C"),
        midis: Array.isArray(c.midis)
          ? c.midis
              .map((m) => Math.round(clamp(Number(m), 36, 88, 60)))
              .slice(0, 5)
          : [60, 64, 67],
      }));
  };

  const sanitizeSteps = (list: unknown): number[] => {
    if (!Array.isArray(list)) return [];
    return list
      .map((s) => Math.round(Number(s)))
      .filter((s) => Number.isFinite(s) && s >= 0 && s < totalSteps);
  };

  return {
    ...track,
    bpm,
    bars,
    chords: sanitizeChords(track.chords),
    melody: sanitizeNotes(track.melody, 48, 96),
    bass: sanitizeNotes(track.bass, 28, 64),
    arpeggio: sanitizeNotes(track.arpeggio, 52, 100),
    kickSteps: sanitizeSteps(track.kickSteps),
    snareSteps: sanitizeSteps(track.snareSteps),
    hatSteps: sanitizeSteps(track.hatSteps),
  };
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/^data:[^;]+;base64,/, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

async function decodeVocalBuffer(
  ctx: BaseAudioContext,
  track: GeneratedTrack
): Promise<AudioBuffer | null> {
  if (!track.vocalAudioBase64) return null;
  try {
    const ab = base64ToArrayBuffer(track.vocalAudioBase64);
    try {
      return await ctx.decodeAudioData(ab.slice(0));
    } catch {
      // Fallback: if payload is raw 16-bit PCM (L16) without RIFF header
      const rateMatch = (track.vocalMimeType || "").match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      const sampleCount = Math.floor(ab.byteLength / 2);
      if (sampleCount <= 0) return null;
      const int16 = new Int16Array(ab, 0, sampleCount);
      const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
      const ch = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        ch[i] = int16[i] / 32768;
      }
      return buffer;
    }
  } catch {
    return null;
  }
}

function scheduleTrackOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  rawTrack: GeneratedTrack,
  startTime: number,
  vocalBuffer?: AudioBuffer | null
): { totalDurationSec: number; stepDurationSec: number } {
  const track = sanitizeTrack(rawTrack);
  const isRap = track.mode === "rap";
  const stepDurationSec = Math.max(0.05, 60 / track.bpm / 4);
  const totalSteps = track.bars * 16;
  const musicDurationSec = totalSteps * stepDurationSec;
  const totalDurationSec = vocalBuffer
    ? Math.max(musicDurationSec, vocalBuffer.duration + 0.35)
    : musicDurationSec;

  const delay = ctx.createDelay(1.0);
  const safeDelayTime = Math.max(0.04, Math.min(0.95, stepDurationSec * 3));
  delay.delayTime.setValueAtTime(safeDelayTime, startTime);
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.setValueAtTime(isRap ? 0.18 : 0.24, startTime);
  const delayWet = ctx.createGain();
  delayWet.gain.setValueAtTime(isRap ? 0.14 : 0.18, startTime);

  delay.connect(delayFeedback);
  delayFeedback.connect(delay);
  delay.connect(delayWet);
  delayWet.connect(destination);

  const playNote = (
    when: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    gainVal: number,
    cutoff: number,
    sendDelay = false
  ) => {
    if (
      !Number.isFinite(when) ||
      !Number.isFinite(freq) ||
      !Number.isFinite(dur) ||
      !Number.isFinite(gainVal)
    ) {
      return;
    }

    const safeFreq = clamp(freq, 24, 16000, 440);
    const safeDur = Math.max(0.06, Math.min(8, dur));
    const safeGain = Math.max(0.002, Math.min(0.45, gainVal));
    const safeCutoff = clamp(cutoff, 120, 16000, 2000);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(safeFreq, when);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(safeCutoff, when);

    const attackEnd = when + Math.min(0.025, safeDur * 0.25);
    const releaseEnd = when + Math.max(0.05, safeDur);

    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.linearRampToValueAtTime(safeGain, attackEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

    osc.connect(filter);
    filter.connect(amp);
    amp.connect(destination);
    if (sendDelay) {
      amp.connect(delay);
    }

    osc.start(when);
    osc.stop(releaseEnd + 0.04);
  };

  for (const chord of track.chords) {
    const when = startTime + chord.bar * 16 * stepDurationSec;
    const dur = 15.5 * stepDurationSec;
    const chordGain = vocalBuffer ? (isRap ? 0.036 : 0.042) : 0.052;
    for (const midi of chord.midis.slice(0, 4)) {
      playNote(when, midiToFreq(midi), dur, "triangle", chordGain, isRap ? 1150 : 1400, false);
    }
  }

  for (const n of track.melody) {
    const when = startTime + n.step * stepDurationSec;
    const dur = n.durationSteps * stepDurationSec;
    const melGain = (vocalBuffer ? 0.068 : 0.095) * n.velocity;
    playNote(
      when,
      midiToFreq(n.midi),
      dur,
      isRap ? "sawtooth" : "triangle",
      melGain,
      isRap ? 1850 : 2600,
      true
    );
  }

  for (const b of track.bass) {
    const when = startTime + b.step * stepDurationSec;
    const dur = b.durationSteps * stepDurationSec;
    if (isRap) {
      // Punchy 808 sub-bass glide for Rap mode
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      const baseFreq = midiToFreq(Math.max(28, Math.min(52, b.midi)));
      const safeDur = Math.max(0.14, Math.min(2.4, dur));
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq * 1.45, when);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, when + 0.045);
      amp.gain.setValueAtTime(0.001, when);
      amp.gain.linearRampToValueAtTime(0.21 * b.velocity, when + 0.014);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
      osc.connect(amp);
      amp.connect(destination);
      osc.start(when);
      osc.stop(when + safeDur + 0.03);
    } else {
      playNote(when, midiToFreq(b.midi), dur, "sine", 0.14 * b.velocity, 600, false);
    }
  }

  for (const a of track.arpeggio) {
    const when = startTime + a.step * stepDurationSec;
    const dur = a.durationSteps * stepDurationSec;
    playNote(when, midiToFreq(a.midi), dur, "sine", 0.05 * a.velocity, 3400, true);
  }

  const noiseLength = Math.max(256, Math.floor(ctx.sampleRate * 0.2));
  const noiseBuffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  for (const step of track.kickSteps) {
    const when = startTime + step * stepDurationSec;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isRap ? 155 : 135, when);
    osc.frequency.exponentialRampToValueAtTime(isRap ? 36 : 42, when + 0.14);
    amp.gain.setValueAtTime(isRap ? 0.28 : 0.22, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + (isRap ? 0.2 : 0.16));
    osc.connect(amp);
    amp.connect(destination);
    osc.start(when);
    osc.stop(when + 0.22);
  }

  for (const step of track.snareSteps) {
    const when = startTime + step * stepDurationSec;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(isRap ? 2100 : 1600, when);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(isRap ? 0.12 : 0.09, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + (isRap ? 0.14 : 0.12));
    noise.connect(filter);
    filter.connect(amp);
    amp.connect(destination);
    noise.start(when);
    noise.stop(when + 0.15);
  }

  for (const step of track.hatSteps) {
    const when = startTime + step * stepDurationSec;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(isRap ? 7800 : 6500, when);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(isRap ? 0.055 : 0.042, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + (isRap ? 0.036 : 0.045));
    noise.connect(filter);
    filter.connect(amp);
    amp.connect(destination);
    noise.start(when);
    noise.stop(when + 0.05);
  }

  if (vocalBuffer) {
    const vocalSource = ctx.createBufferSource();
    vocalSource.buffer = vocalBuffer;

    const vocalPresence = ctx.createBiquadFilter();
    vocalPresence.type = "peaking";
    vocalPresence.frequency.setValueAtTime(2800, startTime + 0.15);
    vocalPresence.Q.setValueAtTime(1.1, startTime + 0.15);
    vocalPresence.gain.setValueAtTime(3.5, startTime + 0.15);

    const vocalGain = ctx.createGain();
    vocalGain.gain.setValueAtTime(1.08, startTime + 0.15);

    const vocalDelaySend = ctx.createGain();
    vocalDelaySend.gain.setValueAtTime(isRap ? 0.1 : 0.22, startTime + 0.15);

    vocalSource.connect(vocalPresence);
    vocalPresence.connect(vocalGain);
    vocalGain.connect(destination);
    vocalGain.connect(vocalDelaySend);
    vocalDelaySend.connect(delay);
    vocalSource.start(startTime + 0.15);
  } else if (track.mode === "song" && track.melody.length > 0) {
    // Expressive singing formant layer tracing melody when no pre-recorded vocal buffer is present
    const vibrato = ctx.createOscillator();
    const vibratoGain = ctx.createGain();
    vibrato.frequency.setValueAtTime(5.4, startTime);
    vibratoGain.gain.setValueAtTime(4.2, startTime);
    vibrato.connect(vibratoGain);
    vibrato.start(startTime);
    vibrato.stop(startTime + totalDurationSec + 0.2);

    for (const n of track.melody) {
      const when = startTime + n.step * stepDurationSec;
      const dur = Math.max(0.14, n.durationSteps * stepDurationSec);
      const freq = midiToFreq(n.midi);

      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, when);
      vibratoGain.connect(osc.frequency);

      const f1 = ctx.createBiquadFilter();
      f1.type = "bandpass";
      f1.frequency.setValueAtTime(680, when);
      f1.Q.setValueAtTime(3.2, when);

      const f2 = ctx.createBiquadFilter();
      f2.type = "bandpass";
      f2.frequency.setValueAtTime(1240, when);
      f2.Q.setValueAtTime(3.6, when);

      const vAmp = ctx.createGain();
      const peak = Math.min(0.16, 0.11 * n.velocity);
      vAmp.gain.setValueAtTime(0.0001, when);
      vAmp.gain.linearRampToValueAtTime(peak, when + Math.min(0.05, dur * 0.3));
      vAmp.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      osc.connect(f1);
      osc.connect(f2);
      f1.connect(vAmp);
      f2.connect(vAmp);
      vAmp.connect(destination);
      vAmp.connect(delay);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    }
  }

  return { totalDurationSec, stepDurationSec };
}

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.length;
  const dataByteLength = samples * numChannels * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  const channelArrays: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channelArrays.push(buffer.getChannelData(c));
  }

  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channelArrays[c][i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }

  return new Blob([wavBuffer], { type: "audio/wav" });
}

class MusicSynthPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private stopTimer: number | null = null;
  private playing = false;
  private currentTrackId: string | null = null;
  private playStartAt = 0;
  private totalDuration = 0;
  private vocalDurationSec: number | null = null;
  private activeSpeechLineIndex: number | null = null;
  private playbackListeners = new Set<(trackId: string | null) => void>();

  private notifyPlaybackListeners(): void {
    const id = this.playing ? this.currentTrackId : null;
    for (const listener of this.playbackListeners) {
      try {
        listener(id);
      } catch {
        // Ignore listener errors
      }
    }
  }

  public subscribePlayback(
    listener: (trackId: string | null) => void
  ): () => void {
    this.playbackListeners.add(listener);
    listener(this.playing ? this.currentTrackId : null);
    return () => {
      this.playbackListeners.delete(listener);
    };
  }

  public getPlayingTrackId(): string | null {
    return this.playing ? this.currentTrackId : null;
  }

  public getPlaybackTiming(): {
    playing: boolean;
    trackId: string | null;
    elapsedSec: number;
    totalDurationSec: number;
    vocalDurationSec: number | null;
    activeSpeechLineIndex: number | null;
  } {
    const elapsedSec =
      this.playing && this.ctx
        ? Math.max(0, this.ctx.currentTime - this.playStartAt)
        : 0;
    return {
      playing: this.playing,
      trackId: this.playing ? this.currentTrackId : null,
      elapsedSec,
      totalDurationSec: this.totalDuration,
      vocalDurationSec: this.vocalDurationSec,
      activeSpeechLineIndex: this.playing ? this.activeSpeechLineIndex : null,
    };
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getFrequencyBins(): Uint8Array | null {
    if (!this.analyser || !this.playing) return null;
    if (!this.freqBins) {
      this.freqBins = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    return this.freqBins;
  }

  public getNormalizedEnergy(): number {
    const bins = this.getFrequencyBins();
    if (!bins) return 0;
    let sum = 0;
    const len = Math.min(32, bins.length);
    for (let i = 0; i < len; i++) {
      sum += bins[i];
    }
    return Math.min(1, sum / (len * 180));
  }

  public getProgress(): number {
    if (!this.playing || !this.ctx || this.totalDuration <= 0) return 0;
    const elapsed = Math.max(0, this.ctx.currentTime - this.playStartAt);
    return Math.min(1, elapsed / this.totalDuration);
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  private speechFallbackTimers: number[] = [];

  private clearSpeechFallback(): void {
    for (const id of this.speechFallbackTimers) {
      window.clearTimeout(id);
    }
    this.speechFallbackTimers = [];
    this.activeSpeechLineIndex = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public stop(): void {
    this.clearSpeechFallback();
    if (this.stopTimer) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      } catch {
        // Ignore
      }
    }
    if (this.ctx) {
      const oldCtx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.analyser = null;
      this.freqBins = null;
      window.setTimeout(() => {
        oldCtx.close().catch(() => {});
      }, 120);
    }
    const wasPlaying = this.playing;
    this.playing = false;
    this.currentTrackId = null;
    this.vocalDurationSec = null;
    this.activeSpeechLineIndex = null;
    if (wasPlaying) {
      this.notifyPlaybackListeners();
    }
  }

  public async play(
    track: GeneratedTrack,
    onEnded?: () => void,
    companionMode: CompanionMode = "angels"
  ): Promise<void> {
    this.stop();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Web Audio API is unavailable in this browser.");
    }

    const ctx = new AudioCtx();
    await ctx.resume();

    const vocalBuffer = await decodeVocalBuffer(ctx, track);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;

    masterGain.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.analyser = analyser;

    const startTime = ctx.currentTime + 0.06;
    const { totalDurationSec } = scheduleTrackOnContext(
      ctx,
      masterGain,
      track,
      startTime,
      vocalBuffer
    );

    const effectiveDurationSec = vocalBuffer
      ? Math.max(totalDurationSec, vocalBuffer.duration + 0.25)
      : totalDurationSec;

    this.playing = true;
    this.currentTrackId = track.id;
    this.playStartAt = startTime;
    this.totalDuration = effectiveDurationSec;
    this.vocalDurationSec = vocalBuffer ? vocalBuffer.duration : null;
    this.activeSpeechLineIndex = null;
    this.notifyPlaybackListeners();

    // Fallback timed browser speech performance if no pre-rendered vocal audio buffer exists
    if (
      !vocalBuffer &&
      track.mode !== "beat" &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      const lines =
        track.sections?.flatMap((s) => s.lines) ||
        (track.lyrics || "")
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l && !/^\[.*\]$/.test(l));

      if (lines.length > 0) {
        const isRap = track.mode === "rap";
        const weights = lines.map((line) =>
          Math.max(2, line.split(/\s+/).filter(Boolean).length + 1)
        );
        const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
        const speechSpanMs = Math.max(2000, effectiveDurationSec * 0.88 * 1000);
        let accWeight = 0;

        lines.forEach((line, idx) => {
          const delayMs = 200 + Math.floor((accWeight / totalWeight) * speechSpanMs);
          accWeight += weights[idx];
          const tId = window.setTimeout(() => {
            if (!this.playing || this.currentTrackId !== track.id) return;
            this.activeSpeechLineIndex = idx;
            try {
              const utter = new SpeechSynthesisUtterance(line);
              const { voice, pitch, rate } = selectSpeechVoiceConfig(
                isRap && companionMode === "angels" ? "angels-demons" : companionMode
              );
              if (voice) utter.voice = voice;
              utter.rate = isRap ? Math.max(1.08, rate) : Math.min(0.95, rate);
              utter.pitch = isRap ? pitch : Math.min(1.18, pitch + 0.06);
              utter.onstart = () => {
                if (this.playing && this.currentTrackId === track.id) {
                  this.activeSpeechLineIndex = idx;
                }
              };
              window.speechSynthesis.speak(utter);
            } catch {
              // Ignore browser TTS error
            }
          }, delayMs);
          this.speechFallbackTimers.push(tId);
        });
      }
    }

    this.stopTimer = window.setTimeout(() => {
      this.clearSpeechFallback();
      this.playing = false;
      this.currentTrackId = null;
      this.vocalDurationSec = null;
      this.activeSpeechLineIndex = null;
      this.notifyPlaybackListeners();
      onEnded?.();
    }, (effectiveDurationSec + 0.6) * 1000);
  }

  public async exportWav(rawTrack: GeneratedTrack): Promise<Blob> {
    const track = sanitizeTrack(rawTrack);
    const sampleRate = 44100;
    const stepDurationSec = Math.max(0.05, 60 / track.bpm / 4);
    const musicTotalSec = track.bars * 16 * stepDurationSec + 1.2;

    const tempOffline = new OfflineAudioContext(2, 44100, sampleRate);
    const vocalBuffer = await decodeVocalBuffer(tempOffline, track);
    const totalSec = vocalBuffer
      ? Math.max(musicTotalSec, vocalBuffer.duration + 0.8)
      : musicTotalSec;

    const offline = new OfflineAudioContext(
      2,
      Math.max(44100, Math.ceil(sampleRate * totalSec)),
      sampleRate
    );
    const masterGain = offline.createGain();
    masterGain.gain.setValueAtTime(0.85, 0);
    const compressor = offline.createDynamicsCompressor();
    masterGain.connect(compressor);
    compressor.connect(offline.destination);

    scheduleTrackOnContext(offline, masterGain, track, 0.05, vocalBuffer);
    const renderedBuffer = await offline.startRendering();
    return encodeWavFromAudioBuffer(renderedBuffer);
  }
}

export const musicSynth = new MusicSynthPlayer();
