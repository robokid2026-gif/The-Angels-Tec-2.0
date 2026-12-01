import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  BookOpen,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  Gamepad2,
  LogOut,
  MessageCircle,
  Mic,
  MicOff,
  Music2,
  PanelLeft,
  Presentation,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { ChatHistorySidebar } from "./components/ChatHistorySidebar";
import { ChatPanel } from "./components/ChatPanel";
import { DoodleCompanion } from "./components/DoodleCompanion";
import { EverydayQuotesBar } from "./components/EverydayQuotesBar";
import { GameArcade } from "./components/GameArcade";
import { HeavenlyEntrance } from "./components/HeavenlyEntrance";
import { MusicStudio } from "./components/MusicStudio";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { SlidesStudio } from "./components/SlidesStudio";
import { ZenModeView } from "./components/ZenModeView";
import { useLiveVoice } from "./hooks/useLiveVoice";
import {
  deleteThreadFromFirestore,
  getIdToken,
  googleSignIn,
  initAuth,
  loadUserThreadsFromFirestore,
  logout,
  syncThreadToFirestore,
  syncUserProfileToFirestore,
} from "./lib/firebase";
import type {
  AppMode,
  ChatAttachment,
  ChatGroundingMode,
  ChatMessage,
  ChatModelId,
  ChatThread,
  CompanionMode,
  DoodleExpression,
  GroundingSource,
  UserLocation,
  WeatherForecastData,
  ZenCadenceId,
} from "./types";
import type { DoodleGestureId } from "./utils/doodleGestures";
import { soundEffects } from "./utils/soundEffects";
import { useTimeOfDayTheme } from "./utils/timeOfDay";

const STORAGE_KEY = "angels-tec-chat-history-v1";

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyThread(): ChatThread {
  const now = Date.now();
  return {
    id: createId("thread"),
    title: "New Conversation",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function deriveThreadTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New Conversation";
  return cleaned.length > 38 ? `${cleaned.slice(0, 38)}...` : cleaned;
}

function loadInitialThreads(): ChatThread[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createEmptyThread()];
    const parsed = JSON.parse(raw) as ChatThread[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback
  }
  return [createEmptyThread()];
}

function isWeatherQuery(text: string): boolean {
  return /\b(weather|forecast|temperature|rain|raining|sunny|cloudy|snow|humidity|wind|umbrella|storm|climate)\b/i.test(
    text
  );
}

function extractCityFromWeatherQuery(text: string): string | null {
  const match = text.match(
    /(?:weather|forecast|temperature)\s+(?:in|for|at|around)\s+([a-zA-Z\s,.-]{2,40}?)(?:\?|$|\.|today|tomorrow|this week)/i
  );
  if (match?.[1]) {
    const cleaned = match[1].trim();
    if (
      cleaned &&
      !/^(my\s+location|here|today|now|tonight)$/i.test(cleaned)
    ) {
      return cleaned;
    }
  }
  return null;
}

function requestBrowserCoords(): Promise<UserLocation | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 6500, maximumAge: 300000 }
    );
  });
}

export default function App() {
  const [threads, setThreads] = useState<ChatThread[]>(loadInitialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const initial = loadInitialThreads();
    return initial[0].id;
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );

  const [appMode, setAppMode] = useState<AppMode>("chat");
  const [companionMode, setCompanionMode] = useState<CompanionMode>("angels");
  const [requestedCompanionMode, setRequestedCompanionMode] =
    useState<CompanionMode>("angels");
  const [inputValue, setInputValue] = useState("");
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<ChatModelId>(
    "gemini-3.1-flash-lite"
  );
  const [fastMode, setFastMode] = useState<boolean>(true);
  const [groundingMode, setGroundingMode] =
    useState<ChatGroundingMode>("search");
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [locationStatus, setLocationStatus] = useState<
    "idle" | "locating" | "ready" | "denied"
  >("idle");
  const [pendingAttachments, setPendingAttachments] = useState<
    ChatAttachment[]
  >([]);

  // Firebase Google Auth + Google Slides OAuth state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<
    string | null
  >(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [baseExpression, setBaseExpression] =
    useState<DoodleExpression>("cheerful");
  const [moodOverride, setMoodOverride] = useState<DoodleExpression | null>(
    null
  );
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);
  const [centerSignal, setCenterSignal] = useState(0);
  const [gestureTrigger, setGestureTrigger] = useState<{
    id: DoodleGestureId;
    seq: number;
  } | null>(null);
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() =>
    soundEffects.isMuted()
  );
  const [zenCadence, setZenCadence] = useState<ZenCadenceId>("coherent");
  const [zenStartedAt, setZenStartedAt] = useState<number>(() =>
    typeof performance !== "undefined" ? performance.now() : 0
  );
  const [isIntroActive, setIsIntroActive] = useState<boolean>(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return false;
    }
    return true;
  });

  const overrideTimerRef = useRef<number | null>(null);
  const activeThreadIdRef = useRef(activeThreadId);
  activeThreadIdRef.current = activeThreadId;
  const authUserRef = useRef<User | null>(authUser);
  authUserRef.current = authUser;

  const timeOfDayTheme = useTimeOfDayTheme();

  const [showUpperModes, setShowUpperModes] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("angels-tec-show-upper-modes-v1");
      if (saved !== null) return saved === "true";
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const [hiddenUpperModes, setHiddenUpperModes] = useState<
    Partial<Record<AppMode | "studies", boolean>>
  >(() => {
    try {
      const saved = localStorage.getItem("angels-tec-hidden-upper-items-v1");
      if (saved) {
        return JSON.parse(saved) as Partial<Record<AppMode | "studies", boolean>>;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });
  const [showUpperModesDropdown, setShowUpperModesDropdown] = useState(false);
  const upperModesMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        "angels-tec-show-upper-modes-v1",
        String(showUpperModes)
      );
    } catch {
      // Ignore storage errors
    }
  }, [showUpperModes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "angels-tec-hidden-upper-items-v1",
        JSON.stringify(hiddenUpperModes)
      );
    } catch {
      // Ignore storage errors
    }
  }, [hiddenUpperModes]);

  useEffect(() => {
    if (!showUpperModesDropdown) return;
    const onOutside = (e: MouseEvent) => {
      if (
        upperModesMenuRef.current &&
        !upperModesMenuRef.current.contains(e.target as Node)
      ) {
        setShowUpperModesDropdown(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [showUpperModesDropdown]);

  // If no animated doodle beam host is mounted (e.g. Game Arcade), commit mode cleanly
  useEffect(() => {
    if (requestedCompanionMode === companionMode) return;
    const hasAnimatedBeamHost =
      appMode === "zen" ||
      appMode === "chat" ||
      appMode === "slides" ||
      appMode === "music";
    if (!hasAnimatedBeamHost) {
      setCompanionMode(requestedCompanionMode);
    }
  }, [appMode, companionMode, requestedCompanionMode]);

  // Initialize Firebase Auth & load cloud threads when signed in
  useEffect(() => {
    const unsub = initAuth((user, accessToken) => {
      setAuthUser(user);
      if (accessToken) {
        setWorkspaceAccessToken(accessToken);
      } else if (!user) {
        setWorkspaceAccessToken(null);
      }

      if (user) {
        syncUserProfileToFirestore(user, {
          preferredModel: selectedModel,
          fastMode,
        }).catch(() => {});

        loadUserThreadsFromFirestore(user)
          .then((cloudThreads) => {
            if (cloudThreads.length > 0) {
              setThreads((prev) => {
                const map = new Map<string, ChatThread>();
                for (const t of prev) {
                  if (t.messages.length > 0) map.set(t.id, t);
                }
                for (const ct of cloudThreads) {
                  const existing = map.get(ct.id);
                  if (!existing || ct.messages.length >= existing.messages.length) {
                    map.set(ct.id, ct);
                  }
                }
                const merged = Array.from(map.values()).sort(
                  (a, b) => b.updatedAt - a.updatedAt
                );
                return merged.length > 0 ? merged : [createEmptyThread()];
              });
            }
          })
          .catch(() => {});
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setChatError(null);
    try {
      const result = await googleSignIn();
      if (result.cancelled || !result.user) {
        return;
      }
      setAuthUser(result.user);
      setWorkspaceAccessToken(result.accessToken);
      await syncUserProfileToFirestore(result.user, {
        preferredModel: selectedModel,
        fastMode,
      }).catch(() => {});
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Could not complete Google Sign-In. Please try again."
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [fastMode, selectedModel]);

  const handleSignOut = useCallback(async () => {
    soundEffects.playClick();
    await logout();
    setAuthUser(null);
    setWorkspaceAccessToken(null);
  }, []);

  const handleToggleSoundMute = useCallback(() => {
    setIsSoundMuted((prev) => {
      const next = !prev;
      soundEffects.setMuted(next);
      if (!next) {
        soundEffects.playClick();
      }
      return next;
    });
  }, []);

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatus("denied");
      return;
    }
    setLocationStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setLocationStatus("ready");
      },
      () => {
        setLocationStatus("denied");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }, []);

  const handleSelectGrounding = useCallback(
    (mode: ChatGroundingMode) => {
      setGroundingMode(mode);
      if (mode === "maps" && !userLocation && locationStatus === "idle") {
        requestUserLocation();
      }
    },
    [locationStatus, requestUserLocation, userLocation]
  );

  // Persist chat history automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // Ignore storage quota errors
    }
  }, [threads]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId]
  );

  const syncThreadQuietly = useCallback(
    async (thread: ChatThread, newMessages: ChatMessage[]) => {
      const user = authUserRef.current;
      if (!user) return;
      syncThreadToFirestore(user, thread, newMessages).catch(() => {});
      const idToken = await getIdToken();
      if (idToken) {
        fetch("/api/db/threads", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            id: thread.id,
            title: thread.title,
            messages: newMessages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              expression: m.expression,
              source: m.source,
              modelUsed: m.modelUsed,
              groundingMode: m.groundingMode,
            })),
          }),
        }).catch(() => {});
      }
    },
    []
  );

  const appendMessageToThread = useCallback(
    (threadId: string, message: Omit<ChatMessage, "id" | "timestamp">) => {
      const now = Date.now();
      const newMsg: ChatMessage = {
        ...message,
        id: createId("msg"),
        timestamp: now,
      };
      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== threadId) return t;
          const isFirstUserMsg =
            message.role === "user" && t.messages.length === 0;
          const updatedThread: ChatThread = {
            ...t,
            title: isFirstUserMsg
              ? deriveThreadTitle(message.content || "Shared Attachment")
              : t.title,
            updatedAt: now,
            messages: [...t.messages, newMsg],
          };
          void syncThreadQuietly(updatedThread, [newMsg]);
          return updatedThread;
        })
      );
    },
    [syncThreadQuietly]
  );

  // Real-time Direct Talk voice hook
  const {
    status: voiceStatus,
    error: voiceError,
    audioLevel,
    liveInputPreview,
    liveOutputPreview,
    connect: connectVoice,
    disconnect: disconnectVoice,
    clearError: clearVoiceError,
  } = useLiveVoice({
    companionMode: requestedCompanionMode,
    onUserTranscript: (text) => {
      appendMessageToThread(activeThreadIdRef.current, {
        role: "user",
        content: text,
        source: "voice",
      });
    },
    onAssistantTranscript: (text) => {
      appendMessageToThread(activeThreadIdRef.current, {
        role: "assistant",
        content: text,
        expression: "cheerful",
        source: "voice",
      });
    },
    onSpeakingChange: (speaking) => {
      setIsVoiceSpeaking(speaking);
      if (speaking) {
        setBaseExpression("cheerful");
      }
    },
  });

  const isVoiceActive =
    voiceStatus === "connecting" ||
    voiceStatus === "listening" ||
    voiceStatus === "speaking";

  const handleToggleDirectTalk = useCallback(() => {
    if (isVoiceActive) {
      soundEffects.playVoiceStop();
      disconnectVoice();
    } else {
      soundEffects.playVoiceStart();
      clearVoiceError();
      setChatError(null);
      connectVoice();
    }
  }, [clearVoiceError, connectVoice, disconnectVoice, isVoiceActive]);

  // Tactile Doodle Gestures: Rub -> Calm, Double-Touch -> Angry (or Ground-Break in AD), Wall Throw -> Sad, Circles -> Dizzy, Halo -> Joyous, Boop -> Surprised, Tickle -> Playful, Heart -> Love, Sky Boost -> Proud, Lullaby -> Sleepy
  const triggerMoodOverride = useCallback(
    (mood: DoodleExpression, durationMs: number) => {
      setMoodOverride(mood);
      if (overrideTimerRef.current) {
        window.clearTimeout(overrideTimerRef.current);
      }
      overrideTimerRef.current = window.setTimeout(() => {
        setMoodOverride(null);
        overrideTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  const handleDoodleRub = useCallback(() => {
    triggerMoodOverride("calm", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleDoubleTouch = useCallback(() => {
    if (companionMode === "angels-demons") {
      triggerMoodOverride("proud", 1400);
    } else {
      triggerMoodOverride("angry", 3600);
    }
  }, [companionMode, triggerMoodOverride]);

  const handleDoodleBoundaryHit = useCallback(() => {
    triggerMoodOverride("sad", 3000);
  }, [triggerMoodOverride]);

  const handleDoodleDizzy = useCallback(() => {
    triggerMoodOverride("dizzy", 3800);
  }, [triggerMoodOverride]);

  const handleDoodleHaloSpin = useCallback(() => {
    triggerMoodOverride("joyous", 3600);
  }, [triggerMoodOverride]);

  const handleDoodleBoop = useCallback(() => {
    triggerMoodOverride("surprised", 2800);
  }, [triggerMoodOverride]);

  const handleDoodleTickle = useCallback(() => {
    triggerMoodOverride("playful", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleLove = useCallback(() => {
    triggerMoodOverride("love", 3600);
  }, [triggerMoodOverride]);

  const handleDoodleBoost = useCallback(() => {
    triggerMoodOverride("proud", 3000);
  }, [triggerMoodOverride]);

  const handleDoodleSleepy = useCallback(() => {
    triggerMoodOverride("sleepy", 3800);
  }, [triggerMoodOverride]);

  const handleDoodleTripleTap = useCallback(() => {
    triggerMoodOverride("joyous", 3600);
  }, [triggerMoodOverride]);

  const handleDoodleCheekPoke = useCallback(() => {
    triggerMoodOverride("playful", 3000);
  }, [triggerMoodOverride]);

  const handleDoodleSwipeLeft = useCallback(() => {
    triggerMoodOverride("shy", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleSwipeRight = useCallback(() => {
    triggerMoodOverride("excited", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleDiagonalFling = useCallback(() => {
    triggerMoodOverride("cheerful", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleRightClick = useCallback(() => {
    triggerMoodOverride("empathetic", 3600);
  }, [triggerMoodOverride]);

  const handleDoodleWheelUp = useCallback(() => {
    triggerMoodOverride("curious", 3200);
  }, [triggerMoodOverride]);

  const handleDoodleWheelDown = useCallback(() => {
    triggerMoodOverride("focused", 3400);
  }, [triggerMoodOverride]);

  const handleDoodleDeepBreath = useCallback(() => {
    triggerMoodOverride("calm", 4000);
  }, [triggerMoodOverride]);

  const handleDoodleHaloTap = useCallback(() => {
    triggerMoodOverride("proud", 3400);
  }, [triggerMoodOverride]);

  const handleTriggerDoodleGesture = useCallback(
    (id: DoodleGestureId) => {
      const has2DDoodleMounted =
        appMode === "zen" ||
        appMode === "chat" ||
        appMode === "slides" ||
        appMode === "music";

      if (has2DDoodleMounted) {
        setGestureTrigger((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
        return;
      }

      const isAD = companionMode === "angels-demons";

      // Fallback when 2D DoodleCompanion is not mounted (e.g. Games)
      if (id === "double-touch") {
        if (isAD) soundEffects.playGroundBreak();
        else soundEffects.playDoodleAngry();
        handleDoodleDoubleTouch();
      } else if (id === "rub") {
        soundEffects.playDoodleRubCalm();
        handleDoodleRub();
      } else if (id === "circle") {
        if (isAD) soundEffects.playHeavenHellDescent();
        else soundEffects.playDoodleDizzy();
        handleDoodleDizzy();
      } else if (id === "halo-spin") {
        soundEffects.playHaloSpinJoy();
        handleDoodleHaloSpin();
      } else if (id === "boundary-hit") {
        if (isAD) soundEffects.playAngelDemonSplit();
        else soundEffects.playDoodleSad();
        handleDoodleBoundaryHit();
      } else if (id === "boop") {
        soundEffects.playDoodleBoop();
        handleDoodleBoop();
      } else if (id === "tickle") {
        soundEffects.playDoodleTickle();
        handleDoodleTickle();
      } else if (id === "heart") {
        soundEffects.playDoodleHeartLove();
        handleDoodleLove();
      } else if (id === "swipe-up") {
        soundEffects.playDoodleSwipeUpBoost();
        handleDoodleBoost();
      } else if (id === "lullaby") {
        soundEffects.playDoodleSleepyLullaby();
        handleDoodleSleepy();
      } else if (id === "triple-tap") {
        soundEffects.playDoodleTripleParty();
        handleDoodleTripleTap();
      } else if (id === "cheek-poke") {
        soundEffects.playDoodleCheekSquish();
        handleDoodleCheekPoke();
      } else if (id === "swipe-left") {
        soundEffects.playDoodleSwipeLeftShy();
        handleDoodleSwipeLeft();
      } else if (id === "swipe-right") {
        soundEffects.playDoodleSwipeRightZoom();
        handleDoodleSwipeRight();
      } else if (id === "diagonal-fling") {
        soundEffects.playDoodleDiagonalStarburst();
        handleDoodleDiagonalFling();
      } else if (id === "right-click") {
        soundEffects.playDoodleRightClickBlessing();
        handleDoodleRightClick();
      } else if (id === "wheel-up") {
        soundEffects.playDoodleWheelLevitate();
        handleDoodleWheelUp();
      } else if (id === "wheel-down") {
        soundEffects.playDoodleWheelFocus();
        handleDoodleWheelDown();
      } else if (id === "deep-breath") {
        soundEffects.playDoodleDeepBreath();
        handleDoodleDeepBreath();
      } else if (id === "halo-tap") {
        soundEffects.playDoodleHaloCrown();
        handleDoodleHaloTap();
      }
    },
    [
      appMode,
      companionMode,
      handleDoodleBoop,
      handleDoodleBoost,
      handleDoodleBoundaryHit,
      handleDoodleCheekPoke,
      handleDoodleDeepBreath,
      handleDoodleDiagonalFling,
      handleDoodleDizzy,
      handleDoodleDoubleTouch,
      handleDoodleHaloSpin,
      handleDoodleHaloTap,
      handleDoodleLove,
      handleDoodleRightClick,
      handleDoodleRub,
      handleDoodleSleepy,
      handleDoodleSwipeLeft,
      handleDoodleSwipeRight,
      handleDoodleTickle,
      handleDoodleTripleTap,
      handleDoodleWheelDown,
      handleDoodleWheelUp,
    ]
  );

  useEffect(() => {
    return () => {
      if (overrideTimerRef.current) {
        window.clearTimeout(overrideTimerRef.current);
      }
    };
  }, []);

  // Fetch weather forecast for chat prompts asking about weather
  const resolveWeatherForPrompt = useCallback(
    async (promptText: string): Promise<WeatherForecastData | undefined> => {
      if (!isWeatherQuery(promptText)) return undefined;
      try {
        const explicitCity = extractCityFromWeatherQuery(promptText);
        if (explicitCity) {
          const r = await fetch(
            `/api/weather?city=${encodeURIComponent(explicitCity)}`
          );
          if (r.ok) return (await r.json()) as WeatherForecastData;
        }

        let coords = userLocation;
        if (!coords && locationStatus !== "denied") {
          setLocationStatus("locating");
          coords = await requestBrowserCoords();
          if (coords) {
            setUserLocation(coords);
            setLocationStatus("ready");
          } else {
            setLocationStatus("denied");
          }
        }

        if (coords) {
          const r = await fetch(
            `/api/weather?lat=${coords.latitude}&lon=${coords.longitude}`
          );
          if (r.ok) return (await r.json()) as WeatherForecastData;
        }
      } catch {
        // Ignore weather failures without blocking chat reply
      }
      return undefined;
    },
    [locationStatus, userLocation]
  );


  // Send message to SSE /api/chat/stream (with attachments, Lightning Fast mode, Weather widget, Search/Maps grounding)
  const sendTextMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      const attachmentsToSend = [...pendingAttachments];
      if ((!text && attachmentsToSend.length === 0) || isSending) return;

      const targetThreadId = activeThread.id;
      const existingMessages = activeThread.messages;
      const effectivePrompt =
        text ||
        `Please analyze the attached file(s): ${attachmentsToSend.map((a) => a.name).join(", ")}`;

      setChatError(null);
      setInputValue("");
      setPendingAttachments([]);
      setStreamingText("");
      setIsSending(true);
      setBaseExpression(fastMode ? "excited" : "curious");
      soundEffects.playSend();

      appendMessageToThread(targetThreadId, {
        role: "user",
        content: effectivePrompt,
        source: "text",
        attachments: attachmentsToSend.map((a) => ({
          id: a.id,
          name: a.name,
          mimeType: a.mimeType,
          size: a.size,
          kind: a.kind,
          previewUrl: a.previewUrl,
        })),
      });

      const payloadMessages = [
        ...existingMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { role: "user" as const, content: effectivePrompt },
      ];

      const weatherPromise = resolveWeatherForPrompt(effectivePrompt);

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: payloadMessages,
            doodleMood: moodOverride ?? baseExpression,
            companionMode: requestedCompanionMode,
            model: selectedModel,
            groundingMode,
            userLocation,
            attachments: attachmentsToSend,
            fastMode,
          }),
        });

        if (!res.ok || !res.body) {
          const errPayload = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(
            errPayload.error || "Unable to reach The Angels Tec stream."
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = "";
        let accumulatedReply = "";
        let finalExpr: DoodleExpression = "cheerful";
        let finalModelUsed: ChatModelId = selectedModel;
        let finalGroundingMode: ChatGroundingMode = groundingMode;
        let finalSources: GroundingSource[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split("\n\n");
          sseBuffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame.trim();
            if (!line.startsWith("data:")) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;
            const evt = JSON.parse(rawJson) as {
              type?: string;
              text?: string;
              groundingSources?: GroundingSource[];
              expression?: DoodleExpression;
              modelUsed?: ChatModelId;
              groundingMode?: ChatGroundingMode;
              error?: string;
            };

            if (evt.type === "delta" && evt.text) {
              accumulatedReply += evt.text;
              setStreamingText(accumulatedReply);
            } else if (evt.type === "sources" && evt.groundingSources) {
              finalSources = evt.groundingSources;
            } else if (evt.type === "done") {
              if (evt.expression) finalExpr = evt.expression;
              if (evt.modelUsed) finalModelUsed = evt.modelUsed;
              if (evt.groundingMode) finalGroundingMode = evt.groundingMode;
            } else if (evt.type === "error") {
              throw new Error(evt.error || "Streaming response failed.");
            }
          }
        }

        const weatherData = await weatherPromise;
        const replyText =
          accumulatedReply.trim() || "I'm right here! Tell me more.";

        setStreamingText("");
        setBaseExpression(finalExpr);
        soundEffects.playReply(finalExpr);
        appendMessageToThread(targetThreadId, {
          role: "assistant",
          content: replyText,
          expression: finalExpr,
          source: "text",
          modelUsed: finalModelUsed,
          groundingMode: finalGroundingMode,
          groundingSources: finalSources.length > 0 ? finalSources : undefined,
          weather: weatherData,
        });
      } catch (err) {
        setStreamingText("");
        const message =
          err instanceof Error
            ? err.message
            : "Something went wrong while contacting The Angels Tec.";
        setChatError(message);
        setBaseExpression("empathetic");
      } finally {
        setIsSending(false);
      }
    },
    [
      activeThread.id,
      activeThread.messages,
      appendMessageToThread,
      baseExpression,
      fastMode,
      groundingMode,
      isSending,
      moodOverride,
      pendingAttachments,
      requestedCompanionMode,
      resolveWeatherForPrompt,
      selectedModel,
      userLocation,
    ]
  );

  const handleNewThread = useCallback(() => {
    const emptyExisting = threads.find((t) => t.messages.length === 0);
    if (emptyExisting) {
      setActiveThreadId(emptyExisting.id);
      return;
    }
    const created = createEmptyThread();
    setThreads((prev) => [created, ...prev]);
    setActiveThreadId(created.id);
    setBaseExpression("cheerful");
    setChatError(null);
  }, [threads]);

  const handleDeleteThread = useCallback(
    (threadId: string) => {
      if (authUserRef.current) {
        deleteThreadFromFirestore(authUserRef.current, threadId).catch(() => {});
        void getIdToken().then((token) => {
          if (token) {
            fetch(`/api/db/threads/${encodeURIComponent(threadId)}`, {
              method: "DELETE",
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => {});
          }
        });
      }

      setThreads((prev) => {
        const remaining = prev.filter((t) => t.id !== threadId);
        if (remaining.length === 0) {
          const fallback = createEmptyThread();
          setActiveThreadId(fallback.id);
          return [fallback];
        }
        if (threadId === activeThreadId) {
          const sorted = [...remaining].sort(
            (a, b) => b.updatedAt - a.updatedAt
          );
          setActiveThreadId(sorted[0].id);
        }
        return remaining;
      });
    },
    [activeThreadId]
  );

  // Actively listening state: typing/focusing input OR live voice listening
  const isListening =
    voiceStatus === "listening" ||
    voiceStatus === "connecting" ||
    ((isInputFocused || inputValue.trim().length > 0) && !isSending);

  // Resolved doodle expression priority
  const resolvedExpression: DoodleExpression = moodOverride
    ? moodOverride
    : isSending
      ? "curious"
      : isListening && !isVoiceSpeaking
        ? "listening"
        : baseExpression;

  const NAV_ITEMS: Array<{
    id: AppMode;
    label: string;
    shortLabel: string;
    icon: typeof MessageCircle;
  }> = [
    { id: "chat", label: "Chat", shortLabel: "Chat", icon: MessageCircle },
    { id: "slides", label: "Slides", shortLabel: "Slides", icon: Presentation },
    { id: "music", label: "Song & Rap", shortLabel: "Songs", icon: Music2 },
    { id: "zen", label: "Zen Mode", shortLabel: "Zen", icon: Wind },
    { id: "game", label: "Games", shortLabel: "Games", icon: Gamepad2 },
  ];

  const STUDIES_NOTOPEDIA_URL =
    "https://www.notopedia.com/school-class/ICSE-ISC/1/1";

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col relative transition-[background] duration-1000 text-[#0F1D2E]"
      style={{
        background: timeOfDayTheme.pageBackground,
      }}
    >
      {/* Dynamic time-of-day atmospheric sky wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-[background] duration-1000"
        style={{ background: timeOfDayTheme.radialWashBackground }}
      />

      {/* Shell container */}
      <div
        className="relative z-10 flex flex-col min-h-0 transition-[background] duration-1000 w-full flex-1"
        style={{ background: timeOfDayTheme.shellBackground }}
      >
        {/* Top Navigation Bar */}
        <header className="relative z-20 h-14 px-3 sm:px-5 bg-white border-b border-[#DCE6F2] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {appMode === "chat" && (
              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setIsSidebarOpen((v) => !v);
                }}
                aria-label={
                  isSidebarOpen ? "Hide chat history" : "Show chat history"
                }
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#334E68] hover:bg-[#EDF4FA] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <PanelLeft className="w-5 h-5" />
              </button>
            )}

            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0F1D2E] whitespace-nowrap shrink-0">
              The Angels Tec
            </span>
          </div>

          {/* Desktop Center Navigation Links + Upper Modes Show/Hide Controls */}
          <div className="hidden md:flex items-center gap-2 min-w-0">
              {showUpperModes && (
                <nav
                  aria-label="Workspace modes"
                  className="flex items-center gap-4 text-sm font-medium overflow-x-auto"
                >
                  {NAV_ITEMS.filter((item) => !hiddenUpperModes[item.id]).map(
                    (item) => {
                      const active = appMode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            soundEffects.playClick();
                            if (item.id === "zen") {
                              setZenStartedAt(performance.now());
                            }
                            setAppMode(item.id);
                          }}
                          className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? "border-[#0284C7] text-[#0F1D2E] font-semibold"
                              : "border-transparent text-[#556B82] hover:text-[#0F1D2E]"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    }
                  )}

                  {!hiddenUpperModes.studies && (
                    <a
                      href={STUDIES_NOTOPEDIA_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => soundEffects.playClick()}
                      title="Open Notopedia ICSE Prep"
                      className="py-1.5 border-b-2 border-transparent text-[#0369A1] hover:text-[#0284C7] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Studies</span>
                    </a>
                  )}
                </nav>
              )}

              <div ref={upperModesMenuRef} className="relative flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    setShowUpperModes((v) => !v);
                  }}
                  title={
                    showUpperModes
                      ? "Hide all upper modes"
                      : "Show all upper modes"
                  }
                  className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    showUpperModes
                      ? "bg-[#F4F8FC] hover:bg-[#E8F4FD] border-[#DCE6F2] text-[#334E68]"
                      : "bg-[#E8F4FD] hover:bg-[#D8EEFC] border-[#7DD3FC] text-[#0369A1]"
                  }`}
                >
                  {showUpperModes ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Hide Modes</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Show Modes</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    setShowUpperModesDropdown((v) => !v);
                  }}
                  aria-expanded={showUpperModesDropdown}
                  aria-label="Customize visible upper modes"
                  title="Show or hide individual upper modes"
                  className="w-8 h-8 rounded-lg border border-[#DCE6F2] bg-white hover:bg-[#F4F8FC] text-[#334E68] inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {showUpperModesDropdown && (
                  <div className="absolute right-0 top-10 z-40 w-64 rounded-2xl bg-white border border-[#DCE6F2] shadow-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between pb-1.5 border-b border-[#E6EEF8]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#556B82]">
                        Upper Modes
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            soundEffects.playClick();
                            setShowUpperModes(false);
                          }}
                          className="px-2 py-0.5 rounded-md border border-[#DCE6F2] bg-white hover:bg-red-50 hover:text-red-700 text-[10.5px] font-semibold text-[#4D627A] cursor-pointer"
                        >
                          Hide All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEffects.playClick();
                            setShowUpperModes(true);
                            setHiddenUpperModes({});
                          }}
                          className="px-2 py-0.5 rounded-md border border-[#7DD3FC] bg-[#E8F4FD] text-[10.5px] font-semibold text-[#0369A1] cursor-pointer"
                        >
                          Show All
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {[
                        ...NAV_ITEMS.map((item) => ({
                          key: item.id as AppMode | "studies",
                          label: item.label,
                        })),
                        {
                          key: "studies" as AppMode | "studies",
                          label: "Studies (Notopedia ICSE)",
                        },
                      ].map((entry) => {
                        const isHidden = Boolean(hiddenUpperModes[entry.key]);
                        return (
                          <div
                            key={entry.key}
                            className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#FAFBFD] border border-[#EDF4FA]"
                          >
                            <span
                              className={`text-xs font-medium ${
                                isHidden
                                  ? "text-[#889BB0] line-through"
                                  : "text-[#0F1D2E]"
                              }`}
                            >
                              {entry.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                soundEffects.playClick();
                                if (!showUpperModes && isHidden) {
                                  setShowUpperModes(true);
                                }
                                setHiddenUpperModes((prev) => ({
                                  ...prev,
                                  [entry.key]: !prev[entry.key],
                                }));
                              }}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                isHidden
                                  ? "bg-white border-[#7DD3FC] text-[#0284C7]"
                                  : "bg-white border-[#DCE6F2] text-[#4D627A] hover:bg-red-50 hover:text-red-700"
                              }`}
                            >
                              {isHidden ? "Show" : "Hide"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

          {/* Right Header Controls: Mute, Center, Auth, Direct Talk */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleSoundMute}
              aria-pressed={!isSoundMuted}
              aria-label={
                isSoundMuted ? "Unmute sound effects" : "Mute sound effects"
              }
              title={
                isSoundMuted ? "Unmute sound effects" : "Mute sound effects"
              }
              className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#334E68] hover:text-[#0F1D2E] hover:bg-[#EDF4FA] transition-colors shrink-0 cursor-pointer"
            >
              {isSoundMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {appMode === "chat" && (
              <button
                type="button"
                onClick={() => {
                  soundEffects.playCenter();
                  setCenterSignal((n) => n + 1);
                }}
                title="Center Droplet"
                className="h-9 px-2.5 rounded-xl hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-[#334E68] hover:text-[#0F1D2E] hover:bg-[#EDF4FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span className="hidden xl:inline">Center</span>
              </button>
            )}

            <PWAInstallButton />

            {/* Firebase Google Sign-In / Account chip */}
            {authUser ? (
              <div className="hidden sm:inline-flex items-center gap-1.5 h-9 pl-2 pr-1.5 rounded-xl bg-[#F4F8FC] border border-[#DCE6F2] text-xs font-medium text-[#0F1D2E] shrink-0">
                {authUser.photoURL && (
                  <img
                    src={authUser.photoURL}
                    alt=""
                    className="w-5 h-5 rounded-full object-cover"
                  />
                )}
                <span className="max-w-[90px] truncate">
                  {authUser.displayName?.split(" ")[0] || "Account"}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#556B82] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleGoogleSignIn}
                className="gsi-material-button hidden sm:inline-flex"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: "block" }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? "Signing in..." : "Sign in"}
                  </span>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleDirectTalk}
              className={`h-9 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isVoiceActive
                  ? "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                  : "bg-[#0284C7] hover:bg-[#0369A1] text-white"
              }`}
            >
              {isVoiceActive ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span className="hidden sm:inline">End Talk</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span className="hidden sm:inline">Talk Directly</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Everyday Quotes Bar & Companion Mode Switcher at Top of Workspace */}
        <EverydayQuotesBar
          companionMode={companionMode}
          requestedMode={requestedCompanionMode}
          isTransforming={requestedCompanionMode !== companionMode}
          onChangeCompanionMode={setRequestedCompanionMode}
          onTriggerGesture={handleTriggerDoodleGesture}
        />

        {/* Main Workspace */}
        <div className="relative flex-1 flex min-h-0">
          {appMode === "chat" && (
            <>
              <ChatHistorySidebar
                threads={threads}
                activeThreadId={activeThread.id}
                isOpen={isSidebarOpen}
                onCloseDrawer={() => setIsSidebarOpen(false)}
                onSelectThread={(id) => {
                  setActiveThreadId(id);
                  setChatError(null);
                }}
                onNewThread={handleNewThread}
                onDeleteThread={handleDeleteThread}
              />

              <main className="flex-1 flex flex-col min-w-0 min-h-0">
                <ChatPanel
                  messages={activeThread.messages}
                  inputValue={inputValue}
                  isSending={isSending}
                  streamingText={streamingText}
                  errorMessage={chatError}
                  voiceStatus={voiceStatus}
                  voiceError={voiceError}
                  liveInputPreview={liveInputPreview}
                  liveOutputPreview={liveOutputPreview}
                  selectedModel={selectedModel}
                  fastMode={fastMode}
                  groundingMode={groundingMode}
                  userLocation={userLocation}
                  locationStatus={locationStatus}
                  pendingAttachments={pendingAttachments}
                  currentExpression={resolvedExpression}
                  companionMode={requestedCompanionMode}
                  onSelectModel={setSelectedModel}
                  onToggleFastMode={() => setFastMode((v) => !v)}
                  onSelectGrounding={handleSelectGrounding}
                  onRequestLocation={requestUserLocation}
                  onInputChange={setInputValue}
                  onInputFocusChange={setIsInputFocused}
                  onAddAttachments={(files) =>
                    setPendingAttachments((prev) => [...prev, ...files].slice(0, 6))
                  }
                  onRemoveAttachment={(id) =>
                    setPendingAttachments((prev) =>
                      prev.filter((item) => item.id !== id)
                    )
                  }
                  onAttachmentError={setChatError}
                  onSelectExpression={(expr) => {
                    setMoodOverride(null);
                    setBaseExpression(expr);
                  }}
                  onSendMessage={() => void sendTextMessage(inputValue)}
                  onToggleDirectTalk={handleToggleDirectTalk}
                  onDismissError={() => {
                    setChatError(null);
                    clearVoiceError();
                  }}
                  onSelectSuggestion={(prompt) => void sendTextMessage(prompt)}
                  onTriggerGesture={handleTriggerDoodleGesture}
                />
              </main>
            </>
          )}

          {appMode === "slides" && (
            <main className="flex-1 min-w-0 min-h-0 flex">
              <SlidesStudio
                user={authUser}
                accessToken={workspaceAccessToken}
                onSignIn={handleGoogleSignIn}
                isSigningIn={isSigningIn}
                onActivity={(expr) => {
                  setMoodOverride(null);
                  setBaseExpression(expr);
                }}
              />
            </main>
          )}

          {appMode === "music" && (
            <main className="flex-1 min-w-0 min-h-0 flex">
              <MusicStudio
                companionMode={requestedCompanionMode}
                onMusicActivity={(active) => {
                  if (active) {
                    setMoodOverride(null);
                    setBaseExpression("excited");
                  } else {
                    setBaseExpression("cheerful");
                  }
                }}
              />
            </main>
          )}

          {appMode === "zen" && (
            <main className="flex-1 min-w-0 min-h-0">
              <ZenModeView
                companionMode={companionMode}
                cadenceId={zenCadence}
                zenStartedAt={zenStartedAt}
                isSoundMuted={isSoundMuted}
                onChangeCadence={(cadence) => {
                  setZenCadence(cadence);
                  setZenStartedAt(performance.now());
                }}
              />
            </main>
          )}

          {appMode === "game" && (
            <main className="flex-1 min-w-0 min-h-0">
              <GameArcade />
            </main>
          )}
        </div>

        {/* Bottom Navigation Bar on small viewports */}
        <nav
          aria-label="Workspace navigation"
          className="flex md:hidden h-14 px-1 bg-white border-t border-[#DCE6F2] items-center justify-around overflow-x-auto shrink-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = appMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  if (item.id === "zen") {
                    setZenStartedAt(performance.now());
                  }
                  setAppMode(item.id);
                }}
                className={`flex-1 min-w-[52px] py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "text-[#0284C7] bg-[#E8F4FD]/80"
                    : "text-[#556B82] hover:text-[#0F1D2E]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
          <a
            href={STUDIES_NOTOPEDIA_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => soundEffects.playClick()}
            title="Open Notopedia ICSE Prep"
            className="flex-1 min-w-[52px] py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold text-[#0369A1] hover:text-[#0284C7] transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            <span>Studies</span>
          </a>
        </nav>

        <footer className="py-1.5 px-3 bg-white border-t border-[#DCE6F2] text-center text-[11px] font-medium text-[#556B82] shrink-0">
          made by Reyansh Irani
        </footer>

        {/* Floating 2D Doodle Companion */}
        {(appMode === "zen" ||
          appMode === "chat" ||
          appMode === "slides" ||
          appMode === "music") && (
          <DoodleCompanion
            expression={resolvedExpression}
            companionMode={companionMode}
            targetCompanionMode={requestedCompanionMode}
            onCompleteModeTransform={setCompanionMode}
            isListening={isListening}
            isSpeaking={isVoiceSpeaking}
            audioLevel={audioLevel}
            onRub={handleDoodleRub}
            onDoubleTouch={handleDoodleDoubleTouch}
            onBoundaryHit={handleDoodleBoundaryHit}
            onDizzy={handleDoodleDizzy}
            onHaloSpin={handleDoodleHaloSpin}
            onBoop={handleDoodleBoop}
            onTickle={handleDoodleTickle}
            onLove={handleDoodleLove}
            onBoost={handleDoodleBoost}
            onSleepy={handleDoodleSleepy}
            onTripleTap={handleDoodleTripleTap}
            onCheekPoke={handleDoodleCheekPoke}
            onSwipeLeft={handleDoodleSwipeLeft}
            onSwipeRight={handleDoodleSwipeRight}
            onDiagonalFling={handleDoodleDiagonalFling}
            onRightClick={handleDoodleRightClick}
            onWheelUp={handleDoodleWheelUp}
            onWheelDown={handleDoodleWheelDown}
            onDeepBreath={handleDoodleDeepBreath}
            onHaloTap={handleDoodleHaloTap}
            resetSignal={centerSignal}
            isZenMode={appMode === "zen"}
            zenCadence={zenCadence}
            zenStartedAt={zenStartedAt}
            isIntroActive={isIntroActive}
            timeOfDayTheme={timeOfDayTheme}
            gestureTrigger={gestureTrigger}
          />
        )}
      </div>

      {isIntroActive && (
        <HeavenlyEntrance onComplete={() => setIsIntroActive(false)} />
      )}
      <OfflineIndicator />
    </div>
  );
}
