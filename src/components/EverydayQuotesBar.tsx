import { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  Hand,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { CompanionMode } from "../types";
import {
  DOODLE_GESTURE_CONTROLS,
  getGestureDisplay,
  type DoodleGestureId,
} from "../utils/doodleGestures";
import { soundEffects } from "../utils/soundEffects";

const DAILY_QUOTES: Array<{ text: string; author: string }> = [
  {
    text: "Small ripples of curiosity become oceans of discovery.",
    author: "The Angels Tec",
  },
  {
    text: "Stay gentle with yourself; steady progress shines brightest.",
    author: "The Angels Tec",
  },
  {
    text: "Every great creation starts as a playful question.",
    author: "The Angels Tec",
  },
  {
    text: "Let your ideas flow like water—adaptable, clear, and unstoppable.",
    author: "The Angels Tec",
  },
  {
    text: "Kindness and clarity turn hard problems into calm breakthroughs.",
    author: "The Angels Tec",
  },
  {
    text: "Wonder is the spark behind every invention worth building.",
    author: "The Angels Tec",
  },
  {
    text: "Take a quiet breath—today still holds room for something remarkable.",
    author: "The Angels Tec",
  },
  {
    text: "Even a single droplet carries reflections of the entire sky.",
    author: "The Angels Tec",
  },
  {
    text: "Build things that make people smile without needing a manual.",
    author: "The Angels Tec",
  },
  {
    text: "Momentum begins the moment you dare to sketch version one.",
    author: "The Angels Tec",
  },
];

function getInitialDailyIndex(): number {
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000
  );
  return Math.abs(dayOfYear) % DAILY_QUOTES.length;
}

interface EverydayQuotesBarProps {
  companionMode?: CompanionMode;
  requestedMode?: CompanionMode;
  isTransforming?: boolean;
  onChangeCompanionMode?: (mode: CompanionMode) => void;
  onTriggerGesture?: (gestureId: DoodleGestureId) => void;
}

export function EverydayQuotesBar({
  companionMode = "angels",
  requestedMode = companionMode,
  isTransforming = false,
  onChangeCompanionMode,
  onTriggerGesture,
}: EverydayQuotesBarProps) {
  const [quoteIdx, setQuoteIdx] = useState<number>(getInitialDailyIndex);
  const [showGesturesStrip, setShowGesturesStrip] = useState(true);
  const quoteScrollRef = useRef<HTMLDivElement | null>(null);
  const gestureScrollRef = useRef<HTMLDivElement | null>(null);
  const quote = DAILY_QUOTES[quoteIdx];
  const isAngelsDemons = requestedMode === "angels-demons";

  const handleNext = () => {
    setQuoteIdx((prev) => (prev + 1) % DAILY_QUOTES.length);
    if (quoteScrollRef.current) {
      quoteScrollRef.current.scrollTo({ left: 0, behavior: "smooth" });
    }
  };

  const scrollHorizontal = (
    el: HTMLDivElement | null,
    delta: number
  ) => {
    if (!el) return;
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  return (
    <div
      className={`w-full max-w-full overflow-hidden border-b transition-colors shrink-0 ${
        isAngelsDemons
          ? "border-amber-200/80 bg-gradient-to-r from-amber-50/90 via-white/95 to-rose-50/90"
          : "border-sky-100/90 bg-gradient-to-r from-sky-50/90 via-white/95 to-cyan-50/90"
      }`}
    >
      <div className="w-full max-w-full flex flex-col lg:flex-row lg:items-center lg:justify-between min-w-0 px-3 sm:px-5 py-1 gap-1.5 lg:gap-3">
        {/* Daily Quote — Horizontally Scrollable to Both Sides */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0 max-w-full">
          <span
            className={`text-[11px] font-semibold tracking-wide shrink-0 whitespace-nowrap ${
              isAngelsDemons ? "text-amber-700" : "text-sky-700"
            }`}
          >
            Daily Quote
          </span>
          <span aria-hidden="true" className="text-slate-300 text-xs shrink-0">
            ·
          </span>

          <button
            type="button"
            onClick={() => scrollHorizontal(quoteScrollRef.current, -140)}
            aria-label="Scroll quote left"
            title="Scroll quote left"
            className={`w-5 h-5 rounded inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isAngelsDemons
                ? "text-amber-700 hover:bg-amber-100/80"
                : "text-sky-700 hover:bg-sky-100/80"
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div
            ref={quoteScrollRef}
            className="flex-1 min-w-0 overflow-x-auto thin-scrollbar touch-pan-x"
          >
            <p className="inline-block whitespace-nowrap text-xs text-[#23394D] py-0.5 pr-2">
              <span className="font-medium">&ldquo;{quote.text}&rdquo;</span>
              <span className="text-[#647D96] ml-1.5">— {quote.author}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => scrollHorizontal(quoteScrollRef.current, 140)}
            aria-label="Scroll quote right"
            title="Scroll quote right"
            className={`w-5 h-5 rounded inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isAngelsDemons
                ? "text-amber-700 hover:bg-amber-100/80"
                : "text-sky-700 hover:bg-sky-100/80"
            }`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleNext}
            title="Next everyday quote"
            className={`inline-flex items-center gap-1 rounded-md px-1.5 sm:px-2 py-0.5 text-[11px] font-medium transition cursor-pointer shrink-0 whitespace-nowrap ${
              isAngelsDemons
                ? "text-amber-800 hover:bg-amber-100/80"
                : "text-sky-700 hover:bg-sky-100/80"
            }`}
          >
            <RefreshCw className="w-3 h-3" />
            <span className="hidden sm:inline">Next</span>
          </button>
        </div>

        {/* Companion Mode Switcher + Top Gestures Toggle (Wraps cleanly inside screen bounds) */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5 min-w-0 max-w-full shrink-0 pt-0.5 lg:pt-0 border-t lg:border-t-0 border-sky-100/70">
          <button
            type="button"
            onClick={() => {
              soundEffects.playClick();
              setShowGesturesStrip((v) => !v);
            }}
            aria-expanded={showGesturesStrip}
            title="Show or hide doodle gesture controls and how to activate each gesture on the doodle"
            className={`h-6 px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAngelsDemons
                ? "border-amber-200 bg-white/80 text-amber-800 hover:bg-amber-100/60"
                : "border-sky-200/80 bg-white/80 text-sky-800 hover:bg-sky-100/60"
            }`}
          >
            <Hand className="w-3 h-3" />
            <span>Gestures · How to Activate</span>
            {showGesturesStrip ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>

          {onChangeCompanionMode && (
            <div className="flex items-center gap-1.5 min-w-0 max-w-full shrink-0">
              {isTransforming ? (
                <span className="text-[10.5px] font-medium text-amber-700 whitespace-nowrap shrink-0">
                  Transforming...
                </span>
              ) : (
                <span className="text-[11px] font-medium text-[#556B82] whitespace-nowrap shrink-0 hidden xl:inline">
                  {companionMode === "angels-demons"
                    ? "Angels & Demons"
                    : "Angels Tec"}
                </span>
              )}

              <div
                role="group"
                aria-label="Companion mode"
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100/90 border border-slate-200/90 max-w-full overflow-x-auto thin-scrollbar shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    onChangeCompanionMode("angels");
                  }}
                  aria-pressed={!isAngelsDemons}
                  className={`h-6 px-2 sm:px-2.5 rounded-md inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !isAngelsDemons
                      ? "bg-white text-sky-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>Angels Tec</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    onChangeCompanionMode("angels-demons");
                  }}
                  aria-pressed={isAngelsDemons}
                  className={`h-6 px-2 sm:px-2.5 rounded-md inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isAngelsDemons
                      ? "bg-gradient-to-r from-amber-500 to-rose-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Flame className="w-3 h-3 shrink-0" />
                  <span>Angels &amp; Demons</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top Doodle Gesture-to-Emotion Guide & Quick Controls — Side-Scrollable */}
      {showGesturesStrip && (
        <div
          className={`w-full max-w-full overflow-hidden border-t flex items-center gap-1.5 ${
            isAngelsDemons
              ? "border-amber-200/60 bg-amber-50/45"
              : "border-sky-100/80 bg-sky-50/45"
          } px-3 sm:px-5 py-1.5`}
        >
          <span
            className={`text-[10.5px] font-semibold uppercase tracking-wider shrink-0 whitespace-nowrap ${
              isAngelsDemons ? "text-amber-800/80" : "text-sky-800/80"
            }`}
          >
            Gestures (20):
          </span>

          <button
            type="button"
            onClick={() => scrollHorizontal(gestureScrollRef.current, -180)}
            aria-label="Scroll gestures left"
            className={`w-5 h-5 rounded inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isAngelsDemons
                ? "text-amber-700 hover:bg-amber-100/80"
                : "text-sky-700 hover:bg-sky-100/80"
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div
            ref={gestureScrollRef}
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto thin-scrollbar touch-pan-x pb-0.5"
          >
            {DOODLE_GESTURE_CONTROLS.map((item) => {
              const display = getGestureDisplay(item, requestedMode);
              if (item.interactive && onTriggerGesture) {
                const gestureId = item.id as DoodleGestureId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTriggerGesture(gestureId)}
                    title={`How to activate: ${display.description} (Emotion: ${display.emotion})`}
                    className={`px-2.5 py-1 rounded-lg border text-left inline-flex flex-col items-start justify-center transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAngelsDemons
                        ? "bg-white/90 border-amber-200/80 text-[#33221A] hover:bg-amber-100/70"
                        : "bg-white/90 border-sky-200/80 text-[#1E354D] hover:bg-sky-100/70"
                    }`}
                  >
                    <span className="text-[11px] inline-flex items-center gap-1">
                      <span className="font-semibold">{display.shortGesture}</span>
                      <span className="text-[#647D96]">→</span>
                      <span
                        className={`font-semibold ${
                          isAngelsDemons ? "text-amber-700" : "text-[#0369A1]"
                        }`}
                      >
                        {display.emotion}
                      </span>
                    </span>
                    <span className="text-[9.5px] text-[#556B82] leading-tight">
                      How: {display.activationHint}
                    </span>
                  </button>
                );
              }
              return (
                <span
                  key={item.id}
                  title={display.description}
                  className="px-2.5 py-1 rounded-lg border border-slate-200/80 bg-white/75 text-[#334E68] inline-flex flex-col items-start justify-center whitespace-nowrap shrink-0"
                >
                  <span className="text-[11px] inline-flex items-center gap-1">
                    <span className="font-semibold">{display.shortGesture}</span>
                    <span className="text-[#647D96]">→</span>
                    <span
                      className={`font-semibold ${
                        isAngelsDemons ? "text-amber-700" : "text-[#0369A1]"
                      }`}
                    >
                      {display.emotion}
                    </span>
                  </span>
                  <span className="text-[9.5px] text-[#556B82] leading-tight">
                    How: {display.activationHint}
                  </span>
                </span>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => scrollHorizontal(gestureScrollRef.current, 180)}
            aria-label="Scroll gestures right"
            className={`w-5 h-5 rounded inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isAngelsDemons
                ? "text-amber-700 hover:bg-amber-100/80"
                : "text-sky-700 hover:bg-sky-100/80"
            }`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
