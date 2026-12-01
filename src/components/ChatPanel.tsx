import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  CloudSun,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Film,
  Globe,
  Hand,
  Image as ImageIcon,
  MapPin,
  Mic,
  MicOff,
  Music2,
  Navigation,
  PhoneOff,
  Plus,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import type {
  AttachmentKind,
  ChatAttachment,
  ChatGroundingMode,
  ChatMessage,
  ChatModelId,
  CompanionMode,
  DoodleExpression,
  UserLocation,
  VoiceStatus,
} from "../types";
import { ALL_EXPRESSIONS } from "../types";
import {
  DOODLE_GESTURE_CONTROLS,
  getGestureDisplay,
  type DoodleGestureId,
} from "../utils/doodleGestures";
import { soundEffects } from "../utils/soundEffects";
import { selectSpeechVoiceConfig } from "../utils/voiceSelection";
import { WeatherWidget } from "./WeatherWidget";

interface ChatPanelProps {
  messages: ChatMessage[];
  inputValue: string;
  isSending: boolean;
  streamingText?: string;
  errorMessage: string | null;
  voiceStatus: VoiceStatus;
  voiceError: string | null;
  liveInputPreview: string;
  liveOutputPreview: string;
  selectedModel: ChatModelId;
  fastMode: boolean;
  groundingMode: ChatGroundingMode;
  userLocation: UserLocation | null;
  locationStatus: "idle" | "locating" | "ready" | "denied";
  pendingAttachments: ChatAttachment[];
  currentExpression: DoodleExpression;
  companionMode?: CompanionMode;
  onSelectModel: (model: ChatModelId) => void;
  onToggleFastMode: () => void;
  onSelectGrounding: (mode: ChatGroundingMode) => void;
  onRequestLocation: () => void;
  onInputChange: (val: string) => void;
  onInputFocusChange: (focused: boolean) => void;
  onAddAttachments: (files: ChatAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  onAttachmentError: (msg: string) => void;
  onSelectExpression: (expr: DoodleExpression) => void;
  onSendMessage: () => void;
  onToggleDirectTalk: () => void;
  onDismissError: () => void;
  onSelectSuggestion: (prompt: string) => void;
  onTriggerGesture?: (gestureId: DoodleGestureId) => void;
}

const EXPRESSION_LABEL: Record<DoodleExpression, string> = Object.fromEntries(
  ALL_EXPRESSIONS.map((e) => [e.id, e.label])
) as Record<DoodleExpression, string>;

const MODEL_OPTIONS: Array<{
  id: ChatModelId;
  label: string;
  tierNote: string;
}> = [
  { id: "gemini-3.1-flash-lite", label: "Angels Swift", tierNote: "Instant" },
  { id: "gemini-4-hydrogen", label: "Angels Core", tierNote: "Balanced" },
  { id: "gemini-4-neon", label: "Angels Pro", tierNote: "Creative" },
  { id: "gemini-4-carbon", label: "Angels Deep", tierNote: "Deep Reason" },
];

const MODEL_DISPLAY_LABEL: Record<string, string> = Object.fromEntries(
  MODEL_OPTIONS.map((opt) => [opt.id, opt.label])
);

const STARTER_PROMPTS = [
  "What is the latest world news today?",
  "What is the weather forecast today?",
  "Give me Wikipedia and news links about ocean exploration",
  "I am stressed about my day, can you cheer me up?",
];

const MAX_FILE_BYTES = 18 * 1024 * 1024; // 18MB limit for browser attachment reading

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "csv",
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "html",
  "css",
  "scss",
  "sql",
  "xml",
  "yaml",
  "yml",
  "log",
  "env",
]);

function detectAttachmentKind(file: File): AttachmentKind {
  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  return "text";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function readFileToAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 18 MB upload limit.`);
  }
  const kind = detectAttachmentKind(file);
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (kind === "text" || TEXT_EXTENSIONS.has(ext) || file.type.startsWith("text/")) {
    const textContent = await file.text();
    return {
      id,
      name: file.name,
      mimeType: file.type || "text/plain",
      size: file.size,
      kind: "text",
      textContent: textContent.slice(0, 60000),
    };
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        reject(new Error(`Could not read "${file.name}".`));
        return;
      }
      resolve({
        id,
        name: file.name,
        mimeType: match[1] || file.type || "application/octet-stream",
        size: file.size,
        kind,
        previewUrl: kind === "image" ? dataUrl : undefined,
        base64Data: match[2],
      });
    };
    reader.onerror = () => reject(new Error(`Failed reading "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function renderInlineTokens(
  text: string,
  isUser: boolean
): React.ReactNode[] {
  const tokenRegex =
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')\]]+)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\n]+)\*/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2]) {
      nodes.push(
        <a
          key={`link_${keyIdx++}`}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 font-medium inline-flex items-center gap-0.5 break-all ${
            isUser
              ? "text-sky-100 hover:text-white"
              : "text-[#0369A1] hover:text-[#0284C7]"
          }`}
        >
          <span>{match[1]}</span>
          <ExternalLink className="w-3 h-3 inline shrink-0" />
        </a>
      );
    } else if (match[3]) {
      nodes.push(
        <a
          key={`url_${keyIdx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 font-medium inline-flex items-center gap-0.5 break-all ${
            isUser
              ? "text-sky-100 hover:text-white"
              : "text-[#0369A1] hover:text-[#0284C7]"
          }`}
        >
          <span>{match[3]}</span>
          <ExternalLink className="w-3 h-3 inline shrink-0" />
        </a>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={`bold_${keyIdx++}`} className="font-semibold">
          {match[4]}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <code
          key={`code_${keyIdx++}`}
          className={`px-1.5 py-0.5 rounded-md text-[13px] font-mono ${
            isUser
              ? "bg-white/15 text-white"
              : "bg-[#EDF5FC] text-[#0C4A6E] border border-[#DCE6F2]"
          }`}
        >
          {match[5]}
        </code>
      );
    } else if (match[6]) {
      nodes.push(
        <em key={`em_${keyIdx++}`} className="italic">
          {match[6]}
        </em>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

function renderFormattedText(
  text: string,
  isUser: boolean
): React.ReactNode {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 break-words">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`sp_${idx}`} className="h-1.5" aria-hidden="true" />;
        }
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
          return (
            <div
              key={`h_${idx}`}
              className={`font-display font-semibold tracking-tight pt-1 ${
                headingMatch[1].length <= 2 ? "text-base" : "text-[15px]"
              } ${isUser ? "text-white" : "text-[#0C4A6E]"}`}
            >
              {renderInlineTokens(headingMatch[2], isUser)}
            </div>
          );
        }
        const bulletMatch = line.match(/^\s*[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={`li_${idx}`} className="flex items-start gap-2 pl-1">
              <span
                className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
                  isUser ? "bg-sky-200" : "bg-[#0284C7]"
                }`}
                aria-hidden="true"
              />
              <span className="flex-1 min-w-0">
                {renderInlineTokens(bulletMatch[1], isUser)}
              </span>
            </div>
          );
        }
        const numMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={`ol_${idx}`} className="flex items-start gap-2 pl-1">
              <span
                className={`font-mono-nums text-xs font-semibold mt-1 shrink-0 ${
                  isUser ? "text-sky-100" : "text-[#0369A1]"
                }`}
              >
                {numMatch[1]}
              </span>
              <span className="flex-1 min-w-0">
                {renderInlineTokens(numMatch[2], isUser)}
              </span>
            </div>
          );
        }
        return (
          <div key={`p_${idx}`}>{renderInlineTokens(line, isUser)}</div>
        );
      })}
    </div>
  );
}

function stripSelfAnalysisSection(content: string): string {
  const match = content.match(
    /(?:^|\n)(?:\s*---\s*\n)?\s*(?:#{1,4}\s*|\*\*)?Self-Analysis(?:\*\*)?:?\s*(?:\n|$)/i
  );
  if (!match || match.index === undefined) {
    return content;
  }
  return content.slice(0, match.index).trimEnd();
}

function stripMarkdownForSpeech(content: string): string {
  return stripSelfAnalysisSection(content)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/```[\s\S]*?```/g, " code snippet ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSpeechChunks(text: string): string[] {
  if (text.length <= 210) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if ((current + " " + sentence).trim().length <= 210) {
      current = (current ? `${current} ` : "") + sentence;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text];
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  inputValue,
  isSending,
  streamingText = "",
  errorMessage,
  voiceStatus,
  voiceError,
  liveInputPreview,
  liveOutputPreview,
  selectedModel,
  fastMode,
  groundingMode,
  userLocation,
  locationStatus,
  pendingAttachments,
  currentExpression,
  companionMode = "angels",
  onSelectModel,
  onToggleFastMode,
  onSelectGrounding,
  onRequestLocation,
  onInputChange,
  onInputFocusChange,
  onAddAttachments,
  onRemoveAttachment,
  onAttachmentError,
  onSelectExpression,
  onSendMessage,
  onToggleDirectTalk,
  onDismissError,
  onSelectSuggestion,
  onTriggerGesture,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoAudioInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showControlsMenu, setShowControlsMenu] = useState(false);
  const [hiddenModes, setHiddenModes] = useState<{
    search: boolean;
    maps: boolean;
    emotions: boolean;
    lightning: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem("angels-tec-hidden-modes-v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<
          Record<"search" | "maps" | "emotions" | "lightning", boolean>
        >;
        return {
          search: Boolean(parsed.search),
          maps: Boolean(parsed.maps),
          emotions: Boolean(parsed.emotions),
          lightning: Boolean(parsed.lightning),
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { search: false, maps: false, emotions: false, lightning: false };
  });
  const [hiddenTiers, setHiddenTiers] = useState<Record<ChatModelId, boolean>>(
    () => {
      try {
        const raw = localStorage.getItem("angels-tec-hidden-tiers-v1");
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<
            Record<ChatModelId, boolean>
          >;
          return {
            "gemini-3.1-flash-lite": Boolean(parsed["gemini-3.1-flash-lite"]),
            "gemini-4-hydrogen": Boolean(parsed["gemini-4-hydrogen"]),
            "gemini-4-neon": Boolean(parsed["gemini-4-neon"]),
            "gemini-4-carbon": Boolean(parsed["gemini-4-carbon"]),
          };
        }
      } catch {
        // Ignore storage errors
      }
      return {
        "gemini-3.1-flash-lite": false,
        "gemini-4-hydrogen": false,
        "gemini-4-neon": false,
        "gemini-4-carbon": false,
      };
    }
  );
  const [isDragOver, setIsDragOver] = useState(false);
  const [readingMessageId, setReadingMessageId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        "angels-tec-hidden-modes-v1",
        JSON.stringify(hiddenModes)
      );
    } catch {
      // Ignore storage errors
    }
  }, [hiddenModes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "angels-tec-hidden-tiers-v1",
        JSON.stringify(hiddenTiers)
      );
    } catch {
      // Ignore storage errors
    }
  }, [hiddenTiers]);

  useEffect(() => {
    if (!showControlsMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowControlsMenu(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showControlsMenu]);

  const anyModeVisible =
    !hiddenModes.search ||
    !hiddenModes.maps ||
    !hiddenModes.emotions ||
    !hiddenModes.lightning;
  const anyModeHidden =
    hiddenModes.search ||
    hiddenModes.maps ||
    hiddenModes.emotions ||
    hiddenModes.lightning;

  const hideAllToolbarModes = () => {
    soundEffects.playClick();
    setHiddenModes({
      search: true,
      maps: true,
      emotions: true,
      lightning: true,
    });
  };

  const showAllToolbarModes = () => {
    soundEffects.playClick();
    setHiddenModes({
      search: false,
      maps: false,
      emotions: false,
      lightning: false,
    });
  };

  const toggleSingleModeVisibility = (
    key: "search" | "maps" | "emotions" | "lightning",
    hide: boolean
  ) => {
    soundEffects.playClick();
    setHiddenModes((prev) => ({ ...prev, [key]: hide }));
  };

  const anyTierVisible = MODEL_OPTIONS.some((opt) => !hiddenTiers[opt.id]);
  const anyTierHidden = MODEL_OPTIONS.some((opt) => hiddenTiers[opt.id]);

  const hideAllTiers = () => {
    soundEffects.playClick();
    setHiddenTiers({
      "gemini-3.1-flash-lite": true,
      "gemini-4-hydrogen": true,
      "gemini-4-neon": true,
      "gemini-4-carbon": true,
    });
  };

  const showAllTiers = () => {
    soundEffects.playClick();
    setHiddenTiers({
      "gemini-3.1-flash-lite": false,
      "gemini-4-hydrogen": false,
      "gemini-4-neon": false,
      "gemini-4-carbon": false,
    });
  };

  const toggleSingleTierVisibility = (id: ChatModelId, hide: boolean) => {
    soundEffects.playClick();
    setHiddenTiers((prev) => ({ ...prev, [id]: hide }));
  };
  const speechSessionRef = useRef(0);
  const companionModeRef = useRef<CompanionMode>(companionMode);
  companionModeRef.current = companionMode;
  const activeReadRef = useRef<{
    msgId: string;
    chunks: string[];
    idx: number;
  } | null>(null);

  const isVoiceActive =
    voiceStatus === "connecting" ||
    voiceStatus === "listening" ||
    voiceStatus === "speaking";

  const stopReadingAloud = () => {
    speechSessionRef.current += 1;
    activeReadRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setReadingMessageId(null);
  };

  const speakChunksFrom = (msgId: string, chunks: string[], startIdx: number) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const sessionId = ++speechSessionRef.current;
    activeReadRef.current = { msgId, chunks, idx: startIdx };
    setReadingMessageId(msgId);

    let idx = startIdx;

    const speakNext = () => {
      if (speechSessionRef.current !== sessionId) return;
      if (idx >= chunks.length) {
        activeReadRef.current = null;
        setReadingMessageId(null);
        return;
      }
      activeReadRef.current = { msgId, chunks, idx };
      const { voice, pitch, rate } = selectSpeechVoiceConfig(
        companionModeRef.current
      );
      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.onend = () => {
        if (speechSessionRef.current !== sessionId) return;
        idx += 1;
        speakNext();
      };
      utterance.onerror = () => {
        if (speechSessionRef.current === sessionId) {
          activeReadRef.current = null;
          setReadingMessageId(null);
        }
      };
      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  };

  const handleToggleReadMessage = (msgId: string, rawContent: string) => {
    soundEffects.playClick();
    if (readingMessageId === msgId) {
      stopReadingAloud();
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const spokenText = stripMarkdownForSpeech(rawContent);
    if (!spokenText) return;

    const chunks = splitSpeechChunks(spokenText);
    speakChunksFrom(msgId, chunks, 0);
  };

  useEffect(() => {
    const active = activeReadRef.current;
    if (!active || readingMessageId !== active.msgId) return;
    speakChunksFrom(active.msgId, active.chunks, active.idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companionMode]);

  useEffect(() => {
    return () => {
      speechSessionRef.current += 1;
      activeReadRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [
    messages.length,
    isSending,
    streamingText,
    liveInputPreview,
    liveOutputPreview,
  ]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setShowPlusMenu(false);
    const chosen = Array.from(fileList).slice(0, 6);
    try {
      const parsed = await Promise.all(chosen.map(readFileToAttachment));
      soundEffects.playClick();
      onAddAttachments(parsed);
    } catch (err) {
      onAttachmentError(
        err instanceof Error ? err.message : "Could not attach file."
      );
    }
  };

  const canSend =
    !isSending &&
    (inputValue.trim().length > 0 || pendingAttachments.length > 0);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSendMessage();
      }
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 h-full relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        void handleFilesSelected(e.dataTransfer.files);
      }}
    >
      {/* Drag-and-drop overlay */}
      {isDragOver && (
        <div className="absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-[#0284C7] bg-[#E8F4FD]/90 backdrop-blur-xs flex flex-col items-center justify-center text-center pointer-events-none">
          <Sparkles className="w-8 h-8 text-[#0284C7] mb-2" />
          <p className="font-display text-base font-semibold text-[#0C4A6E]">
            Drop photos, videos, audio, PDFs, or code files
          </p>
          <p className="text-xs text-[#334E68] mt-1">
            The Angels Tec will read and answer questions about them
          </p>
        </div>
      )}

      {/* Hidden File Inputs for + Menu */}
      <input
        ref={imageInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={videoAudioInputRef}
        type="file"
        multiple
        accept="video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        multiple
        accept=".pdf,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.xml"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Message Feed */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto thin-scrollbar pt-3 pb-2 px-3 sm:px-5 lg:px-6"
      >
        <div className="max-w-7xl w-full mx-auto space-y-4">
          {messages.length === 0 ? (
            <div className="pt-6 sm:pt-10 pb-6">
              <div className="max-w-3xl">
                <h1 className="font-display font-semibold text-[#0F1D2E] tracking-tight text-balance text-3xl sm:text-4xl">
                  Hello, I am The Angels Tec.
                </h1>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-[#4D627A]">
                  Ask anything, upload photos, videos, or documents with{" "}
                  <span className="font-semibold text-[#0369A1]">+</span>, ask
                  for local weather forecasts, or talk directly in real time.
                </p>
              </div>

              <div className="mt-6 grid gap-2.5 max-w-4xl grid-cols-1 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      soundEffects.playClick();
                      onSelectSuggestion(prompt);
                    }}
                    className="text-left px-4 py-3 min-h-[44px] rounded-xl bg-white/90 hover:bg-white border border-[#DCE6F2] hover:border-[#7DD3FC] text-sm text-[#1E354D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              });

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? "items-end" : "items-start"
                  }`}
                >
                  {/* Attachments inside User Message */}
                  {isUser &&
                    msg.attachments &&
                    msg.attachments.length > 0 && (
                      <div className="mb-1.5 flex flex-wrap justify-end gap-1.5 max-w-[85%]">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="rounded-xl overflow-hidden border border-[#BAE6FD] bg-white px-2.5 py-1.5 flex items-center gap-2 text-xs text-[#0C4A6E] shadow-xs"
                          >
                            {att.previewUrl ? (
                              <img
                                src={att.previewUrl}
                                alt={att.name}
                                className="w-8 h-8 rounded-md object-cover shrink-0"
                              />
                            ) : att.kind === "video" ? (
                              <Film className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                            ) : att.kind === "audio" ? (
                              <Music2 className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                            )}
                            <span className="truncate max-w-[140px] font-medium">
                              {att.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                  {(() => {
                    const visibleContent = isUser
                      ? msg.content
                      : stripSelfAnalysisSection(msg.content) || msg.content;

                    return (
                      <div
                        className={`rounded-2xl ${
                          isUser
                            ? "max-w-[85%] sm:max-w-[78%] px-4 sm:px-5 py-3 text-[16px] leading-[1.62]"
                            : "max-w-[98%] sm:max-w-[96%] px-5 sm:px-6 py-4 sm:py-5 text-[16px] sm:text-[17px] leading-[1.7]"
                        } ${
                          isUser
                            ? "bg-[#0284C7] text-white"
                            : "bg-white border border-[#D4E2F0] shadow-xs text-[#0F1D2E]"
                        }`}
                      >
                        {renderFormattedText(visibleContent, isUser)}

                    {/* Weather Forecast Widget inside Assistant Message */}
                    {!isUser && msg.weather && (
                      <WeatherWidget weather={msg.weather} />
                    )}

                        {/* Grounding & Direct External Sources (Wikipedia, News Channels, Google Search, Maps) */}
                        {!isUser &&
                          msg.groundingSources &&
                          msg.groundingSources.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-[#E6EEF7] space-y-2">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#556B82]">
                                {msg.groundingMode === "maps"
                                  ? "Google Maps Places"
                                  : "Direct Internet & News Sources"}
                              </div>
                              <div className="space-y-1.5">
                                {msg.groundingSources.map((src, idx) => (
                                  <div
                                    key={`${src.uri}-${idx}`}
                                    className="rounded-xl bg-[#F5F9FD] border border-[#DCE6F2] px-3 py-2 text-xs"
                                  >
                                    <a
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 font-semibold text-[#0369A1] hover:text-[#0284C7] hover:underline break-all"
                                    >
                                      {src.kind === "maps" ? (
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <Globe className="w-3.5 h-3.5 shrink-0" />
                                      )}
                                      <span>{src.title}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                    {src.snippets && src.snippets.length > 0 && (
                                      <div className="mt-1 space-y-1 text-[11px] text-[#4D627A]">
                                        {src.snippets.map((snippet, sIdx) => (
                                          <p key={sIdx} className="leading-snug">
                                            “{snippet}”
                                          </p>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                        {/* Read Aloud Button at the bottom of every assistant answer */}
                        {!isUser && (
                          <div className="mt-3 pt-2.5 border-t border-[#E6EEF7] flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleReadMessage(msg.id, visibleContent)
                              }
                              aria-label={
                                readingMessageId === msg.id
                                  ? "Stop reading answer"
                                  : "Read answer aloud"
                              }
                              aria-pressed={readingMessageId === msg.id}
                              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                                readingMessageId === msg.id
                                  ? "bg-[#0284C7] border-[#0284C7] text-white shadow-xs"
                                  : "bg-[#F4F8FD] hover:bg-[#E8F4FD] border-[#D4E2F0] text-[#0369A1]"
                              }`}
                            >
                              {readingMessageId === msg.id ? (
                                <>
                                  <Square className="w-3 h-3 fill-current" />
                                  <span>Stop Reading</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5" />
                                  <span>Read</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="mt-1.5 px-1 flex flex-wrap items-center gap-1.5 text-xs text-[#6B8199] font-mono-nums">
                    <span>{isUser ? "You" : "The Angels Tec"}</span>
                    <span aria-hidden="true">·</span>
                    <span>{timeStr}</span>
                    {!isUser && msg.expression && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {EXPRESSION_LABEL[msg.expression] || msg.expression}
                        </span>
                      </>
                    )}
                    {!isUser && msg.modelUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {MODEL_DISPLAY_LABEL[msg.modelUsed] || "Angels Tec AI"}
                        </span>
                      </>
                    )}
                    {!isUser && msg.groundingMode === "search" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Google Search</span>
                      </>
                    )}
                    {!isUser && msg.groundingMode === "maps" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Google Maps</span>
                      </>
                    )}
                    {!isUser && msg.weather && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#0369A1]">
                          <CloudSun className="w-3 h-3" />
                          Weather
                        </span>
                      </>
                    )}
                    {msg.source === "voice" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Voice</span>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Live Voice Streaming Transcripts */}
          {isVoiceActive && (liveInputPreview || liveOutputPreview) && (
            <div className="space-y-3">
              {liveInputPreview && (
                <div className="flex flex-col items-end">
                  <div className="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm bg-[#E0F2FE] text-[#0C4A6E] border border-[#BAE6FD]">
                    {liveInputPreview}
                  </div>
                  <span className="mt-1 text-[11px] text-[#6B8199]">
                    Hearing you live...
                  </span>
                </div>
              )}
              {liveOutputPreview && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm bg-white/95 text-[#0F1D2E] border border-[#DCE6F2]">
                    {liveOutputPreview}
                  </div>
                  <span className="mt-1 text-[11px] text-[#6B8199]">
                    Speaking...
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Live SSE Streaming Response or Thinking Indicator */}
          {isSending && (
            <div className="flex flex-col items-start">
              {streamingText ? (
                <div className="rounded-2xl bg-white border border-[#BAE6FD] shadow-xs text-[#0F1D2E] max-w-[98%] sm:max-w-[96%] px-5 sm:px-6 py-4 sm:py-5 text-[16px] sm:text-[17px] leading-[1.7]">
                  {renderFormattedText(
                    stripSelfAnalysisSection(streamingText) || streamingText,
                    false
                  )}
                  <span
                    className="inline-block w-1.5 h-4 ml-1 align-middle bg-[#0284C7] animate-pulse rounded-xs"
                    aria-hidden="true"
                  />
                </div>
              ) : (
                <div className="rounded-2xl px-4 py-3 bg-white/95 border border-[#DCE6F2] text-sm text-[#4D627A] flex items-center gap-2">
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] animate-bounce" />
                  </span>
                  <span>
                    {groundingMode === "maps"
                      ? "Checking Google Maps..."
                      : fastMode
                        ? "Searching live web..."
                        : "Searching & thinking..."}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {(errorMessage || voiceError) && (
        <div className="px-3 sm:px-5 lg:px-6 pb-2">
          <div className="max-w-7xl mx-auto rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 flex items-center justify-between gap-3 text-sm text-red-800">
            <span>{errorMessage || voiceError}</span>
            <button
              type="button"
              onClick={() => {
                soundEffects.playClick();
                onDismissError();
              }}
              className="text-xs font-semibold text-red-700 hover:text-red-900 px-2 py-1 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Composer & Controls */}
      <div className="pt-1.5 bg-transparent px-3 sm:px-5 lg:px-6 pb-2.5">
        <div className="max-w-7xl w-full mx-auto relative">
          {/* Active Direct Voice Banner */}
          {isVoiceActive && (
            <div className="mb-2.5 px-4 py-2.5 rounded-2xl bg-[#E8F4FD] border border-[#BAE6FD] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {voiceStatus === "speaking" ? (
                  <Volume2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                ) : (
                  <Mic className="w-4 h-4 text-[#0284C7] shrink-0" />
                )}
                <span className="text-sm font-medium text-[#0C4A6E] truncate">
                  {voiceStatus === "connecting"
                    ? "Connecting direct voice channel..."
                    : voiceStatus === "speaking"
                      ? "The Angels Tec is speaking with you"
                      : "Listening directly — speak naturally anytime"}
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleDirectTalk}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white hover:bg-red-50 border border-[#BAE6FD] hover:border-red-200 text-xs font-semibold text-[#0F1D2E] hover:text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>End Talk</span>
              </button>
            </div>
          )}

          {/* Toolbar: Unified Controls Dropdown Button (opens centered panel) */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setShowControlsMenu((v) => !v);
                  setShowPlusMenu(false);
                }}
                aria-expanded={showControlsMenu}
                className={`h-8 px-3 rounded-lg border inline-flex items-center gap-1.5 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showControlsMenu
                    ? "bg-[#E8F4FD] border-[#38BDF8] text-[#0369A1]"
                    : "bg-white/95 border-[#DCE6F2] text-[#0F1D2E] hover:bg-[#EDF6FD]"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Controls</span>
                <span className="text-[#6B8199] font-medium">
                  · {MODEL_DISPLAY_LABEL[selectedModel] ?? selectedModel}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#647D96]" />
              </button>

              {!hiddenModes.search && groundingMode === "search" && (
                <span className="h-8 px-2.5 rounded-lg border border-[#BAE6FD] bg-[#E8F4FD]/90 text-[#0369A1] inline-flex items-center gap-1 font-medium whitespace-nowrap">
                  <Globe className="w-3 h-3" />
                  <span>Search</span>
                </span>
              )}

              {!hiddenModes.maps && groundingMode === "maps" && (
                <span className="h-8 px-2.5 rounded-lg border border-[#BAE6FD] bg-[#E8F4FD]/90 text-[#0369A1] inline-flex items-center gap-1 font-medium whitespace-nowrap">
                  <MapPin className="w-3 h-3" />
                  <span>Maps</span>
                </span>
              )}

              {!hiddenModes.lightning && fastMode && (
                <span className="h-8 px-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 inline-flex items-center gap-1 font-semibold whitespace-nowrap">
                  <Zap className="w-3 h-3 text-amber-500 fill-amber-400" />
                  <span>Lightning</span>
                </span>
              )}

              {!hiddenModes.emotions && (
                <span className="h-8 px-2.5 rounded-lg border border-[#DCE6F2] bg-white/85 text-[#334E68] inline-flex items-center gap-1 font-medium whitespace-nowrap">
                  <Smile className="w-3 h-3 text-[#0284C7]" />
                  <span>{EXPRESSION_LABEL[currentExpression]}</span>
                </span>
              )}
            </div>

            {showControlsMenu && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Chat and Doodle Controls"
                onClick={() => setShowControlsMenu(false)}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1D2E]/30 backdrop-blur-[2px]"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden rounded-2xl bg-white border border-[#DCE6F2] shadow-2xl p-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6EEF8] shrink-0">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-[#0284C7]" />
                      <div>
                        <h2 className="text-sm font-semibold text-[#0F1D2E]">
                          Controls
                        </h2>
                        <p className="text-[11px] text-[#6B8199]">
                          Model tiers, modes, moods, and doodle gesture controls
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowControlsMenu(false)}
                      aria-label="Close controls"
                      className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#556B82] hover:text-[#0F1D2E] hover:bg-[#F0F7FD] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="overflow-y-auto thin-scrollbar pt-3 space-y-4">
                    {/* 1. Model Tiers (Angels Swift, Angels Core, Angels Pro, Angels Deep) with Hide/Show */}
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#556B82]">
                          Angels Tec Tier (Swift &amp; Modes)
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          {anyTierVisible && (
                            <button
                              type="button"
                              onClick={hideAllTiers}
                              className="h-7 px-2.5 rounded-lg border border-[#DCE6F2] bg-white hover:bg-red-50 hover:border-red-200 text-[11px] font-semibold text-[#4D627A] hover:text-red-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Hide All</span>
                            </button>
                          )}
                          {anyTierHidden && (
                            <button
                              type="button"
                              onClick={showAllTiers}
                              className="h-7 px-2.5 rounded-lg border border-[#7DD3FC] bg-[#E8F4FD] hover:bg-[#D8EEFC] text-[11px] font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Show All</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {MODEL_OPTIONS.map((opt) => {
                          const active = selectedModel === opt.id;
                          const isHidden = Boolean(hiddenTiers[opt.id]);
                          return (
                            <div
                              key={opt.id}
                              className={`rounded-xl border transition-colors ${
                                isHidden
                                  ? "bg-[#F8FAFC] border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2"
                                  : active
                                    ? "bg-[#E8F4FD] border-[#38BDF8] p-2.5 space-y-2"
                                    : "bg-white border-[#DCE6F2] p-2.5 space-y-2"
                              }`}
                            >
                              {isHidden ? (
                                <>
                                  <span className="text-xs font-semibold text-[#889BB0] line-through">
                                    {opt.label}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleSingleTierVisibility(opt.id, false)
                                    }
                                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-white border-[#7DD3FC] text-[#0284C7] hover:bg-[#E8F4FD] cursor-pointer"
                                  >
                                    Show
                                  </button>
                                </>
                              ) : (
                                <div className="flex items-start justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundEffects.playClick();
                                      onSelectModel(opt.id);
                                    }}
                                    className="flex-1 text-left cursor-pointer"
                                  >
                                    <div
                                      className={`text-xs font-semibold ${
                                        active
                                          ? "text-[#0369A1]"
                                          : "text-[#1E354D]"
                                      }`}
                                    >
                                      {opt.label}
                                    </div>
                                    <div className="text-[10.5px] text-[#647D96]">
                                      {opt.tierNote}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleSingleTierVisibility(opt.id, true)
                                    }
                                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer shrink-0"
                                  >
                                    Hide
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. Search Mode, Map Mode, Lightning Mode & Emotions with Hide/Show buttons */}
                    <div className="pt-3 border-t border-[#E6EEF8]">
                      <div className="flex items-center justify-between gap-2 pb-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#556B82]">
                          Modes &amp; Visibility
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          {anyModeVisible && (
                            <button
                              type="button"
                              onClick={hideAllToolbarModes}
                              className="h-7 px-2.5 rounded-lg border border-[#DCE6F2] bg-white hover:bg-red-50 hover:border-red-200 text-[11px] font-semibold text-[#4D627A] hover:text-red-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Hide</span>
                            </button>
                          )}
                          {anyModeHidden && (
                            <button
                              type="button"
                              onClick={showAllToolbarModes}
                              className="h-7 px-2.5 rounded-lg border border-[#7DD3FC] bg-[#E8F4FD] hover:bg-[#D8EEFC] text-[11px] font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Show</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {/* Search Mode Row */}
                        <div className="p-2.5 rounded-xl border border-[#E6EEF8] bg-[#FAFBFD] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                hiddenModes.search
                                  ? "text-[#889BB0] line-through"
                                  : "text-[#0F1D2E]"
                              }`}
                            >
                              Search Mode
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("search", true)
                                }
                                disabled={hiddenModes.search}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  hiddenModes.search
                                    ? "bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-default"
                                    : "bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                                }`}
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("search", false)
                                }
                                disabled={!hiddenModes.search}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  !hiddenModes.search
                                    ? "bg-[#E8F4FD] border-[#BAE6FD] text-[#0369A1] cursor-default"
                                    : "bg-white border-[#7DD3FC] text-[#0284C7] hover:bg-[#E8F4FD] cursor-pointer"
                                }`}
                              >
                                Show
                              </button>
                            </div>
                          </div>
                          {!hiddenModes.search && (
                            <button
                              type="button"
                              onClick={() => {
                                soundEffects.playClick();
                                onSelectGrounding("search");
                              }}
                              className={`w-full h-8 px-3 rounded-lg border inline-flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                                groundingMode === "search"
                                  ? "bg-[#E8F4FD] border-[#38BDF8] text-[#0369A1]"
                                  : "bg-white border-[#DCE6F2] text-[#4D627A] hover:text-[#0F1D2E]"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Globe className="w-3.5 h-3.5" />
                                <span>Web Search Grounding</span>
                              </span>
                              <span className="font-semibold">
                                {groundingMode === "search" ? "On" : "Off"}
                              </span>
                            </button>
                          )}
                        </div>

                        {/* Map Mode Row */}
                        <div className="p-2.5 rounded-xl border border-[#E6EEF8] bg-[#FAFBFD] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                hiddenModes.maps
                                  ? "text-[#889BB0] line-through"
                                  : "text-[#0F1D2E]"
                              }`}
                            >
                              Map Mode
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("maps", true)
                                }
                                disabled={hiddenModes.maps}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  hiddenModes.maps
                                    ? "bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-default"
                                    : "bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                                }`}
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("maps", false)
                                }
                                disabled={!hiddenModes.maps}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  !hiddenModes.maps
                                    ? "bg-[#E8F4FD] border-[#BAE6FD] text-[#0369A1] cursor-default"
                                    : "bg-white border-[#7DD3FC] text-[#0284C7] hover:bg-[#E8F4FD] cursor-pointer"
                                }`}
                              >
                                Show
                              </button>
                            </div>
                          </div>
                          {!hiddenModes.maps && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  soundEffects.playClick();
                                  onSelectGrounding("maps");
                                }}
                                className={`flex-1 h-8 px-3 rounded-lg border inline-flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                                  groundingMode === "maps"
                                    ? "bg-[#E8F4FD] border-[#38BDF8] text-[#0369A1]"
                                    : "bg-white border-[#DCE6F2] text-[#4D627A] hover:text-[#0F1D2E]"
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>Maps &amp; Places</span>
                                </span>
                                <span className="font-semibold">
                                  {groundingMode === "maps" ? "On" : "Off"}
                                </span>
                              </button>
                              {groundingMode === "maps" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundEffects.playClick();
                                    onRequestLocation();
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-[#DCE6F2] bg-white hover:bg-[#EDF6FD] text-[#334E68] inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Navigation className="w-3 h-3 text-[#0284C7]" />
                                  <span>
                                    {locationStatus === "locating"
                                      ? "Locating..."
                                      : userLocation
                                        ? "GPS Ready"
                                        : "Location"}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Lightning Mode Row */}
                        <div className="p-2.5 rounded-xl border border-[#E6EEF8] bg-[#FAFBFD] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                hiddenModes.lightning
                                  ? "text-[#889BB0] line-through"
                                  : "text-[#0F1D2E]"
                              }`}
                            >
                              Lightning Mode
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("lightning", true)
                                }
                                disabled={hiddenModes.lightning}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  hiddenModes.lightning
                                    ? "bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-default"
                                    : "bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                                }`}
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("lightning", false)
                                }
                                disabled={!hiddenModes.lightning}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  !hiddenModes.lightning
                                    ? "bg-[#E8F4FD] border-[#BAE6FD] text-[#0369A1] cursor-default"
                                    : "bg-white border-[#7DD3FC] text-[#0284C7] hover:bg-[#E8F4FD] cursor-pointer"
                                }`}
                              >
                                Show
                              </button>
                            </div>
                          </div>
                          {!hiddenModes.lightning && (
                            <button
                              type="button"
                              onClick={() => {
                                soundEffects.playClick();
                                onToggleFastMode();
                              }}
                              aria-pressed={fastMode}
                              className={`w-full h-8 px-3 rounded-lg border inline-flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                                fastMode
                                  ? "bg-amber-50 border-amber-300 text-amber-800"
                                  : "bg-white border-[#DCE6F2] text-[#4D627A] hover:text-[#0F1D2E]"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Zap
                                  className={`w-3.5 h-3.5 ${
                                    fastMode
                                      ? "text-amber-500 fill-amber-400"
                                      : ""
                                  }`}
                                />
                                <span>Lightning Fast Responses</span>
                              </span>
                              <span>{fastMode ? "On" : "Off"}</span>
                            </button>
                          )}
                        </div>

                        {/* Emotions Row */}
                        <div className="p-2.5 rounded-xl border border-[#E6EEF8] bg-[#FAFBFD] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                hiddenModes.emotions
                                  ? "text-[#889BB0] line-through"
                                  : "text-[#0F1D2E]"
                              }`}
                            >
                              Emotions (16 Moods)
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("emotions", true)
                                }
                                disabled={hiddenModes.emotions}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  hiddenModes.emotions
                                    ? "bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-default"
                                    : "bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                                }`}
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSingleModeVisibility("emotions", false)
                                }
                                disabled={!hiddenModes.emotions}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                  !hiddenModes.emotions
                                    ? "bg-[#E8F4FD] border-[#BAE6FD] text-[#0369A1] cursor-default"
                                    : "bg-white border-[#7DD3FC] text-[#0284C7] hover:bg-[#E8F4FD] cursor-pointer"
                                }`}
                              >
                                Show
                              </button>
                            </div>
                          </div>
                          {!hiddenModes.emotions && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                              {ALL_EXPRESSIONS.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    soundEffects.playReply(item.id);
                                    onSelectExpression(item.id);
                                  }}
                                  className={`px-2 py-1.5 rounded-lg text-left text-[11.5px] font-medium cursor-pointer transition-colors ${
                                    currentExpression === item.id
                                      ? "bg-[#E8F4FD] text-[#0369A1] font-semibold border border-[#BAE6FD]"
                                      : "bg-white hover:bg-[#F0F7FD] text-[#334E68] border border-[#E6EEF8]"
                                  }`}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. Doodle Gesture Controls */}
                    <div className="pt-3 border-t border-[#E6EEF8]">
                      <div className="flex items-center justify-between pb-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#556B82] inline-flex items-center gap-1.5">
                          <Hand className="w-3.5 h-3.5 text-[#0284C7]" />
                          <span>Doodle Controls &amp; Gestures (20)</span>
                        </span>
                        <span className="text-[10.5px] text-[#6B8199]">
                          Tap to test · Do on doodle
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {DOODLE_GESTURE_CONTROLS.map((item) => {
                          const display = getGestureDisplay(
                            item,
                            companionMode
                          );
                          if (item.interactive && onTriggerGesture) {
                            const gestureId = item.id as DoodleGestureId;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  onTriggerGesture(gestureId);
                                  setShowControlsMenu(false);
                                }}
                                className="w-full px-3 py-2 rounded-xl border border-[#E6EEF8] hover:border-[#7DD3FC] hover:bg-[#F0F7FD] text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#0F1D2E]">
                                    {display.gesture}
                                  </span>
                                  <span className="text-[11.5px] font-semibold text-[#0369A1] shrink-0">
                                    → {display.emotion}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#556B82] mt-0.5">
                                  <span className="font-semibold text-[#334E68]">
                                    How to activate:
                                  </span>{" "}
                                  {display.description}
                                </div>
                              </button>
                            );
                          }
                          return (
                            <div
                              key={item.id}
                              className="w-full px-3 py-2 rounded-xl bg-[#F8FBFE] border border-[#EDF4FA]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#334E68]">
                                  {display.gesture}
                                </span>
                                <span className="text-[11.5px] font-semibold text-[#0284C7] shrink-0">
                                  → {display.emotion}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#556B82] mt-0.5">
                                <span className="font-semibold text-[#334E68]">
                                  How to activate:
                                </span>{" "}
                                {display.description}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pending Attachment Chips */}
          {pendingAttachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl bg-white border border-[#BAE6FD] shadow-xs text-xs text-[#0F1D2E]"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-8 h-8 rounded-lg object-cover shrink-0"
                    />
                  ) : att.kind === "video" ? (
                    <Film className="w-4 h-4 text-[#0284C7] shrink-0" />
                  ) : att.kind === "audio" ? (
                    <Music2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                  ) : att.kind === "text" ? (
                    <FileCode2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-[#0284C7] shrink-0" />
                  )}
                  <div className="min-w-0 max-w-[140px]">
                    <div className="font-semibold truncate">{att.name}</div>
                    <div className="text-[10px] text-[#6B8199] font-mono-nums">
                      {formatFileSize(att.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-[#6B8199] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input Box with + Upload Menu & Talk Directly */}
          <div className="rounded-2xl bg-white border border-[#D4E1EE] focus-within:border-[#38BDF8] shadow-xs transition-colors p-2 flex items-end gap-1.5 relative">
            {/* + Attachment Button & Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setShowPlusMenu((v) => !v);
                  setShowControlsMenu(false);
                }}
                aria-label="Add photos, videos, or files"
                title="Add photos, videos, audio, PDFs, or code files"
                className={`w-11 h-11 rounded-xl inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  showPlusMenu
                    ? "bg-[#0284C7] text-white"
                    : "bg-[#F0F7FD] hover:bg-[#E0F2FE] text-[#0369A1]"
                }`}
              >
                <Plus className="w-5 h-5" />
              </button>

              {showPlusMenu && (
                <div className="absolute left-0 bottom-13 z-40 w-60 rounded-2xl bg-white border border-[#DCE6F2] shadow-xl p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-[#F0F7FD] text-left text-xs font-semibold text-[#0F1D2E] flex items-center gap-2.5 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-[#0284C7]" />
                    <div>
                      <div>Photos &amp; Images</div>
                      <div className="text-[10px] font-normal text-[#6B8199]">
                        PNG, JPG, WebP, GIF
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => videoAudioInputRef.current?.click()}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-[#F0F7FD] text-left text-xs font-semibold text-[#0F1D2E] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-[#0284C7]" />
                    <div>
                      <div>Videos &amp; Audio</div>
                      <div className="text-[10px] font-normal text-[#6B8199]">
                        MP4, MOV, WebM, MP3, WAV
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-[#F0F7FD] text-left text-xs font-semibold text-[#0F1D2E] flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#0284C7]" />
                    <div>
                      <div>Documents &amp; Code</div>
                      <div className="text-[10px] font-normal text-[#6B8199]">
                        PDF, TXT, CSV, JSON, Code
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Direct Talk Button */}
            <button
              type="button"
              onClick={onToggleDirectTalk}
              aria-pressed={isVoiceActive}
              aria-label={
                isVoiceActive
                  ? "Stop talking directly with The Angels Tec"
                  : "Talk directly with The Angels Tec by voice"
              }
              className={`h-11 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isVoiceActive
                  ? "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                  : "bg-[#E8F4FD] hover:bg-[#D6ECFC] text-[#0369A1]"
              }`}
            >
              {isVoiceActive ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span className="hidden sm:inline">Stop</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span className="hidden sm:inline">Talk</span>
                </>
              )}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onFocus={() => onInputFocusChange(true)}
              onBlur={() => onInputFocusChange(false)}
              onKeyDown={handleKeyDown}
              placeholder={
                pendingAttachments.length > 0
                  ? "Ask a question about your attached file(s)..."
                  : groundingMode === "maps"
                    ? "Ask about places or directions..."
                    : "Message The Angels Tec..."
              }
              aria-label="Message The Angels Tec"
              className="flex-1 min-h-[44px] max-h-36 py-2.5 px-2 bg-transparent text-[15px] text-[#0F1D2E] placeholder:text-[#7A90A8] resize-none focus:outline-none leading-relaxed"
            />

            <button
              type="button"
              disabled={!canSend}
              onClick={onSendMessage}
              aria-label="Send message"
              className="w-11 h-11 rounded-xl inline-flex items-center justify-center bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD8E6] disabled:cursor-not-allowed text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
