import React, { useEffect, useRef, useState } from "react";
import type {
  CompanionMode,
  DoodleExpression,
  InteractionSource,
  ZenCadenceId,
} from "../types";
import type { DoodleGestureId } from "../utils/doodleGestures";
import { soundEffects } from "../utils/soundEffects";
import { computeTimeOfDayTheme, type TimeOfDayTheme } from "../utils/timeOfDay";
import { evaluateBreathCycle, ZEN_CADENCES } from "../utils/zenAudio";

let hasPlayedInitialEntrance = false;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

interface DoodleCompanionProps {
  expression: DoodleExpression;
  companionMode?: CompanionMode;
  targetCompanionMode?: CompanionMode;
  onCompleteModeTransform?: (mode: CompanionMode) => void;
  isListening: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  onRub: () => void;
  onDoubleTouch: () => void;
  onHaloSpin?: () => void;
  onBoundaryHit?: () => void;
  onDizzy?: () => void;
  onBoop?: () => void;
  onTickle?: () => void;
  onLove?: () => void;
  onBoost?: () => void;
  onSleepy?: () => void;
  onTripleTap?: () => void;
  onCheekPoke?: () => void;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onDiagonalFling?: () => void;
  onRightClick?: () => void;
  onWheelUp?: () => void;
  onWheelDown?: () => void;
  onDeepBreath?: () => void;
  onHaloTap?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onInteraction?: (source: InteractionSource) => void;
  resetSignal?: number;
  isZenMode?: boolean;
  zenCadence?: ZenCadenceId;
  zenStartedAt?: number;
  isIntroActive?: boolean;
  timeOfDayTheme?: TimeOfDayTheme;
  gestureTrigger?: { id: DoodleGestureId; seq: number } | null;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  speed: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  maxAge: number;
  hue: number;
  sat: number;
  light: number;
  alpha: number;
  kind: "genie" | "trail" | "calm" | "angry" | "sad" | "dizzy" | "love";
  swirlPhase: number;
  swirlAmp: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  hue: number;
}

interface GroundImpactCircle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  ringIndex: number;
}

type SplitPhase = "unified" | "separating" | "traveling" | "circling" | "rejoining";

const EXPRESSION_CAPTION: Record<DoodleExpression, string> = {
  cheerful: "Cheerful",
  curious: "Curious",
  excited: "Excited",
  empathetic: "Caring",
  listening: "Listening",
  calm: "Calm",
  angry: "Grumpy!",
  sad: "Sad",
  dizzy: "Dizzy!",
  surprised: "Surprised!",
  playful: "Playful",
  proud: "Proud",
  love: "Love",
  sleepy: "Sleepy",
  focused: "Focused",
  shy: "Shy",
  joyous: "Joyous!",
};

export const DoodleCompanion: React.FC<DoodleCompanionProps> = ({
  expression,
  companionMode = "angels",
  targetCompanionMode,
  onCompleteModeTransform,
  isListening,
  isSpeaking,
  audioLevel,
  onRub,
  onDoubleTouch,
  onHaloSpin,
  onBoundaryHit,
  onDizzy,
  onBoop,
  onTickle,
  onLove,
  onBoost,
  onSleepy,
  onTripleTap,
  onCheekPoke,
  onSwipeLeft,
  onSwipeRight,
  onDiagonalFling,
  onRightClick,
  onWheelUp,
  onWheelDown,
  onDeepBreath,
  onHaloTap,
  onDragStart,
  onDragEnd,
  onInteraction,
  resetSignal = 0,
  isZenMode = false,
  zenCadence = "coherent",
  zenStartedAt = 0,
  isIntroActive = false,
  timeOfDayTheme,
  gestureTrigger = null,
}) => {
  const activeTimeTheme = timeOfDayTheme ?? computeTimeOfDayTheme();
  const gestureExecutorRef = useRef<((id: DoodleGestureId) => void) | null>(
    null
  );
  const effectiveTargetMode = targetCompanionMode ?? companionMode;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doodleWrapperRef = useRef<HTMLDivElement | null>(null);
  const angelWrapperRef = useRef<HTMLDivElement | null>(null);
  const demonWrapperRef = useRef<HTMLDivElement | null>(null);
  const ufoWrapperRef = useRef<HTMLDivElement | null>(null);
  const heavenRiftRef = useRef<HTMLDivElement | null>(null);
  const hellRiftRef = useRef<HTMLDivElement | null>(null);
  const clashGodRef = useRef<HTMLDivElement | null>(null);
  const clashDemonRef = useRef<HTMLDivElement | null>(null);
  const screenFlashRef = useRef<HTMLDivElement | null>(null);
  const screenCrackRef = useRef<HTMLDivElement | null>(null);
  const staffGroupRef = useRef<SVGGElement | null>(null);
  const haloGroupRef = useRef<SVGGElement | null>(null);
  const haloSpinGroupRef = useRef<SVGGElement | null>(null);
  const haloSpinArcRef = useRef<SVGEllipseElement | null>(null);
  const haloBallBackRef = useRef<SVGCircleElement | null>(null);
  const haloBallFrontRef = useRef<SVGCircleElement | null>(null);
  const sideBallABackRef = useRef<SVGGElement | null>(null);
  const sideBallAFrontRef = useRef<SVGGElement | null>(null);
  const sideBallBBackRef = useRef<SVGGElement | null>(null);
  const sideBallBFrontRef = useRef<SVGGElement | null>(null);
  const eyeGazeGroupRef = useRef<SVGGElement | null>(null);
  const mouthSpeakRef = useRef<SVGEllipseElement | null>(null);
  const leftSpiralRef = useRef<SVGGElement | null>(null);
  const rightSpiralRef = useRef<SVGGElement | null>(null);
  const dizzyOrbitRef = useRef<SVGGElement | null>(null);

  const [isBlinking, setIsBlinking] = useState(false);
  const [isDraggingUI, setIsDraggingUI] = useState(false);
  const [isHaloGrabbing, setIsHaloGrabbing] = useState(false);
  const [isHaloShimmering, setIsHaloShimmering] = useState<boolean>(
    () => !hasPlayedInitialEntrance && !prefersReducedMotion()
  );

  const propsRef = useRef({
    expression,
    companionMode,
    targetCompanionMode: effectiveTargetMode,
    isListening,
    isSpeaking,
    audioLevel,
    isZenMode,
    zenCadence,
    zenStartedAt,
    isIntroActive,
  });
  propsRef.current = {
    expression,
    companionMode,
    targetCompanionMode: effectiveTargetMode,
    isListening,
    isSpeaking,
    audioLevel,
    isZenMode,
    zenCadence,
    zenStartedAt,
    isIntroActive,
  };

  const callbacksRef = useRef({
    onRub,
    onDoubleTouch,
    onHaloSpin,
    onBoundaryHit,
    onDizzy,
    onBoop,
    onTickle,
    onLove,
    onBoost,
    onSleepy,
    onTripleTap,
    onCheekPoke,
    onSwipeLeft,
    onSwipeRight,
    onDiagonalFling,
    onRightClick,
    onWheelUp,
    onWheelDown,
    onDeepBreath,
    onHaloTap,
    onDragStart,
    onDragEnd,
    onInteraction,
    onCompleteModeTransform,
  });
  callbacksRef.current = {
    onRub,
    onDoubleTouch,
    onHaloSpin,
    onBoundaryHit,
    onDizzy,
    onBoop,
    onTickle,
    onLove,
    onBoost,
    onSleepy,
    onTripleTap,
    onCheekPoke,
    onSwipeLeft,
    onSwipeRight,
    onDiagonalFling,
    onRightClick,
    onWheelUp,
    onWheelDown,
    onDeepBreath,
    onHaloTap,
    onDragStart,
    onDragEnd,
    onInteraction,
    onCompleteModeTransform,
  };

  const pointerPosRef = useRef({
    x: typeof window !== "undefined" ? window.innerWidth * 0.5 : 400,
    y: typeof window !== "undefined" ? window.innerHeight * 0.5 : 300,
    gazeX: 0,
    gazeY: 0,
  });

  // Track global pointer gently so eyes look toward cursor
  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent) => {
      pointerPosRef.current.x = e.clientX;
      pointerPosRef.current.y = e.clientY;
    };
    window.addEventListener("pointermove", onWinPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onWinPointerMove);
  }, []);

  const initTargetX =
    typeof window !== "undefined"
      ? Math.min(window.innerWidth - 78, Math.max(120, window.innerWidth * 0.78))
      : 700;
  const initTargetY =
    typeof window !== "undefined"
      ? Math.min(window.innerHeight - 90, Math.max(152, window.innerHeight * 0.28))
      : 220;
  const shouldPlayEntranceOnMount =
    !hasPlayedInitialEntrance && !prefersReducedMotion() && !isIntroActive;

  const entranceRef = useRef({
    active: shouldPlayEntranceOnMount,
    age: 0,
    duration: 1.9,
    startX: initTargetX - 38,
    startY: -92,
    targetX: initTargetX,
    targetY: initTargetY,
    shimmerActive: shouldPlayEntranceOnMount,
    shimmerAge: 0,
    shimmerSpawnAccum: 0,
  });

  const physicsRef = useRef({
    x: isIntroActive
      ? typeof window !== "undefined"
        ? window.innerWidth * 0.5
        : 500
      : shouldPlayEntranceOnMount
        ? initTargetX - 38
        : initTargetX,
    y: isIntroActive
      ? typeof window !== "undefined"
        ? window.innerHeight * 0.5
        : 350
      : shouldPlayEntranceOnMount
        ? -92
        : initTargetY,
    vx: shouldPlayEntranceOnMount ? 0 : -28,
    vy: shouldPlayEntranceOnMount ? 0 : 16,
    tilt: 0,
    targetTilt: 0,
    scaleX: shouldPlayEntranceOnMount ? 0.9 : 1,
    scaleY: shouldPlayEntranceOnMount ? 1.1 : 1,
    wanderAngle: Math.PI * 0.85,
    isDragging: false,
    dragTargetX: 0,
    dragTargetY: 0,
    dragOffsetX: 0,
    dragOffsetY: 0,
    lastPointerX: 0,
    lastPointerY: 0,
    lastPointerTime: 0,
    pointerVx: 0,
    pointerVy: 0,
    rubPulse: 0,
    angryShake: 0,
    sadWobble: 0,
    dizzySwirl: 0,
    lastBoundaryHitAt: 0,
    lastRippleAt: 0,
    thrownUntil: 0,
  });

  const staffSlamRef = useRef({
    active: false,
    startTime: 0,
    impactFired: false,
  });
  const lastSlamTriggerRef = useRef(0);

  const haloSpinRef = useRef({
    angle: 0,
    vel: 0,
    tilt: 0,
    lift: 0,
    orbitAngle: 0,
    sparkAccum: 0,
  });
  const haloGestureRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    instVel: 0,
    totalDist: 0,
    lastJoyTriggerAt: 0,
    hoverLastX: 0,
    hoverLastY: 0,
    hoverLastTime: 0,
  });

  const splitRef = useRef<{
    phase: SplitPhase;
    age: number;
    wallX: number;
    wallY: number;
    sepAngelX: number;
    sepAngelY: number;
    sepDemonX: number;
    sepDemonY: number;
    angelX: number;
    angelY: number;
    demonX: number;
    demonY: number;
    angelTrail: Array<{ x: number; y: number; age: number }>;
    demonTrail: Array<{ x: number; y: number; age: number }>;
    particleAccum: number;
  }>({
    phase: "unified",
    age: 0,
    wallX: 0,
    wallY: 0,
    sepAngelX: 0,
    sepAngelY: 0,
    sepDemonX: 0,
    sepDemonY: 0,
    angelX: 0,
    angelY: 0,
    demonX: 0,
    demonY: 0,
    angelTrail: [],
    demonTrail: [],
    particleAccum: 0,
  });

  const gestureRef = useRef({
    pointerDown: false,
    pointerId: -1,
    pointerDownTime: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    prevDx: 0,
    prevDy: 0,
    reversals: 0,
    tickleReversals: 0,
    tickleWindowStart: 0,
    lastTickleMoveAt: 0,
    peakUpVy: 0,
    peakDownVy: 0,
    peakLeftVx: 0,
    peakRightVx: 0,
    rubDistance: 0,
    lastRubTrigger: 0,
    lastTickleTrigger: 0,
    lastWheelTrigger: 0,
    lastTapTime: 0,
    tapStreak: 0,
    downRelX: 0,
    hasMovedFar: false,
    holdTimer: null as number | null,
    loveHoldTimer: null as number | null,
    breathHoldTimer: null as number | null,
    singleTapTimer: null as number | null,
    lastDragHeading: 0,
    hasDragHeading: false,
    circleAngleAccum: 0,
    circleDistance: 0,
    lastDizzyTrigger: 0,
    hoverLastX: 0,
    hoverLastY: 0,
    hoverPrevDx: 0,
    hoverPrevDy: 0,
    hoverReversals: 0,
    hoverTickleReversals: 0,
    hoverTickleWindowStart: 0,
    hoverLastMoveAt: 0,
    hoverDistance: 0,
    hoverLastReset: 0,
  });

  const trailRef = useRef<TrailPoint[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ripplesRef = useRef<Ripple[]>([]);
  const groundCirclesRef = useRef<GroundImpactCircle[]>([]);

  const ufoSeqRef = useRef<{
    active: boolean;
    age: number;
    startX: number;
    startY: number;
    exitX: number;
    ufoX: number;
    ufoY: number;
    ufoTilt: number;
    ufoScale: number;
    targetMode: CompanionMode;
    beamSoundFired: boolean;
    transformedFired: boolean;
  }>({
    active: false,
    age: 0,
    startX: -90,
    startY: -70,
    exitX: 900,
    ufoX: -90,
    ufoY: -70,
    ufoTilt: 0,
    ufoScale: 1,
    targetMode: companionMode,
    beamSoundFired: false,
    transformedFired: false,
  });

  const clashSeqRef = useRef<{
    active: boolean;
    age: number;
    clashSoundFired: boolean;
    lightningSoundFired: boolean;
    godX: number;
    godY: number;
    demonX: number;
    demonY: number;
    clashX: number;
    clashY: number;
    seed: number;
    particleAccum: number;
  }>({
    active: false,
    age: 0,
    clashSoundFired: false,
    lightningSoundFired: false,
    godX: 0,
    godY: 0,
    demonX: 0,
    demonY: 0,
    clashX: 0,
    clashY: 0,
    seed: 1,
    particleAccum: 0,
  });

  useEffect(() => {
    // Trigger alien ship arrival + beam strike whenever requested mode differs from active mode
    if (effectiveTargetMode === propsRef.current.companionMode) return;
    if (
      ufoSeqRef.current.active &&
      ufoSeqRef.current.targetMode === effectiveTargetMode &&
      !ufoSeqRef.current.transformedFired
    ) {
      return;
    }

    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const p = physicsRef.current;
    splitRef.current.phase = "unified";
    splitRef.current.angelTrail = [];
    splitRef.current.demonTrail = [];
    staffSlamRef.current.active = false;
    if (angelWrapperRef.current) angelWrapperRef.current.style.display = "none";
    if (demonWrapperRef.current) demonWrapperRef.current.style.display = "none";
    if (doodleWrapperRef.current) {
      doodleWrapperRef.current.style.opacity = "1";
      doodleWrapperRef.current.style.pointerEvents = "auto";
    }

    const fromRight = p.x < vw * 0.52;
    const startX = fromRight ? vw + 96 : -96;
    const exitX = fromRight ? -96 : vw + 96;
    ufoSeqRef.current = {
      active: true,
      age: 0,
      startX,
      startY: -68,
      exitX,
      ufoX: startX,
      ufoY: -68,
      ufoTilt: fromRight ? -16 : 16,
      ufoScale: 0.72,
      targetMode: effectiveTargetMode,
      beamSoundFired: false,
      transformedFired: false,
    };
    soundEffects.playUfoArrive();
  }, [effectiveTargetMode]);

  useEffect(() => {
    // Reset special animation states cleanly when switching companion mode
    splitRef.current.phase = "unified";
    splitRef.current.angelTrail = [];
    splitRef.current.demonTrail = [];
    staffSlamRef.current.active = false;
    groundCirclesRef.current = [];
    if (doodleWrapperRef.current) {
      doodleWrapperRef.current.style.opacity = "1";
      doodleWrapperRef.current.style.pointerEvents = "auto";
    }
    if (angelWrapperRef.current) angelWrapperRef.current.style.display = "none";
    if (demonWrapperRef.current) demonWrapperRef.current.style.display = "none";
    clashSeqRef.current.active = false;
    if (heavenRiftRef.current) heavenRiftRef.current.style.display = "none";
    if (hellRiftRef.current) hellRiftRef.current.style.display = "none";
    if (clashGodRef.current) clashGodRef.current.style.display = "none";
    if (clashDemonRef.current) clashDemonRef.current.style.display = "none";
    if (screenFlashRef.current) {
      screenFlashRef.current.style.opacity = "0";
      screenFlashRef.current.style.backdropFilter = "none";
    }
    if (screenCrackRef.current) {
      screenCrackRef.current.style.display = "none";
      screenCrackRef.current.style.opacity = "0";
    }
    if (staffGroupRef.current) staffGroupRef.current.setAttribute("transform", "rotate(-12 -24 6)");
  }, [companionMode]);

  useEffect(() => {
    if (resetSignal === 0) return;
    entranceRef.current.active = false;
    hasPlayedInitialEntrance = true;
    const p = physicsRef.current;
    splitRef.current.phase = "unified";
    splitRef.current.angelTrail = [];
    splitRef.current.demonTrail = [];
    staffSlamRef.current.active = false;
    const edgeX = companionMode === "angels-demons" ? 78 : 56;
    p.x = Math.min(window.innerWidth - edgeX, Math.max(edgeX, window.innerWidth * 0.78));
    p.y = Math.min(window.innerHeight - 90, Math.max(106, window.innerHeight * 0.26));
    p.vx = -32;
    p.vy = 14;
    p.scaleX = 1.15;
    p.scaleY = 0.88;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 18,
      maxRadius: 68,
      alpha: 0.55,
      hue: companionMode === "angels-demons" ? 42 : 202,
    });
  }, [resetSignal, companionMode]);

  useEffect(() => {
    if (!gestureTrigger || gestureTrigger.seq === 0) return;
    gestureExecutorRef.current?.(gestureTrigger.id);
  }, [gestureTrigger]);

  const wasIntroActiveRef = useRef(isIntroActive);
  useEffect(() => {
    if (wasIntroActiveRef.current && !isIntroActive) {
      wasIntroActiveRef.current = false;
      hasPlayedInitialEntrance = true;
      const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
      const vh = typeof window !== "undefined" ? window.innerHeight : 768;
      const cx = vw * 0.5;
      const cy = vh * 0.5;
      const tx = Math.max(140, vw * 0.78);
      const ty = Math.max(152, vh * 0.28);

      const p = physicsRef.current;
      p.x = cx;
      p.y = cy;
      p.vx = 0;
      p.vy = 0;
      p.tilt = 0;
      p.targetTilt = 0;
      p.scaleX = 1;
      p.scaleY = 1;

      if (!prefersReducedMotion()) {
        entranceRef.current = {
          active: true,
          age: 0,
          duration: 1.45,
          startX: cx,
          startY: cy,
          targetX: tx,
          targetY: ty,
          shimmerActive: true,
          shimmerAge: 0,
          shimmerSpawnAccum: 0,
        };
        setIsHaloShimmering(true);
      } else {
        p.x = tx;
        p.y = ty;
      }

      if (doodleWrapperRef.current) {
        doodleWrapperRef.current.style.opacity = "1";
        doodleWrapperRef.current.style.pointerEvents = "auto";
        doodleWrapperRef.current.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
      }
      ripplesRef.current.push({
        x: cx,
        y: cy,
        radius: 22,
        maxRadius: 88,
        alpha: 0.52,
        hue: 196,
      });
    } else if (isIntroActive) {
      wasIntroActiveRef.current = true;
    }
  }, [isIntroActive]);

  // Natural periodic eye blinking
  useEffect(() => {
    let timeoutId: number;
    const scheduleBlink = () => {
      const delay = 2500 + Math.random() * 2800;
      timeoutId = window.setTimeout(() => {
        const cur = propsRef.current.expression;
        if (cur !== "calm" && cur !== "sleepy") {
          setIsBlinking(true);
          window.setTimeout(() => setIsBlinking(false), 125);
        }
        scheduleBlink();
      }, delay);
    };
    scheduleBlink();
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Trigger particle bursts on expression transitions
  useEffect(() => {
    const p = physicsRef.current;
    if (expression === "angry") {
      p.angryShake = 1;
      p.scaleX = 1.18;
      p.scaleY = 0.84;
      for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.3;
        const speed = 70 + Math.random() * 110;
        particlesRef.current.push({
          x: p.x + Math.cos(angle) * 24,
          y: p.y + Math.sin(angle) * 24,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 20,
          size: 3 + Math.random() * 4,
          age: 0,
          maxAge: 0.55 + Math.random() * 0.35,
          hue: 350 + Math.random() * 25,
          sat: 90,
          light: 62,
          alpha: 0.9,
          kind: "angry",
          swirlPhase: 0,
          swirlAmp: 0,
        });
      }
      ripplesRef.current.push({
        x: p.x,
        y: p.y,
        radius: 30,
        maxRadius: 105,
        alpha: 0.6,
        hue: 355,
      });
    } else if (expression === "sad") {
      p.sadWobble = 1;
      for (let i = 0; i < 12; i++) {
        const angle = Math.PI * 0.15 + Math.random() * Math.PI * 0.7;
        const speed = 28 + Math.random() * 55;
        particlesRef.current.push({
          x: p.x + (Math.random() - 0.5) * 34,
          y: p.y + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed * (Math.random() > 0.5 ? 1 : -1),
          vy: -24 + Math.random() * 30,
          size: 2.6 + Math.random() * 3.2,
          age: 0,
          maxAge: 0.75 + Math.random() * 0.45,
          hue: 212 + Math.random() * 14,
          sat: 85,
          light: 68,
          alpha: 0.88,
          kind: "sad",
          swirlPhase: 0,
          swirlAmp: 0,
        });
      }
      ripplesRef.current.push({
        x: p.x,
        y: p.y,
        radius: 26,
        maxRadius: 96,
        alpha: 0.55,
        hue: 216,
      });
    } else if (expression === "dizzy") {
      p.dizzySwirl = 1;
      for (let i = 0; i < 14; i++) {
        const angle = (Math.PI * 2 * i) / 14;
        const speed = 45 + Math.random() * 55;
        particlesRef.current.push({
          x: p.x + Math.cos(angle) * 28,
          y: p.y - 24 + Math.sin(angle) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 18,
          size: 2.6 + Math.random() * 3.2,
          age: 0,
          maxAge: 0.9 + Math.random() * 0.45,
          hue: 255 + Math.random() * 45,
          sat: 90,
          light: 74,
          alpha: 0.9,
          kind: "dizzy",
          swirlPhase: angle,
          swirlAmp: 22,
        });
      }
      ripplesRef.current.push({
        x: p.x,
        y: p.y,
        radius: 28,
        maxRadius: 108,
        alpha: 0.55,
        hue: 265,
      });
    } else if (expression === "love" || expression === "shy") {
      for (let i = 0; i < 12; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 28 + Math.random() * 48;
        particlesRef.current.push({
          x: p.x + Math.cos(angle) * 28,
          y: p.y + Math.sin(angle) * 22,
          vx: Math.cos(angle) * speed,
          vy: -26 - Math.random() * 34,
          size: 2.8 + Math.random() * 3.2,
          age: 0,
          maxAge: 0.85 + Math.random() * 0.4,
          hue: 330 + Math.random() * 20,
          sat: 90,
          light: 72,
          alpha: 0.88,
          kind: "love",
          swirlPhase: Math.random() * Math.PI * 2,
          swirlAmp: 8,
        });
      }
    } else if (expression === "calm") {
      p.rubPulse = 1;
      for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 22 + Math.random() * 38;
        particlesRef.current.push({
          x: p.x + Math.cos(angle) * 32,
          y: p.y + Math.sin(angle) * 28,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 18,
          size: 2.5 + Math.random() * 3.5,
          age: 0,
          maxAge: 0.8 + Math.random() * 0.5,
          hue: 192 + Math.random() * 35,
          sat: 85,
          light: 72,
          alpha: 0.85,
          kind: "calm",
          swirlPhase: Math.random() * Math.PI * 2,
          swirlAmp: 8,
        });
      }
    } else if (
      expression === "excited" ||
      expression === "proud" ||
      expression === "surprised" ||
      expression === "joyous"
    ) {
      p.scaleX = 0.92;
      p.scaleY = 1.12;
      for (let i = 0; i < 14; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 55 + Math.random() * 80;
        particlesRef.current.push({
          x: p.x,
          y: expression === "joyous" ? p.y - 36 : p.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 25,
          size: 2.5 + Math.random() * 3.5,
          age: 0,
          maxAge: 0.65 + Math.random() * 0.4,
          hue:
            expression === "proud" || expression === "joyous"
              ? i % 2 === 0
                ? 44 + Math.random() * 12
                : 192 + Math.random() * 18
              : 195 + Math.random() * 20,
          sat: 95,
          light: 70,
          alpha: 0.92,
          kind: "trail",
          swirlPhase: 0,
          swirlAmp: 0,
        });
      }
    }
  }, [expression]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const p = physicsRef.current;
      const edgeX = propsRef.current.companionMode === "angels-demons" ? 74 : 56;
      p.x = Math.min(Math.max(edgeX, p.x), window.innerWidth - edgeX);
      if (entranceRef.current.active) {
        entranceRef.current.targetX = Math.min(
          window.innerWidth - edgeX,
          Math.max(120, window.innerWidth * 0.78)
        );
        entranceRef.current.targetY = Math.min(
          window.innerHeight - 90,
          Math.max(152, window.innerHeight * 0.28)
        );
      } else {
        p.y = Math.min(Math.max(68, p.y), window.innerHeight - 72);
      }
    };

    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    let lastTime = performance.now();
    let genieSpawnAccum = 0;
    let trailSpawnAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const timeSec = now / 1000;

      const p = physicsRef.current;
      const split = splitRef.current;
      const slam = staffSlamRef.current;
      const {
        expression: expr,
        companionMode: mode,
        isListening: listening,
        isSpeaking: speaking,
        audioLevel: level,
        isZenMode: zenActive,
        zenCadence: zenCadenceId,
        zenStartedAt: zenStartMs,
      } = propsRef.current;
      const isADMode = mode === "angels-demons";

      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (propsRef.current.isIntroActive) {
        if (doodleWrapperRef.current) {
          doodleWrapperRef.current.style.opacity = "0";
          doodleWrapperRef.current.style.pointerEvents = "none";
        }
        ctx.clearRect(0, 0, vw, vh);
        rafId = requestAnimationFrame(tick);
        return;
      }

      const minX = isADMode ? 72 : 52;
      const maxX = Math.max(minX + 40, vw - minX);
      const minY = isADMode ? 76 : 66;
      const maxY = Math.max(minY + 40, vh - 74);

      const prevX = p.x;
      const prevY = p.y;

      const triggerBoundarySplit = (wallX: number, wallY: number) => {
        if (!isADMode || split.phase !== "unified") return;
        const cx = vw * 0.5;
        const cy = vh * 0.5;
        const dxCenter = cx - wallX;
        const dyCenter = cy - wallY;
        const len = Math.max(1, Math.hypot(dxCenter, dyCenter));
        const dirX = dxCenter / len;
        const dirY = dyCenter / len;
        const perpX = -dirY;
        const perpY = dirX;

        split.phase = "separating";
        split.age = 0;
        split.wallX = wallX;
        split.wallY = wallY;
        split.sepAngelX = Math.min(vw - 64, Math.max(64, wallX + dirX * 92 + perpX * 68));
        split.sepAngelY = Math.min(vh - 64, Math.max(64, wallY + dirY * 92 + perpY * 68));
        split.sepDemonX = Math.min(vw - 64, Math.max(64, wallX + dirX * 92 - perpX * 68));
        split.sepDemonY = Math.min(vh - 64, Math.max(64, wallY + dirY * 92 - perpY * 68));
        split.angelX = wallX;
        split.angelY = wallY;
        split.demonX = wallX;
        split.demonY = wallY;
        split.angelTrail = [];
        split.demonTrail = [];
        split.particleAccum = 0;
        p.isDragging = false;
        p.thrownUntil = 0;
        gestureRef.current.pointerDown = false;
        setIsDraggingUI(false);

        soundEffects.playAngelDemonSplit();
        callbacksRef.current.onBoundaryHit?.();
        callbacksRef.current.onInteraction?.("boundary-hit");

        ripplesRef.current.push(
          { x: wallX, y: wallY, radius: 18, maxRadius: 96, alpha: 0.78, hue: 44 },
          { x: wallX, y: wallY, radius: 10, maxRadius: 72, alpha: 0.72, hue: 355 }
        );
        for (let i = 0; i < 22; i++) {
          const isGold = i % 2 === 0;
          const angle = (Math.PI * 2 * i) / 22 + Math.random() * 0.25;
          const spd = 75 + Math.random() * 115;
          particlesRef.current.push({
            x: wallX,
            y: wallY,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd,
            size: 2.8 + Math.random() * 3.4,
            age: 0,
            maxAge: 0.65 + Math.random() * 0.35,
            hue: isGold ? 44 : 354,
            sat: 94,
            light: isGold ? 66 : 56,
            alpha: 0.92,
            kind: "trail",
            swirlPhase: 0,
            swirlAmp: 0,
          });
        }
      };

      const triggerHardBoundaryHit = (impactX: number, impactY: number) => {
        if (now - p.lastBoundaryHitAt < 700) return;
        p.lastBoundaryHitAt = now;
        p.sadWobble = 1;
        soundEffects.playDoodleSad();
        callbacksRef.current.onBoundaryHit?.();
        callbacksRef.current.onInteraction?.("boundary-hit");
        ripplesRef.current.push({
          x: impactX,
          y: impactY,
          radius: 16,
          maxRadius: 76,
          alpha: 0.65,
          hue: 214,
        });
      };

      if (isADMode && split.phase !== "unified") {
        split.age += dt;
        const cx = vw * 0.5;
        const cy = vh * 0.5;
        const orbitRadius = Math.min(96, Math.max(60, Math.min(vw, vh) * 0.17));
        const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
        const easeInOutCubic = (t: number) =>
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

        if (split.phase === "separating") {
          const t = Math.min(1, split.age / 0.55);
          const e = easeOutCubic(t);
          split.angelX = split.wallX + (split.sepAngelX - split.wallX) * e;
          split.angelY = split.wallY + (split.sepAngelY - split.wallY) * e;
          split.demonX = split.wallX + (split.sepDemonX - split.wallX) * e;
          split.demonY = split.wallY + (split.sepDemonY - split.wallY) * e;
          if (t >= 1) {
            split.phase = "traveling";
          }
        } else if (split.phase === "traveling") {
          const t = Math.min(1, (split.age - 0.55) / 0.95);
          const e = easeInOutCubic(t);
          const targetAngelX = cx - orbitRadius;
          const targetAngelY = cy;
          const targetDemonX = cx + orbitRadius;
          const targetDemonY = cy;
          const arcLift = Math.sin(t * Math.PI) * 34;
          split.angelX = split.sepAngelX + (targetAngelX - split.sepAngelX) * e;
          split.angelY = split.sepAngelY + (targetAngelY - split.sepAngelY) * e - arcLift;
          split.demonX = split.sepDemonX + (targetDemonX - split.sepDemonX) * e;
          split.demonY = split.sepDemonY + (targetDemonY - split.sepDemonY) * e + arcLift;
          if (t >= 1) {
            split.phase = "circling";
            soundEffects.playAngelDemonCirclingWau();
          }
        } else if (split.phase === "circling") {
          const t = Math.min(1, (split.age - 1.5) / 2.6);
          const angleAngel = Math.PI + t * Math.PI * 4.4;
          const angleDemon = angleAngel + Math.PI;
          const r =
            t < 0.68
              ? orbitRadius
              : orbitRadius * (1 - easeInOutCubic((t - 0.68) / 0.32));

          split.angelX = cx + Math.cos(angleAngel) * r;
          split.angelY = cy + Math.sin(angleAngel) * r;
          split.demonX = cx + Math.cos(angleDemon) * r;
          split.demonY = cy + Math.sin(angleDemon) * r;

          if (t >= 1) {
            split.phase = "unified";
            p.x = cx;
            p.y = cy;
            p.vx = 0;
            p.vy = -10;
            p.tilt = 0;
            p.targetTilt = 0;
            p.scaleX = 1.28;
            p.scaleY = 0.76;
            soundEffects.playAngelDemonRejoin();
            ripplesRef.current.push(
              { x: cx, y: cy, radius: 14, maxRadius: 118, alpha: 0.85, hue: 44 },
              { x: cx, y: cy, radius: 8, maxRadius: 88, alpha: 0.75, hue: 354 }
            );
            for (let i = 0; i < 28; i++) {
              const isGold = i % 2 === 0;
              const angle = (Math.PI * 2 * i) / 28;
              const spd = 65 + Math.random() * 125;
              particlesRef.current.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * spd,
                vy: Math.sin(angle) * spd,
                size: 2.8 + Math.random() * 3.6,
                age: 0,
                maxAge: 0.75 + Math.random() * 0.35,
                hue: isGold ? 45 : 352,
                sat: 95,
                light: isGold ? 68 : 58,
                alpha: 0.94,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              });
            }
          }
        }

        if (split.phase !== "unified") {
          split.angelTrail.push({ x: split.angelX, y: split.angelY, age: 0 });
          split.demonTrail.push({ x: split.demonX, y: split.demonY, age: 0 });
          if (split.angelTrail.length > 48) split.angelTrail.shift();
          if (split.demonTrail.length > 48) split.demonTrail.shift();

          split.particleAccum += dt * 34;
          while (split.particleAccum >= 1) {
            split.particleAccum -= 1;
            particlesRef.current.push(
              {
                x: split.angelX + (Math.random() - 0.5) * 14,
                y: split.angelY + (Math.random() - 0.5) * 14,
                vx: (Math.random() - 0.5) * 24,
                vy: -14 - Math.random() * 20,
                size: 2.2 + Math.random() * 2.2,
                age: 0,
                maxAge: 0.55,
                hue: 45,
                sat: 96,
                light: 70,
                alpha: 0.85,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              },
              {
                x: split.demonX + (Math.random() - 0.5) * 14,
                y: split.demonY + (Math.random() - 0.5) * 14,
                vx: (Math.random() - 0.5) * 24,
                vy: -14 - Math.random() * 20,
                size: 2.2 + Math.random() * 2.2,
                age: 0,
                maxAge: 0.55,
                hue: 354,
                sat: 92,
                light: 58,
                alpha: 0.85,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              }
            );
          }

          if (doodleWrapperRef.current) {
            doodleWrapperRef.current.style.opacity = "0";
            doodleWrapperRef.current.style.pointerEvents = "none";
          }
          if (angelWrapperRef.current) {
            angelWrapperRef.current.style.display = "block";
            const aBob = Math.sin(timeSec * 6.5) * 3;
            const aTilt = Math.sin(timeSec * 4.2) * 8;
            angelWrapperRef.current.style.transform = `translate3d(${split.angelX.toFixed(2)}px, ${(split.angelY + aBob).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${aTilt.toFixed(2)}deg)`;
          }
          if (demonWrapperRef.current) {
            demonWrapperRef.current.style.display = "block";
            const dBob = Math.cos(timeSec * 6.5) * 3;
            const dTilt = -Math.sin(timeSec * 4.2) * 8;
            demonWrapperRef.current.style.transform = `translate3d(${split.demonX.toFixed(2)}px, ${(split.demonY + dBob).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${dTilt.toFixed(2)}deg)`;
          }
        } else {
          if (doodleWrapperRef.current) {
            doodleWrapperRef.current.style.opacity = "1";
            doodleWrapperRef.current.style.pointerEvents = "auto";
          }
          if (angelWrapperRef.current) angelWrapperRef.current.style.display = "none";
          if (demonWrapperRef.current) demonWrapperRef.current.style.display = "none";
        }
      } else {
        if (doodleWrapperRef.current) {
          doodleWrapperRef.current.style.opacity = "1";
          doodleWrapperRef.current.style.pointerEvents = "auto";
        }
        if (angelWrapperRef.current) angelWrapperRef.current.style.display = "none";
        if (demonWrapperRef.current) demonWrapperRef.current.style.display = "none";
      }

      if (split.phase === "unified") {
        if (p.isDragging) {
          const dx = p.dragTargetX - p.x;
          const dy = p.dragTargetY - p.y;
          p.vx = dx * 16;
          p.vy = dy * 16;
          p.x += dx * Math.min(1, dt * 20);
          p.y += dy * Math.min(1, dt * 20);

          const dragMinX = isADMode ? 62 : 36;
          const dragMaxX = Math.max(dragMinX + 40, vw - dragMinX);
          const dragMinY = isADMode ? 66 : 48;
          const dragMaxY = Math.max(dragMinY + 40, vh - 58);
          const dragSpeed = Math.hypot(p.pointerVx, p.pointerVy);

          const hitDragX = p.x <= dragMinX || p.x >= dragMaxX;
          const hitDragY = p.y <= dragMinY || p.y >= dragMaxY;

          p.x = Math.min(Math.max(dragMinX, p.x), dragMaxX);
          p.y = Math.min(Math.max(dragMinY, p.y), dragMaxY);

          if ((hitDragX || hitDragY) && dragSpeed > 220) {
            if (isADMode) {
              triggerBoundarySplit(p.x, p.y);
            } else {
              if (hitDragX) {
                p.scaleX = 0.78;
                p.scaleY = 1.22;
              } else {
                p.scaleX = 1.22;
                p.scaleY = 0.78;
              }
              triggerHardBoundaryHit(p.x, p.y);
            }
          } else if (
            (hitDragX || hitDragY) &&
            isADMode &&
            now - p.lastBoundaryHitAt >= 550
          ) {
            p.lastBoundaryHitAt = now;
            soundEffects.playAngelDemonBoundaryHit();
            ripplesRef.current.push({
              x: p.x,
              y: p.y,
              radius: 12,
              maxRadius: 64,
              alpha: 0.7,
              hue: 44,
            });
          }

          p.targetTilt = Math.max(-22, Math.min(22, p.vx * 0.038));
        } else if (entranceRef.current.active) {
          const ent = entranceRef.current;
          ent.age += dt;
          if (ent.age >= 0.35) {
            hasPlayedInitialEntrance = true;
          }
          const u = Math.min(1, ent.age / ent.duration);
          const easeOut = 1 - Math.pow(1 - u, 3.4);
          const swayX = Math.sin(u * Math.PI * 2.2) * 32 * (1 - u);
          const cushionY =
            u > 0.72 ? Math.sin(((u - 0.72) / 0.28) * Math.PI) * 7 : 0;

          p.x = ent.startX + (ent.targetX - ent.startX) * easeOut + swayX;
          p.y = ent.startY + (ent.targetY - ent.startY) * easeOut + cushionY;
          p.vx = (p.x - prevX) / Math.max(dt, 0.001);
          p.vy = (p.y - prevY) / Math.max(dt, 0.001);
          p.targetTilt = Math.max(
            -16,
            Math.min(16, Math.cos(u * Math.PI * 2.2) * 11 * (1 - u))
          );

          if (u >= 1) {
            ent.active = false;
            hasPlayedInitialEntrance = true;
            p.vx = -22;
            p.vy = 10;
            p.scaleX = 1.09;
            p.scaleY = 0.92;
            ripplesRef.current.push({
              x: p.x,
              y: p.y - 12,
              radius: 18,
              maxRadius: 96,
              alpha: 0.65,
              hue: 196,
            });
          }
        } else if (zenActive) {
          // Tranquil centered float inside Zen Sanctuary aura rings
          const targetZenX = vw * 0.5;
          const targetZenY = vh * 0.44;
          p.x += (targetZenX - p.x) * Math.min(1, dt * 3.8);
          p.y += (targetZenY - p.y) * Math.min(1, dt * 3.8);
          p.vx *= 0.88;
          p.vy *= 0.88;
          p.targetTilt = Math.sin(timeSec * 0.65) * 2.2;
        } else {
          const speedMultiplier =
            expr === "excited" || expr === "playful"
              ? 1.35
              : expr === "calm" || expr === "sad" || expr === "sleepy"
                ? 0.5
                : listening
                  ? 0.72
                  : 1;

          p.wanderAngle +=
            (Math.sin(timeSec * 0.85) * 0.9 + Math.cos(timeSec * 0.43) * 0.55) * dt;
          const desiredSpeed = 46 * speedMultiplier;
          const wanderVx = Math.cos(p.wanderAngle) * desiredSpeed;
          const wanderVy =
            Math.sin(p.wanderAngle) * desiredSpeed * 0.75 +
            Math.sin(timeSec * 2.1) * 10;

          p.vx += (wanderVx - p.vx) * dt * 1.45;
          p.vy += (wanderVy - p.vy) * dt * 1.45;

          const edgeZone = now < p.thrownUntil ? 36 : 115;
          let steerX = 0;
          let steerY = 0;

          if (p.x < minX + edgeZone) {
            const factor = 1 - Math.max(0, p.x - minX) / edgeZone;
            steerX += factor * 240;
            p.wanderAngle +=
              Math.sin(p.wanderAngle) >= 0 ? -factor * dt * 2.4 : factor * dt * 2.4;
          } else if (p.x > maxX - edgeZone) {
            const factor = 1 - Math.max(0, maxX - p.x) / edgeZone;
            steerX -= factor * 240;
            p.wanderAngle +=
              Math.sin(p.wanderAngle) >= 0 ? factor * dt * 2.4 : -factor * dt * 2.4;
          }

          if (p.y < minY + edgeZone) {
            const factor = 1 - Math.max(0, p.y - minY) / edgeZone;
            steerY += factor * 220;
          } else if (p.y > maxY - edgeZone) {
            const factor = 1 - Math.max(0, maxY - p.y) / edgeZone;
            steerY -= factor * 220;
          }

          p.vx += steerX * dt;
          p.vy += steerY * dt;

          p.x += p.vx * dt;
          p.y += p.vy * dt;

          const wasThrown = now < p.thrownUntil;
          if (p.x < minX) {
            const impactSpeed = Math.abs(p.vx);
            p.x = minX;
            p.vx = impactSpeed * 0.65;
            p.scaleX = impactSpeed > 155 ? 0.76 : 0.86;
            p.scaleY = impactSpeed > 155 ? 1.24 : 1.14;
            if (isADMode && (wasThrown || impactSpeed > 110)) {
              triggerBoundarySplit(minX, p.y);
            } else if (isADMode && impactSpeed > 24 && now - p.lastBoundaryHitAt >= 550) {
              p.lastBoundaryHitAt = now;
              soundEffects.playAngelDemonBoundaryHit();
            } else if (impactSpeed > 155) {
              triggerHardBoundaryHit(minX - 24, p.y);
            }
          } else if (p.x > maxX) {
            const impactSpeed = Math.abs(p.vx);
            p.x = maxX;
            p.vx = -impactSpeed * 0.65;
            p.scaleX = impactSpeed > 155 ? 0.76 : 0.86;
            p.scaleY = impactSpeed > 155 ? 1.24 : 1.14;
            if (isADMode && (wasThrown || impactSpeed > 110)) {
              triggerBoundarySplit(maxX, p.y);
            } else if (isADMode && impactSpeed > 24 && now - p.lastBoundaryHitAt >= 550) {
              p.lastBoundaryHitAt = now;
              soundEffects.playAngelDemonBoundaryHit();
            } else if (impactSpeed > 155) {
              triggerHardBoundaryHit(maxX + 24, p.y);
            }
          }

          if (split.phase === "unified") {
            if (p.y < minY) {
              const impactSpeed = Math.abs(p.vy);
              p.y = minY;
              p.vy = impactSpeed * 0.65;
              p.scaleX = impactSpeed > 145 ? 1.24 : 1.14;
              p.scaleY = impactSpeed > 145 ? 0.76 : 0.86;
              if (isADMode && (wasThrown || impactSpeed > 110)) {
                triggerBoundarySplit(p.x, minY);
              } else if (isADMode && impactSpeed > 24 && now - p.lastBoundaryHitAt >= 550) {
                p.lastBoundaryHitAt = now;
                soundEffects.playAngelDemonBoundaryHit();
              } else if (impactSpeed > 145) {
                triggerHardBoundaryHit(p.x, minY - 24);
              }
            } else if (p.y > maxY) {
              const impactSpeed = Math.abs(p.vy);
              p.y = maxY;
              p.vy = -impactSpeed * 0.65;
              p.scaleX = impactSpeed > 145 ? 1.24 : 1.14;
              p.scaleY = impactSpeed > 145 ? 0.76 : 0.86;
              if (isADMode && (wasThrown || impactSpeed > 110)) {
                triggerBoundarySplit(p.x, maxY);
              } else if (isADMode && impactSpeed > 24 && now - p.lastBoundaryHitAt >= 550) {
                p.lastBoundaryHitAt = now;
                soundEffects.playAngelDemonBoundaryHit();
              } else if (impactSpeed > 145) {
                triggerHardBoundaryHit(p.x, maxY + 24);
              }
            }
          }

          const turnTorque = steerX * 0.085 + p.vx * 0.14;
          p.targetTilt = Math.max(-18, Math.min(18, turnTorque));
        }
      }

      p.tilt += (p.targetTilt - p.tilt) * Math.min(1, dt * 8);

      let pulseScale = 1;
      if (zenActive) {
        const breath = evaluateBreathCycle(
          Math.max(0, (now - zenStartMs) / 1000),
          ZEN_CADENCES[zenCadenceId]
        );
        const minZenScale = 0.86;
        const zenSpan = 0.6;
        pulseScale = minZenScale + breath.expansion * zenSpan;
        if (now - p.lastRippleAt > 2400) {
          p.lastRippleAt = now;
          ripplesRef.current.push({
            x: p.x,
            y: p.y,
            radius: 36 * pulseScale,
            maxRadius: 118 + breath.expansion * 36,
            alpha: 0.24 + breath.expansion * 0.16,
            hue: isADMode ? 42 : 196,
          });
        }
      } else if (listening || speaking) {
        const wave = Math.sin(timeSec * (speaking ? 8.5 : 4.2)) * 0.032;
        const audioBoost = level * 0.095;
        pulseScale = 1 + wave + audioBoost;
      } else if (expr === "calm" || expr === "sad" || expr === "sleepy") {
        pulseScale = 1 + Math.sin(timeSec * 2.0) * 0.025;
      } else {
        pulseScale = 1 + Math.sin(timeSec * 2.8) * 0.014;
      }

      const speed = Math.hypot(p.vx, p.vy);
      const speedStretch = zenActive ? 0 : Math.min(0.11, speed / 2600);
      const targetScaleX = (1 - speedStretch * 0.5) * pulseScale;
      const targetScaleY = (1 + speedStretch) * pulseScale;

      const scaleDamp = zenActive ? 6 : 10;
      p.scaleX += (targetScaleX - p.scaleX) * Math.min(1, dt * scaleDamp);
      p.scaleY += (targetScaleY - p.scaleY) * Math.min(1, dt * scaleDamp);

      p.rubPulse = Math.max(0, p.rubPulse - dt * 1.6);
      p.angryShake = Math.max(0, p.angryShake - dt * 2.2);
      p.sadWobble = Math.max(0, p.sadWobble - dt * 1.5);
      p.dizzySwirl =
        expr === "dizzy"
          ? Math.min(1, p.dizzySwirl + dt * 3)
          : Math.max(0, p.dizzySwirl - dt * 1.8);

      // Staff slam animation when double-clicked in Angels & Demons mode
      let slamBodyOffsetY = 0;
      let staffAngle = -12 + Math.sin(timeSec * 2.2) * 3;
      let staffShiftY = Math.sin(timeSec * 2.2) * 1.5;
      let staffShiftX = 0;
      if (isADMode && slam.active) {
        const sElapsed = (now - slam.startTime) / 1000;
        if (sElapsed < 0.18) {
          const u = sElapsed / 0.18;
          slamBodyOffsetY = -12 * u;
          staffAngle = -12 - 36 * u;
          staffShiftY = -16 * u;
          staffShiftX = -4 * u;
        } else if (sElapsed < 0.3) {
          const u = (sElapsed - 0.18) / 0.12;
          slamBodyOffsetY = -12 + 22 * u;
          staffAngle = -48 + 70 * u;
          staffShiftY = -16 + 44 * u;
          staffShiftX = -4 + 10 * u;
        } else {
          if (!slam.impactFired) {
            slam.impactFired = true;
            p.scaleX = 1.24;
            p.scaleY = 0.78;
            soundEffects.playGroundBreak();
            const impactX = p.x - 8;
            const impactY = Math.min(vh - 24, p.y + 44);
            groundCirclesRef.current.push(
              { x: impactX, y: impactY, age: 0, maxAge: 1.0, maxRadius: 72, ringIndex: 0 },
              { x: impactX, y: impactY, age: 0, maxAge: 1.0, maxRadius: 48, ringIndex: 1 },
              { x: impactX, y: impactY, age: 0, maxAge: 1.0, maxRadius: 26, ringIndex: 2 }
            );
            for (let i = 0; i < 20; i++) {
              const ang = -Math.PI * Math.random();
              const spd = 60 + Math.random() * 120;
              particlesRef.current.push({
                x: impactX + (Math.random() - 0.5) * 24,
                y: impactY,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 30,
                size: 2.6 + Math.random() * 3,
                age: 0,
                maxAge: 0.65 + Math.random() * 0.25,
                hue: 43 + Math.random() * 10,
                sat: 98,
                light: 66,
                alpha: 0.95,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              });
            }
          }
          if (sElapsed < 0.58) {
            slamBodyOffsetY = 10;
            staffAngle = 22;
            staffShiftY = 28;
            staffShiftX = 6;
          } else if (sElapsed < 0.92) {
            const u = (sElapsed - 0.58) / 0.34;
            slamBodyOffsetY = 10 * (1 - u);
            staffAngle = 22 * (1 - u) + -12 * u;
            staffShiftY = 28 * (1 - u);
            staffShiftX = 6 * (1 - u);
          } else {
            slam.active = false;
          }
        }
      }
      if (staffGroupRef.current) {
        staffGroupRef.current.setAttribute(
          "transform",
          `translate(${staffShiftX.toFixed(2)} ${staffShiftY.toFixed(2)}) rotate(${staffAngle.toFixed(2)} -24 6)`
        );
      }

      const shakeX =
        p.angryShake > 0
          ? Math.sin(timeSec * 55) * 4.5 * p.angryShake
          : p.sadWobble > 0
            ? Math.sin(timeSec * 26) * 2.6 * p.sadWobble
            : p.dizzySwirl > 0 && !p.isDragging
              ? Math.cos(timeSec * 7.5) * 7 * p.dizzySwirl
              : 0;
      const bobY =
        (p.isDragging ? 0 : Math.sin(timeSec * 2.6) * 4.5) +
        slamBodyOffsetY +
        (expr === "sad" || expr === "sleepy" ? 4 : 0) +
        (p.dizzySwirl > 0 && !p.isDragging
          ? Math.sin(timeSec * 7.5) * 4 * p.dizzySwirl
          : 0);
      const dizzyTilt =
        expr === "dizzy" && !p.isDragging ? Math.sin(timeSec * 6.4) * 14 : 0;

      // Alien Ship arrival + tractor beam strike transformation sequence
      const ufoSeq = ufoSeqRef.current;
      if (ufoSeq.active) {
        ufoSeq.age += dt;
        // Keep enough headroom above the doodle for the hovering alien saucer & vertical beam
        if (p.y < 164) {
          p.y += (164 - p.y) * Math.min(1, dt * 7);
          p.vy *= 0.78;
        }
        p.vx *= 0.92;

        const hoverX = p.x;
        const hoverY = Math.max(52, p.y - 112);

        if (ufoSeq.age < 0.72) {
          const u = ufoSeq.age / 0.72;
          const e = 1 - Math.pow(1 - u, 3);
          const arcY = Math.sin(u * Math.PI) * 26;
          ufoSeq.ufoX = ufoSeq.startX + (hoverX - ufoSeq.startX) * e;
          ufoSeq.ufoY = ufoSeq.startY + (hoverY - ufoSeq.startY) * e + arcY;
          const dirSign = hoverX >= ufoSeq.startX ? 1 : -1;
          ufoSeq.ufoTilt = dirSign * 18 * (1 - u);
          ufoSeq.ufoScale = 0.72 + 0.28 * e;
        } else if (ufoSeq.age < 1.48) {
          if (!ufoSeq.beamSoundFired) {
            ufoSeq.beamSoundFired = true;
            soundEffects.playAlienBeamStrike();
          }
          ufoSeq.ufoX = hoverX + Math.sin(timeSec * 8) * 1.8;
          ufoSeq.ufoY = hoverY + Math.sin(timeSec * 5.5) * 3.2;
          ufoSeq.ufoTilt = Math.sin(timeSec * 6) * 4;
          ufoSeq.ufoScale = 1 + Math.sin((ufoSeq.age - 0.72) * 16) * 0.03;

          // Peak of the alien beam strike triggers the actual transformation!
          if (ufoSeq.age >= 1.02 && !ufoSeq.transformedFired) {
            ufoSeq.transformedFired = true;
            p.scaleX = 1.34;
            p.scaleY = 0.7;
            callbacksRef.current.onCompleteModeTransform?.(ufoSeq.targetMode);

            const isToAD = ufoSeq.targetMode === "angels-demons";
            ripplesRef.current.push(
              { x: p.x, y: p.y, radius: 14, maxRadius: 126, alpha: 0.9, hue: 175 },
              { x: p.x, y: p.y, radius: 10, maxRadius: 94, alpha: 0.85, hue: isToAD ? 44 : 198 }
            );
            for (let i = 0; i < 30; i++) {
              const ang = (Math.PI * 2 * i) / 30 + Math.random() * 0.2;
              const spd = 75 + Math.random() * 145;
              const huePick = isToAD
                ? i % 3 === 0
                  ? 168
                  : i % 2 === 0
                    ? 45
                    : 354
                : i % 2 === 0
                  ? 172
                  : 198;
              particlesRef.current.push({
                x: p.x,
                y: p.y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                size: 2.8 + Math.random() * 3.6,
                age: 0,
                maxAge: 0.75 + Math.random() * 0.35,
                hue: huePick,
                sat: 96,
                light: 66,
                alpha: 0.95,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              });
            }
          }
        } else if (ufoSeq.age < 2.15) {
          const u = (ufoSeq.age - 1.48) / 0.67;
          const e = u * u * u;
          ufoSeq.ufoX = hoverX + (ufoSeq.exitX - hoverX) * e;
          ufoSeq.ufoY = hoverY + (-96 - hoverY) * e;
          const dirSign = ufoSeq.exitX >= hoverX ? 1 : -1;
          ufoSeq.ufoTilt = dirSign * 22 * u;
          ufoSeq.ufoScale = 1 - 0.35 * e;
        } else {
          ufoSeq.active = false;
        }

        if (ufoWrapperRef.current) {
          if (ufoSeq.active) {
            ufoWrapperRef.current.style.display = "block";
            ufoWrapperRef.current.style.transform = `translate3d(${ufoSeq.ufoX.toFixed(2)}px, ${ufoSeq.ufoY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${ufoSeq.ufoTilt.toFixed(2)}deg) scale(${ufoSeq.ufoScale.toFixed(3)})`;
          } else {
            ufoWrapperRef.current.style.display = "none";
          }
        }
      } else if (ufoWrapperRef.current && ufoWrapperRef.current.style.display !== "none") {
        ufoWrapperRef.current.style.display = "none";
      }

      // Heaven & Hell God-and-Demon Clash + Lightning Strike + Super-Bright Screen Flash
      const clashSeq = clashSeqRef.current;
      if (clashSeq.active) {
        clashSeq.age += dt;
        const cAge = clashSeq.age;
        const heavenX = Math.max(84, vw * 0.24);
        const heavenY = 56;
        const hellX = Math.min(vw - 84, vw * 0.76);
        const hellY = 56;
        const clashX = vw * 0.5;
        const clashY = Math.max(150, Math.min(vh * 0.43, p.y - 24));
        const wingSpan = Math.min(118, vw * 0.18);

        clashSeq.clashX = clashX;
        clashSeq.clashY = clashY;

        let godX = heavenX;
        let godY = -90;
        let godTilt = 8;
        let godScale = 0.9;
        let godAlpha = 1;

        let demonX = hellX;
        let demonY = -90;
        let demonTilt = -8;
        let demonScale = 0.9;
        let demonAlpha = 1;

        let portalOpen = 1;

        if (cAge < 0.85) {
          // Phase 1: Heaven & Hell open and God + Demon swoop down toward center clash
          const u = cAge / 0.85;
          const e = 1 - Math.pow(1 - u, 3);
          portalOpen = Math.min(1, u * 2.1);
          godX = heavenX + (clashX - wingSpan - heavenX) * e;
          godY = -80 + (clashY - -80) * e + Math.sin(u * Math.PI) * 24;
          godTilt = 16 * (1 - u * 0.4);
          godScale = 0.55 + 0.52 * e;

          demonX = hellX + (clashX + wingSpan - hellX) * e;
          demonY = -80 + (clashY - -80) * e + Math.sin(u * Math.PI) * 24;
          demonTilt = -16 * (1 - u * 0.4);
          demonScale = 0.55 + 0.52 * e;
        } else if (cAge < 1.75) {
          // Phase 2: God & Demon lunge and clash in fierce attack, then raise weapons to charge lightning
          const local = cAge - 0.85;
          if (local < 0.3) {
            const u = local / 0.3;
            const lunge = Math.sin(u * Math.PI);
            godX = clashX - wingSpan + lunge * (wingSpan - 32);
            godY = clashY - lunge * 8;
            godTilt = 12 + lunge * 16;
            godScale = 1.07 + lunge * 0.1;

            demonX = clashX + wingSpan - lunge * (wingSpan - 32);
            demonY = clashY - lunge * 8;
            demonTilt = -12 - lunge * 16;
            demonScale = 1.07 + lunge * 0.1;

            if (local >= 0.14 && !clashSeq.clashSoundFired) {
              clashSeq.clashSoundFired = true;
              soundEffects.playHeavenHellClash();
              ripplesRef.current.push(
                { x: clashX, y: clashY, radius: 14, maxRadius: 150, alpha: 0.92, hue: 46 },
                { x: clashX, y: clashY, radius: 10, maxRadius: 120, alpha: 0.88, hue: 354 }
              );
              for (let i = 0; i < 36; i++) {
                const isGold = i % 2 === 0;
                const ang = (Math.PI * 2 * i) / 36 + Math.random() * 0.2;
                const spd = 95 + Math.random() * 195;
                particlesRef.current.push({
                  x: clashX,
                  y: clashY,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  size: 2.8 + Math.random() * 4,
                  age: 0,
                  maxAge: 0.65 + Math.random() * 0.35,
                  hue: isGold ? 45 : 354,
                  sat: 96,
                  light: isGold ? 70 : 58,
                  alpha: 0.96,
                  kind: "trail",
                  swirlPhase: 0,
                  swirlAmp: 0,
                });
              }
            }
          } else {
            const chargeU = (local - 0.3) / 0.6;
            const recoilDist = Math.min(82, wingSpan * 0.72);
            const jitter = Math.sin(timeSec * 42) * 3.5 * chargeU;
            godX = clashX - recoilDist + jitter;
            godY = clashY - 12 * chargeU;
            godTilt = 14 - 8 * chargeU;
            godScale = 1.08 + 0.08 * chargeU;

            demonX = clashX + recoilDist - jitter;
            demonY = clashY - 12 * chargeU;
            demonTilt = -14 + 8 * chargeU;
            demonScale = 1.08 + 0.08 * chargeU;
          }
        } else if (cAge < 2.55) {
          // Phase 3: Lightning bolt strikes the screen + Super-bright flash + Glass crack & ear buzz!
          if (!clashSeq.lightningSoundFired) {
            clashSeq.lightningSoundFired = true;
            soundEffects.playHeavenHellLightning();
            soundEffects.playGlassCrackAndEarBuzz();
            p.scaleX = 1.28;
            p.scaleY = 0.74;
            ripplesRef.current.push(
              { x: vw * 0.5, y: vh * 0.54, radius: 18, maxRadius: 240, alpha: 0.96, hue: 50 },
              { x: vw * 0.5, y: vh * 0.54, radius: 12, maxRadius: 190, alpha: 0.9, hue: 196 }
            );
          }
          const recoilDist = Math.min(90, wingSpan * 0.8);
          const shake = Math.sin(timeSec * 60) * 4;
          godX = clashX - recoilDist + shake;
          godY = clashY - 14;
          godTilt = 6;
          godScale = 1.15;

          demonX = clashX + recoilDist - shake;
          demonY = clashY - 14;
          demonTilt = -6;
          demonScale = 1.15;
        } else if (cAge < 3.65) {
          // Phase 4: Ascend back into Heaven & Hell and fade out
          const u = (cAge - 2.55) / 1.1;
          const e = u * u;
          portalOpen = Math.max(0, 1 - u * 1.15);
          const recoilDist = Math.min(90, wingSpan * 0.8);
          godX = clashX - recoilDist + (heavenX - (clashX - recoilDist)) * e;
          godY = clashY - 14 + (-110 - (clashY - 14)) * e;
          godTilt = -12 * u;
          godScale = 1.15 - 0.5 * e;
          godAlpha = Math.max(0, 1 - u * 1.2);

          demonX = clashX + recoilDist + (hellX - (clashX + recoilDist)) * e;
          demonY = clashY - 14 + (-110 - (clashY - 14)) * e;
          demonTilt = 12 * u;
          demonScale = 1.15 - 0.5 * e;
          demonAlpha = Math.max(0, 1 - u * 1.2);
        } else if (cAge < 5.82) {
          // Hold active so the 4-second super-bright flash & 4-second screen crack finish cleanly
          portalOpen = 0;
          godAlpha = 0;
          demonAlpha = 0;
        } else {
          clashSeq.active = false;
        }

        clashSeq.godX = godX;
        clashSeq.godY = godY;
        clashSeq.demonX = demonX;
        clashSeq.demonY = demonY;

        // Trail particles from descending/fighting God & Demon
        if (clashSeq.active && cAge < 2.65) {
          clashSeq.particleAccum += dt * 38;
          while (clashSeq.particleAccum >= 1) {
            clashSeq.particleAccum -= 1;
            particlesRef.current.push(
              {
                x: godX + (Math.random() - 0.5) * 26,
                y: godY + (Math.random() - 0.5) * 26,
                vx: (Math.random() - 0.5) * 32,
                vy: -24 - Math.random() * 28,
                size: 2.2 + Math.random() * 2.8,
                age: 0,
                maxAge: 0.55,
                hue: 45,
                sat: 98,
                light: 74,
                alpha: 0.88,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              },
              {
                x: demonX + (Math.random() - 0.5) * 26,
                y: demonY + (Math.random() - 0.5) * 26,
                vx: (Math.random() - 0.5) * 32,
                vy: -24 - Math.random() * 28,
                size: 2.2 + Math.random() * 2.8,
                age: 0,
                maxAge: 0.55,
                hue: 355,
                sat: 94,
                light: 58,
                alpha: 0.88,
                kind: "trail",
                swirlPhase: 0,
                swirlAmp: 0,
              }
            );
          }
        }

        // Update Heaven & Hell Portals + God & Demon DOM wrappers
        if (heavenRiftRef.current) {
          if (clashSeq.active && portalOpen > 0.01) {
            heavenRiftRef.current.style.display = "block";
            heavenRiftRef.current.style.opacity = portalOpen.toFixed(3);
            heavenRiftRef.current.style.transform = `translate3d(${heavenX.toFixed(1)}px, ${heavenY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.55 + 0.45 * portalOpen).toFixed(3)})`;
          } else {
            heavenRiftRef.current.style.display = "none";
          }
        }
        if (hellRiftRef.current) {
          if (clashSeq.active && portalOpen > 0.01) {
            hellRiftRef.current.style.display = "block";
            hellRiftRef.current.style.opacity = portalOpen.toFixed(3);
            hellRiftRef.current.style.transform = `translate3d(${hellX.toFixed(1)}px, ${hellY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.55 + 0.45 * portalOpen).toFixed(3)})`;
          } else {
            hellRiftRef.current.style.display = "none";
          }
        }
        if (clashGodRef.current) {
          if (clashSeq.active && godAlpha > 0.01) {
            clashGodRef.current.style.display = "block";
            clashGodRef.current.style.opacity = godAlpha.toFixed(3);
            clashGodRef.current.style.transform = `translate3d(${godX.toFixed(2)}px, ${godY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${godTilt.toFixed(2)}deg) scale(${godScale.toFixed(3)})`;
          } else {
            clashGodRef.current.style.display = "none";
          }
        }
        if (clashDemonRef.current) {
          if (clashSeq.active && demonAlpha > 0.01) {
            clashDemonRef.current.style.display = "block";
            clashDemonRef.current.style.opacity = demonAlpha.toFixed(3);
            clashDemonRef.current.style.transform = `translate3d(${demonX.toFixed(2)}px, ${demonY.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${demonTilt.toFixed(2)}deg) scale(${demonScale.toFixed(3)})`;
          } else {
            clashDemonRef.current.style.display = "none";
          }
        }

        // Update Super-Bright Screen Flash overlay (4 seconds: 1.76s -> 5.76s)
        if (screenFlashRef.current) {
          let flashOpacity = 0;
          let brightnessBoost = 1;
          if (clashSeq.active && cAge >= 1.76 && cAge < 5.76) {
            if (cAge < 1.92) {
              // Explosive ramp up to super-bright white/gold
              const u = (cAge - 1.76) / 0.16;
              flashOpacity = 0.96 * (1 - Math.pow(1 - u, 2));
              brightnessBoost = 1 + 1.45 * u;
            } else if (cAge < 5.16) {
              // Sustain super-bright screen across ~3.4s with gentle electric shimmer
              const flicker = Math.sin(cAge * 28) * 0.03;
              flashOpacity = Math.min(0.96, 0.88 + flicker);
              brightnessBoost = 2.25;
            } else {
              // Smooth fade back to normal over final 0.6s (completes at 5.76s = 4.0s total)
              const u = (cAge - 5.16) / 0.6;
              const fade = Math.pow(1 - u, 1.8);
              flashOpacity = 0.88 * fade;
              brightnessBoost = 1 + 1.25 * fade;
            }
          }
          screenFlashRef.current.style.opacity = flashOpacity.toFixed(3);
          screenFlashRef.current.style.backdropFilter =
            brightnessBoost > 1.02
              ? `brightness(${brightnessBoost.toFixed(2)})`
              : "none";
        }

        // Update Screen Crack overlay (4 seconds: 1.75s -> 5.75s)
        if (screenCrackRef.current) {
          if (clashSeq.active && cAge >= 1.75 && cAge < 5.75) {
            screenCrackRef.current.style.display = "block";
            let crackOpacity = 1;
            let crackScale = 1;
            if (cAge < 1.87) {
              const u = (cAge - 1.75) / 0.12;
              crackOpacity = 0.4 + 0.6 * u;
              crackScale = 0.82 + 0.18 * u;
            } else if (cAge >= 5.25) {
              const u = (cAge - 5.25) / 0.5;
              crackOpacity = Math.max(0, 1 - u);
            }
            screenCrackRef.current.style.opacity = crackOpacity.toFixed(3);
            screenCrackRef.current.style.transform = `scale(${crackScale.toFixed(3)})`;
          } else {
            screenCrackRef.current.style.display = "none";
            screenCrackRef.current.style.opacity = "0";
          }
        }
      } else {
        if (heavenRiftRef.current && heavenRiftRef.current.style.display !== "none") {
          heavenRiftRef.current.style.display = "none";
        }
        if (hellRiftRef.current && hellRiftRef.current.style.display !== "none") {
          hellRiftRef.current.style.display = "none";
        }
        if (clashGodRef.current && clashGodRef.current.style.display !== "none") {
          clashGodRef.current.style.display = "none";
        }
        if (clashDemonRef.current && clashDemonRef.current.style.display !== "none") {
          clashDemonRef.current.style.display = "none";
        }
        if (screenFlashRef.current && screenFlashRef.current.style.opacity !== "0") {
          screenFlashRef.current.style.opacity = "0";
          screenFlashRef.current.style.backdropFilter = "none";
        }
        if (screenCrackRef.current && screenCrackRef.current.style.display !== "none") {
          screenCrackRef.current.style.display = "none";
          screenCrackRef.current.style.opacity = "0";
        }
      }

      // Halo-shimmer sparkle particles during initial float-in & settle
      if (entranceRef.current.shimmerActive) {
        const ent = entranceRef.current;
        ent.shimmerAge += dt;
        ent.shimmerSpawnAccum += dt * (ent.active ? 26 : 14);
        while (ent.shimmerSpawnAccum >= 1) {
          ent.shimmerSpawnAccum -= 1;
          particlesRef.current.push({
            x: p.x + (Math.random() - 0.5) * 48,
            y: p.y + bobY - 52 + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 26,
            vy: -10 - Math.random() * 24,
            size: 1.8 + Math.random() * 2.6,
            age: 0,
            maxAge: 0.65 + Math.random() * 0.45,
            hue: Math.random() > 0.25 ? 196 : 45,
            sat: 96,
            light: 82,
            alpha: 0.9,
            kind: "trail",
            swirlPhase: Math.random() * Math.PI * 2,
            swirlAmp: 6,
          });
        }
        if (ent.shimmerAge >= 2.75) {
          ent.shimmerActive = false;
          setIsHaloShimmering(false);
        }
      }

      if (doodleWrapperRef.current) {
        doodleWrapperRef.current.style.transform = `translate3d(${(p.x + shakeX).toFixed(2)}px, ${(p.y + bobY).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${(p.tilt + dizzyTilt).toFixed(2)}deg) scale(${p.scaleX.toFixed(4)}, ${p.scaleY.toFixed(4)})`;
      }

      // Halo Flick / Spin physics + joyous sparkle shedding
      const hSpin = haloSpinRef.current;
      const hGest = haloGestureRef.current;
      if (!hGest.active) {
        hSpin.angle += hSpin.vel * dt;
        hSpin.vel *= Math.exp(-dt * 1.55);
        if (Math.abs(hSpin.vel) < 0.4) {
          hSpin.vel = 0;
          const nearestTurn = Math.round(hSpin.angle / (Math.PI * 2)) * Math.PI * 2;
          hSpin.angle += (nearestTurn - hSpin.angle) * Math.min(1, dt * 8);
        }
      }
      const targetHaloTilt = hGest.active
        ? hSpin.tilt
        : Math.max(-26, Math.min(26, hSpin.vel * 0.65));
      hSpin.tilt += (targetHaloTilt - hSpin.tilt) * Math.min(1, dt * 10);
      hSpin.lift *= Math.exp(-dt * 4.2);

      const spinSpeedAbs = Math.abs(hSpin.vel);
      if (spinSpeedAbs > 2.5) {
        hSpin.sparkAccum += dt * Math.min(46, spinSpeedAbs * 1.9);
        while (hSpin.sparkAccum >= 1) {
          hSpin.sparkAccum -= 1;
          const sAng = hSpin.orbitAngle + Math.random() * Math.PI * 2;
          const haloWorldX = p.x + Math.cos(sAng) * 26 * p.scaleX;
          const haloWorldY = p.y + bobY - (56 + hSpin.lift) * p.scaleY + Math.sin(sAng) * 7;
          particlesRef.current.push({
            x: haloWorldX,
            y: haloWorldY,
            vx: Math.cos(sAng) * 32 + (Math.random() - 0.5) * 24,
            vy: -18 - Math.random() * 34,
            size: 2.0 + Math.random() * 2.4,
            age: 0,
            maxAge: 0.52 + Math.random() * 0.32,
            hue: Math.random() > 0.35 ? 45 + Math.random() * 10 : 194,
            sat: 96,
            light: 76,
            alpha: 0.92,
            kind: "trail",
            swirlPhase: Math.random() * Math.PI * 2,
            swirlAmp: 5,
          });
        }
      }

      if (haloGroupRef.current) {
        const haloBob =
          Math.sin(timeSec * 3.1) * 2.8 - (listening ? 2 : 0) - hSpin.lift;
        haloGroupRef.current.style.transform = `translate3d(0px, ${haloBob.toFixed(2)}px, 0px)`;
      }

      if (haloSpinGroupRef.current) {
        const spinFlipY = Math.cos(hSpin.angle);
        const spinSquashX = 0.94 + 0.06 * Math.cos(hSpin.angle * 2);
        haloSpinGroupRef.current.setAttribute(
          "transform",
          `translate(0 -58) rotate(${hSpin.tilt.toFixed(2)}) scale(${spinSquashX.toFixed(3)} ${spinFlipY.toFixed(3)}) translate(0 58)`
        );
      }

      if (haloSpinArcRef.current) {
        const glintAlpha = Math.min(0.9, spinSpeedAbs / 14);
        haloSpinArcRef.current.style.opacity = glintAlpha.toFixed(3);
        if (glintAlpha > 0.02) {
          haloSpinArcRef.current.setAttribute(
            "stroke-dashoffset",
            (-hSpin.orbitAngle * 24).toFixed(1)
          );
        }
      }

      // 1 orbital ball circling around the top halo ring perimeter
      {
        hSpin.orbitAngle += dt * (2.6 + hSpin.vel * 0.72);
        const haloAngle = hSpin.orbitAngle;
        const haloRx = listening ? 27 : 25;
        const haloRy = 7.2 * Math.cos(hSpin.angle);
        const hx = Math.cos(haloAngle) * haloRx;
        const hy = -58 + Math.sin(haloAngle) * haloRy;
        const depth = Math.sin(haloAngle) * (Math.cos(hSpin.angle) >= 0 ? 1 : -1);
        const hRadius = (3.4 + (depth + 1) * 0.65).toFixed(2);
        const isFront = depth >= 0;

        if (haloBallFrontRef.current && haloBallBackRef.current) {
          haloBallFrontRef.current.style.display = isFront ? "inline" : "none";
          haloBallBackRef.current.style.display = isFront ? "none" : "inline";
          const activeHaloBall = isFront
            ? haloBallFrontRef.current
            : haloBallBackRef.current;
          activeHaloBall.setAttribute("cx", hx.toFixed(2));
          activeHaloBall.setAttribute("cy", hy.toFixed(2));
          activeHaloBall.setAttribute("r", hRadius);
        }
      }

      // 2 orbital balls circling opposite sides around the droplet body
      {
        const orbitSpeed =
          expr === "excited" || expr === "playful" ? 2.55 : 1.75;
        const orbitAngleA = timeSec * orbitSpeed;
        const orbitAngleB = orbitAngleA + Math.PI;
        const orbitRx = 56;
        const orbitRy = 17;
        const tiltRad = (-12 * Math.PI) / 180;
        const cosTilt = Math.cos(tiltRad);
        const sinTilt = Math.sin(tiltRad);

        const updateSideBall = (
          angle: number,
          backEl: SVGGElement | null,
          frontEl: SVGGElement | null
        ) => {
          if (!backEl || !frontEl) return;
          const lx = Math.cos(angle) * orbitRx;
          const ly = Math.sin(angle) * orbitRy;
          const ox = lx * cosTilt - ly * sinTilt;
          const oy = 5 + lx * sinTilt + ly * cosTilt;
          const depth = Math.sin(angle);
          const scale = 0.74 + ((depth + 1) * 0.5) * 0.42;
          const isFront = depth >= 0;

          frontEl.style.display = isFront ? "inline" : "none";
          backEl.style.display = isFront ? "none" : "inline";
          const target = isFront ? frontEl : backEl;
          target.setAttribute(
            "transform",
            `translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale.toFixed(3)})`
          );
        };

        updateSideBall(
          orbitAngleA,
          sideBallABackRef.current,
          sideBallAFrontRef.current
        );
        updateSideBall(
          orbitAngleB,
          sideBallBBackRef.current,
          sideBallBFrontRef.current
        );
      }

      // Smooth cursor-tracking eyes (subtle realistic shift <= 2.8px)
      const ptr = pointerPosRef.current;
      const dxGaze = ptr.x - p.x;
      const dyGaze = ptr.y - p.y;
      const distGaze = Math.max(1, Math.hypot(dxGaze, dyGaze));
      const maxEyeShift = 2.6;
      const targetGazeX =
        expr === "shy"
          ? -1.8
          : (dxGaze / distGaze) * Math.min(maxEyeShift, distGaze / 65);
      const targetGazeY =
        expr === "shy"
          ? 1.3
          : (dyGaze / distGaze) * Math.min(maxEyeShift, distGaze / 65);
      ptr.gazeX += (targetGazeX - ptr.gazeX) * Math.min(1, dt * 8);
      ptr.gazeY += (targetGazeY - ptr.gazeY) * Math.min(1, dt * 8);
      if (eyeGazeGroupRef.current) {
        eyeGazeGroupRef.current.style.transform = `translate3d(${ptr.gazeX.toFixed(2)}px, ${ptr.gazeY.toFixed(2)}px, 0px)`;
      }

      if (expr === "dizzy") {
        const spinDeg = (timeSec * 360) % 360;
        if (leftSpiralRef.current) {
          leftSpiralRef.current.setAttribute(
            "transform",
            `translate(-15 -9) rotate(${spinDeg.toFixed(1)})`
          );
        }
        if (rightSpiralRef.current) {
          rightSpiralRef.current.setAttribute(
            "transform",
            `translate(15 -9) rotate(${(-spinDeg).toFixed(1)})`
          );
        }
        if (dizzyOrbitRef.current) {
          const orbitX = Math.cos(timeSec * 4.8) * 6;
          const orbitY = Math.sin(timeSec * 9.6) * 2.5;
          dizzyOrbitRef.current.style.transform = `translate3d(${orbitX.toFixed(2)}px, ${orbitY.toFixed(2)}px, 0px)`;
        }
      }

      if (mouthSpeakRef.current) {
        const mouthRy = speaking
          ? 2.5 + Math.abs(Math.sin(timeSec * 14)) * (5 + level * 7)
          : 0;
        mouthSpeakRef.current.setAttribute("ry", mouthRy.toFixed(2));
      }

      if (listening && now - p.lastRippleAt > 820) {
        p.lastRippleAt = now;
        ripplesRef.current.push({
          x: p.x,
          y: p.y + bobY,
          radius: 24,
          maxRadius: 72 + level * 26,
          alpha: 0.36 + level * 0.2,
          hue: 199,
        });
      }

      const movedDist = Math.hypot(p.x - prevX, p.y - prevY);
      if (split.phase === "unified" && (movedDist > 0.35 || p.isDragging)) {
        trailRef.current.push({
          x: p.x,
          y: p.y + bobY + 8,
          age: 0,
          maxAge: p.isDragging ? 0.95 : 0.78,
          speed,
        });
      }
      if (trailRef.current.length > 90) {
        trailRef.current.shift();
      }

      if (split.phase === "unified") {
        trailSpawnAccum += dt * (p.isDragging ? 44 : Math.min(24, 7 + speed * 0.18));
        while (trailSpawnAccum >= 1) {
          trailSpawnAccum -= 1;
          const goldOrCrimson = isADMode ? (Math.random() > 0.5 ? 44 : 354) : expr === "love" ? 335 : 196 + Math.random() * 18;
          particlesRef.current.push({
            x: p.x + (Math.random() - 0.5) * 18,
            y: p.y + bobY + 7 + (Math.random() - 0.5) * 15,
            vx: -p.vx * 0.08 + (Math.random() - 0.5) * 16,
            vy: -p.vy * 0.08 + (Math.random() - 0.5) * 16,
            size: (p.isDragging ? 2.4 : 1.7) + Math.random() * 2.5,
            age: 0,
            maxAge: 0.6 + Math.random() * 0.4,
            hue: goldOrCrimson,
            sat: 92,
            light: 62 + Math.random() * 18,
            alpha: p.isDragging ? 0.78 : 0.52,
            kind: "trail",
            swirlPhase: Math.random() * Math.PI * 2,
            swirlAmp: 5,
          });
        }

        const rad = (p.tilt * Math.PI) / 180;
        const tipLocalY = 36 * p.scaleY;
        const tipX = p.x - Math.sin(rad) * tipLocalY;
        const tipY = p.y + bobY + Math.cos(rad) * tipLocalY;

        const genieRate =
          expr === "excited" || expr === "playful" ? 32 : p.isDragging ? 28 : 20;
        genieSpawnAccum += dt * genieRate;
        while (genieSpawnAccum >= 1) {
          genieSpawnAccum -= 1;
          const isAngryExpr = expr === "angry";
          const isCalmExpr = expr === "calm";
          const isLoveExpr = expr === "love";
          const adHue = Math.random() > 0.5 ? 43 + Math.random() * 10 : 352 + Math.random() * 10;
          particlesRef.current.push({
            x: tipX + (Math.random() - 0.5) * 9,
            y: tipY + (Math.random() - 0.5) * 4,
            vx: (Math.random() - 0.5) * 16 - p.vx * 0.12,
            vy: 14 + Math.random() * 22,
            size: 1.8 + Math.random() * 2.6,
            age: 0,
            maxAge: 0.7 + Math.random() * 0.5,
            hue: isADMode
              ? adHue
              : isAngryExpr
                ? 355
                : isLoveExpr
                  ? 332
                  : isCalmExpr
                    ? 185 + Math.random() * 30
                    : 198 + Math.random() * 22,
            sat: isAngryExpr || isADMode ? 90 : 94,
            light: isCalmExpr ? 76 : 64 + Math.random() * 18,
            alpha: 0.85,
            kind: "genie",
            swirlPhase: Math.random() * Math.PI * 2,
            swirlAmp: 9 + Math.random() * 11,
          });
        }
      }

      ctx.clearRect(0, 0, vw, vh);

      // Draw Photorealistic Volumetric Alien Tractor Beam & Impact Illumination when UFO strikes doodle
      if (ufoSeq.active && ufoSeq.age >= 0.72 && ufoSeq.age <= 1.56) {
        const beamPhase = ufoSeq.age - 0.72;
        const fadeIn = Math.min(1, beamPhase / 0.14);
        const fadeOut = ufoSeq.age > 1.42 ? Math.max(0, 1 - (ufoSeq.age - 1.42) / 0.14) : 1;
        const beamAlpha = fadeIn * fadeOut;

        const topX = ufoSeq.ufoX;
        const topY = ufoSeq.ufoY + 18;
        const botX = p.x;
        const botY = p.y + 24;
        const topHalf = 11;
        const botHalf = 58;
        const dxBeam = botX - topX;
        const dyBeam = Math.max(1, botY - topY);
        const midX = (topX + botX) * 0.5;
        const midY = (topY + botY) * 0.5;
        const isToAD = ufoSeq.transformedFired && ufoSeq.targetMode === "angels-demons";
        const pulseShimmer = 0.88 + Math.sin(timeSec * 22) * 0.12;

        ctx.save();
        ctx.globalCompositeOperation = "screen";

        // 1. Wide Outer Atmospheric Ionization Shroud (feathered radial/horizontal falloff)
        const shroudGrad = ctx.createLinearGradient(topX, topY, botX, botY);
        if (isToAD) {
          shroudGrad.addColorStop(0, `rgba(110, 231, 183, ${(0.34 * beamAlpha).toFixed(3)})`);
          shroudGrad.addColorStop(0.55, `rgba(253, 224, 71, ${(0.24 * beamAlpha).toFixed(3)})`);
          shroudGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
        } else {
          shroudGrad.addColorStop(0, `rgba(56, 189, 248, ${(0.36 * beamAlpha).toFixed(3)})`);
          shroudGrad.addColorStop(0.55, `rgba(34, 211, 238, ${(0.22 * beamAlpha).toFixed(3)})`);
          shroudGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
        }
        ctx.beginPath();
        ctx.moveTo(topX - topHalf * 1.9, topY);
        ctx.lineTo(topX + topHalf * 1.9, topY);
        ctx.lineTo(botX + botHalf * 1.48, botY + 18);
        ctx.lineTo(botX - botHalf * 1.48, botY + 18);
        ctx.closePath();
        ctx.fillStyle = shroudGrad;
        ctx.fill();

        // 2. Sculpted Mid Volumetric Plasma Column with horizontal soft edge mask
        const midHorizGrad = ctx.createLinearGradient(
          midX - botHalf,
          midY,
          midX + botHalf,
          midY
        );
        const rgbPrimary = isToAD ? "250, 204, 21" : "34, 211, 238";
        const rgbEdge = isToAD ? "52, 211, 153" : "56, 189, 248";
        midHorizGrad.addColorStop(0, `rgba(${rgbEdge}, 0)`);
        midHorizGrad.addColorStop(0.22, `rgba(${rgbEdge}, ${(0.28 * beamAlpha * pulseShimmer).toFixed(3)})`);
        midHorizGrad.addColorStop(0.5, `rgba(${rgbPrimary}, ${(0.72 * beamAlpha * pulseShimmer).toFixed(3)})`);
        midHorizGrad.addColorStop(0.78, `rgba(${rgbEdge}, ${(0.28 * beamAlpha * pulseShimmer).toFixed(3)})`);
        midHorizGrad.addColorStop(1, `rgba(${rgbEdge}, 0)`);

        ctx.beginPath();
        ctx.moveTo(topX - topHalf, topY);
        ctx.lineTo(topX + topHalf, topY);
        ctx.lineTo(botX + botHalf, botY);
        ctx.lineTo(botX - botHalf, botY);
        ctx.closePath();
        ctx.fillStyle = midHorizGrad;
        ctx.fill();

        // 3. Incandescent Inner Laser Core
        const coreGrad = ctx.createLinearGradient(topX, topY, botX, botY);
        coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * beamAlpha).toFixed(3)})`);
        coreGrad.addColorStop(0.45, `rgba(207, 250, 254, ${(0.68 * beamAlpha * pulseShimmer).toFixed(3)})`);
        coreGrad.addColorStop(1, `rgba(167, 243, 208, ${(0.18 * beamAlpha).toFixed(3)})`);
        ctx.beginPath();
        ctx.moveTo(topX - 4.5, topY);
        ctx.lineTo(topX + 4.5, topY);
        ctx.lineTo(botX + 18, botY);
        ctx.lineTo(botX - 18, botY);
        ctx.closePath();
        ctx.fillStyle = coreGrad;
        ctx.fill();

        // 4. Dual Helical Ion Filaments inside the beam cone
        for (let strand = 0; strand < 2; strand++) {
          ctx.beginPath();
          const steps = 16;
          for (let s = 0; s <= steps; s++) {
            const frac = s / steps;
            const cy = topY + dyBeam * frac;
            const cxBase = topX + dxBeam * frac;
            const halfW = (topHalf + (botHalf - topHalf) * frac) * 0.62;
            const phase = frac * Math.PI * 3.5 - timeSec * 14 + strand * Math.PI;
            const hx = cxBase + Math.sin(phase) * halfW;
            if (s === 0) ctx.moveTo(hx, cy);
            else ctx.lineTo(hx, cy);
          }
          ctx.strokeStyle =
            strand === 0
              ? `rgba(236, 254, 255, ${(0.65 * beamAlpha).toFixed(3)})`
              : `rgba(${rgbPrimary}, ${(0.55 * beamAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // 5. Descending Energy Wave Rings & Ascending Dust Motes inside cone
        for (let rIdx = 0; rIdx < 3; rIdx++) {
          const prog = (beamPhase * 2.1 + rIdx * 0.33) % 1;
          const ry = topY + dyBeam * prog;
          const rx = topX + dxBeam * prog;
          const ringW = topHalf + (botHalf - topHalf) * prog;
          ctx.beginPath();
          ctx.ellipse(rx, ry, ringW, ringW * 0.25, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(236, 254, 255, ${((1 - prog) * 0.72 * beamAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        for (let mIdx = 0; mIdx < 10; mIdx++) {
          const mProg = 1 - ((beamPhase * 1.4 + mIdx * 0.13) % 1);
          const my = topY + dyBeam * mProg;
          const mx =
            topX +
            dxBeam * mProg +
            Math.sin(mIdx * 2.7 + timeSec * 4) * (topHalf + (botHalf - topHalf) * mProg) * 0.72;
          const mSize = 1.4 + (mIdx % 3) * 0.8;
          ctx.fillStyle = `rgba(236, 254, 255, ${(0.75 * beamAlpha * Math.sin(mProg * Math.PI)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(mx, my, mSize, 0, Math.PI * 2);
          ctx.fill();
        }

        // 6. Machined Aperture Emitter Flare under the UFO hull
        const flareR = 24 * pulseShimmer;
        const flareGrad = ctx.createRadialGradient(topX, topY - 2, 0, topX, topY - 2, flareR);
        flareGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * beamAlpha).toFixed(3)})`);
        flareGrad.addColorStop(0.4, `rgba(110, 231, 183, ${(0.7 * beamAlpha).toFixed(3)})`);
        flareGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = flareGrad;
        ctx.beginPath();
        ctx.arc(topX, topY - 2, flareR, 0, Math.PI * 2);
        ctx.fill();

        // 7. Ambient Illumination Pool over Doodle + Peak Transformation Flash
        const poolGrad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 68);
        poolGrad.addColorStop(0, `rgba(165, 243, 252, ${(0.42 * beamAlpha).toFixed(3)})`);
        poolGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = poolGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 68, 0, Math.PI * 2);
        ctx.fill();

        const flashDist = Math.abs(ufoSeq.age - 1.02);
        if (flashDist < 0.18) {
          const flashStrength = 1 - flashDist / 0.18;
          const flashR = 58 + (1 - flashStrength) * 38;
          const flashGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, flashR);
          flashGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.94 * flashStrength).toFixed(3)})`);
          flashGrad.addColorStop(0.48, `rgba(103, 232, 249, ${(0.62 * flashStrength).toFixed(3)})`);
          flashGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
          ctx.fillStyle = flashGrad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, flashR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Heaven & Hell Clash Energy + Screen-Striking Jagged Lightning Bolt
      if (clashSeq.active) {
        const cAge = clashSeq.age;
        const cx = clashSeq.clashX;
        const cy = clashSeq.clashY;

        // Helper for deterministic pseudo-random jitter per lightning frame
        const seededRand = (n: number) => {
          const x = Math.sin(clashSeq.seed + n * 12.9898) * 43758.5453;
          return x - Math.floor(x);
        };

        const drawJaggedBolt = (
          x1: number,
          y1: number,
          x2: number,
          y2: number,
          displace: number,
          depth: number,
          outerColor: string,
          midColor: string,
          coreWidth: number,
          seedOffset: number
        ) => {
          const buildSegments = (
            ax: number,
            ay: number,
            bx: number,
            by: number,
            disp: number,
            d: number,
            idxBase: number
          ): Array<[number, number]> => {
            if (d <= 0) return [[ax, ay], [bx, by]];
            const mx = (ax + bx) * 0.5 + (seededRand(idxBase) - 0.5) * disp;
            const my = (ay + by) * 0.5 + (seededRand(idxBase + 7) - 0.5) * disp * 0.55;
            const left = buildSegments(ax, ay, mx, my, disp * 0.55, d - 1, idxBase * 2 + 1);
            const right = buildSegments(mx, my, bx, by, disp * 0.55, d - 1, idxBase * 2 + 2);
            return [...left.slice(0, -1), ...right];
          };

          const pts = buildSegments(x1, y1, x2, y2, displace, depth, seedOffset);
          if (pts.length < 2) return;

          const tracePath = () => {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i][0], pts[i][1]);
            }
          };

          ctx.lineCap = "round";
          ctx.lineJoin = "round";

          tracePath();
          ctx.strokeStyle = outerColor;
          ctx.lineWidth = coreWidth * 5.2;
          ctx.stroke();

          tracePath();
          ctx.strokeStyle = midColor;
          ctx.lineWidth = coreWidth * 2.2;
          ctx.stroke();

          tracePath();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.98)";
          ctx.lineWidth = coreWidth;
          ctx.stroke();
        };

        ctx.save();
        ctx.globalCompositeOperation = "screen";

        // Charging clash energy orb + golden/crimson arcs between God & Demon (0.98s - 1.85s)
        if (cAge >= 0.96 && cAge < 1.95) {
          const chargeAlpha =
            cAge < 1.15
              ? (cAge - 0.96) / 0.19
              : cAge > 1.75
                ? Math.max(0, 1 - (cAge - 1.75) / 0.2)
                : 1;
          const orbR = 24 + Math.min(1, (cAge - 0.96) / 0.78) * 34 + Math.sin(timeSec * 36) * 4;
          const orbGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR * 2.2);
          orbGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * chargeAlpha).toFixed(3)})`);
          orbGrad.addColorStop(0.32, `rgba(253, 224, 71, ${(0.75 * chargeAlpha).toFixed(3)})`);
          orbGrad.addColorStop(0.68, `rgba(239, 68, 68, ${(0.42 * chargeAlpha).toFixed(3)})`);
          orbGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
          ctx.fillStyle = orbGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, orbR * 2.2, 0, Math.PI * 2);
          ctx.fill();

          const frameStep = Math.floor(cAge * 20);
          drawJaggedBolt(
            clashSeq.godX + 22,
            clashSeq.godY - 12,
            cx,
            cy,
            34,
            3,
            `rgba(253, 224, 71, ${(0.45 * chargeAlpha).toFixed(3)})`,
            `rgba(254, 249, 195, ${(0.85 * chargeAlpha).toFixed(3)})`,
            2.4,
            frameStep * 13 + 3
          );
          drawJaggedBolt(
            clashSeq.demonX - 22,
            clashSeq.demonY - 12,
            cx,
            cy,
            34,
            3,
            `rgba(239, 68, 68, ${(0.45 * chargeAlpha).toFixed(3)})`,
            `rgba(252, 165, 165, ${(0.85 * chargeAlpha).toFixed(3)})`,
            2.4,
            frameStep * 17 + 9
          );
        }

        // Main colossal Lightning Bolt striking the screen (1.75s - 2.55s)
        if (cAge >= 1.75 && cAge < 2.55) {
          const strikeProg = (cAge - 1.75) / 0.8;
          const strikeAlpha =
            strikeProg < 0.12
              ? strikeProg / 0.12
              : Math.max(0, 1 - (strikeProg - 0.12) / 0.88);
          const boltStep = Math.floor(cAge * 18);
          const targetX = vw * 0.5;
          const targetY = vh * 0.56;

          // Primary colossal bolt from sky/clash down onto the center of the screen
          drawJaggedBolt(
            cx,
            Math.max(18, cy - 110),
            targetX,
            targetY,
            110,
            4,
            `rgba(250, 204, 21, ${(0.58 * strikeAlpha).toFixed(3)})`,
            `rgba(186, 230, 253, ${(0.92 * strikeAlpha).toFixed(3)})`,
            5.2,
            boltStep * 29 + 1
          );

          // Secondary blazing crimson-gold fork from Demon side
          drawJaggedBolt(
            clashSeq.demonX - 14,
            clashSeq.demonY,
            targetX + vw * 0.24,
            vh * 0.78,
            85,
            4,
            `rgba(239, 68, 68, ${(0.5 * strikeAlpha).toFixed(3)})`,
            `rgba(253, 186, 116, ${(0.84 * strikeAlpha).toFixed(3)})`,
            3.2,
            boltStep * 31 + 5
          );

          // Secondary celestial azure-gold fork from Heaven/God side
          drawJaggedBolt(
            clashSeq.godX + 14,
            clashSeq.godY,
            targetX - vw * 0.25,
            vh * 0.78,
            85,
            4,
            `rgba(56, 189, 248, ${(0.52 * strikeAlpha).toFixed(3)})`,
            `rgba(254, 240, 138, ${(0.88 * strikeAlpha).toFixed(3)})`,
            3.4,
            boltStep * 37 + 11
          );

          // Crackling horizontal screen-shattering forks from impact point
          drawJaggedBolt(
            targetX,
            targetY,
            vw * 0.1,
            vh * 0.42,
            72,
            3,
            `rgba(253, 224, 71, ${(0.42 * strikeAlpha).toFixed(3)})`,
            `rgba(224, 242, 254, ${(0.78 * strikeAlpha).toFixed(3)})`,
            2.5,
            boltStep * 41 + 13
          );
          drawJaggedBolt(
            targetX,
            targetY,
            vw * 0.9,
            vh * 0.44,
            72,
            3,
            `rgba(248, 113, 113, ${(0.42 * strikeAlpha).toFixed(3)})`,
            `rgba(254, 240, 138, ${(0.78 * strikeAlpha).toFixed(3)})`,
            2.5,
            boltStep * 43 + 17
          );

          // Screen impact starburst flare
          const impactR = 140 + (1 - strikeAlpha) * 160;
          const impactGrad = ctx.createRadialGradient(
            targetX,
            targetY,
            0,
            targetX,
            targetY,
            impactR
          );
          impactGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.98 * strikeAlpha).toFixed(3)})`);
          impactGrad.addColorStop(0.35, `rgba(254, 249, 195, ${(0.78 * strikeAlpha).toFixed(3)})`);
          impactGrad.addColorStop(0.7, `rgba(125, 211, 252, ${(0.35 * strikeAlpha).toFixed(3)})`);
          impactGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.fillStyle = impactGrad;
          ctx.beginPath();
          ctx.arc(targetX, targetY, impactR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // Draw split Angel (gold) & Demon (crimson) orbital ribbons when separated
      if (split.angelTrail.length > 1 || split.demonTrail.length > 1) {
        const drawSplitRibbon = (
          pts: Array<{ x: number; y: number; age: number }>,
          glowRgba: string,
          coreRgba: string
        ) => {
          for (let i = pts.length - 1; i >= 0; i--) {
            pts[i].age += dt;
            if (pts[i].age > 0.7) pts.splice(i, 1);
          }
          if (pts.length < 2) return;
          ctx.save();
          ctx.lineCap = "round";
          for (let i = 1; i < pts.length; i++) {
            const life = Math.max(0, 1 - pts[i].age / 0.7);
            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
            ctx.lineTo(pts[i].x, pts[i].y);
            ctx.strokeStyle = glowRgba.replace("ALPHA", (life * 0.45).toFixed(3));
            ctx.lineWidth = 10 * life;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
            ctx.lineTo(pts[i].x, pts[i].y);
            ctx.strokeStyle = coreRgba.replace("ALPHA", (life * 0.9).toFixed(3));
            ctx.lineWidth = 3.2 * life;
            ctx.stroke();
          }
          ctx.restore();
        };
        drawSplitRibbon(
          split.angelTrail,
          "rgba(253, 224, 71, ALPHA)",
          "rgba(255, 251, 235, ALPHA)"
        );
        drawSplitRibbon(
          split.demonTrail,
          "rgba(220, 38, 38, ALPHA)",
          "rgba(254, 202, 202, ALPHA)"
        );
      }

      // Draw golden ground impact circles (fade out cleanly after exactly 1 second)
      for (let i = groundCirclesRef.current.length - 1; i >= 0; i--) {
        const gc = groundCirclesRef.current[i];
        gc.age += dt;
        if (gc.age >= gc.maxAge) {
          groundCirclesRef.current.splice(i, 1);
          continue;
        }
        const t = gc.age / gc.maxAge;
        const expand = 1 - Math.pow(1 - Math.min(1, t * 1.4), 3);
        const rx = 10 + gc.maxRadius * expand;
        const ry = rx * 0.34;
        const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;

        ctx.save();
        // Ground golden shockwave disc
        if (gc.ringIndex === 0) {
          const discGrad = ctx.createRadialGradient(gc.x, gc.y, 0, gc.x, gc.y, rx);
          discGrad.addColorStop(0, `rgba(254, 240, 138, ${(alpha * 0.38).toFixed(3)})`);
          discGrad.addColorStop(0.6, `rgba(245, 158, 11, ${(alpha * 0.18).toFixed(3)})`);
          discGrad.addColorStop(1, "rgba(245, 158, 11, 0)");
          ctx.save();
          ctx.translate(gc.x, gc.y);
          ctx.scale(1, 0.34);
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fillStyle = discGrad;
          ctx.fill();
          ctx.restore();
        }

        // Outer amber halo
        ctx.beginPath();
        ctx.ellipse(gc.x, gc.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(245, 158, 11, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = (6.5 - gc.ringIndex * 1.4) * (1 - t * 0.35);
        ctx.stroke();

        // Crisp bright gold impact ring
        ctx.beginPath();
        ctx.ellipse(gc.x, gc.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(253, 224, 71, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 2.6 - gc.ringIndex * 0.4;
        ctx.stroke();

        // Radiant ivory-gold core line
        ctx.beginPath();
        ctx.ellipse(gc.x, gc.y, rx * 0.98, ry * 0.98, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 251, 235, ${(alpha * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }

      const trail = trailRef.current;
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].age += dt;
        if (trail[i].age >= trail[i].maxAge) {
          trail.splice(i, 1);
        }
      }

      if (trail.length > 2) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1];
          const curr = trail[i];
          const life = 1 - curr.age / curr.maxAge;
          if (life <= 0) continue;

          const baseWidth = Math.min(18, 6 + curr.speed * 0.018);
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = isADMode
            ? `rgba(245, 158, 11, ${(life * 0.24).toFixed(3)})`
            : `rgba(56, 189, 248, ${(life * 0.24).toFixed(3)})`;
          ctx.lineWidth = baseWidth * life * 1.4;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = isADMode
            ? `rgba(220, 38, 38, ${(life * 0.38).toFixed(3)})`
            : `rgba(14, 165, 233, ${(life * 0.42).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, baseWidth * life * 0.55);
          ctx.stroke();
        }
        ctx.restore();
      }

      for (let i = ripplesRef.current.length - 1; i >= 0; i--) {
        const r = ripplesRef.current[i];
        r.radius += dt * 78;
        r.alpha -= dt * 0.52;
        if (r.alpha <= 0 || r.radius >= r.maxRadius) {
          ripplesRef.current.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${r.hue}, 90%, 58%, ${r.alpha.toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.age += dt;
        if (pt.age >= pt.maxAge) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        const progress = pt.age / pt.maxAge;
        const alpha =
          pt.alpha * (1 - progress) * (progress < 0.15 ? progress / 0.15 : 1);

        if (pt.kind === "genie") {
          const swirlX =
            Math.cos(timeSec * 5.2 + pt.swirlPhase + progress * 4) *
            pt.swirlAmp *
            dt *
            3;
          pt.x += pt.vx * dt + swirlX;
          pt.y += pt.vy * dt * (1 - progress * 0.5);
        } else if (pt.kind === "dizzy") {
          const orbitAngle = timeSec * 7 + pt.swirlPhase;
          pt.x += (pt.vx + Math.cos(orbitAngle) * pt.swirlAmp * 3) * dt;
          pt.y += (pt.vy + Math.sin(orbitAngle) * pt.swirlAmp * 2) * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
        } else if (pt.kind === "sad") {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 170 * dt;
          pt.vx *= 0.97;
        } else {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
        }

        const radius = Math.max(0.5, pt.size * (1 - progress * 0.55));
        const grad = ctx.createRadialGradient(
          pt.x,
          pt.y,
          0,
          pt.x,
          pt.y,
          radius * 2.1
        );
        grad.addColorStop(
          0,
          `hsla(${pt.hue}, ${pt.sat}%, ${Math.min(95, pt.light + 20)}%, ${alpha.toFixed(3)})`
        );
        grad.addColorStop(
          0.55,
          `hsla(${pt.hue}, ${pt.sat}%, ${pt.light}%, ${(alpha * 0.6).toFixed(3)})`
        );
        grad.addColorStop(1, `hsla(${pt.hue}, ${pt.sat}%, ${pt.light}%, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      if (particlesRef.current.length > 260) {
        particlesRef.current.splice(0, particlesRef.current.length - 260);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const triggerDoubleAction = () => {
    const now = performance.now();
    if (now - lastSlamTriggerRef.current < 380) return;
    lastSlamTriggerRef.current = now;

    if (propsRef.current.companionMode === "angels-demons") {
      if (splitRef.current.phase !== "unified") return;
      staffSlamRef.current = {
        active: true,
        startTime: now,
        impactFired: false,
      };
      callbacksRef.current.onDoubleTouch();
      callbacksRef.current.onInteraction?.("double-tapped");
      return;
    }

    soundEffects.playDoodleAngry();
    callbacksRef.current.onDoubleTouch();
    callbacksRef.current.onInteraction?.("double-tapped");
  };

  const triggerRub = () => {
    const p = physicsRef.current;
    p.rubPulse = 1;
    p.scaleX = 1.1;
    p.scaleY = 0.91;
    soundEffects.playDoodleRubCalm();
    callbacksRef.current.onRub();
    callbacksRef.current.onInteraction?.("rubbed");
  };

  const triggerHaloJoy = (spinVel: number) => {
    const now = performance.now();
    const hg = haloGestureRef.current;
    if (now - hg.lastJoyTriggerAt < 420) return;
    hg.lastJoyTriggerAt = now;

    const p = physicsRef.current;
    const hSpin = haloSpinRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    hSpin.lift = Math.max(hSpin.lift, 7.5);
    p.scaleX = 1.13;
    p.scaleY = 0.89;

    const haloCenterY = p.y - 56 * p.scaleY;
    ripplesRef.current.push({
      x: p.x,
      y: haloCenterY,
      radius: 16,
      maxRadius: 92,
      alpha: 0.72,
      hue: isAD ? 44 : 46,
    });
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.25;
      const spd = 45 + Math.random() * 95;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 20,
        y: haloCenterY + Math.sin(ang) * 8,
        vx: Math.cos(ang) * spd + Math.sign(spinVel || 1) * 18,
        vy: Math.sin(ang) * spd - 24,
        size: 2.3 + Math.random() * 3.1,
        age: 0,
        maxAge: 0.65 + Math.random() * 0.35,
        hue: isAD
          ? i % 2 === 0
            ? 45
            : 355
          : i % 2 === 0
            ? 45 + Math.random() * 10
            : 194,
        sat: 96,
        light: 70,
        alpha: 0.94,
        kind: "trail",
        swirlPhase: ang,
        swirlAmp: 0,
      });
    }

    soundEffects.playHaloSpinJoy();
    callbacksRef.current.onHaloSpin?.();
    callbacksRef.current.onInteraction?.("halo-spun");
  };

  const triggerBoop = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.scaleX = 1.24;
    p.scaleY = 0.78;
    p.vy = -48;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 14,
      maxRadius: 82,
      alpha: 0.75,
      hue: isAD ? 44 : 196,
    });
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12 + Math.random() * 0.25;
      const spd = 48 + Math.random() * 75;
      particlesRef.current.push({
        x: p.x,
        y: p.y - 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 16,
        size: 2.3 + Math.random() * 2.8,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.25,
        hue: isAD ? (i % 2 === 0 ? 46 : 355) : i % 2 === 0 ? 48 : 194,
        sat: 96,
        light: 72,
        alpha: 0.92,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleBoop();
    callbacksRef.current.onBoop?.();
    callbacksRef.current.onInteraction?.("booped");
  };

  const triggerTickle = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.angryShake = 0.72;
    p.scaleX = 1.18;
    p.scaleY = 0.85;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 16,
      maxRadius: 94,
      alpha: 0.7,
      hue: isAD ? 44 : 168,
    });
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.3;
      const spd = 62 + Math.random() * 90;
      particlesRef.current.push({
        x: p.x + (Math.random() - 0.5) * 20,
        y: p.y + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        size: 2.4 + Math.random() * 2.8,
        age: 0,
        maxAge: 0.65 + Math.random() * 0.3,
        hue: isAD ? (i % 2 === 0 ? 46 : 355) : (i * 42 + 160) % 360,
        sat: 92,
        light: 70,
        alpha: 0.92,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleTickle();
    callbacksRef.current.onTickle?.();
    callbacksRef.current.onInteraction?.("tickled");
  };

  const triggerLove = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.rubPulse = 1;
    p.scaleX = 1.12;
    p.scaleY = 0.9;
    ripplesRef.current.push(
      { x: p.x, y: p.y, radius: 14, maxRadius: 98, alpha: 0.76, hue: 338 },
      { x: p.x, y: p.y, radius: 8, maxRadius: 64, alpha: 0.68, hue: 46 }
    );
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 34 + Math.random() * 58;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 24,
        y: p.y + Math.sin(ang) * 18,
        vx: Math.cos(ang) * spd,
        vy: -32 - Math.random() * 38,
        size: 3 + Math.random() * 3.2,
        age: 0,
        maxAge: 0.9 + Math.random() * 0.4,
        hue: isAD
          ? i % 2 === 0
            ? 45
            : 344
          : i % 3 === 0
            ? 45
            : 335 + Math.random() * 18,
        sat: 92,
        light: 72,
        alpha: 0.92,
        kind: "love",
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 10,
      });
    }
    soundEffects.playDoodleHeartLove();
    callbacksRef.current.onLove?.();
    callbacksRef.current.onInteraction?.("loved");
  };

  const triggerBoost = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.vy = -260;
    p.scaleX = 0.85;
    p.scaleY = 1.18;
    ripplesRef.current.push({
      x: p.x,
      y: p.y + 18,
      radius: 16,
      maxRadius: 112,
      alpha: 0.78,
      hue: 45,
    });
    for (let i = 0; i < 18; i++) {
      particlesRef.current.push({
        x: p.x + (Math.random() - 0.5) * 32,
        y: p.y + 18,
        vx: (Math.random() - 0.5) * 85,
        vy: 60 + Math.random() * 95,
        size: 2.5 + Math.random() * 3,
        age: 0,
        maxAge: 0.6 + Math.random() * 0.35,
        hue: isAD ? (i % 2 === 0 ? 45 : 355) : i % 2 === 0 ? 45 : 196,
        sat: 96,
        light: 72,
        alpha: 0.94,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleSwipeUpBoost();
    callbacksRef.current.onBoost?.();
    callbacksRef.current.onInteraction?.("boosted");
  };

  const triggerSleepy = () => {
    const p = physicsRef.current;
    p.vy = 24;
    p.scaleX = 1.07;
    p.scaleY = 0.94;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 16,
      maxRadius: 84,
      alpha: 0.52,
      hue: 242,
    });
    for (let i = 0; i < 10; i++) {
      particlesRef.current.push({
        x: p.x + (Math.random() - 0.5) * 30,
        y: p.y - 16,
        vx: (Math.random() - 0.5) * 24,
        vy: -18 - Math.random() * 24,
        size: 2.4 + Math.random() * 2.6,
        age: 0,
        maxAge: 0.95 + Math.random() * 0.45,
        hue: 235 + Math.random() * 35,
        sat: 78,
        light: 76,
        alpha: 0.84,
        kind: "calm",
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 8,
      });
    }
    soundEffects.playDoodleSleepyLullaby();
    callbacksRef.current.onSleepy?.();
    callbacksRef.current.onInteraction?.("lullaby");
  };

  const triggerTripleParty = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.scaleX = 1.22;
    p.scaleY = 0.82;
    p.vy = -128;
    haloSpinRef.current.vel = 32;
    haloSpinRef.current.lift = 8;
    ripplesRef.current.push(
      { x: p.x, y: p.y, radius: 14, maxRadius: 122, alpha: 0.84, hue: 46 },
      {
        x: p.x,
        y: p.y,
        radius: 8,
        maxRadius: 86,
        alpha: 0.76,
        hue: isAD ? 355 : 312,
      }
    );
    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24 + Math.random() * 0.2;
      const spd = 75 + Math.random() * 115;
      particlesRef.current.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 26,
        size: 2.5 + Math.random() * 3.2,
        age: 0,
        maxAge: 0.75 + Math.random() * 0.35,
        hue: isAD ? (i % 2 === 0 ? 45 : 355) : (i * 28) % 360,
        sat: 96,
        light: 70,
        alpha: 0.95,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleTripleParty();
    callbacksRef.current.onTripleTap?.();
    callbacksRef.current.onInteraction?.("triple-tapped");
  };

  const triggerCheekPoke = (sideSign = 1) => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.scaleX = 0.74;
    p.scaleY = 1.28;
    p.vx = -sideSign * 115;
    p.targetTilt = -sideSign * 16;
    ripplesRef.current.push({
      x: p.x + sideSign * 20,
      y: p.y,
      radius: 10,
      maxRadius: 72,
      alpha: 0.74,
      hue: isAD ? (sideSign > 0 ? 355 : 46) : 175,
    });
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 44 + Math.random() * 68;
      particlesRef.current.push({
        x: p.x + sideSign * 18,
        y: p.y + 4,
        vx: Math.cos(ang) * spd - sideSign * 22,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.5,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.25,
        hue: isAD ? (sideSign > 0 ? 355 : 46) : i % 2 === 0 ? 176 : 335,
        sat: 94,
        light: 72,
        alpha: 0.92,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleCheekSquish();
    callbacksRef.current.onCheekPoke?.();
    callbacksRef.current.onInteraction?.("cheek-poked");
  };

  const triggerSwipeLeft = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.vx = Math.min(p.vx, -240);
    p.scaleX = 1.18;
    p.scaleY = 0.86;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 14,
      maxRadius: 90,
      alpha: 0.72,
      hue: isAD ? 45 : 326,
    });
    for (let i = 0; i < 14; i++) {
      particlesRef.current.push({
        x: p.x + 14,
        y: p.y + (Math.random() - 0.5) * 32,
        vx: 55 + Math.random() * 80,
        vy: (Math.random() - 0.5) * 44,
        size: 2.3 + Math.random() * 2.6,
        age: 0,
        maxAge: 0.6 + Math.random() * 0.3,
        hue: isAD ? 45 + Math.random() * 10 : 325 + Math.random() * 25,
        sat: 92,
        light: 76,
        alpha: 0.92,
        kind: "love",
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 8,
      });
    }
    soundEffects.playDoodleSwipeLeftShy();
    callbacksRef.current.onSwipeLeft?.();
    callbacksRef.current.onInteraction?.("swiped-left");
  };

  const triggerSwipeRight = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.vx = Math.max(p.vx, 240);
    p.scaleX = 1.22;
    p.scaleY = 0.82;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 14,
      maxRadius: 98,
      alpha: 0.78,
      hue: isAD ? 355 : 196,
    });
    for (let i = 0; i < 16; i++) {
      particlesRef.current.push({
        x: p.x - 16,
        y: p.y + (Math.random() - 0.5) * 34,
        vx: -70 - Math.random() * 95,
        vy: (Math.random() - 0.5) * 48,
        size: 2.4 + Math.random() * 2.8,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.3,
        hue: isAD ? (i % 2 === 0 ? 355 : 22) : i % 2 === 0 ? 196 : 45,
        sat: 96,
        light: 72,
        alpha: 0.94,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleSwipeRightZoom();
    callbacksRef.current.onSwipeRight?.();
    callbacksRef.current.onInteraction?.("swiped-right");
  };

  const triggerDiagonalFling = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    if (Math.hypot(p.vx, p.vy) < 120) {
      p.vx = 180;
      p.vy = -180;
    }
    p.scaleX = 1.16;
    p.scaleY = 0.88;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 16,
      maxRadius: 114,
      alpha: 0.8,
      hue: 48,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8;
      for (let k = 0; k < 2; k++) {
        const spd = 75 + k * 55;
        particlesRef.current.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 3.1 - k * 0.7,
          age: 0,
          maxAge: 0.68,
          hue: isAD ? (k === 0 ? 46 : 355) : k === 0 ? 48 : 196,
          sat: 96,
          light: 68,
          alpha: 0.96,
          kind: "trail",
          swirlPhase: 0,
          swirlAmp: 0,
        });
      }
    }
    soundEffects.playDoodleDiagonalStarburst();
    callbacksRef.current.onDiagonalFling?.();
    callbacksRef.current.onInteraction?.("diagonal-flung");
  };

  const triggerRightClickBlessing = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.rubPulse = 1;
    p.scaleX = 1.12;
    p.scaleY = 0.9;
    ripplesRef.current.push(
      { x: p.x, y: p.y, radius: 14, maxRadius: 110, alpha: 0.74, hue: 164 },
      { x: p.x, y: p.y, radius: 8, maxRadius: 74, alpha: 0.68, hue: 46 }
    );
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 24,
        y: p.y + Math.sin(ang) * 20,
        vx: Math.cos(ang) * 32,
        vy: Math.sin(ang) * 24 - 16,
        size: 2.5 + Math.random() * 2.5,
        age: 0,
        maxAge: 0.85,
        hue: isAD ? (i % 2 === 0 ? 46 : 355) : i % 2 === 0 ? 164 : 46,
        sat: 90,
        light: 70,
        alpha: 0.92,
        kind: "calm",
        swirlPhase: ang,
        swirlAmp: 9,
      });
    }
    soundEffects.playDoodleRightClickBlessing();
    callbacksRef.current.onRightClick?.();
    callbacksRef.current.onInteraction?.("right-clicked");
  };

  const triggerWheelLevitate = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.vy = -175;
    p.scaleX = 0.9;
    p.scaleY = 1.14;
    haloSpinRef.current.lift = Math.max(haloSpinRef.current.lift, 7);
    ripplesRef.current.push({
      x: p.x,
      y: p.y + 18,
      radius: 12,
      maxRadius: 84,
      alpha: 0.68,
      hue: isAD ? 45 : 198,
    });
    for (let i = 0; i < 12; i++) {
      particlesRef.current.push({
        x: p.x + (Math.random() - 0.5) * 34,
        y: p.y + 16,
        vx: (Math.random() - 0.5) * 36,
        vy: -42 - Math.random() * 48,
        size: 2.3 + Math.random() * 2.4,
        age: 0,
        maxAge: 0.72,
        hue: isAD ? (i % 2 === 0 ? 45 : 355) : 195 + Math.random() * 25,
        sat: 94,
        light: 74,
        alpha: 0.9,
        kind: "genie",
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 10,
      });
    }
    soundEffects.playDoodleWheelLevitate();
    callbacksRef.current.onWheelUp?.();
    callbacksRef.current.onInteraction?.("scrolled-up");
  };

  const triggerWheelFocus = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.vx *= 0.25;
    p.vy = 28;
    p.scaleX = 1.08;
    p.scaleY = 0.92;
    ripplesRef.current.push({
      x: p.x,
      y: p.y,
      radius: 16,
      maxRadius: 92,
      alpha: 0.66,
      hue: isAD ? 44 : 222,
    });
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 36,
        y: p.y + Math.sin(ang) * 36,
        vx: -Math.cos(ang) * 28,
        vy: -Math.sin(ang) * 28,
        size: 2.2 + Math.random() * 2.2,
        age: 0,
        maxAge: 0.75,
        hue: isAD ? (i % 2 === 0 ? 44 : 355) : 220,
        sat: 88,
        light: 70,
        alpha: 0.88,
        kind: "calm",
        swirlPhase: ang,
        swirlAmp: 5,
      });
    }
    soundEffects.playDoodleWheelFocus();
    callbacksRef.current.onWheelDown?.();
    callbacksRef.current.onInteraction?.("scrolled-down");
  };

  const triggerDeepBreath = () => {
    const p = physicsRef.current;
    const isAD = propsRef.current.companionMode === "angels-demons";
    p.rubPulse = 1;
    p.scaleX = 1.15;
    p.scaleY = 1.06;
    ripplesRef.current.push(
      { x: p.x, y: p.y, radius: 18, maxRadius: 122, alpha: 0.6, hue: 186 },
      { x: p.x, y: p.y, radius: 8, maxRadius: 82, alpha: 0.66, hue: 158 }
    );
    for (let i = 0; i < 14; i++) {
      const ang = (Math.PI * 2 * i) / 14;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 18,
        y: p.y + Math.sin(ang) * 18,
        vx: Math.cos(ang) * 36,
        vy: Math.sin(ang) * 30 - 12,
        size: 2.6 + Math.random() * 2.4,
        age: 0,
        maxAge: 1.05,
        hue: isAD ? (i % 2 === 0 ? 46 : 355) : 165 + Math.random() * 32,
        sat: 88,
        light: 74,
        alpha: 0.88,
        kind: "calm",
        swirlPhase: ang,
        swirlAmp: 12,
      });
    }
    soundEffects.playDoodleDeepBreath();
    callbacksRef.current.onDeepBreath?.();
    callbacksRef.current.onInteraction?.("deep-breathed");
  };

  const triggerHaloCrown = () => {
    const p = physicsRef.current;
    const hSpin = haloSpinRef.current;
    const haloCenterY = p.y - 56 * p.scaleY;
    hSpin.lift = Math.max(hSpin.lift, 9);
    p.scaleX = 1.1;
    p.scaleY = 0.92;
    ripplesRef.current.push(
      { x: p.x, y: haloCenterY, radius: 14, maxRadius: 96, alpha: 0.8, hue: 46 },
      { x: p.x, y: haloCenterY, radius: 8, maxRadius: 62, alpha: 0.72, hue: 40 }
    );
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16;
      particlesRef.current.push({
        x: p.x + Math.cos(ang) * 18,
        y: haloCenterY + Math.sin(ang) * 6,
        vx: Math.cos(ang) * 58,
        vy: Math.sin(ang) * 36 - 26,
        size: 2.4 + Math.random() * 2.8,
        age: 0,
        maxAge: 0.75,
        hue: 44 + Math.random() * 10,
        sat: 96,
        light: 72,
        alpha: 0.94,
        kind: "trail",
        swirlPhase: 0,
        swirlAmp: 0,
      });
    }
    soundEffects.playDoodleHaloCrown();
    callbacksRef.current.onHaloTap?.();
    callbacksRef.current.onInteraction?.("halo-tapped");
  };

  gestureExecutorRef.current = (id: DoodleGestureId) => {
    const p = physicsRef.current;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;

    if (entranceRef.current.active) {
      entranceRef.current.active = false;
      hasPlayedInitialEntrance = true;
    }

    if (id === "double-touch") {
      lastSlamTriggerRef.current = 0;
      triggerDoubleAction();
      return;
    }

    if (id === "rub") {
      triggerRub();
      return;
    }

    if (id === "halo-spin") {
      haloGestureRef.current.lastJoyTriggerAt = 0;
      haloSpinRef.current.vel = 28;
      haloSpinRef.current.tilt = 18;
      triggerHaloJoy(28);
      return;
    }

    if (id === "circle") {
      p.dizzySwirl = 1;
      if (
        propsRef.current.companionMode === "angels-demons" &&
        !clashSeqRef.current.active
      ) {
        clashSeqRef.current = {
          active: true,
          age: 0,
          clashSoundFired: false,
          lightningSoundFired: false,
          godX: Math.max(84, vw * 0.24),
          godY: -80,
          demonX: Math.min(vw - 84, vw * 0.76),
          demonY: -80,
          clashX: vw * 0.5,
          clashY: vh * 0.42,
          seed: Math.random() * 1000,
          particleAccum: 0,
        };
        soundEffects.playHeavenHellDescent();
      } else {
        soundEffects.playDoodleDizzy();
      }
      callbacksRef.current.onDizzy?.();
      callbacksRef.current.onInteraction?.("circled");
      return;
    }

    if (id === "boop") {
      triggerBoop();
      return;
    }

    if (id === "tickle") {
      triggerTickle();
      return;
    }

    if (id === "heart") {
      triggerLove();
      return;
    }

    if (id === "swipe-up") {
      triggerBoost();
      return;
    }

    if (id === "lullaby") {
      triggerSleepy();
      return;
    }

    if (id === "triple-tap") {
      triggerTripleParty();
      return;
    }

    if (id === "cheek-poke") {
      triggerCheekPoke(Math.random() > 0.5 ? 1 : -1);
      return;
    }

    if (id === "swipe-left") {
      triggerSwipeLeft();
      return;
    }

    if (id === "swipe-right") {
      triggerSwipeRight();
      return;
    }

    if (id === "diagonal-fling") {
      triggerDiagonalFling();
      return;
    }

    if (id === "right-click") {
      triggerRightClickBlessing();
      return;
    }

    if (id === "wheel-up") {
      triggerWheelLevitate();
      return;
    }

    if (id === "wheel-down") {
      triggerWheelFocus();
      return;
    }

    if (id === "deep-breath") {
      triggerDeepBreath();
      return;
    }

    if (id === "halo-tap") {
      triggerHaloCrown();
      return;
    }

    if (id === "boundary-hit") {
      const isAD = propsRef.current.companionMode === "angels-demons";
      const split = splitRef.current;
      if (isAD && split.phase === "unified") {
        const wallX = p.x < vw * 0.5 ? 64 : Math.max(100, vw - 64);
        const wallY = p.y;
        const cx = vw * 0.5;
        const cy = vh * 0.5;
        const dxCenter = cx - wallX;
        const dyCenter = cy - wallY;
        const len = Math.max(1, Math.hypot(dxCenter, dyCenter));
        const dirX = dxCenter / len;
        const dirY = dyCenter / len;
        const perpX = -dirY;
        const perpY = dirX;

        split.phase = "separating";
        split.age = 0;
        split.wallX = wallX;
        split.wallY = wallY;
        split.sepAngelX = Math.min(vw - 64, Math.max(64, wallX + dirX * 92 + perpX * 68));
        split.sepAngelY = Math.min(vh - 64, Math.max(64, wallY + dirY * 92 + perpY * 68));
        split.sepDemonX = Math.min(vw - 64, Math.max(64, wallX + dirX * 92 - perpX * 68));
        split.sepDemonY = Math.min(vh - 64, Math.max(64, wallY + dirY * 92 - perpY * 68));
        split.angelX = wallX;
        split.angelY = wallY;
        split.demonX = wallX;
        split.demonY = wallY;
        split.angelTrail = [];
        split.demonTrail = [];
        split.particleAccum = 0;
        soundEffects.playAngelDemonSplit();
        callbacksRef.current.onBoundaryHit?.();
        callbacksRef.current.onInteraction?.("boundary-hit");
        ripplesRef.current.push(
          { x: wallX, y: wallY, radius: 18, maxRadius: 96, alpha: 0.78, hue: 44 },
          { x: wallX, y: wallY, radius: 10, maxRadius: 72, alpha: 0.72, hue: 355 }
        );
      } else {
        p.sadWobble = 1;
        p.scaleX = 0.78;
        p.scaleY = 1.22;
        soundEffects.playDoodleSad();
        callbacksRef.current.onBoundaryHit?.();
        callbacksRef.current.onInteraction?.("boundary-hit");
        ripplesRef.current.push({
          x: p.x,
          y: p.y,
          radius: 16,
          maxRadius: 76,
          alpha: 0.65,
          hue: 214,
        });
      }
    }
  };

  const handleHaloPointerDown = (e: React.PointerEvent<SVGEllipseElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (entranceRef.current.active) {
      entranceRef.current.active = false;
      hasPlayedInitialEntrance = true;
    }
    const hg = haloGestureRef.current;
    const now = performance.now();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    hg.active = true;
    hg.pointerId = e.pointerId;
    hg.startX = e.clientX;
    hg.startY = e.clientY;
    hg.lastX = e.clientX;
    hg.lastY = e.clientY;
    hg.lastTime = now;
    hg.instVel = 0;
    hg.totalDist = 0;
    haloSpinRef.current.lift = Math.max(haloSpinRef.current.lift, 3.5);
    setIsHaloGrabbing(true);
  };

  const handleHaloPointerMove = (e: React.PointerEvent<SVGEllipseElement>) => {
    const hg = haloGestureRef.current;
    const hSpin = haloSpinRef.current;
    const now = performance.now();

    if (hg.active && hg.pointerId === e.pointerId) {
      e.stopPropagation();
      const dx = e.clientX - hg.lastX;
      const dy = e.clientY - hg.lastY;
      const dtSec = Math.max(0.008, (now - hg.lastTime) / 1000);
      const step = Math.hypot(dx, dy);

      if (step > 0.5) {
        const deltaAngle = dx * 0.16 - dy * 0.11;
        const sampleVel = deltaAngle / dtSec;
        hg.instVel = hg.instVel * 0.45 + sampleVel * 0.55;
        hSpin.angle += deltaAngle;
        hSpin.vel = Math.max(-44, Math.min(44, hg.instVel));
        hSpin.tilt = Math.max(-26, Math.min(26, dx * 1.4));
        hg.totalDist += step;

        if (hg.totalDist > 12) {
          triggerHaloJoy(hSpin.vel || 24);
        }
      }

      hg.lastX = e.clientX;
      hg.lastY = e.clientY;
      hg.lastTime = now;
      return;
    }

    // Also allow a quick brush/flick across the halo without clicking
    if (!gestureRef.current.pointerDown && hg.hoverLastTime > 0) {
      const dx = e.clientX - hg.hoverLastX;
      const dy = e.clientY - hg.hoverLastY;
      const dtSec = Math.max(0.008, (now - hg.hoverLastTime) / 1000);
      const dist = Math.hypot(dx, dy);
      const speed = dist / dtSec;
      if (speed > 480 && dist > 8 && now - hg.lastJoyTriggerAt > 650) {
        const dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : -1) : (dy >= 0 ? 1 : -1);
        const flickVel = dir * Math.min(36, Math.max(20, speed * 0.032));
        hSpin.vel = flickVel;
        hSpin.tilt = dir * 18;
        triggerHaloJoy(flickVel);
      }
    }
    hg.hoverLastX = e.clientX;
    hg.hoverLastY = e.clientY;
    hg.hoverLastTime = now;
  };

  const endHaloSpin = (e: React.PointerEvent<SVGEllipseElement>) => {
    const hg = haloGestureRef.current;
    if (!hg.active || hg.pointerId !== e.pointerId) return;
    e.stopPropagation();

    hg.active = false;
    hg.pointerId = -1;
    setIsHaloGrabbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const hSpin = haloSpinRef.current;
    if (Math.abs(hg.instVel) > 6 || hg.totalDist > 10) {
      hSpin.vel =
        Math.abs(hg.instVel) > 6
          ? Math.max(-44, Math.min(44, hg.instVel * 1.28))
          : (Math.random() > 0.5 ? 1 : -1) * 26;
      triggerHaloJoy(hSpin.vel);
    } else {
      triggerHaloCrown();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button === 2) return;
    if (entranceRef.current.active) {
      entranceRef.current.active = false;
      hasPlayedInitialEntrance = true;
    }
    const g = gestureRef.current;
    const p = physicsRef.current;
    const now = performance.now();

    if (g.singleTapTimer) {
      window.clearTimeout(g.singleTapTimer);
      g.singleTapTimer = null;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - (rect.left + rect.width * 0.5);

    if (g.tapStreak === 2 && now - g.lastTapTime < 400) {
      g.tapStreak = 0;
      g.lastTapTime = 0;
      if (g.holdTimer) {
        window.clearTimeout(g.holdTimer);
        g.holdTimer = null;
      }
      if (g.loveHoldTimer) {
        window.clearTimeout(g.loveHoldTimer);
        g.loveHoldTimer = null;
      }
      if (g.breathHoldTimer) {
        window.clearTimeout(g.breathHoldTimer);
        g.breathHoldTimer = null;
      }
      triggerTripleParty();
      return;
    }

    if (now - g.lastTapTime < 340) {
      g.tapStreak = 2;
      g.lastTapTime = now;
      if (g.holdTimer) {
        window.clearTimeout(g.holdTimer);
        g.holdTimer = null;
      }
      if (g.loveHoldTimer) {
        window.clearTimeout(g.loveHoldTimer);
        g.loveHoldTimer = null;
      }
      if (g.breathHoldTimer) {
        window.clearTimeout(g.breathHoldTimer);
        g.breathHoldTimer = null;
      }
      triggerDoubleAction();
      return;
    }
    g.tapStreak = 1;
    g.lastTapTime = now;
    g.downRelX = relX;

    e.currentTarget.setPointerCapture(e.pointerId);
    g.pointerDown = true;
    g.pointerId = e.pointerId;
    g.pointerDownTime = now;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    g.prevDx = 0;
    g.prevDy = 0;
    g.reversals = 0;
    g.tickleReversals = 0;
    g.tickleWindowStart = now;
    g.lastTickleMoveAt = now;
    g.peakUpVy = 0;
    g.peakDownVy = 0;
    g.peakLeftVx = 0;
    g.peakRightVx = 0;
    g.rubDistance = 0;
    g.hasMovedFar = false;
    g.hasDragHeading = false;
    g.circleAngleAccum = 0;
    g.circleDistance = 0;

    p.isDragging = true;
    p.dragOffsetX = p.x - e.clientX;
    p.dragOffsetY = p.y - e.clientY;
    p.dragTargetX = p.x;
    p.dragTargetY = p.y;
    p.lastPointerX = e.clientX;
    p.lastPointerY = e.clientY;
    p.lastPointerTime = now;
    p.pointerVx = 0;
    p.pointerVy = 0;
    p.scaleX = 1.08;
    p.scaleY = 0.92;
    setIsDraggingUI(true);
    soundEffects.playDoodleGrab();
    callbacksRef.current.onDragStart?.();
    callbacksRef.current.onInteraction?.("dragging");

    if (g.holdTimer) window.clearTimeout(g.holdTimer);
    g.holdTimer = window.setTimeout(() => {
      if (g.pointerDown && !g.hasMovedFar) {
        triggerRub();
      }
    }, 240);

    if (g.loveHoldTimer) window.clearTimeout(g.loveHoldTimer);
    g.loveHoldTimer = window.setTimeout(() => {
      if (g.pointerDown && !g.hasMovedFar) {
        triggerLove();
      }
    }, 950);

    if (g.breathHoldTimer) window.clearTimeout(g.breathHoldTimer);
    g.breathHoldTimer = window.setTimeout(() => {
      if (g.pointerDown && !g.hasMovedFar) {
        triggerDeepBreath();
      }
    }, 1900);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    const p = physicsRef.current;
    const now = performance.now();

    if (g.pointerDown && g.pointerId === e.pointerId) {
      const dx = e.clientX - g.lastX;
      const dy = e.clientY - g.lastY;
      const distFromStart = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

      if (distFromStart > 16) g.hasMovedFar = true;
      const stepDist = Math.hypot(dx, dy);

      if (stepDist > 3.5) {
        const heading = Math.atan2(dy, dx);
        if (g.hasDragHeading) {
          const dAngle = Math.atan2(
            Math.sin(heading - g.lastDragHeading),
            Math.cos(heading - g.lastDragHeading)
          );
          if (Math.abs(dAngle) < 2.1) {
            if (
              g.circleAngleAccum !== 0 &&
              Math.sign(dAngle) !== Math.sign(g.circleAngleAccum) &&
              Math.abs(dAngle) > 0.42
            ) {
              g.circleAngleAccum *= 0.3;
              g.circleDistance *= 0.3;
            }
            g.circleAngleAccum += dAngle;
            g.circleDistance += stepDist;
          }
        }
        g.lastDragHeading = heading;
        g.hasDragHeading = true;

        if (
          Math.abs(g.circleAngleAccum) >= Math.PI * 2.25 &&
          g.circleDistance >= 240 &&
          now - g.lastDizzyTrigger > 1200
        ) {
          g.lastDizzyTrigger = now;
          g.circleAngleAccum = 0;
          g.circleDistance = 0;
          g.reversals = 0;
          g.rubDistance = 0;
          p.dizzySwirl = 1;

          if (propsRef.current.companionMode === "angels-demons" && !clashSeqRef.current.active) {
            p.isDragging = false;
            g.pointerDown = false;
            setIsDraggingUI(false);
            clashSeqRef.current = {
              active: true,
              age: 0,
              clashSoundFired: false,
              lightningSoundFired: false,
              godX: Math.max(84, window.innerWidth * 0.24),
              godY: -80,
              demonX: Math.min(window.innerWidth - 84, window.innerWidth * 0.76),
              demonY: -80,
              clashX: window.innerWidth * 0.5,
              clashY: window.innerHeight * 0.42,
              seed: Math.random() * 1000,
              particleAccum: 0,
            };
            soundEffects.playHeavenHellDescent();
          } else {
            soundEffects.playDoodleDizzy();
          }

          callbacksRef.current.onDizzy?.();
          callbacksRef.current.onInteraction?.("circled");
        }
      }

      if (stepDist > 1.5) {
        if (now - g.lastTickleMoveAt > 480 || now - g.tickleWindowStart > 1200) {
          g.tickleReversals = 0;
          g.tickleWindowStart = now;
        }
        g.lastTickleMoveAt = now;

        const dot = dx * g.prevDx + dy * g.prevDy;
        const isReversal =
          dot < -1.5 || dx * g.prevDx < -1.5 || dy * g.prevDy < -1.5;
        if (isReversal) {
          g.reversals += 1;
          g.tickleReversals += 1;
        }
        g.rubDistance += stepDist;
        g.prevDx = dx;
        g.prevDy = dy;
      }

      if (
        g.tickleReversals >= 4 &&
        Math.abs(g.circleAngleAccum) < 2.2 &&
        now - g.lastTickleTrigger > 1000
      ) {
        g.lastTickleTrigger = now;
        g.lastRubTrigger = now;
        g.tickleReversals = 0;
        g.tickleWindowStart = now;
        g.reversals = 0;
        g.rubDistance = 0;
        triggerTickle();
      } else if (
        (g.reversals >= 2 || (g.rubDistance > 32 && !g.hasMovedFar)) &&
        Math.abs(g.circleAngleAccum) < 2.2 &&
        now - g.lastRubTrigger > 450 &&
        now - g.lastTickleTrigger > 1100
      ) {
        g.lastRubTrigger = now;
        g.reversals = 0;
        g.rubDistance = 0;
        triggerRub();
      }

      p.dragTargetX = e.clientX + p.dragOffsetX;
      p.dragTargetY = e.clientY + p.dragOffsetY;

      const dt = Math.max(0.008, (now - p.lastPointerTime) / 1000);
      p.pointerVx = (e.clientX - p.lastPointerX) / dt;
      p.pointerVy = (e.clientY - p.lastPointerY) / dt;
      if (p.pointerVy < g.peakUpVy) g.peakUpVy = p.pointerVy;
      if (p.pointerVy > g.peakDownVy) g.peakDownVy = p.pointerVy;
      if (p.pointerVx < g.peakLeftVx) g.peakLeftVx = p.pointerVx;
      if (p.pointerVx > g.peakRightVx) g.peakRightVx = p.pointerVx;
      p.lastPointerX = e.clientX;
      p.lastPointerY = e.clientY;
      p.lastPointerTime = now;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      return;
    }

    const dx = e.clientX - g.hoverLastX;
    const dy = e.clientY - g.hoverLastY;
    if (now - g.hoverLastReset > 700) {
      g.hoverReversals = 0;
      g.hoverDistance = 0;
      g.hoverLastReset = now;
    }
    if (now - g.hoverLastMoveAt > 480 || now - g.hoverTickleWindowStart > 1200) {
      g.hoverTickleReversals = 0;
      g.hoverTickleWindowStart = now;
      if (now - g.hoverLastMoveAt > 480) {
        g.hoverPrevDx = 0;
        g.hoverPrevDy = 0;
      }
    }
    const step = Math.hypot(dx, dy);
    if (step > 1.5 && step < 160) {
      g.hoverLastMoveAt = now;
      if (dx * g.hoverPrevDx < -2 || dy * g.hoverPrevDy < -2) {
        g.hoverReversals += 1;
        g.hoverTickleReversals += 1;
      }
      g.hoverDistance += step;
      g.hoverPrevDx = dx;
      g.hoverPrevDy = dy;
      if (
        g.hoverTickleReversals >= 4 &&
        now - g.lastTickleTrigger > 1000
      ) {
        g.lastTickleTrigger = now;
        g.lastRubTrigger = now;
        g.hoverTickleReversals = 0;
        g.hoverTickleWindowStart = now;
        g.hoverReversals = 0;
        g.hoverDistance = 0;
        triggerTickle();
      } else if (
        g.hoverReversals >= 2 &&
        g.hoverDistance > 36 &&
        now - g.lastRubTrigger > 600 &&
        now - g.lastTickleTrigger > 1100
      ) {
        g.lastRubTrigger = now;
        g.hoverReversals = 0;
        g.hoverDistance = 0;
        triggerRub();
      }
    }
    g.hoverLastX = e.clientX;
    g.hoverLastY = e.clientY;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    const p = physicsRef.current;
    if (!g.pointerDown || g.pointerId !== e.pointerId) return;

    const now = performance.now();
    const heldMs = now - g.pointerDownTime;
    const wasQuickTap = !g.hasMovedFar && heldMs < 230;
    const dragDx = e.clientX - g.startX;
    const dragDy = e.clientY - g.startY;

    g.pointerDown = false;
    g.pointerId = -1;
    if (g.holdTimer) {
      window.clearTimeout(g.holdTimer);
      g.holdTimer = null;
    }
    if (g.loveHoldTimer) {
      window.clearTimeout(g.loveHoldTimer);
      g.loveHoldTimer = null;
    }
    if (g.breathHoldTimer) {
      window.clearTimeout(g.breathHoldTimer);
      g.breathHoldTimer = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    p.isDragging = false;
    p.vx = Math.max(-680, Math.min(680, p.pointerVx * 0.58));
    p.vy = Math.max(-620, Math.min(620, p.pointerVy * 0.58));
    if (Math.hypot(p.vx, p.vy) > 105) {
      p.thrownUntil = now + 2800;
    }
    setIsDraggingUI(false);

    const isDiagonalFling =
      Math.abs(dragDx) > 34 &&
      Math.abs(dragDy) > 34 &&
      Math.hypot(p.vx, p.vy) > 220 &&
      Math.min(Math.abs(dragDx), Math.abs(dragDy)) /
        Math.max(Math.abs(dragDx), Math.abs(dragDy)) >
        0.45;

    const isUpwardFlick =
      !isDiagonalFling &&
      (p.vy < -210 || (g.peakUpVy < -380 && p.vy < 40)) &&
      dragDy < -36 &&
      Math.abs(dragDy) >= Math.abs(dragDx) * 0.85;

    const isLeftFlick =
      !isDiagonalFling &&
      !isUpwardFlick &&
      (p.vx < -200 || (g.peakLeftVx < -360 && p.vx < 40)) &&
      dragDx < -36 &&
      Math.abs(dragDx) >= Math.abs(dragDy) * 1.1;

    const isRightFlick =
      !isDiagonalFling &&
      !isUpwardFlick &&
      (p.vx > 200 || (g.peakRightVx > 360 && p.vx > -40)) &&
      dragDx > 36 &&
      Math.abs(dragDx) >= Math.abs(dragDy) * 1.1;

    const isLullabyGentleDown =
      !isUpwardFlick &&
      !isDiagonalFling &&
      !isLeftFlick &&
      !isRightFlick &&
      g.circleDistance < 220 &&
      now - g.lastTickleTrigger > 900 &&
      ((dragDy >= 24 &&
        Math.abs(dragDx) <= Math.max(80, dragDy * 0.95) &&
        Math.abs(p.vx) < 220 &&
        p.vy > -60 &&
        p.vy < 480 &&
        g.peakDownVy < 950) ||
        (p.vy >= 55 &&
          p.vy <= 420 &&
          Math.abs(p.vx) < 160 &&
          dragDy > 12));

    if (wasQuickTap) {
      g.singleTapTimer = window.setTimeout(() => {
        g.singleTapTimer = null;
        g.tapStreak = 0;
        if (Math.abs(g.downRelX) > 14) {
          triggerCheekPoke(Math.sign(g.downRelX));
        } else {
          triggerBoop();
        }
      }, 260);
    } else if (isDiagonalFling) {
      triggerDiagonalFling();
    } else if (isUpwardFlick) {
      triggerBoost();
    } else if (isLeftFlick) {
      triggerSwipeLeft();
    } else if (isRightFlick) {
      triggerSwipeRight();
    } else if (isLullabyGentleDown) {
      triggerSleepy();
    } else {
      soundEffects.playDoodleRelease();
      callbacksRef.current.onDragEnd?.();
      callbacksRef.current.onInteraction?.("floating");
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (gestureRef.current.singleTapTimer) {
      window.clearTimeout(gestureRef.current.singleTapTimer);
      gestureRef.current.singleTapTimer = null;
    }
    triggerDoubleAction();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (entranceRef.current.active) {
      entranceRef.current.active = false;
      hasPlayedInitialEntrance = true;
    }
    triggerRightClickBlessing();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const g = gestureRef.current;
    const now = performance.now();
    if (now - g.lastWheelTrigger < 550) return;
    if (e.deltaY < -6) {
      g.lastWheelTrigger = now;
      triggerWheelLevitate();
    } else if (e.deltaY > 6) {
      g.lastWheelTrigger = now;
      triggerWheelFocus();
    }
  };

  // Visual theme tokens across all 16 expressions
  const isAngry = expression === "angry";
  const isSad = expression === "sad";
  const isDizzy = expression === "dizzy";
  const isZenSerene =
    isZenMode &&
    !isListening &&
    !isSpeaking &&
    !isAngry &&
    !isSad &&
    !isDizzy;
  const isCalm = expression === "calm" || isZenSerene;
  const isExcited = expression === "excited";
  const isCurious = expression === "curious";
  const isEmpathetic = expression === "empathetic";
  const isSurprised = expression === "surprised";
  const isPlayful = expression === "playful";
  const isProud = expression === "proud";
  const isLove = expression === "love";
  const isSleepy = expression === "sleepy";
  const isFocused = expression === "focused";
  const isShy = expression === "shy";
  const isJoyous = expression === "joyous";

  const isAngelsDemons = companionMode === "angels-demons";
  const haloStroke = isAngelsDemons
    ? activeTimeTheme.angelHaloStroke
    : isJoyous
      ? "#FDE047"
      : isAngry
        ? "#FB7185"
        : isLove
          ? "#F472B6"
          : isProud
            ? "#FBBF24"
            : isDizzy
              ? "#A78BFA"
              : isSad
                ? "#60A5FA"
                : activeTimeTheme.haloStroke;

  const haloGlowColor = isAngelsDemons
    ? activeTimeTheme.angelHaloGlow
    : isJoyous
      ? "rgba(253, 224, 71, 0.92)"
      : isAngry
        ? "rgba(251, 113, 133, 0.72)"
        : isLove
          ? "rgba(244, 114, 182, 0.75)"
          : isProud
            ? "rgba(251, 191, 36, 0.78)"
            : isDizzy
              ? "rgba(167, 139, 250, 0.72)"
              : isSad
                ? "rgba(96, 165, 250, 0.62)"
                : activeTimeTheme.haloGlowColor;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      e.touches.length >= 2 &&
      propsRef.current.companionMode === "angels-demons"
    ) {
      e.stopPropagation();
      triggerDoubleAction();
    }
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-30"
      />

      <div
        ref={doodleWrapperRef}
        role="button"
        tabIndex={0}
        aria-label={
          isAngelsDemons
            ? `The Angels And Demons companion, currently feeling ${expression}. Drag and throw to boundaries to separate and reunite, or double-click to slam staff.`
            : `The Angels Tec AI companion, currently feeling ${expression}. Drag to move, rub to calm, or double-tap.`
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onTouchStart={handleTouchStart}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRub();
          }
        }}
        className={`fixed top-0 left-0 z-40 select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full ${
          isDraggingUI ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{
          width: "86px",
          height: "102px",
          willChange: "transform",
          opacity: isIntroActive ? 0 : undefined,
          pointerEvents: isIntroActive ? "none" : undefined,
          transform: shouldPlayEntranceOnMount
            ? `translate3d(${initTargetX - 38}px, -92px, 0) translate(-50%, -50%)`
            : undefined,
        }}
      >
        <svg
          viewBox="-70 -85 140 165"
          className={`w-full h-full overflow-visible ${
            isAngelsDemons
              ? "drop-shadow-[0_14px_24px_rgba(180,83,9,0.34)]"
              : "drop-shadow-[0_14px_24px_rgba(10,92,180,0.28)]"
          }`}
        >
          <defs>
            {/* Standard Angels Tec water gradient */}
            <radialGradient id="dropletBodyGrad" cx="34%" cy="24%" r="76%">
              <stop offset="0%" stopColor={isAngry ? "#93C5FD" : "#C4F1FF"} />
              <stop offset="22%" stopColor={isAngry ? "#60A5FA" : "#60CFFF"} />
              <stop offset="56%" stopColor={isAngry ? "#2563EB" : "#0F87F5"} />
              <stop offset="86%" stopColor={isAngry ? "#1E3A8A" : "#094EB8"} />
              <stop offset="100%" stopColor="#062E75" />
            </radialGradient>

            {/* God-Angel celestial golden-ivory gradient (left half) */}
            <radialGradient id="godAngelBodyGrad" cx="28%" cy="24%" r="80%">
              <stop offset="0%" stopColor="#FFFDF7" />
              <stop offset="26%" stopColor="#FEF08A" />
              <stop offset="60%" stopColor="#F59E0B" />
              <stop offset="90%" stopColor="#B45309" />
              <stop offset="100%" stopColor="#78350F" />
            </radialGradient>

            {/* Demon obsidian-crimson gradient (right half) */}
            <radialGradient id="demonBodyGrad" cx="70%" cy="28%" r="82%">
              <stop offset="0%" stopColor="#FCA5A5" />
              <stop offset="25%" stopColor="#EF4444" />
              <stop offset="60%" stopColor="#991B1B" />
              <stop offset="88%" stopColor="#450A0A" />
              <stop offset="100%" stopColor="#1A0406" />
            </radialGradient>

            {/* Half-body clip paths for God-Angel (left) & Demon (right) aligned along the curving crack */}
            <clipPath id="angelHalfClip">
              <path d="M 0 -95 L 0 -42 C -10 -22, 11 -6, -4 12 C -12 25, 9 43, 0 59 L 0 95 L -85 95 L -85 -95 Z" />
            </clipPath>
            <clipPath id="demonHalfClip">
              <path d="M 0 -95 L 0 -42 C -10 -22, 11 -6, -4 12 C -12 25, 9 43, 0 59 L 0 95 L 85 95 L 85 -95 Z" />
            </clipPath>

            {/* Subsurface luminous caustic belly glow */}
            <radialGradient id="causticBellyGrad" cx="52%" cy="74%" r="48%">
              <stop offset="0%" stopColor="rgba(165, 243, 252, 0.72)" />
              <stop offset="55%" stopColor="rgba(56, 189, 248, 0.34)" />
              <stop offset="100%" stopColor="rgba(14, 165, 233, 0)" />
            </radialGradient>

            <linearGradient id="dropletRimGlow" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(255, 255, 255, 0.85)" />
              <stop offset="45%" stopColor="rgba(186, 230, 253, 0.45)" />
              <stop offset="100%" stopColor="rgba(125, 211, 252, 0.78)" />
            </linearGradient>

            <linearGradient id="waterShine" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(255, 255, 255, 0.94)" />
              <stop offset="65%" stopColor="rgba(255, 255, 255, 0.35)" />
              <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
            </linearGradient>

            <radialGradient id="orbitalBallGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor={isAngelsDemons ? "#FDE047" : "#BAE6FD"} />
              <stop offset="100%" stopColor={isAngelsDemons ? "#D97706" : "#0284C7"} />
            </radialGradient>

            <radialGradient id="demonOrbGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FED7AA" />
              <stop offset="45%" stopColor="#EF4444" />
              <stop offset="100%" stopColor="#7F1D1D" />
            </radialGradient>

            <linearGradient id="godStaffShaft" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="50%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>

            <filter id="haloGlow" x="-50%" y="-80%" width="200%" height="260%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {isListening && (
            <ellipse
              cx="0"
              cy="4"
              rx="50"
              ry="56"
              fill="none"
              stroke={
                isAngelsDemons
                  ? "rgba(251, 191, 36, 0.42)"
                  : "rgba(56, 189, 248, 0.35)"
              }
              strokeWidth="2.5"
              className="animate-pulse"
            />
          )}

          {/* Subtle tilted orbital path back arc behind the droplet */}
          <g transform="translate(0 5) rotate(-12)">
            <ellipse
              cx="0"
              cy="0"
              rx="56"
              ry="17"
              fill="none"
              stroke={
                isAngelsDemons
                  ? "rgba(245, 158, 11, 0.32)"
                  : "rgba(56, 189, 248, 0.28)"
              }
              strokeWidth="1.3"
              strokeDasharray="3 4"
            />
          </g>

          {/* Back pass for 2 side-orbiting balls */}
          <g ref={sideBallABackRef} style={{ display: "none" }}>
            <circle
              cx="0"
              cy="0"
              r="6"
              fill="url(#orbitalBallGrad)"
              stroke="#FEF08A"
              strokeWidth="1"
              opacity="0.82"
            />
          </g>
          <g ref={sideBallBBackRef} style={{ display: "none" }}>
            <circle
              cx="0"
              cy="0"
              r="6"
              fill={isAngelsDemons ? "url(#demonOrbGrad)" : "url(#orbitalBallGrad)"}
              stroke={isAngelsDemons ? "#FCA5A5" : "#E0F2FE"}
              strokeWidth="1"
              opacity="0.82"
            />
          </g>

          {/* Angels & Demons Wing & Tail Silhouettes Behind Body */}
          {isAngelsDemons && (
            <>
              {/* Left God-Angel Feathered Wing */}
              <g filter="url(#haloGlow)">
                <path
                  d="M -32 -14 C -54 -38, -76 -36, -78 -14 C -68 -14, -56 -10, -45 -2 C -62 -4, -74 2, -72 14 C -58 14, -46 12, -37 18 C -52 22, -58 30, -52 38 C -40 34, -33 24, -29 14 Z"
                  fill="#FFFBEB"
                  stroke="#F59E0B"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M -36 -6 C -52 -20, -64 -20, -68 -12 M -35 4 C -50 -2, -62 0, -64 9"
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </g>

              {/* Right Demon Bat Wing + Pointed Tail */}
              <g>
                <path
                  d="M 32 -12 C 52 -38, 76 -34, 78 -12 C 67 -14, 62 -4, 66 8 C 56 4, 49 12, 54 24 C 45 18, 38 22, 34 32 L 29 12 Z"
                  fill="#7F1D1D"
                  stroke="#EF4444"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M 33 -8 L 72 -16 M 34 2 L 62 6 M 33 10 L 50 20"
                  stroke="#1C0709"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M 24 38 C 44 46, 56 32, 52 18"
                  fill="none"
                  stroke="#991B1B"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d="M 52 18 L 46 25 L 55 24 L 58 14 Z"
                  fill="#EF4444"
                  stroke="#450A0A"
                  strokeWidth="1"
                />
              </g>
            </>
          )}

          {/* Glowing Halo (Full in Angels Tec, Left God Crown-Halo + Right Demon Horn in Angels & Demons) */}
          <g ref={haloGroupRef} filter="url(#haloGlow)">
            <g className={isHaloShimmering ? "halo-shimmer" : undefined}>
              <circle
                ref={haloBallBackRef}
                cx="25"
                cy="-58"
                r="3.6"
                fill="url(#orbitalBallGrad)"
                stroke="#FFFFFF"
                strokeWidth="0.9"
                style={{ display: "none" }}
              />
              <g ref={haloSpinGroupRef}>
                {isAngelsDemons ? (
                  <g clipPath="url(#angelHalfClip)">
                    {/* God-Side Golden Sunburst Crown + Left Half Halo shifted by time-of-day */}
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke={activeTimeTheme.angelHaloGlow}
                      strokeWidth="6.5"
                      className="transition-all duration-700"
                    />
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke={activeTimeTheme.angelHaloStroke}
                      strokeWidth="3.2"
                      className="transition-all duration-700"
                    />
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke={activeTimeTheme.haloInnerTint}
                      strokeWidth="1.2"
                    />
                    {/* Godly solar crown spikes */}
                    <path
                      d="M -22 -46 L -28 -61 L -15 -51 L -12 -67 L -4 -53 L 0 -70"
                      fill="none"
                      stroke={activeTimeTheme.angelHaloStroke}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                ) : (
                  <>
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke={haloGlowColor}
                      strokeWidth="6.5"
                      opacity="0.55"
                      className="transition-all duration-300"
                    />
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke={haloStroke}
                      strokeWidth="3.2"
                      className="transition-all duration-300"
                    />
                    <ellipse
                      cx="0"
                      cy="-58"
                      rx={isListening ? 27 : 25}
                      ry="7.2"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                      opacity="0.88"
                    />
                    {/* Motion-glint dash ring visible while halo is spinning */}
                    <ellipse
                      ref={haloSpinArcRef}
                      cx="0"
                      cy="-58"
                      rx="28.5"
                      ry="9.4"
                      fill="none"
                      stroke="#FFFBEB"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeDasharray="16 26"
                      style={{ opacity: 0 }}
                    />
                    {isHaloShimmering && (
                      <ellipse
                        cx="0"
                        cy="-58"
                        rx="28"
                        ry="8.4"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        className="halo-shimmer-ring"
                      />
                    )}
                  </>
                )}
              </g>
              {/* Demon-Side Curved Obsidian Horn stays anchored when angelic halo spins */}
              {isAngelsDemons && (
                <>
                  <path
                    d="M 11 -39 C 16 -54, 29 -64, 34 -72 C 31 -56, 26 -45, 22 -35 Z"
                    fill="#450A0A"
                    stroke="#F87171"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 16 -43 C 21 -52, 26 -58, 30 -64"
                    fill="none"
                    stroke="#FCA5A5"
                    strokeWidth="1.1"
                    strokeLinecap="round"
                  />
                </>
              )}
              <circle
                ref={haloBallFrontRef}
                cx="25"
                cy="-58"
                r="4.2"
                fill="url(#orbitalBallGrad)"
                stroke="#FFFFFF"
                strokeWidth="1"
              />
              {/* Generous mouse/touch hit target to flick or spin the halo */}
              <ellipse
                cx="0"
                cy="-58"
                rx="38"
                ry="20"
                fill="transparent"
                onPointerDown={handleHaloPointerDown}
                onPointerMove={handleHaloPointerMove}
                onPointerUp={endHaloSpin}
                onPointerCancel={endHaloSpin}
                onDoubleClick={(e) => e.stopPropagation()}
                style={{
                  pointerEvents: "all",
                  cursor: isHaloGrabbing ? "grabbing" : "grab",
                  touchAction: "none",
                }}
              />
            </g>
          </g>

          {/* Droplet Body: Unified Blue Water OR Half God-Angel / Half Demon */}
          {isAngelsDemons ? (
            <>
              <path
                d="M 0 -42 C 33 -42, 47 -15, 41 11 C 35 33, 14 48, 0 60 C -14 48, -35 33, -41 11 C -47 -15, -33 -42, 0 -42 Z"
                fill="url(#godAngelBodyGrad)"
                clipPath="url(#angelHalfClip)"
              />
              <path
                d="M 0 -42 C 33 -42, 47 -15, 41 11 C 35 33, 14 48, 0 60 C -14 48, -35 33, -41 11 C -47 -15, -33 -42, 0 -42 Z"
                fill="url(#demonBodyGrad)"
                clipPath="url(#demonHalfClip)"
              />
              {/* Radiant God-Demon Rim & Center Fusion Seam */}
              <path
                d="M 0 -42 C -33 -42, -47 -15, -41 11 C -35 33, -14 48, 0 60"
                fill="none"
                stroke="#FDE047"
                strokeWidth="2"
              />
              <path
                d="M 0 -42 C 33 -42, 47 -15, 41 11 C 35 33, 14 48, 0 60"
                fill="none"
                stroke="#EF4444"
                strokeWidth="2"
              />
              {/* Single Smooth Curving Center Crack Between God-Angel and Demon Halves (no branches) */}
              <g>
                {/* Soft rift aura along the single curve */}
                <path
                  d="M 0 -42 C -10 -22, 11 -6, -4 12 C -12 25, 9 43, 0 59"
                  fill="none"
                  stroke="#FDE047"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  opacity="0.3"
                />
                {/* Deep dark single curving fissure */}
                <path
                  d="M 0 -42 C -10 -22, 11 -6, -4 12 C -12 25, 9 43, 0 59"
                  fill="none"
                  stroke="#1C0709"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                {/* Glowing energy core inside the single curve */}
                <path
                  d="M 0 -42 C -10 -22, 11 -6, -4 12 C -12 25, 9 43, 0 59"
                  fill="none"
                  stroke="#FFFBEB"
                  strokeWidth="1.05"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              </g>
            </>
          ) : (
            <>
              <path
                d="M 0 -42 C 33 -42, 47 -15, 41 11 C 35 33, 14 48, 0 60 C -14 48, -35 33, -41 11 C -47 -15, -33 -42, 0 -42 Z"
                fill="url(#dropletBodyGrad)"
                stroke="url(#dropletRimGlow)"
                strokeWidth="1.8"
              />
              <path
                d="M -30 14 C -24 34, -9 48, 0 57 C 9 48, 24 34, 30 14 C 15 26, -15 26, -30 14 Z"
                fill="url(#causticBellyGrad)"
              />
              <g fill="rgba(224, 242, 254, 0.55)">
                <circle cx="-18" cy="22" r="2.2" />
                <circle cx="19" cy="25" r="1.7" />
                <circle cx="-5" cy="37" r="1.4" />
                <circle cx="26" cy="11" r="1.3" />
              </g>
            </>
          )}

          {/* Crisp Glassy Specular Highlights */}
          <path
            d="M -27 -26 C -18 -35, -7 -37, 2 -35 C -6 -28, -16 -22, -23 -11 C -28 -14, -31 -21, -27 -26 Z"
            fill="url(#waterShine)"
            opacity="0.88"
          />
          <circle cx="-29" cy="-5" r="2.9" fill="rgba(255,255,255,0.72)" />
          <path
            d="M 30 -18 C 35 -8, 35 5, 31 15"
            fill="none"
            stroke={isAngelsDemons ? "rgba(254, 202, 202, 0.42)" : "rgba(224, 242, 254, 0.42)"}
            strokeWidth="2.1"
            strokeLinecap="round"
          />

          {/* Cheek Blush */}
          <ellipse
            cx="-23"
            cy="3"
            rx={isShy || isLove || isJoyous ? 7.6 : 6.2}
            ry={isShy || isLove || isJoyous ? 4.3 : 3.6}
            fill={
              isAngelsDemons
                ? "rgba(251, 191, 36, 0.48)"
                : isAngry || isLove || isShy || isJoyous
                  ? "rgba(244, 114, 182, 0.76)"
                  : "rgba(244, 114, 182, 0.42)"
            }
            className="transition-all duration-300"
          />
          <ellipse
            cx="23"
            cy="3"
            rx={isShy || isLove || isJoyous ? 7.6 : 6.2}
            ry={isShy || isLove || isJoyous ? 4.3 : 3.6}
            fill={
              isAngelsDemons
                ? "rgba(239, 68, 68, 0.48)"
                : isAngry || isLove || isShy || isJoyous
                  ? "rgba(244, 114, 182, 0.76)"
                  : "rgba(244, 114, 182, 0.42)"
            }
            className="transition-all duration-300"
          />

          {/* FACIAL EXPRESSIONS (16 Emotions + Cursor Gaze + Split God/Demon Eyes) */}
          <g className="transition-transform duration-200">
            {/* Eyebrows */}
            {isAngelsDemons ? (
              <g strokeLinecap="round" fill="none">
                {/* Serene arched God brow on left */}
                <path d="M -22 -18 Q -15 -22 -9 -17" stroke="#78350F" strokeWidth="2.4" />
                {/* Fierce angled Demon brow on right */}
                <line x1="22" y1="-20" x2="9" y2="-13" stroke="#FEF2F2" strokeWidth="2.6" />
              </g>
            ) : (
              <>
                {isAngry && (
                  <g stroke="#082F49" strokeWidth="2.8" strokeLinecap="round">
                    <line x1="-22" y1="-19" x2="-9" y2="-13" />
                    <line x1="22" y1="-19" x2="9" y2="-13" />
                  </g>
                )}
                {isFocused && (
                  <g stroke="#082F49" strokeWidth="2.6" strokeLinecap="round">
                    <line x1="-22" y1="-17" x2="-9" y2="-15" />
                    <line x1="22" y1="-17" x2="9" y2="-15" />
                  </g>
                )}
                {isSad && (
                  <g stroke="#082F49" strokeWidth="2.4" strokeLinecap="round" fill="none">
                    <path d="M -22 -13 Q -15 -16 -9 -20" />
                    <path d="M 22 -13 Q 15 -16 9 -20" />
                  </g>
                )}
                {(isCurious || isSurprised) && (
                  <g stroke="#082F49" strokeWidth="2.2" strokeLinecap="round" fill="none">
                    <path d="M -21 -19 Q -15 -24 -9 -19" />
                    <path d={isSurprised ? "M 9 -19 Q 15 -24 21 -19" : "M 9 -16 Q 15 -18 21 -16"} />
                  </g>
                )}
                {(isEmpathetic || isShy) && (
                  <g stroke="#082F49" strokeWidth="2.1" strokeLinecap="round" fill="none">
                    <path d="M -21 -16 Q -15 -19 -9 -20" />
                    <path d="M 21 -16 Q 15 -19 9 -20" />
                  </g>
                )}
              </>
            )}

            {/* Eyes with subtle cursor-tracking wrapper */}
            <g ref={eyeGazeGroupRef}>
              {isDizzy ? (
                <g fill="none" stroke="#082F49" strokeWidth="2" strokeLinecap="round">
                  <g ref={leftSpiralRef} transform="translate(-15 -9)">
                    <circle cx="0" cy="0" r="6.2" fill="#E0F2FE" stroke="#082F49" strokeWidth="1.4" />
                    <path d="M 0 0 C 1.5 -1.5, 3 0, 2 2 C 1 4, -2.8 3.8, -3.5 1 C -4.2 -2, -1.8 -5, 1.8 -4.8 C 4.5 -4.6, 5.5 -1.5, 5 1.5" />
                  </g>
                  <g ref={rightSpiralRef} transform="translate(15 -9)">
                    <circle cx="0" cy="0" r="6.2" fill="#E0F2FE" stroke="#082F49" strokeWidth="1.4" />
                    <path d="M 0 0 C 1.5 -1.5, 3 0, 2 2 C 1 4, -2.8 3.8, -3.5 1 C -4.2 -2, -1.8 -5, 1.8 -4.8 C 4.5 -4.6, 5.5 -1.5, 5 1.5" />
                  </g>
                </g>
              ) : isAngelsDemons && !isBlinking && !isCalm && !isSleepy ? (
                <g>
                  {/* Left God-Angel Radiant Celestial Eye */}
                  <ellipse cx="-15" cy="-9" rx="5.8" ry="6.1" fill="#FFFBEB" stroke="#B45309" strokeWidth="1.2" />
                  <circle cx="-15" cy="-9" r="3.4" fill="#F59E0B" />
                  <circle cx="-13.6" cy="-10.6" r="1.7" fill="#FFFFFF" />
                  {/* Right Demon Ember Slit Eye */}
                  <ellipse cx="15" cy="-9" rx="5.8" ry="5.2" fill="#1C0709" stroke="#FCA5A5" strokeWidth="1" />
                  <ellipse cx="15" cy="-9" rx="1.9" ry="4.1" fill="#F97316" />
                  <circle cx="16.4" cy="-10.4" r="1.2" fill="#FEF08A" />
                </g>
              ) : isJoyous ? (
                <g>
                  <g fill="none" stroke={isAngelsDemons ? "#FFFBEB" : "#082F49"} strokeWidth="3" strokeLinecap="round">
                    <path d="M -22 -6 Q -15 -16 -8 -6" />
                    <path d="M 8 -6 Q 15 -16 22 -6" />
                  </g>
                  <path
                    d="M -27 -16 L -25.5 -19.5 L -24 -16 L -20.5 -14.5 L -24 -13 L -25.5 -9.5 L -27 -13 L -30.5 -14.5 Z"
                    fill="#FDE047"
                  />
                  <path
                    d="M 25.5 -16 L 27 -19.5 L 28.5 -16 L 32 -14.5 L 28.5 -13 L 27 -9.5 L 25.5 -13 L 22 -14.5 Z"
                    fill="#FDE047"
                  />
                </g>
              ) : isCalm || isProud ? (
                <g fill="none" stroke="#082F49" strokeWidth="2.8" strokeLinecap="round">
                  <path d="M -21 -7 Q -15 -14 -9 -7" />
                  <path d="M 9 -7 Q 15 -14 21 -7" />
                </g>
              ) : isSleepy ? (
                <g fill="none" stroke="#082F49" strokeWidth="2.6" strokeLinecap="round">
                  <path d="M -21 -8 Q -15 -4 -9 -8" />
                  <path d="M 9 -8 Q 15 -4 21 -8" />
                </g>
              ) : isPlayful ? (
                <g>
                  <ellipse cx="-15" cy="-9" rx="5.5" ry="5.9" fill="#082F49" />
                  <circle cx="-13.2" cy="-11.2" r="2.1" fill="#FFFFFF" />
                  <path
                    d="M 9 -8 Q 15 -14 21 -8"
                    fill="none"
                    stroke="#082F49"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </g>
              ) : isLove ? (
                <g>
                  <path
                    d="M -15 -4 C -19.5 -7.5, -21 -12, -17.5 -13.8 C -15.8 -14.7, -15 -12.6, -15 -12.6 C -15 -12.6, -14.2 -14.7, -12.5 -13.8 C -9 -12, -10.5 -7.5, -15 -4 Z"
                    fill="#E11D48"
                  />
                  <path
                    d="M 15 -4 C 10.5 -7.5, 9 -12, 12.5 -13.8 C 14.2 -14.7, 15 -12.6, 15 -12.6 C 15 -12.6, 15.8 -14.7, 17.5 -13.8 C 21 -12, 19.5 -7.5, 15 -4 Z"
                    fill="#E11D48"
                  />
                </g>
              ) : isBlinking ? (
                <g fill="none" stroke="#082F49" strokeWidth="2.6" strokeLinecap="round">
                  <line x1="-20" y1="-8" x2="-10" y2="-8" />
                  <line x1="10" y1="-8" x2="20" y2="-8" />
                </g>
              ) : isSad ? (
                <g>
                  <ellipse cx="-15" cy="-8" rx="5.6" ry="5.2" fill="#082F49" />
                  <ellipse cx="15" cy="-8" rx="5.6" ry="5.2" fill="#082F49" />
                  <circle cx="-13" cy="-10" r="2.2" fill="#FFFFFF" />
                  <circle cx="17" cy="-10" r="2.2" fill="#FFFFFF" />
                  <path
                    d="M -19 -4.5 Q -15 -2 -11 -4.5"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 11 -4.5 Q 15 -2 19 -4.5"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M -19 -1 C -17 2.5 -16.2 5 -19 6 C -21.8 5 -21 2.5 -19 -1 Z"
                    fill="#E0F2FE"
                    stroke="#7DD3FC"
                    strokeWidth="0.9"
                  />
                </g>
              ) : isAngry ? (
                <g>
                  <ellipse cx="-15" cy="-8" rx="5.2" ry="4.4" fill="#082F49" />
                  <ellipse cx="15" cy="-8" rx="5.2" ry="4.4" fill="#082F49" />
                  <circle cx="-13.5" cy="-9.5" r="1.6" fill="#FFFFFF" />
                  <circle cx="16.5" cy="-9.5" r="1.6" fill="#FFFFFF" />
                </g>
              ) : isExcited || isSurprised ? (
                <g>
                  <circle cx="-15" cy="-9" r={isSurprised ? 6.8 : 6.2} fill="#082F49" />
                  <circle cx="15" cy="-9" r={isSurprised ? 6.8 : 6.2} fill="#082F49" />
                  <circle cx="-13" cy="-11.4" r="2.5" fill="#FFFFFF" />
                  <circle cx="17" cy="-11.4" r="2.5" fill="#FFFFFF" />
                  <circle cx="-17" cy="-6.8" r="1.1" fill="#BAE6FD" />
                  <circle cx="13" cy="-6.8" r="1.1" fill="#BAE6FD" />
                </g>
              ) : (
                <g>
                  <ellipse
                    cx="-15"
                    cy="-9"
                    rx={isListening ? 5.8 : isFocused ? 5.0 : 5.4}
                    ry={isListening ? 6.4 : isFocused ? 5.2 : 5.8}
                    fill="#082F49"
                  />
                  <ellipse
                    cx="15"
                    cy="-9"
                    rx={isListening ? 5.8 : isFocused ? 5.0 : 5.4}
                    ry={
                      isCurious ? 6.5 : isListening ? 6.4 : isFocused ? 5.2 : 5.8
                    }
                    fill="#082F49"
                  />
                  <circle cx="-13.2" cy="-11.2" r="2.1" fill="#FFFFFF" />
                  <circle cx="16.8" cy="-11.2" r="2.1" fill="#FFFFFF" />
                  <circle cx="-16.8" cy="-7" r="1" fill="rgba(255,255,255,0.65)" />
                  <circle cx="13.2" cy="-7" r="1" fill="rgba(255,255,255,0.65)" />
                </g>
              )}
            </g>

            {/* Mouth */}
            {isSpeaking ? (
              <ellipse
                ref={mouthSpeakRef}
                cx="0"
                cy="6"
                rx="6.2"
                ry="4.5"
                fill={isAngelsDemons ? "#450A0A" : "#082F49"}
                stroke={isAngelsDemons ? "#FDE047" : "#BAE6FD"}
                strokeWidth="1"
              />
            ) : isDizzy ? (
              <path
                d="M -9 6 Q -4.5 11 0 6 Q 4.5 1 9 6"
                fill="none"
                stroke="#082F49"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            ) : isAngry ? (
              <path
                d="M -9 9 Q -4.5 3 0 8 Q 4.5 3 9 9"
                fill="none"
                stroke="#082F49"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : isSad ? (
              <path
                d="M -8 10 Q 0 2.5 8 10"
                fill="none"
                stroke="#082F49"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            ) : isSurprised ? (
              <ellipse cx="0" cy="7" rx="4.2" ry="5.6" fill="#082F49" />
            ) : isSleepy ? (
              <ellipse cx="0" cy="6.5" rx="3.2" ry="2.2" fill="#082F49" />
            ) : isFocused ? (
              <line
                x1="-6"
                y1="6"
                x2="6"
                y2="6"
                stroke="#082F49"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            ) : isShy ? (
              <path
                d="M -5 5.5 Q -2.5 8 0 6 Q 2.5 8 5 5.5"
                fill="none"
                stroke="#082F49"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            ) : isCurious ? (
              <ellipse cx="1" cy="6" rx="3.4" ry="4" fill="#082F49" />
            ) : isEmpathetic || isCalm ? (
              <path
                d="M -7 5 Q 0 11 7 5"
                fill="none"
                stroke="#082F49"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            ) : isJoyous ? (
              <g>
                <path
                  d="M -10 2 Q 0 18 10 2 Z"
                  fill={isAngelsDemons ? "#450A0A" : "#082F49"}
                  stroke={isAngelsDemons ? "#FFFBEB" : "#082F49"}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M -5.5 9.5 Q 0 14 5.5 9.5 Q 0 7 -5.5 9.5 Z"
                  fill="#FB7185"
                />
              </g>
            ) : isExcited || isProud || isLove || isPlayful ? (
              <path
                d="M -9 3 Q 0 16 9 3 Z"
                fill="#082F49"
                stroke="#082F49"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d={isAngelsDemons ? "M -8 4 Q -2 10 0 6 Q 4 11 9 2" : "M -8 3.5 Q 0 12.5 8 3.5"}
                fill="none"
                stroke={isAngelsDemons ? "#FFFBEB" : "#082F49"}
                strokeWidth="2.7"
                strokeLinecap="round"
              />
            )}
          </g>

          {isJoyous && (
            <g fill="#FDE047" stroke="#FFFBEB" strokeWidth="0.7">
              <path d="M -34 -50 L -32.2 -54 L -30.4 -50 L -26.5 -48.2 L -30.4 -46.4 L -32.2 -42.5 L -34 -46.4 L -37.9 -48.2 Z" />
              <path d="M 33 -52 L 34.6 -55.5 L 36.2 -52 L 39.7 -50.4 L 36.2 -48.8 L 34.6 -45.3 L 33 -48.8 L 29.5 -50.4 Z" />
            </g>
          )}

          {isAngry && (
            <g fill="rgba(251, 113, 133, 0.85)">
              <circle cx="-33" cy="-26" r="3.2" />
              <circle cx="34" cy="-24" r="3" />
            </g>
          )}

          {isSleepy && (
            <text
              x="28"
              y="-34"
              fontSize="11"
              fontWeight="700"
              fill="#E0F2FE"
              stroke="#0284C7"
              strokeWidth="0.6"
            >
              zZ
            </text>
          )}

          {isDizzy && (
            <g ref={dizzyOrbitRef} fill="#FDE047" stroke="#A78BFA" strokeWidth="0.9">
              <path d="M -30 -54 L -28 -58 L -26 -54 L -22 -52 L -26 -50 L -28 -46 L -30 -50 L -34 -52 Z" />
              <path d="M 28 -52 L 29.5 -55 L 31 -52 L 34 -50.5 L 31 -49 L 29.5 -46 L 28 -49 L 25 -50.5 Z" />
              <circle cx="0" cy="-70" r="2.2" fill="#C4B5FD" stroke="none" />
            </g>
          )}

          {/* Godly Golden Staff held on the Angel/God side (slams down on double-click!) */}
          {isAngelsDemons && (
            <g ref={staffGroupRef} transform="rotate(-12 -24 6)">
              {/* Staff Shaft */}
              <line
                x1="-28"
                y1="-44"
                x2="-28"
                y2="48"
                stroke="url(#godStaffShaft)"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <line
                x1="-29"
                y1="-42"
                x2="-29"
                y2="46"
                stroke="#FFFBEB"
                strokeWidth="1.1"
                opacity="0.7"
              />
              {/* Bottom Gold Ferrule */}
              <path
                d="M -31 46 L -28 56 L -25 46 Z"
                fill="#FBBF24"
                stroke="#B45309"
                strokeWidth="1"
              />
              {/* Celestial Sun Finial */}
              <path
                d="M -37 -44 C -37 -56, -19 -56, -19 -44"
                fill="none"
                stroke="#FDE047"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle
                cx="-28"
                cy="-51"
                r="6.2"
                fill="#FFFBEB"
                stroke="#F59E0B"
                strokeWidth="1.8"
              />
              <circle cx="-28" cy="-51" r="2.8" fill="#FDE047" />
            </g>
          )}

          {/* Front pass for 2 side-orbiting balls */}
          <g ref={sideBallAFrontRef} filter="url(#haloGlow)">
            <circle
              cx="0"
              cy="0"
              r="6"
              fill="url(#orbitalBallGrad)"
              stroke="#FFFFFF"
              strokeWidth="1.1"
            />
          </g>
          <g ref={sideBallBFrontRef} filter="url(#haloGlow)">
            <circle
              cx="0"
              cy="0"
              r="6"
              fill={isAngelsDemons ? "url(#demonOrbGrad)" : "url(#orbitalBallGrad)"}
              stroke={isAngelsDemons ? "#FCA5A5" : "#FFFFFF"}
              strokeWidth="1.1"
            />
          </g>
        </svg>

        <div className="pointer-events-none -mt-1.5 flex justify-center">
          <span
            className={`text-[10px] font-medium tracking-tight px-1.5 py-0.5 rounded-md border shadow-xs whitespace-nowrap ${
              isAngelsDemons
                ? "text-amber-950 bg-amber-50/95 border-amber-300"
                : "text-[#0F1D2E]/80 bg-white/85 border-[#DCE6F2]"
            }`}
          >
            {isListening
              ? "Listening"
              : isSpeaking
                ? "Speaking"
                : isZenMode
                  ? isAngelsDemons
                    ? "Zen Balance"
                    : "Zen Breath"
                  : isAngelsDemons
                    ? "God & Demon"
                    : EXPRESSION_CAPTION[expression] ?? "Cheerful"}
          </span>
        </div>
      </div>

      {/* Separated God-Angel Entity (active during boundary split -> center orbit -> rejoin) */}
      <div
        ref={angelWrapperRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none select-none"
        style={{
          width: "70px",
          height: "84px",
          display: "none",
          willChange: "transform",
        }}
      >
        <svg
          viewBox="-65 -80 130 155"
          className="w-full h-full overflow-visible drop-shadow-[0_10px_22px_rgba(245,158,11,0.5)]"
        >
          <defs>
            <radialGradient id="splitAngelGrad" cx="38%" cy="28%" r="75%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="30%" stopColor="#FEF08A" />
              <stop offset="70%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </radialGradient>
          </defs>
          {/* Twin God-Angel Wings */}
          <path
            d="M -22 -10 C -48 -36, -64 -26, -60 -4 C -50 -6, -42 2, -52 14 C -40 16, -30 12, -22 18 Z"
            fill="#FFFBEB"
            stroke="#F59E0B"
            strokeWidth="1.6"
          />
          <path
            d="M 22 -10 C 48 -36, 64 -26, 60 -4 C 50 -6, 42 2, 52 14 C 40 16, 30 12, 22 18 Z"
            fill="#FFFBEB"
            stroke="#F59E0B"
            strokeWidth="1.6"
          />
          {/* Sunburst Halo */}
          <ellipse cx="0" cy="-54" rx="24" ry="6.8" fill="none" stroke="#FDE047" strokeWidth="3.5" />
          <ellipse cx="0" cy="-54" rx="24" ry="6.8" fill="none" stroke="#FFFBEB" strokeWidth="1.4" />
          {/* Angel Body */}
          <path
            d="M 0 -38 C 28 -38, 40 -14, 34 10 C 28 30, 12 44, 0 54 C -12 44, -28 30, -34 10 C -40 -14, -28 -38, 0 -38 Z"
            fill="url(#splitAngelGrad)"
            stroke="#FFFBEB"
            strokeWidth="2"
          />
          {/* Godly Eyes + Smile */}
          <circle cx="-12" cy="-8" r="4.6" fill="#FFFBEB" stroke="#B45309" strokeWidth="1.2" />
          <circle cx="-12" cy="-8" r="2.4" fill="#F59E0B" />
          <circle cx="12" cy="-8" r="4.6" fill="#FFFBEB" stroke="#B45309" strokeWidth="1.2" />
          <circle cx="12" cy="-8" r="2.4" fill="#F59E0B" />
          <path d="M -7 4 Q 0 11 7 4" fill="none" stroke="#78350F" strokeWidth="2.3" strokeLinecap="round" />
          {/* Golden Staff */}
          <line x1="-26" y1="-34" x2="-26" y2="40" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="-26" cy="-40" r="5" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="1.6" />
        </svg>
      </div>

      {/* Separated Demon Entity (active during boundary split -> center orbit -> rejoin) */}
      <div
        ref={demonWrapperRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none select-none"
        style={{
          width: "70px",
          height: "84px",
          display: "none",
          willChange: "transform",
        }}
      >
        <svg
          viewBox="-65 -80 130 155"
          className="w-full h-full overflow-visible drop-shadow-[0_10px_22px_rgba(220,38,38,0.52)]"
        >
          <defs>
            <radialGradient id="splitDemonGrad" cx="42%" cy="28%" r="78%">
              <stop offset="0%" stopColor="#FCA5A5" />
              <stop offset="30%" stopColor="#EF4444" />
              <stop offset="70%" stopColor="#991B1B" />
              <stop offset="100%" stopColor="#2E0507" />
            </radialGradient>
          </defs>
          {/* Twin Demon Bat Wings */}
          <path
            d="M -22 -10 C -46 -34, -64 -26, -60 -6 C -50 -6, -46 4, -50 16 C -40 12, -32 18, -22 22 Z"
            fill="#7F1D1D"
            stroke="#EF4444"
            strokeWidth="1.5"
          />
          <path
            d="M 22 -10 C 46 -34, 64 -26, 60 -6 C 50 -6, 46 4, 50 16 C 40 12, 32 18, 22 22 Z"
            fill="#7F1D1D"
            stroke="#EF4444"
            strokeWidth="1.5"
          />
          {/* Demon Tail */}
          <path d="M 18 36 C 36 44, 48 30, 44 18" fill="none" stroke="#991B1B" strokeWidth="3" strokeLinecap="round" />
          <path d="M 44 18 L 39 24 L 48 23 Z" fill="#EF4444" />
          {/* Twin Curved Horns */}
          <path d="M -12 -36 C -18 -50, -28 -58, -32 -66 C -26 -52, -22 -42, -18 -34 Z" fill="#450A0A" stroke="#F87171" strokeWidth="1.3" />
          <path d="M 12 -36 C 18 -50, 28 -58, 32 -66 C 26 -52, 22 -42, 18 -34 Z" fill="#450A0A" stroke="#F87171" strokeWidth="1.3" />
          {/* Demon Body */}
          <path
            d="M 0 -38 C 28 -38, 40 -14, 34 10 C 28 30, 12 44, 0 54 C -12 44, -28 30, -34 10 C -40 -14, -28 -38, 0 -38 Z"
            fill="url(#splitDemonGrad)"
            stroke="#EF4444"
            strokeWidth="2"
          />
          {/* Ember Slit Eyes & Fierce Grin */}
          <ellipse cx="-12" cy="-8" rx="5" ry="4.4" fill="#1C0709" stroke="#FCA5A5" strokeWidth="1" />
          <ellipse cx="-12" cy="-8" rx="1.7" ry="3.5" fill="#F97316" />
          <ellipse cx="12" cy="-8" rx="5" ry="4.4" fill="#1C0709" stroke="#FCA5A5" strokeWidth="1" />
          <ellipse cx="12" cy="-8" rx="1.7" ry="3.5" fill="#F97316" />
          <path d="M -8 6 Q 0 11 8 4" fill="none" stroke="#FEE2E2" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      </div>

      {/* Floating Photorealistic Alien UFO Spaceship (arrives and strikes doodle with beam to transform) */}
      <div
        ref={ufoWrapperRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-50 pointer-events-none select-none"
        style={{
          width: "138px",
          height: "88px",
          display: "none",
          willChange: "transform",
        }}
      >
        <svg
          viewBox="-76 -48 152 94"
          className="w-full h-full overflow-visible drop-shadow-[0_14px_28px_rgba(6,182,212,0.48)]"
        >
          <defs>
            {/* Brushed aerospace titanium upper hull */}
            <linearGradient id="ufoHullUpperGrad" x1="12%" y1="0%" x2="88%" y2="100%">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="28%" stopColor="#CBD5E1" />
              <stop offset="56%" stopColor="#64748B" />
              <stop offset="82%" stopColor="#334155" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
            {/* Shaded lower saucer belly & armored bevel */}
            <linearGradient id="ufoHullLowerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="42%" stopColor="#475569" />
              <stop offset="78%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#090D16" />
            </linearGradient>
            {/* Dark gunmetal recessed mid-seam */}
            <linearGradient id="ufoSeamGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#020617" />
              <stop offset="35%" stopColor="#1E293B" />
              <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#020617" />
            </linearGradient>
            {/* Smoked refractive optical glass canopy */}
            <radialGradient id="ufoDomeGlassGrad" cx="34%" cy="26%" r="74%">
              <stop offset="0%" stopColor="#ECFEFF" stopOpacity="0.96" />
              <stop offset="28%" stopColor="#67E8F9" stopOpacity="0.58" />
              <stop offset="68%" stopColor="#0E7490" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#082F49" stopOpacity="0.92" />
            </radialGradient>
            {/* Interior cockpit holographic console glow */}
            <radialGradient id="ufoConsoleGlow" cx="50%" cy="85%" r="65%">
              <stop offset="0%" stopColor="#5EEAD4" stopOpacity="0.88" />
              <stop offset="55%" stopColor="#0284C7" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#082F49" stopOpacity="0" />
            </radialGradient>
            {/* Machined under-hull gravitic plasma emitter */}
            <radialGradient id="ufoEmitterGrad" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="38%" stopColor="#A7F3D0" />
              <stop offset="72%" stopColor="#06B6D4" />
              <stop offset="100%" stopColor="#0E7490" stopOpacity="0.85" />
            </radialGradient>
            <radialGradient id="ufoThrusterHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="40%" stopColor="#22D3EE" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
            </radialGradient>
            <filter id="ufoLightBloom" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="1.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle upper atmospheric rim glow */}
          <ellipse cx="0" cy="-2" rx="64" ry="18" fill="rgba(34,211,238,0.12)" />

          {/* Machined Lower Gravitic Aperture Cowl & Plasma Lens */}
          <ellipse cx="0" cy="14.5" rx="22" ry="6.2" fill="#0F172A" stroke="#475569" strokeWidth="1.1" />
          <ellipse cx="0" cy="15.2" rx="16.5" ry="4.4" fill="#1E293B" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="0.9" />
          <ellipse cx="0" cy="15.8" rx="11.2" ry="3.1" fill="url(#ufoEmitterGrad)" filter="url(#ufoLightBloom)" />

          {/* Armored Lower Saucer Belly */}
          <path
            d="M -62 1 C -52 14, -24 18, 0 18 C 24 18, 52 14, 62 1 C 48 9, 20 12, 0 12 C -20 12, -48 9, -62 1 Z"
            fill="url(#ufoHullLowerGrad)"
            stroke="#334155"
            strokeWidth="0.9"
          />

          {/* Recessed Gunmetal Propulsion Collar */}
          <ellipse cx="0" cy="0.8" rx="64" ry="13.5" fill="url(#ufoSeamGrad)" stroke="#1E293B" strokeWidth="1" />

          {/* Main Sculpted Titanium Upper Fuselage */}
          <ellipse
            cx="0"
            cy="-1.5"
            rx="61"
            ry="12.2"
            fill="url(#ufoHullUpperGrad)"
            stroke="#E2E8F0"
            strokeOpacity="0.7"
            strokeWidth="1.1"
          />

          {/* Aerospace Radial Panel Seams & Bevel Ring */}
          <ellipse
            cx="0"
            cy="-2.2"
            rx="44"
            ry="7.8"
            fill="none"
            stroke="#334155"
            strokeOpacity="0.55"
            strokeWidth="0.9"
          />
          <g stroke="#1E293B" strokeOpacity="0.48" strokeWidth="0.85">
            <line x1="-28" y1="-6" x2="-52" y2="-1" />
            <line x1="-14" y1="-8.5" x2="-24" y2="-11" />
            <line x1="14" y1="-8.5" x2="24" y2="-11" />
            <line x1="28" y1="-6" x2="52" y2="-1" />
            <line x1="-38" y1="3" x2="-18" y2="7.2" />
            <line x1="38" y1="3" x2="18" y2="7.2" />
          </g>
          {/* Specular Brushed Rim Highlight Arc */}
          <path
            d="M -54 -4.5 C -34 -12.5, 16 -13.2, 46 -7.2"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.65"
            strokeWidth="1.1"
            strokeLinecap="round"
          />

          {/* Cockpit Interior Deck + Alien Pilot Silhouette (under refractive dome) */}
          <ellipse cx="0" cy="-6" rx="25" ry="5.5" fill="#0B1324" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.8" />
          <ellipse cx="0" cy="-7" rx="20" ry="4.5" fill="url(#ufoConsoleGlow)" />
          {/* Sculpted Grey Alien Commander Bust */}
          <path
            d="M -7 -5 C -7 -10, 7 -10, 7 -5 Z"
            fill="#1E293B"
            stroke="#38BDF8"
            strokeOpacity="0.5"
            strokeWidth="0.6"
          />
          <ellipse cx="0" cy="-14.5" rx="6.2" ry="7.4" fill="#6EE7B7" stroke="#065F46" strokeWidth="0.8" />
          <ellipse cx="-1.5" cy="-16.5" rx="2.8" ry="2.2" fill="#A7F3D0" opacity="0.45" />
          <ellipse cx="-2.4" cy="-14.2" rx="1.7" ry="2.5" fill="#020617" transform="rotate(-18 -2.4 -14.2)" />
          <ellipse cx="2.4" cy="-14.2" rx="1.7" ry="2.5" fill="#020617" transform="rotate(18 2.4 -14.2)" />
          <circle cx="-1.9" cy="-15.1" r="0.5" fill="#67E8F9" />
          <circle cx="2.9" cy="-15.1" r="0.5" fill="#67E8F9" />

          {/* Smoked Refractive Optical Glass Canopy + Metallic Collar Ring */}
          <path
            d="M -26 -5 C -26 -29, 26 -29, 26 -5 Z"
            fill="url(#ufoDomeGlassGrad)"
            stroke="#BAE6FD"
            strokeOpacity="0.85"
            strokeWidth="1.1"
          />
          {/* Dual Glass Specular Reflections */}
          <path
            d="M -19 -9 C -18 -22, -6 -25, 2 -24 C -7 -21, -13 -16, -15 -8 Z"
            fill="#FFFFFF"
            opacity="0.58"
          />
          <path
            d="M 14 -19 C 19 -16, 21 -11, 21 -7"
            fill="none"
            stroke="#E0F2FE"
            strokeOpacity="0.55"
            strokeWidth="1.2"
            strokeLinecap="round"
          />

          {/* 9 Recessed Ion Propulsion Nodes along the Perimeter */}
          {[
            { cx: -56, cy: 1.5, c: "#34D399" },
            { cx: -45, cy: 5.5, c: "#22D3EE" },
            { cx: -31, cy: 8.2, c: "#67E8F9" },
            { cx: -16, cy: 9.8, c: "#A7F3D0" },
            { cx: 0, cy: 10.4, c: "#FDE047" },
            { cx: 16, cy: 9.8, c: "#A7F3D0" },
            { cx: 31, cy: 8.2, c: "#67E8F9" },
            { cx: 45, cy: 5.5, c: "#22D3EE" },
            { cx: 56, cy: 1.5, c: "#34D399" },
          ].map((pod, idx) => (
            <g key={idx}>
              <circle cx={pod.cx} cy={pod.cy} r="4.6" fill="url(#ufoThrusterHalo)" opacity="0.65" />
              <ellipse cx={pod.cx} cy={pod.cy} rx="2.9" ry="1.9" fill="#0F172A" />
              <ellipse cx={pod.cx} cy={pod.cy} rx="2.1" ry="1.35" fill={pod.c} filter="url(#ufoLightBloom)" />
              <circle cx={pod.cx - 0.5} cy={pod.cy - 0.3} r="0.55" fill="#FFFFFF" />
            </g>
          ))}
        </svg>
      </div>

      {/* Heaven Portal Rift (Upper-Left Sky during Angels & Demons Circling Clash) */}
      <div
        ref={heavenRiftRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none select-none"
        style={{
          width: "240px",
          height: "130px",
          display: "none",
          willChange: "transform, opacity",
        }}
      >
        <svg
          viewBox="-120 -65 240 130"
          className="w-full h-full overflow-visible drop-shadow-[0_12px_28px_rgba(250,204,21,0.7)]"
        >
          <defs>
            <radialGradient id="clash_heavenPortalGrad" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="38%" stopColor="#FEF08A" stopOpacity="0.95" />
              <stop offset="72%" stopColor="#F59E0B" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="0" cy="-4" rx="108" ry="44" fill="url(#clash_heavenPortalGrad)" />
          <path
            d="M -92 6 C -88 -24, -44 -36, -12 -22 C 6 -44, 48 -40, 62 -16 C 88 -20, 102 0, 88 18 C 52 30, -56 30, -92 6 Z"
            fill="#FFFDF5"
            stroke="#FDE047"
            strokeWidth="2"
            opacity="0.94"
          />
          <polygon points="-42,10 42,10 74,95 -74,95" fill="url(#clash_heavenPortalGrad)" opacity="0.45" />
        </svg>
      </div>

      {/* Hell Portal Rift (Upper-Right Sky during Angels & Demons Circling Clash) */}
      <div
        ref={hellRiftRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none select-none"
        style={{
          width: "240px",
          height: "130px",
          display: "none",
          willChange: "transform, opacity",
        }}
      >
        <svg
          viewBox="-120 -65 240 130"
          className="w-full h-full overflow-visible drop-shadow-[0_12px_28px_rgba(220,38,38,0.75)]"
        >
          <defs>
            <radialGradient id="clash_hellPortalGrad" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="32%" stopColor="#F97316" stopOpacity="0.92" />
              <stop offset="68%" stopColor="#991B1B" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#450A0A" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="0" cy="-4" rx="108" ry="44" fill="url(#clash_hellPortalGrad)" />
          <path
            d="M -94 8 C -86 -26, -38 -34, -10 -18 C 12 -42, 54 -36, 66 -14 C 92 -18, 104 4, 86 20 C 46 32, -52 32, -94 8 Z"
            fill="#2E0507"
            stroke="#EF4444"
            strokeWidth="2.2"
            opacity="0.94"
          />
          <path
            d="M -52 2 L -20 -10 L 4 4 L 34 -12 L 58 6"
            fill="none"
            stroke="#FB923C"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Descending God Warrior Entity (from Heaven) */}
      <div
        ref={clashGodRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-50 pointer-events-none select-none"
        style={{
          width: "106px",
          height: "120px",
          display: "none",
          willChange: "transform, opacity",
        }}
      >
        <svg
          viewBox="-75 -85 150 165"
          className="w-full h-full overflow-visible drop-shadow-[0_12px_28px_rgba(250,204,21,0.72)]"
        >
          <defs>
            <radialGradient id="clash_godBodyGrad" cx="36%" cy="28%" r="76%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="28%" stopColor="#FEF08A" />
              <stop offset="68%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </radialGradient>
          </defs>
          {/* Radiant Spread Angelic Wings */}
          <path
            d="M -24 -12 C -54 -48, -74 -34, -70 -6 C -56 -8, -46 2, -60 18 C -46 22, -34 16, -24 22 Z"
            fill="#FFFBEB"
            stroke="#F59E0B"
            strokeWidth="1.8"
          />
          <path
            d="M 24 -12 C 54 -48, 74 -34, 70 -6 C 56 -8, 46 2, 60 18 C 46 22, 34 16, 24 22 Z"
            fill="#FFFBEB"
            stroke="#F59E0B"
            strokeWidth="1.8"
          />
          {/* Celestial Sunburst Crown Halo */}
          <ellipse cx="0" cy="-56" rx="28" ry="8" fill="none" stroke="#FDE047" strokeWidth="4" />
          <ellipse cx="0" cy="-56" rx="28" ry="8" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Godly Form */}
          <path
            d="M 0 -40 C 30 -40, 42 -14, 36 12 C 30 34, 14 48, 0 58 C -14 48, -30 34, -36 12 C -42 -14, -30 -40, 0 -40 Z"
            fill="url(#clash_godBodyGrad)"
            stroke="#FFFBEB"
            strokeWidth="2.2"
          />
          {/* Glowing Celestial Eyes & Determined Brow */}
          <path d="M -20 -18 L -8 -14 M 20 -18 L 8 -14" stroke="#78350F" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="-13" cy="-8" r="4.8" fill="#FFFFFF" stroke="#D97706" strokeWidth="1.2" />
          <circle cx="-13" cy="-8" r="2.5" fill="#FDE047" />
          <circle cx="13" cy="-8" r="4.8" fill="#FFFFFF" stroke="#D97706" strokeWidth="1.2" />
          <circle cx="13" cy="-8" r="2.5" fill="#FDE047" />
          <path d="M -7 6 L 0 4 L 7 6" fill="none" stroke="#78350F" strokeWidth="2.2" strokeLinecap="round" />
          {/* Raised Golden Lightning Staff */}
          <line x1="28" y1="-44" x2="18" y2="48" stroke="#FDE047" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="29" cy="-48" r="7.5" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="2.2" />
          <circle cx="29" cy="-48" r="3.5" fill="#FEF08A" />
        </svg>
      </div>

      {/* Descending Demon Warrior Entity (from Hell) */}
      <div
        ref={clashDemonRef}
        aria-hidden="true"
        className="fixed top-0 left-0 z-50 pointer-events-none select-none"
        style={{
          width: "106px",
          height: "120px",
          display: "none",
          willChange: "transform, opacity",
        }}
      >
        <svg
          viewBox="-75 -85 150 165"
          className="w-full h-full overflow-visible drop-shadow-[0_12px_28px_rgba(220,38,38,0.75)]"
        >
          <defs>
            <radialGradient id="clash_demonBodyGrad" cx="42%" cy="28%" r="78%">
              <stop offset="0%" stopColor="#FCA5A5" />
              <stop offset="30%" stopColor="#EF4444" />
              <stop offset="68%" stopColor="#991B1B" />
              <stop offset="100%" stopColor="#1E0305" />
            </radialGradient>
          </defs>
          {/* Fierce Spread Bat Wings */}
          <path
            d="M -24 -12 C -54 -44, -74 -32, -68 -6 C -56 -6, -50 6, -56 20 C -44 14, -34 22, -24 26 Z"
            fill="#7F1D1D"
            stroke="#EF4444"
            strokeWidth="1.8"
          />
          <path
            d="M 24 -12 C 54 -44, 74 -32, 68 -6 C 56 -6, 50 6, 56 20 C 44 14, 34 22, 24 26 Z"
            fill="#7F1D1D"
            stroke="#EF4444"
            strokeWidth="1.8"
          />
          {/* Twin Curved Horns */}
          <path d="M -13 -38 C -20 -54, -32 -64, -36 -72 C -28 -56, -24 -44, -19 -36 Z" fill="#450A0A" stroke="#F87171" strokeWidth="1.5" />
          <path d="M 13 -38 C 20 -54, 32 -64, 36 -72 C 28 -56, 24 -44, 19 -36 Z" fill="#450A0A" stroke="#F87171" strokeWidth="1.5" />
          {/* Demon Form */}
          <path
            d="M 0 -40 C 30 -40, 42 -14, 36 12 C 30 34, 14 48, 0 58 C -14 48, -30 34, -36 12 C -42 -14, -30 -40, 0 -40 Z"
            fill="url(#clash_demonBodyGrad)"
            stroke="#EF4444"
            strokeWidth="2.2"
          />
          {/* Blazing Ember Slit Eyes & Fierce Brow */}
          <path d="M -22 -18 L -8 -12 M 22 -18 L 8 -12" stroke="#FEF2F2" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="-13" cy="-8" rx="5.2" ry="4.5" fill="#1C0709" stroke="#FCA5A5" strokeWidth="1.1" />
          <ellipse cx="-13" cy="-8" rx="1.9" ry="3.6" fill="#F97316" />
          <ellipse cx="13" cy="-8" rx="5.2" ry="4.5" fill="#1C0709" stroke="#FCA5A5" strokeWidth="1.1" />
          <ellipse cx="13" cy="-8" rx="1.9" ry="3.6" fill="#F97316" />
          <path d="M -9 8 Q 0 2 9 8" fill="none" stroke="#FEE2E2" strokeWidth="2.4" strokeLinecap="round" />
          {/* Infernal Crimson Trident */}
          <line x1="-28" y1="-40" x2="-18" y2="48" stroke="#F87171" strokeWidth="4.2" strokeLinecap="round" />
          <path
            d="M -38 -52 L -35 -36 L -21 -36 L -18 -52 M -28 -58 L -28 -36"
            fill="none"
            stroke="#F97316"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Super-Bright Screen Flash Overlay triggered by the Lightning Bolt (lasts 4 sec) */}
      <div
        ref={screenFlashRef}
        aria-hidden="true"
        className="fixed inset-0 z-[65] pointer-events-none select-none"
        style={{
          opacity: 0,
          background:
            "radial-gradient(circle at 50% 54%, #FFFFFF 0%, #FFFFFF 48%, #FEF9C3 82%, #E0F2FE 100%)",
          willChange: "opacity, backdrop-filter",
        }}
      />

      {/* Shattered Screen Crack Overlay triggered by Lightning Impact (lasts 4 sec) */}
      <div
        ref={screenCrackRef}
        aria-hidden="true"
        className="fixed inset-0 z-[67] pointer-events-none select-none"
        style={{
          display: "none",
          opacity: 0,
          transformOrigin: "50% 54%",
          willChange: "opacity, transform",
        }}
      >
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
        >
          <defs>
            <radialGradient id="clash_crackImpactGlow" cx="50%" cy="54%" r="28%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="28%" stopColor="#FDE047" stopOpacity="0.55" />
              <stop offset="65%" stopColor="#38BDF8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
            </radialGradient>
            <filter id="clash_crackShadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="1.5" dy="1.5" stdDeviation="1.4" floodColor="#0F172A" floodOpacity="0.65" />
            </filter>
          </defs>

          {/* Luminous Impact Starburst Hub */}
          <circle cx="720" cy="486" r="190" fill="url(#clash_crackImpactGlow)" />

          {/* Spiderweb Concentric Glass Stress Rings around Impact Point (720, 486) */}
          <g fill="none" stroke="rgba(15, 23, 42, 0.72)" strokeWidth="2.1" strokeLinejoin="round">
            <path d="M 678 468 L 704 446 L 738 448 L 764 468 L 762 504 L 734 526 L 698 524 L 674 498 Z" />
            <path d="M 632 454 L 676 410 L 748 408 L 802 446 L 806 516 L 758 564 L 682 562 L 628 514 Z" />
            <path d="M 556 436 L 634 362 L 762 356 L 866 414 L 882 534 L 792 622 L 656 616 L 560 546 Z" />
          </g>
          <g fill="none" stroke="rgba(255, 255, 255, 0.9)" strokeWidth="1.1" strokeLinejoin="round">
            <path d="M 679 469 L 705 447 L 739 449 L 765 469 L 763 505 L 735 527 L 699 525 L 675 499 Z" />
            <path d="M 633 455 L 677 411 L 749 409 L 803 447 L 807 517 L 759 565 L 683 563 L 629 515 Z" />
          </g>

          {/* Primary Jagged Screen-Spanning Fracture Lines (Dark Fissure + Specular Glass Edge) */}
          <g filter="url(#clash_crackShadow)" fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Dark physical glass fracture core */}
            <g stroke="#0F172A" strokeOpacity="0.88">
              <path strokeWidth="4.2" d="M 720 486 L 688 432 L 642 396 L 604 318 L 512 246 L 446 138 L 368 44 L 310 -10" />
              <path strokeWidth="4.0" d="M 720 486 L 752 426 L 798 378 L 836 286 L 914 218 L 982 114 L 1068 38 L 1140 -12" />
              <path strokeWidth="4.4" d="M 720 486 L 790 462 L 874 446 L 966 474 L 1072 442 L 1196 478 L 1318 456 L 1455 488" />
              <path strokeWidth="4.2" d="M 720 486 L 644 470 L 552 442 L 456 468 L 348 432 L 228 458 L 112 428 L -15 454" />
              <path strokeWidth="4.4" d="M 720 486 L 746 558 L 784 624 L 762 712 L 818 796 L 856 878 L 892 920" />
              <path strokeWidth="4.0" d="M 720 486 L 684 556 L 636 626 L 602 720 L 528 792 L 462 882 L 420 925" />
              <path strokeWidth="3.8" d="M 720 486 L 798 538 L 882 586 L 976 662 L 1088 718 L 1224 794 L 1364 878 L 1458 915" />
              <path strokeWidth="3.8" d="M 720 486 L 634 532 L 542 584 L 448 648 L 328 712 L 198 784 L 78 852 L -12 910" />
              <path strokeWidth="3.4" d="M 720 486 L 716 382 L 734 278 L 708 168 L 742 74 L 724 -10" />
              <path strokeWidth="3.2" d="M 720 486 L 832 396 L 948 342 L 1078 274 L 1218 228 L 1352 152 L 1455 98" />
              <path strokeWidth="3.2" d="M 720 486 L 612 392 L 496 334 L 364 268 L 234 218 L 108 144 L -12 86" />
              {/* Secondary jagged offshoot branches */}
              <path strokeWidth="2.4" d="M 604 318 L 524 344 L 444 316 L 368 348" />
              <path strokeWidth="2.4" d="M 836 286 L 926 296 L 1014 266 L 1112 292" />
              <path strokeWidth="2.6" d="M 966 474 L 1034 548 L 1126 576 L 1224 632" />
              <path strokeWidth="2.6" d="M 456 468 L 382 544 L 296 588 L 196 646" />
              <path strokeWidth="2.4" d="M 762 712 L 692 778 L 656 854" />
              <path strokeWidth="2.4" d="M 602 720 L 664 786 L 692 864" />
              <path strokeWidth="2.2" d="M 882 586 L 964 554 L 1058 574" />
              <path strokeWidth="2.2" d="M 542 584 L 462 548 L 372 568" />
            </g>

            {/* Crystalline white & ice-blue glass edge refraction highlight */}
            <g stroke="#FFFFFF" strokeOpacity="0.95">
              <path strokeWidth="1.6" d="M 722 487 L 690 433 L 644 397 L 606 319 L 514 247 L 448 139 L 370 45 L 312 -9" />
              <path strokeWidth="1.5" d="M 722 487 L 754 427 L 800 379 L 838 287 L 916 219 L 984 115 L 1070 39 L 1142 -11" />
              <path strokeWidth="1.7" d="M 722 487 L 792 463 L 876 447 L 968 475 L 1074 443 L 1198 479 L 1320 457 L 1456 489" />
              <path strokeWidth="1.6" d="M 722 487 L 646 471 L 554 443 L 458 469 L 350 433 L 230 459 L 114 429 L -14 455" />
              <path strokeWidth="1.7" d="M 722 487 L 748 559 L 786 625 L 764 713 L 820 797 L 858 879 L 894 921" />
              <path strokeWidth="1.5" d="M 722 487 L 686 557 L 638 627 L 604 721 L 530 793 L 464 883 L 422 926" />
              <path strokeWidth="1.4" d="M 722 487 L 800 539 L 884 587 L 978 663 L 1090 719 L 1226 795 L 1366 879 L 1459 916" />
              <path strokeWidth="1.4" d="M 722 487 L 636 533 L 544 585 L 450 649 L 330 713 L 200 785 L 80 853 L -10 911" />
              <path strokeWidth="1.3" d="M 722 487 L 718 383 L 736 279 L 710 169 L 744 75 L 726 -9" />
              <path strokeWidth="1.3" d="M 722 487 L 834 397 L 950 343 L 1080 275 L 1220 229 L 1354 153 L 1457 99" />
              <path strokeWidth="1.3" d="M 722 487 L 614 393 L 498 335 L 366 269 L 236 219 L 110 145 L -10 87" />
            </g>

            {/* Electric Cyan & Gold Prismatic Fracture Tint */}
            <g stroke="#7DD3FC" strokeOpacity="0.68">
              <path strokeWidth="1.1" d="M 719 485 L 687 431 L 641 395 L 603 317" />
              <path strokeWidth="1.1" d="M 719 485 L 751 425 L 797 377 L 835 285" />
              <path strokeWidth="1.1" d="M 719 485 L 789 461 L 873 445 L 965 473" />
              <path strokeWidth="1.1" d="M 719 485 L 745 557 L 783 623 L 761 711" />
              <path strokeWidth="1.1" d="M 719 485 L 683 555 L 635 625 L 601 719" />
            </g>
          </g>

          {/* Central Shattered Glass Core Shards */}
          <g fill="rgba(255, 255, 255, 0.72)" stroke="#0F172A" strokeWidth="1.4">
            <polygon points="720,486 704,462 732,458" />
            <polygon points="720,486 748,472 742,502" />
            <polygon points="720,486 712,516 688,496" />
            <polygon points="720,486 692,474 702,454" />
          </g>
        </svg>
      </div>
    </>
  );
};
