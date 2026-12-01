import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Disc3,
  Download,
  Flame,
  Loader2,
  Mic2,
  Music,
  Play,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from "lucide-react";
import type { CompanionMode, GeneratedTrack, SongCreationMode } from "../types";
import { musicSynth, sanitizeTrack } from "../utils/musicSynth";
import { soundEffects } from "../utils/soundEffects";

const MUSIC_STORAGE_KEY = "angels-tec-music-library-v1";

const MODE_OPTIONS: Array<{
  id: SongCreationMode;
  label: string;
  icon: typeof Music;
  placeholder: string;
}> = [
  {
    id: "song",
    label: "Full Song",
    icon: Sparkles,
    placeholder: "What should the song be about? (e.g. midnight drive by the ocean, chasing big dreams)...",
  },
  {
    id: "rap",
    label: "Rap Mode",
    icon: Flame,
    placeholder: "Give a rap topic, punchline theme, or energy (e.g. unstoppable focus, city lights)...",
  },
  {
    id: "beat",
    label: "Beat Only",
    icon: Disc3,
    placeholder: "Describe the beat mood, tempo, and instruments...",
  },
];

const GENRE_CHIPS: Record<SongCreationMode, string[]> = {
  song: ["Melodic Pop", "R&B Soul", "Dream Synth", "Acoustic Anthem"],
  rap: ["Trap 808", "Boom Bap", "Melodic Rap", "West Coast Bounce"],
  beat: ["Lo-Fi Chill", "Synthwave", "Future Bass", "Celestial Ambient"],
};

const STARTER_PROMPTS: Record<SongCreationMode, string[]> = {
  song: [
    "Uplifting chorus about rising above stormy skies with glowing confidence",
    "Smooth late-night R&B song about ocean waves and city reflections",
  ],
  rap: [
    "High-energy rap verse and hook about turning late-night grind into gold",
    "Melodic 808 rap flow about floating above the noise with unstoppable focus",
  ],
  beat: [
    "Dreamy floating water droplet synthwave groove in C major",
    "Crisp lo-fi raindrop study beat with warm Rhodes chords",
  ],
};

const DEFAULT_STARTER_TRACK: GeneratedTrack = {
  id: "track_starter_angel_tide",
  createdAt: Date.now(),
  prompt: "Gentle cerulean water sanctuary theme",
  mode: "song",
  title: "Cerulean Tide Prelude",
  genre: "Ambient Pop",
  mood: "Serene",
  bpm: 102,
  keySignature: "C Major",
  bars: 8,
  description:
    "A gentle, uplifting sanctuary melody composed and refined by The Angels Tec AI.",
  angelsTecIntro:
    "I tuned these crystalline chords and ocean-glow melodies for you—press play whenever you want to hear the sanctuary theme!",
  lyrics:
    "[Verse 1]\nFloating above the quiet tide,\nHalo glowing in the azure sky.\n\n[Chorus]\nEvery ripple carries light tonight,\nEvery note drifts soft and bright.",
  sections: [
    {
      label: "Verse 1",
      lines: [
        "Floating above the quiet tide,",
        "Halo glowing in the azure sky.",
      ],
    },
    {
      label: "Chorus",
      lines: [
        "Every ripple carries light tonight,",
        "Every note drifts soft and bright.",
      ],
    },
  ],
  deliveredBy: "The Angels Tec AI",
  chords: [
    { bar: 0, name: "Cmaj7", midis: [60, 64, 67, 71] },
    { bar: 1, name: "Am7", midis: [57, 60, 64, 67] },
    { bar: 2, name: "Fmaj7", midis: [53, 57, 60, 64] },
    { bar: 3, name: "G6", midis: [55, 59, 62, 64] },
    { bar: 4, name: "Cmaj7", midis: [60, 64, 67, 71] },
    { bar: 5, name: "Em7", midis: [59, 62, 67, 71] },
    { bar: 6, name: "Dm9", midis: [57, 60, 64, 69] },
    { bar: 7, name: "G7sus4", midis: [55, 60, 62, 65] },
  ],
  melody: [
    { step: 0, midi: 76, durationSteps: 4, velocity: 0.8 },
    { step: 6, midi: 79, durationSteps: 4, velocity: 0.85 },
    { step: 12, midi: 74, durationSteps: 4, velocity: 0.75 },
    { step: 16, midi: 72, durationSteps: 6, velocity: 0.8 },
    { step: 24, midi: 76, durationSteps: 4, velocity: 0.75 },
    { step: 32, midi: 77, durationSteps: 4, velocity: 0.85 },
    { step: 38, midi: 76, durationSteps: 4, velocity: 0.8 },
    { step: 44, midi: 72, durationSteps: 4, velocity: 0.75 },
    { step: 48, midi: 74, durationSteps: 8, velocity: 0.85 },
    { step: 64, midi: 79, durationSteps: 4, velocity: 0.9 },
    { step: 70, midi: 83, durationSteps: 6, velocity: 0.88 },
    { step: 80, midi: 81, durationSteps: 4, velocity: 0.82 },
    { step: 86, midi: 79, durationSteps: 4, velocity: 0.78 },
    { step: 96, midi: 76, durationSteps: 4, velocity: 0.8 },
    { step: 104, midi: 74, durationSteps: 4, velocity: 0.75 },
    { step: 112, midi: 72, durationSteps: 10, velocity: 0.85 },
  ],
  bass: [
    { step: 0, midi: 48, durationSteps: 8, velocity: 0.85 },
    { step: 8, midi: 48, durationSteps: 8, velocity: 0.75 },
    { step: 16, midi: 45, durationSteps: 8, velocity: 0.85 },
    { step: 24, midi: 45, durationSteps: 8, velocity: 0.75 },
    { step: 32, midi: 41, durationSteps: 8, velocity: 0.85 },
    { step: 40, midi: 41, durationSteps: 8, velocity: 0.75 },
    { step: 48, midi: 43, durationSteps: 8, velocity: 0.85 },
    { step: 56, midi: 43, durationSteps: 8, velocity: 0.75 },
    { step: 64, midi: 48, durationSteps: 8, velocity: 0.85 },
    { step: 80, midi: 47, durationSteps: 8, velocity: 0.8 },
    { step: 96, midi: 45, durationSteps: 8, velocity: 0.85 },
    { step: 112, midi: 43, durationSteps: 12, velocity: 0.85 },
  ],
  arpeggio: [
    { step: 2, midi: 84, durationSteps: 2, velocity: 0.55 },
    { step: 10, midi: 88, durationSteps: 2, velocity: 0.55 },
    { step: 18, midi: 84, durationSteps: 2, velocity: 0.55 },
    { step: 26, midi: 88, durationSteps: 2, velocity: 0.55 },
    { step: 34, midi: 81, durationSteps: 2, velocity: 0.55 },
    { step: 50, midi: 83, durationSteps: 2, velocity: 0.55 },
    { step: 66, midi: 84, durationSteps: 2, velocity: 0.6 },
    { step: 74, midi: 91, durationSteps: 2, velocity: 0.6 },
    { step: 98, midi: 84, durationSteps: 2, velocity: 0.55 },
    { step: 114, midi: 86, durationSteps: 2, velocity: 0.55 },
  ],
  kickSteps: [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112],
  snareSteps: [4, 12, 20, 28, 36, 44, 52, 60, 68, 76, 84, 92, 100, 108, 116],
  hatSteps: [
    2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58, 62, 66, 70, 74,
    78, 82, 86, 90, 94, 98, 102, 106, 110, 114, 118,
  ],
};

function loadTracks(): GeneratedTrack[] {
  try {
    const raw = localStorage.getItem(MUSIC_STORAGE_KEY);
    if (!raw) return [DEFAULT_STARTER_TRACK];
    const parsed = JSON.parse(raw) as GeneratedTrack[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((t) => sanitizeTrack(t));
    }
  } catch {
    // Fallback
  }
  return [DEFAULT_STARTER_TRACK];
}

interface MusicStudioProps {
  companionMode?: CompanionMode;
  onMusicActivity?: (active: boolean, mood?: string) => void;
}

export const MusicStudio: React.FC<MusicStudioProps> = ({
  companionMode = "angels",
  onMusicActivity,
}) => {
  const [tracks, setTracks] = useState<GeneratedTrack[]>(loadTracks);
  const [activeTrackId, setActiveTrackId] = useState<string>(() => {
    return loadTracks()[0].id;
  });
  const [creationMode, setCreationMode] = useState<SongCreationMode>("song");
  const [selectedGenre, setSelectedGenre] = useState<string>("Melodic Pop");
  const [includeVocals, setIncludeVocals] = useState<boolean>(true);
  const [prompt, setPrompt] = useState("");
  const [lengthMode, setLengthMode] = useState<"clip" | "full">("clip");
  const [isComposing, setIsComposing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeLineIndex, setActiveLineIndex] = useState<number | null>(null);

  const vizCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastActiveLineRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      // Strip large base64 vocal payloads before persisting to localStorage
      const persistable = tracks.map(
        ({ vocalAudioBase64: _v, vocalMimeType: _m, ...rest }) => rest
      );
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Ignore quota errors
    }
  }, [tracks]);

  const activeTrack =
    tracks.find((t) => t.id === activeTrackId) ?? tracks[0];

  const lyricSyncModel = useMemo(() => {
    const sections =
      activeTrack.sections && activeTrack.sections.length > 0
        ? activeTrack.sections
        : (activeTrack.lyrics || activeTrack.description || "")
            .split(/\r?\n\s*\r?\n/)
            .map((block, idx) => {
              const rawLines = block
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
              if (rawLines.length === 0) return null;
              const headerMatch = rawLines[0].match(/^\[([^\]]+)\]$/);
              if (headerMatch) {
                return {
                  label: headerMatch[1].trim(),
                  lines: rawLines.slice(1),
                };
              }
              return {
                label: activeTrack.mode === "rap" ? `Verse ${idx + 1}` : `Part ${idx + 1}`,
                lines: rawLines,
              };
            })
            .filter(
              (s): s is { label: string; lines: string[] } =>
                Boolean(s && s.lines.length > 0)
            );

    const flatLines: Array<{
      globalIdx: number;
      sectionIdx: number;
      lineIdx: number;
      text: string;
      startRatio: number;
      endRatio: number;
    }> = [];

    const weights: number[] = [];
    sections.forEach((sec, sectionIdx) => {
      sec.lines.forEach((text, lineIdx) => {
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const w = Math.max(2, wordCount + 1.5);
        weights.push(w);
        flatLines.push({
          globalIdx: flatLines.length,
          sectionIdx,
          lineIdx,
          text,
          startRatio: 0,
          endRatio: 1,
        });
      });
    });

    const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
    let cumulative = 0;
    for (let i = 0; i < flatLines.length; i++) {
      flatLines[i].startRatio = cumulative / totalWeight;
      cumulative += weights[i];
      flatLines[i].endRatio = cumulative / totalWeight;
    }

    const sectionLineRanges = sections.map((sec, sectionIdx) => {
      const indices = flatLines
        .filter((l) => l.sectionIdx === sectionIdx)
        .map((l) => l.globalIdx);
      return {
        label: sec.label,
        lines: sec.lines,
        startGlobalIdx: indices[0] ?? 0,
      };
    });

    return {
      sections: sectionLineRanges,
      flatLines,
      totalLines: flatLines.length,
    };
  }, [activeTrack]);

  useEffect(() => {
    return musicSynth.subscribePlayback((playingTrackId) => {
      setIsPlaying(playingTrackId === activeTrack.id);
      if (playingTrackId !== activeTrack.id) {
        lastActiveLineRef.current = null;
        setActiveLineIndex(null);
      }
    });
  }, [activeTrack.id]);

  // Synchronize highlighted lyric line with live AudioContext / speech timing
  useEffect(() => {
    if (!isPlaying || lyricSyncModel.totalLines === 0) {
      lastActiveLineRef.current = null;
      setActiveLineIndex(null);
      return;
    }

    let rafId = 0;
    const syncTick = () => {
      const timing = musicSynth.getPlaybackTiming();
      let nextIdx: number | null = null;

      if (timing.playing && timing.trackId === activeTrack.id) {
        if (timing.activeSpeechLineIndex !== null) {
          nextIdx = Math.min(
            lyricSyncModel.totalLines - 1,
            Math.max(0, timing.activeSpeechLineIndex)
          );
        } else {
          const useVocalWindow =
            timing.vocalDurationSec !== null && timing.vocalDurationSec > 0;
          const windowStart = useVocalWindow ? 0.15 : 0;
          const windowDuration = useVocalWindow
            ? Math.max(0.8, timing.vocalDurationSec!)
            : Math.max(1, timing.totalDurationSec);

          const rawRatio = (timing.elapsedSec - windowStart) / windowDuration;
          const clampedRatio = Math.max(0, Math.min(0.9999, rawRatio));

          const found = lyricSyncModel.flatLines.find(
            (l) => clampedRatio >= l.startRatio && clampedRatio < l.endRatio
          );
          nextIdx = found
            ? found.globalIdx
            : lyricSyncModel.totalLines - 1;
        }
      }

      if (nextIdx !== lastActiveLineRef.current) {
        lastActiveLineRef.current = nextIdx;
        setActiveLineIndex(nextIdx);
      }

      rafId = window.requestAnimationFrame(syncTick);
    };

    rafId = window.requestAnimationFrame(syncTick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTrack.id, isPlaying, lyricSyncModel]);

  // Smoothly auto-scroll the lyrics sheet to keep the performed line centered
  useEffect(() => {
    if (activeLineIndex === null) return;
    const container = lyricsContainerRef.current;
    const lineEl = lineRefs.current[activeLineIndex];
    if (!container || !lineEl) return;

    const containerRect = container.getBoundingClientRect();
    const lineRect = lineEl.getBoundingClientRect();
    const offsetInside =
      lineRect.top - containerRect.top + container.scrollTop;
    const targetTop = Math.max(
      0,
      offsetInside - container.clientHeight / 2 + lineEl.clientHeight / 2
    );

    container.scrollTo({
      top: targetTop,
      behavior: "smooth",
    });
  }, [activeLineIndex, activeTrack.id]);

  // Reset lyrics scroll to top when switching tracks while idle
  useEffect(() => {
    const container = lyricsContainerRef.current;
    if (container && !isPlaying) {
      container.scrollTop = 0;
    }
  }, [activeTrack.id, isPlaying]);

  const handleModeChange = (nextMode: SongCreationMode) => {
    soundEffects.playClick();
    setCreationMode(nextMode);
    setSelectedGenre(GENRE_CHIPS[nextMode][0]);
  };

  // Live audio frequency spectrum & progress bar canvas
  useEffect(() => {
    const canvas = vizCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 600;
      const h = canvas.clientHeight || 120;
      if (canvas.width !== Math.floor(w * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      ctx.clearRect(0, 0, w, h);

      const bins = musicSynth.getFrequencyBins();
      const progress = musicSynth.getProgress();
      const barCount = 44;
      const gap = 4;
      const barW = Math.max(4, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const val = bins ? bins[i % bins.length] / 255 : 0.09 + Math.sin(i * 0.45) * 0.04;
        const barH = Math.max(6, val * (h - 22));
        const x = i * (barW + gap);
        const y = h - 10 - barH;
        const played = i / barCount <= progress;

        ctx.fillStyle = played
          ? "#0284C7"
          : bins
            ? "#38BDF8"
            : "#CBD8E6";
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePlayToggle = async (trackToPlay = activeTrack) => {
    if (isPlaying && trackToPlay.id === activeTrack.id) {
      musicSynth.stop();
      setIsPlaying(false);
      onMusicActivity?.(false);
      return;
    }

    setError(null);
    setActiveTrackId(trackToPlay.id);
    setIsPlaying(true);
    onMusicActivity?.(true, trackToPlay.mood);
    try {
      await musicSynth.play(
        trackToPlay,
        () => {
          setIsPlaying(false);
          onMusicActivity?.(false);
        },
        companionMode
      );
    } catch (err) {
      setIsPlaying(false);
      onMusicActivity?.(false);
      setError(
        err instanceof Error ? err.message : "Unable to play audio in browser."
      );
    }
  };

  const handleGenerate = async (customPrompt?: string) => {
    const cleanPrompt = (customPrompt ?? prompt).trim();
    if (!cleanPrompt || isComposing) return;

    soundEffects.playClick();
    setError(null);
    setIsComposing(true);

    try {
      const res = await fetch("/api/song-rap/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: cleanPrompt,
          mode: creationMode,
          genre: selectedGenre,
          lengthMode,
          includeVocals: creationMode !== "beat" && includeVocals,
          companionMode,
        }),
      });

      const rawBody = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(
          (typeof data.error === "string" && data.error) ||
            "Unable to create track right now."
        );
      }

      const newTrack: GeneratedTrack = sanitizeTrack({
        ...(data as unknown as GeneratedTrack),
        id: `track_${Date.now()}`,
        createdAt: Date.now(),
        prompt: cleanPrompt,
      });

      setTracks((prev) => [newTrack, ...prev]);
      setActiveTrackId(newTrack.id);
      setPrompt("");
      soundEffects.playReply("excited");
      await handlePlayToggle(newTrack);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to craft your song or rap."
      );
    } finally {
      setIsComposing(false);
    }
  };

  const handleExportWav = async () => {
    if (isExporting) return;
    soundEffects.playClick();
    setError(null);
    setIsExporting(true);
    try {
      const blob = await musicSynth.exportWav(activeTrack);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeTrack.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to export WAV audio."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLyrics = async () => {
    const textToCopy = activeTrack.sections?.length
      ? activeTrack.sections
          .map((s) => `[${s.label}]\n${s.lines.join("\n")}`)
          .join("\n\n")
      : activeTrack.lyrics || activeTrack.description;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      soundEffects.playClick();
      setCopiedLyrics(true);
      window.setTimeout(() => setCopiedLyrics(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDeleteTrack = (id: string) => {
    soundEffects.playClick();
    if (id === activeTrack.id && isPlaying) {
      musicSynth.stop();
      setIsPlaying(false);
    }
    setTracks((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) return [DEFAULT_STARTER_TRACK];
      if (id === activeTrackId) setActiveTrackId(remaining[0].id);
      return remaining;
    });
  };

  const currentModeConfig =
    MODE_OPTIONS.find((m) => m.id === creationMode) ?? MODE_OPTIONS[0];

  return (
    <div className="flex-1 h-full overflow-y-auto thin-scrollbar px-4 sm:px-8 py-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header & Song / Rap Creation Controls */}
        <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F1D2E] tracking-tight">
                Song &amp; Rap Studio
              </h1>
              <p className="text-sm text-[#4D627A] mt-1">
                Ask for any song, rap, or beat—sent to Gemini AI to compose, sing &amp; rap, and played live inside The Angels Tec.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF4FA]">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setLengthMode("clip");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lengthMode === "clip"
                    ? "bg-white text-[#0F1D2E] shadow-xs"
                    : "text-[#4D627A] hover:text-[#0F1D2E]"
                }`}
              >
                8-Bar Drop
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setLengthMode("full");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lengthMode === "full"
                    ? "bg-white text-[#0F1D2E] shadow-xs"
                    : "text-[#4D627A] hover:text-[#0F1D2E]"
                }`}
              >
                16-Bar Track
              </button>
            </div>
          </div>

          {/* Mode Tabs + Vocals Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F0F7FD] border border-[#DCE6F2]">
              {MODE_OPTIONS.map((m) => {
                const Icon = m.icon;
                const active = creationMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    className={`h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-[#0284C7] text-white shadow-xs"
                        : "text-[#334E68] hover:text-[#0F1D2E]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {creationMode !== "beat" && (
              <button
                type="button"
                aria-pressed={includeVocals}
                onClick={() => {
                  soundEffects.playClick();
                  setIncludeVocals((v) => !v);
                }}
                className={`h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  includeVocals
                    ? "bg-[#E8F4FD] border-[#38BDF8] text-[#0369A1]"
                    : "bg-white border-[#DCE6F2] text-[#4D627A]"
                }`}
              >
                <Mic2 className="w-3.5 h-3.5" />
                <span>
                  {includeVocals ? "Gemini AI Vocals: On" : "Vocals: Off"}
                </span>
              </button>
            )}
          </div>

          {/* Style Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#556B82] mr-1">
              <Sliders className="w-3 h-3" />
              Style:
            </span>
            {GENRE_CHIPS[creationMode].map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setSelectedGenre(genre);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedGenre === genre
                    ? "bg-[#E8F4FD] border-[#38BDF8] text-[#0369A1] font-semibold"
                    : "bg-[#F8FBFE] border-[#DCE6F2] text-[#4D627A] hover:text-[#0F1D2E]"
                }`}
              >
                {genre}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenerate();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={currentModeConfig.placeholder}
              className="flex-1 h-11 px-4 rounded-xl bg-[#F5F9FD] border border-[#DCE6F2] text-sm text-[#0F1D2E] placeholder:text-[#7A90A8] focus:outline-none focus:border-[#38BDF8] focus:bg-white"
            />
            <button
              type="submit"
              disabled={isComposing || !prompt.trim()}
              className="h-11 px-5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD8E6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isComposing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Crafting...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>
                    {creationMode === "rap"
                      ? "Drop Rap"
                      : creationMode === "song"
                        ? "Create Song"
                        : "Build Beat"}
                  </span>
                </>
              )}
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS[creationMode].map((item) => (
              <button
                key={item}
                type="button"
                disabled={isComposing}
                onClick={() => void handleGenerate(item)}
                className="px-3 py-1.5 rounded-lg bg-[#F4F8FC] hover:bg-[#E8F4FD] border border-[#E2EAF2] text-xs text-[#334E68] text-left transition-colors cursor-pointer"
              >
                {item}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-800">
              {error}
            </div>
          )}
        </div>

        {/* Active Song / Rap Stage + Library */}
        <div className="grid gap-5 items-start grid-cols-1 lg:grid-cols-3">
          <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-4 sm:p-6 space-y-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F1D2E]">
                  {activeTrack.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#556B82] font-mono-nums">
                  <span className="capitalize">
                    {activeTrack.mode || "song"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTrack.genre}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTrack.mood}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTrack.bpm} BPM</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTrack.keySignature}</span>
                  {activeTrack.vocalAudioBase64 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#0369A1] font-semibold">
                        Gemini Vocals
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePlayToggle(activeTrack)}
                  className={`h-11 px-4 rounded-xl inline-flex items-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isPlaying
                      ? "bg-[#0F1D2E] hover:bg-[#1E354D] text-white"
                      : "bg-[#0284C7] hover:bg-[#0369A1] text-white"
                  }`}
                >
                  {isPlaying ? (
                    <>
                      <Square className="w-4 h-4" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleExportWav()}
                  className="h-11 px-4 rounded-xl bg-[#F0F7FD] hover:bg-[#E0F2FE] border border-[#BAE6FD] text-sm font-semibold text-[#0369A1] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExporting ? "Rendering..." : "Export WAV"}</span>
                </button>
              </div>
            </div>

            {/* Companion Note from The Angels Tec AI */}
            {activeTrack.angelsTecIntro && (
              <div className="rounded-xl bg-[#EEF7FE] border border-[#BAE6FD] px-4 py-3 text-sm text-[#0C4A6E] leading-relaxed">
                <span className="font-semibold">The Angels Tec AI: </span>
                {activeTrack.angelsTecIntro}
              </div>
            )}

            {/* Direct Gemini AI Vocal Audio Track Player (when vocal audio is attached) */}
            {activeTrack.vocalAudioBase64 && (
              <div className="rounded-xl bg-[#F0F7FD] border border-[#BAE6FD] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0C4A6E]">
                  <Mic2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                  <span>
                    {activeTrack.mode === "rap"
                      ? "Gemini AI Rapping Track"
                      : "Gemini AI Singing Track"}
                  </span>
                </div>
                <audio
                  key={activeTrack.id}
                  controls
                  src={`data:${activeTrack.vocalMimeType || "audio/wav"};base64,${activeTrack.vocalAudioBase64}`}
                  className="h-8 max-w-full sm:w-72"
                />
              </div>
            )}

            {/* Live Frequency Canvas */}
            <div className="rounded-xl bg-[#F5F9FD] border border-[#E2EAF2] p-3">
              <canvas
                ref={vizCanvasRef}
                className="w-full h-24 block"
                aria-label="Audio frequency visualizer"
              />
            </div>

            {/* Structured Song / Rap Lyrics Sheet with Synchronized Scrolling & Highlighting */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#4D627A]">
                    {activeTrack.mode === "rap"
                      ? "Rap Bars & Flow Sheet"
                      : activeTrack.mode === "beat"
                        ? "Arrangement Notes"
                        : "Song Lyrics & Melody"}
                  </h3>
                  {isPlaying && activeLineIndex !== null && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#E0F2FE] border border-[#BAE6FD] text-[10px] font-semibold text-[#0369A1]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] animate-pulse" />
                      <span>Live Sync</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyLyrics()}
                  className="h-8 px-2.5 rounded-lg border border-[#DCE6F2] bg-white hover:bg-[#F4F8FC] text-xs font-medium text-[#334E68] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedLyrics ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Lyrics</span>
                    </>
                  )}
                </button>
              </div>

              {lyricSyncModel.sections.length > 0 ? (
                <div
                  ref={lyricsContainerRef}
                  className="max-h-[300px] overflow-y-auto thin-scrollbar rounded-xl bg-[#F8FBFE] border border-[#E2EAF2] p-3.5 sm:p-4 space-y-4 scroll-smooth"
                >
                  {lyricSyncModel.sections.map((section, sIdx) => (
                    <div
                      key={`${section.label}-${sIdx}`}
                      className="space-y-1.5"
                    >
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1] px-1">
                        {section.label}
                      </div>
                      <div className="space-y-1">
                        {section.lines.map((line, lIdx) => {
                          const globalIdx = section.startGlobalIdx + lIdx;
                          const isCurrent =
                            isPlaying && activeLineIndex === globalIdx;
                          const isPast =
                            isPlaying &&
                            activeLineIndex !== null &&
                            globalIdx < activeLineIndex;

                          return (
                            <div
                              key={globalIdx}
                              ref={(el) => {
                                lineRefs.current[globalIdx] = el;
                              }}
                              aria-current={isCurrent ? "true" : undefined}
                              className={`flex items-center gap-2 text-sm leading-relaxed rounded-lg transition-all duration-200 ${
                                isCurrent
                                  ? "font-bold text-[#0C4A6E] bg-[#E0F2FE] border-l-4 border-[#0284C7] pl-3 pr-3 py-1.5 shadow-2xs scale-[1.01] origin-left"
                                  : isPast
                                    ? "font-normal text-[#7A90A8] pl-3.5 pr-2 py-1"
                                    : "font-normal text-[#1E354D] pl-3.5 pr-2 py-1"
                              }`}
                            >
                              {isCurrent && (
                                <span
                                  className="w-2 h-2 rounded-full bg-[#0284C7] animate-pulse shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="flex-1">{line}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#334E68] leading-relaxed whitespace-pre-line">
                  {activeTrack.lyrics || activeTrack.description}
                </p>
              )}

              <div>
                <h3 className="text-xs font-semibold text-[#4D627A] mb-1.5">
                  Chord Progression
                </h3>
                <div className="flex flex-wrap gap-1.5 text-xs font-mono-nums text-[#0F1D2E]">
                  {activeTrack.chords.map((c, idx) => (
                    <span
                      key={`${c.bar}-${idx}`}
                      className="px-2.5 py-1 rounded-md bg-[#F4F8FC] border border-[#E2EAF2]"
                    >
                      {c.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Saved Track Library */}
          <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#0F1D2E]">
                Saved Tracks
              </h2>
              <span className="text-xs text-[#6B8199] font-mono-nums">
                {tracks.length} tracks
              </span>
            </div>

            <div className="space-y-1.5 max-h-[420px] overflow-y-auto thin-scrollbar">
              {tracks.map((track) => {
                const selected = track.id === activeTrack.id;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                      selected
                        ? "bg-[#E8F4FD] border border-[#BAE6FD]"
                        : "hover:bg-[#F5F9FD] border border-transparent"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        soundEffects.playClick();
                        void handlePlayToggle(track);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        {track.mode === "rap" ? (
                          <Flame className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                        ) : (
                          <Music className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                        )}
                        <span className="text-sm font-semibold text-[#0F1D2E] truncate">
                          {track.title}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6B8199] font-mono-nums truncate">
                        {track.genre} · {track.bpm} BPM · {track.keySignature}
                      </div>
                    </button>

                    {tracks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTrack(track.id)}
                        aria-label={`Delete ${track.title}`}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#7A90A8] hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
