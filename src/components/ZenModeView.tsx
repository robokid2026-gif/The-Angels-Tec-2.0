import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX, Wind } from "lucide-react";
import type { CompanionMode, ZenCadenceId, ZenSoundPreset } from "../types";
import { soundEffects } from "../utils/soundEffects";
import {
  evaluateBreathCycle,
  ZEN_CADENCES,
  zenAudio,
} from "../utils/zenAudio";

interface ZenModeViewProps {
  companionMode: CompanionMode;
  cadenceId: ZenCadenceId;
  zenStartedAt: number;
  isSoundMuted: boolean;
  onChangeCadence: (cadence: ZenCadenceId) => void;
}

const SOUND_PRESETS: Array<{ id: ZenSoundPreset; label: string }> = [
  { id: "celestial", label: "Celestial Pad" },
  { id: "ocean", label: "Ocean Breath" },
  { id: "rain", label: "Twilight Rain" },
];

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const ZenModeView: React.FC<ZenModeViewProps> = ({
  companionMode,
  cadenceId,
  zenStartedAt,
  isSoundMuted,
  onChangeCadence,
}) => {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundPreset, setSoundPreset] = useState<ZenSoundPreset>("celestial");
  const [volume, setVolume] = useState(0.55);
  const [breathLabel, setBreathLabel] = useState("Breathe In");
  const [secondsLeft, setSecondsLeft] = useState(6);
  const [breathPhase, setBreathPhase] = useState<
    "inhale" | "holdIn" | "exhale" | "holdOut"
  >("inhale");
  const [sessionSeconds, setSessionSeconds] = useState(0);

  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const haloGlowRef = useRef<HTMLDivElement | null>(null);

  const cadenceRef = useRef(cadenceId);
  cadenceRef.current = cadenceId;
  const startedAtRef = useRef(zenStartedAt);
  startedAtRef.current = zenStartedAt;

  // Start / stop procedural ambient soundscape cleanly
  useEffect(() => {
    zenAudio.setMuted(isSoundMuted || !soundEnabled);
  }, [isSoundMuted, soundEnabled]);

  useEffect(() => {
    if (soundEnabled && !isSoundMuted) {
      zenAudio.start(soundPreset, volume);
    } else {
      zenAudio.stop();
    }
    return () => {
      zenAudio.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundEnabled, soundPreset]);

  useEffect(() => {
    zenAudio.setVolume(volume);
  }, [volume]);

  // Synchronized 60fps breathing aura & ambient sound modulation loop
  useEffect(() => {
    let rafId = 0;
    const mountTime = performance.now();
    let lastLabel = "";
    let lastSec = -1;
    let lastPhase = "";
    let lastSessionSec = -1;

    const loop = (now: number) => {
      const cfg = ZEN_CADENCES[cadenceRef.current];
      const elapsedSec = Math.max(0, (now - startedAtRef.current) / 1000);
      const breath = evaluateBreathCycle(elapsedSec, cfg);

      const outerScale = 0.84 + breath.expansion * 0.56;
      const innerScale = 0.88 + breath.expansion * 0.42;
      const glowOpacity = 0.24 + breath.expansion * 0.42;

      if (outerRingRef.current) {
        outerRingRef.current.style.transform = `scale(${outerScale.toFixed(4)})`;
        outerRingRef.current.style.opacity = (0.38 + breath.expansion * 0.42).toFixed(3);
      }
      if (innerRingRef.current) {
        innerRingRef.current.style.transform = `scale(${innerScale.toFixed(4)})`;
        innerRingRef.current.style.opacity = (0.45 + breath.expansion * 0.45).toFixed(3);
      }
      if (haloGlowRef.current) {
        haloGlowRef.current.style.transform = `scale(${(0.9 + breath.expansion * 0.48).toFixed(4)})`;
        haloGlowRef.current.style.opacity = glowOpacity.toFixed(3);
      }

      zenAudio.setBreathFactor(breath.expansion);

      if (breath.label !== lastLabel) {
        lastLabel = breath.label;
        setBreathLabel(breath.label);
      }
      if (breath.secondsRemaining !== lastSec) {
        lastSec = breath.secondsRemaining;
        setSecondsLeft(breath.secondsRemaining);
      }
      if (breath.phase !== lastPhase) {
        lastPhase = breath.phase;
        setBreathPhase(breath.phase);
      }

      const sessSec = Math.floor((now - mountTime) / 1000);
      if (sessSec !== lastSessionSec) {
        lastSessionSec = sessSec;
        setSessionSeconds(sessSec);
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const cadence = ZEN_CADENCES[cadenceId];
  const isAD = companionMode === "angels-demons";

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex flex-col justify-between select-none transition-colors duration-700 ${
        isAD
          ? "bg-[radial-gradient(circle_at_50%_42%,#241B29_0%,#141522_52%,#0B0F1A_100%)] text-amber-50"
          : "bg-[radial-gradient(circle_at_50%_42%,#102A43_0%,#0B1D33_54%,#061322_100%)] text-sky-50"
      }`}
    >
      {/* Top Sanctuary Header */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-6 pt-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              isAD
                ? "bg-amber-400/15 text-amber-200 border border-amber-300/25"
                : "bg-sky-400/15 text-sky-200 border border-sky-300/25"
            }`}
          >
            <Wind className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-semibold tracking-tight truncate">
              Zen Sanctuary
            </h1>
            <p className="text-xs text-slate-300/85 truncate">
              {cadence.subtitle}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] text-slate-400">Session</div>
          <div className="font-mono-nums text-sm font-medium text-sky-100">
            {formatDuration(sessionSeconds)}
          </div>
        </div>
      </div>

      {/* Central Breathing Aura Field (DoodleCompanion floats gently in the exact center) */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-4 pointer-events-none">
        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
          <div
            ref={haloGlowRef}
            className={`absolute inset-0 rounded-full blur-2xl will-change-transform ${
              isAD
                ? "bg-[radial-gradient(circle,rgba(251,191,36,0.34)_0%,rgba(244,63,94,0.12)_55%,transparent_75%)]"
                : "bg-[radial-gradient(circle,rgba(125,211,252,0.42)_0%,rgba(56,189,248,0.14)_55%,transparent_75%)]"
            }`}
          />
          <div
            ref={outerRingRef}
            className={`absolute inset-2 rounded-full border will-change-transform ${
              isAD ? "border-amber-300/35" : "border-sky-300/35"
            }`}
          />
          <div
            ref={innerRingRef}
            className={`absolute inset-8 rounded-full border will-change-transform ${
              isAD ? "border-amber-200/45" : "border-cyan-200/45"
            }`}
          />
        </div>

        {/* Calm Phase & Countdown Guidance below the centered floating doodle */}
        <div className="mt-5 sm:mt-7 text-center space-y-1">
          <div className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white">
            {breathLabel}
          </div>
          <div className="flex items-center justify-center gap-2 text-xs sm:text-sm text-sky-200/80">
            <span className="font-mono-nums font-medium text-white">
              {secondsLeft}s
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {breathPhase === "inhale"
                ? "Feel your shoulders soften"
                : breathPhase === "holdIn"
                  ? "Rest at the top of the breath"
                  : breathPhase === "exhale"
                    ? "Let tension drift away"
                    : "Quiet stillness"}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Minimalist Control Bar */}
      <div className="relative z-20 px-6 pb-5 flex justify-center">
        <div className="w-full max-w-3xl rounded-2xl bg-[#0D1E31]/90 border border-white/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-lg">
          {/* Cadence Switcher */}
          <div
            role="group"
            aria-label="Breathing cadence"
            className="inline-flex items-center p-0.5 rounded-xl bg-white/8 border border-white/10"
          >
            {(Object.keys(ZEN_CADENCES) as ZenCadenceId[]).map((id) => {
              const item = ZEN_CADENCES[id];
              const active = cadenceId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    onChangeCadence(id);
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-sky-400 text-[#062238] font-semibold"
                      : "text-slate-200 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Soundscape Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEffects.playClick();
                setSoundEnabled((v) => !v);
              }}
              className={`h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                soundEnabled && !isSoundMuted
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                  : "bg-white/10 text-slate-300 hover:bg-white/15"
              }`}
            >
              {soundEnabled && !isSoundMuted ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Ambient On</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Play Ambient</span>
                </>
              )}
            </button>

            <div
              role="group"
              aria-label="Soundscape preset"
              className="inline-flex items-center p-0.5 rounded-xl bg-white/8 border border-white/10"
            >
              {SOUND_PRESETS.map((preset) => {
                const active = soundPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      soundEffects.playClick();
                      setSoundPreset(preset.id);
                      if (!soundEnabled) setSoundEnabled(true);
                    }}
                    className={`h-7 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-white text-[#082036] font-semibold"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center gap-1.5 pl-1">
              {isSoundMuted || !soundEnabled ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-300" />
              )}
              <input
                type="range"
                aria-label="Ambient volume"
                min={0.05}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-16 sm:w-20 accent-sky-400 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
