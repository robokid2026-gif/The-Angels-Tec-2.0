import React, { useEffect, useRef, useState } from "react";
import { soundEffects } from "../utils/soundEffects";

type IntroPhase =
  | "dark"
  | "descending"
  | "gateOpening"
  | "doodleOut"
  | "dissolving";

interface HeavenlyEntranceProps {
  onComplete: () => void;
}

interface IntroSparkle {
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
  twinklePhase: number;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export const HeavenlyEntrance: React.FC<HeavenlyEntranceProps> = ({
  onComplete,
}) => {
  const [phase, setPhase] = useState<IntroPhase>("dark");
  const [doodleEmerging, setDoodleEmerging] = useState(false);
  const [showSkip, setShowSkip] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doodleFloatRef = useRef<HTMLDivElement | null>(null);
  const haloOrbitRef = useRef<SVGCircleElement | null>(null);
  const sideOrbARef = useRef<SVGCircleElement | null>(null);
  const sideOrbBRef = useRef<SVGCircleElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const phaseRef = useRef<IntroPhase>("dark");
  const doodleEmergingRef = useRef(false);
  const completedRef = useRef(false);

  const finishImmediately = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    soundEffects.unlock();
    soundEffects.playIntroDissolve();
    onCompleteRef.current();
  };

  useEffect(() => {
    if (prefersReducedMotion()) {
      finishImmediately();
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d") ?? null;

    const resize = () => {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    soundEffects.unlock();
    const handleUnlockGesture = () => {
      soundEffects.unlock();
    };
    window.addEventListener("pointerdown", handleUnlockGesture, { passive: true });
    window.addEventListener("keydown", handleUnlockGesture, { passive: true });
    window.addEventListener("touchstart", handleUnlockGesture, { passive: true });

    const sparkles: IntroSparkle[] = [];
    const startMs = performance.now();
    let lastMs = startMs;
    let ambientAccum = 0;
    let burstFired = false;
    let emergeBurstAccum = 0;
    let skipShown = false;
    let descendSfxFired = false;
    let gateSfxFired = false;
    let emergeSfxFired = false;
    let dissolveSfxFired = false;
    let rafId = 0;

    const spawnPortalBurst = (cx: number, cy: number) => {
      for (let i = 0; i < 42; i++) {
        const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.25;
        const speed = 55 + Math.random() * 175;
        const isGold = i % 3 !== 0;
        sparkles.push({
          x: cx + (Math.random() - 0.5) * 26,
          y: cy + (Math.random() - 0.5) * 32,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 18,
          size: 2.0 + Math.random() * 3.4,
          age: 0,
          maxAge: 0.9 + Math.random() * 0.7,
          hue: isGold ? 43 + Math.random() * 10 : 196 + Math.random() * 16,
          sat: 96,
          light: isGold ? 74 : 78,
          alpha: 0.95,
          twinklePhase: Math.random() * Math.PI * 2,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastMs) / 1000, 0.05);
      lastMs = now;
      const elapsedSec = (now - startMs) / 1000;

      // Timeline choreography:
      // 0.00s - 0.12s: Everything is dark
      // 0.12s - 2.00s: Heavens + clouds + closed Golden Gate descend to center
      // 2.00s - 3.45s: Golden Gate opens (at 2.00s) & Doodle emerges out of the gate
      // 3.45s - 5.45s: Hold 2 seconds after Doodle comes out of the gate
      // 5.45s - 7.15s: Dark fades away & clouds/gate float up and disappear
      // 7.15s: Complete & handoff cleanly to live DoodleCompanion at center
      if (elapsedSec >= 0.85 && !skipShown) {
        skipShown = true;
        setShowSkip(true);
      }

      let nextPhase: IntroPhase = "dark";
      if (elapsedSec >= 5.45) {
        nextPhase = "dissolving";
      } else if (elapsedSec >= 3.45) {
        nextPhase = "doodleOut";
      } else if (elapsedSec >= 2.0) {
        nextPhase = "gateOpening";
      } else if (elapsedSec >= 0.12) {
        nextPhase = "descending";
      }

      if (nextPhase !== phaseRef.current) {
        phaseRef.current = nextPhase;
        setPhase(nextPhase);
      }

      if (elapsedSec >= 0.12 && !descendSfxFired) {
        descendSfxFired = true;
        soundEffects.playIntroHeavensDescend();
      }

      if (elapsedSec >= 2.0 && !gateSfxFired) {
        gateSfxFired = true;
        soundEffects.playIntroGateOpen();
      }

      if (elapsedSec >= 2.28 && !doodleEmergingRef.current) {
        doodleEmergingRef.current = true;
        setDoodleEmerging(true);
      }

      if (elapsedSec >= 2.28 && !emergeSfxFired) {
        emergeSfxFired = true;
        soundEffects.playIntroDoodleEmerge();
      }

      if (elapsedSec >= 2.0 && !burstFired) {
        burstFired = true;
        spawnPortalBurst(window.innerWidth * 0.5, window.innerHeight * 0.5);
      }

      if (elapsedSec >= 5.45 && !dissolveSfxFired) {
        dissolveSfxFired = true;
        soundEffects.playIntroDissolve();
      }

      if (elapsedSec >= 7.15) {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cx = vw * 0.5;
      const cy = vh * 0.5;

      // Subtle buoyant hover on the emerged Doodle + orbital pearls
      if (doodleFloatRef.current && doodleEmergingRef.current) {
        const hoverY = Math.sin(elapsedSec * 2.8) * 4.5;
        const hoverTilt = Math.sin(elapsedSec * 1.9) * 2.4;
        doodleFloatRef.current.style.transform = `translate3d(0px, ${hoverY.toFixed(2)}px, 0px) rotate(${hoverTilt.toFixed(2)}deg)`;
      }

      if (haloOrbitRef.current) {
        const a = elapsedSec * 2.7;
        haloOrbitRef.current.setAttribute("cx", (Math.cos(a) * 25).toFixed(2));
        haloOrbitRef.current.setAttribute(
          "cy",
          (-58 + Math.sin(a) * 7.2).toFixed(2)
        );
      }

      if (sideOrbARef.current && sideOrbBRef.current) {
        const a = elapsedSec * 1.85;
        const b = a + Math.PI;
        const tilt = (-12 * Math.PI) / 180;
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        const ax = Math.cos(a) * 56;
        const ay = Math.sin(a) * 17;
        const bx = Math.cos(b) * 56;
        const by = Math.sin(b) * 17;
        sideOrbARef.current.setAttribute(
          "cx",
          (ax * cosT - ay * sinT).toFixed(2)
        );
        sideOrbARef.current.setAttribute(
          "cy",
          (5 + ax * sinT + ay * cosT).toFixed(2)
        );
        sideOrbBRef.current.setAttribute(
          "cx",
          (bx * cosT - by * sinT).toFixed(2)
        );
        sideOrbBRef.current.setAttribute(
          "cy",
          (5 + bx * sinT + by * cosT).toFixed(2)
        );
      }

      // Ambient golden celestial motes during descent & open portal
      if (elapsedSec >= 0.25 && elapsedSec < 6.4) {
        const rate = elapsedSec >= 2.0 && elapsedSec < 5.45 ? 18 : 9;
        ambientAccum += dt * rate;
        while (ambientAccum >= 1) {
          ambientAccum -= 1;
          sparkles.push({
            x: cx + (Math.random() - 0.5) * Math.min(vw * 0.72, 540),
            y:
              elapsedSec < 1.8
                ? cy * (elapsedSec / 1.8) - 80 + Math.random() * 140
                : cy + (Math.random() - 0.5) * 320,
            vx: (Math.random() - 0.5) * 18,
            vy:
              elapsedSec >= 5.45
                ? -65 - Math.random() * 70
                : -12 - Math.random() * 24,
            size: 1.4 + Math.random() * 2.2,
            age: 0,
            maxAge: 1.0 + Math.random() * 0.7,
            hue: Math.random() > 0.25 ? 44 : 196,
            sat: 95,
            light: 78,
            alpha: 0.75,
            twinklePhase: Math.random() * Math.PI * 2,
          });
        }
      }

      // Extra golden & azure genie trail while Doodle comes out of the gate
      if (elapsedSec >= 2.28 && elapsedSec < 3.7) {
        emergeBurstAccum += dt * 32;
        while (emergeBurstAccum >= 1) {
          emergeBurstAccum -= 1;
          const ang = Math.random() * Math.PI * 2;
          sparkles.push({
            x: cx + Math.cos(ang) * (10 + Math.random() * 28),
            y: cy + Math.sin(ang) * (10 + Math.random() * 28),
            vx: Math.cos(ang) * (25 + Math.random() * 45),
            vy: Math.sin(ang) * (20 + Math.random() * 35) - 12,
            size: 1.8 + Math.random() * 2.6,
            age: 0,
            maxAge: 0.7 + Math.random() * 0.45,
            hue: Math.random() > 0.4 ? 196 : 45,
            sat: 96,
            light: 78,
            alpha: 0.9,
            twinklePhase: Math.random() * Math.PI * 2,
          });
        }
      }

      if (ctx) {
        ctx.clearRect(0, 0, vw, vh);
        for (let i = sparkles.length - 1; i >= 0; i--) {
          const s = sparkles[i];
          s.age += dt;
          if (s.age >= s.maxAge) {
            sparkles.splice(i, 1);
            continue;
          }
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= 0.985;
          const life = 1 - s.age / s.maxAge;
          const twinkle =
            0.55 + 0.45 * Math.sin(s.twinklePhase + s.age * 11);
          const a = s.alpha * life * twinkle;
          const r = s.size * (0.5 + 0.5 * life);

          const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 2.4);
          grad.addColorStop(
            0,
            `hsla(${s.hue}, ${s.sat}%, 95%, ${a.toFixed(3)})`
          );
          grad.addColorStop(
            0.45,
            `hsla(${s.hue}, ${s.sat}%, ${s.light}%, ${(a * 0.7).toFixed(3)})`
          );
          grad.addColorStop(1, `hsla(${s.hue}, ${s.sat}%, ${s.light}%, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(s.x, s.y, r * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", handleUnlockGesture);
      window.removeEventListener("keydown", handleUnlockGesture);
      window.removeEventListener("touchstart", handleUnlockGesture);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDescendingOrLater = phase !== "dark";
  const isGateOpen =
    phase === "gateOpening" || phase === "doodleOut" || phase === "dissolving";
  const isDissolving = phase === "dissolving";

  // Heavens, clouds & gate position:
  // - dark: offscreen above (-105vh)
  // - descending / gateOpening / doodleOut: centered at 0
  // - dissolving: float up & disappear (-115vh, opacity 0)
  const heavensTransform = !isDescendingOrLater
    ? "translate3d(0, -105vh, 0)"
    : isDissolving
      ? "translate3d(0, -115vh, 0)"
      : "translate3d(0, 0, 0)";

  const heavensOpacity = !isDescendingOrLater ? 0 : isDissolving ? 0 : 1;

  return (
    <div
      role="presentation"
      aria-label="Opening heavenly sequence"
      className="fixed inset-0 z-[70] overflow-hidden select-none"
    >
      {/* Layer 1: Total Darkness Backdrop (stays opaque until 2s after doodle exits, then fades away) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-auto"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, #070B18 0%, #03060E 58%, #010206 100%)",
          opacity: isDissolving ? 0 : 1,
          transition: "opacity 1450ms cubic-bezier(0.22, 1, 0.36, 1)",
          pointerEvents: isDissolving ? "none" : "auto",
        }}
      />

      {/* Layer 2: Descending & Ascending Heavens (Divine Light Shafts, Clouds & Golden Gate) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none flex items-center justify-center"
        style={{
          transform: heavensTransform,
          opacity: heavensOpacity,
          transition: isDissolving
            ? "transform 1650ms cubic-bezier(0.4, 0, 0.2, 1), opacity 1350ms ease-out"
            : "transform 1750ms cubic-bezier(0.16, 1, 0.3, 1), opacity 600ms ease-out",
          willChange: "transform, opacity",
        }}
      >
        {/* Celestial Light Rays Descending from the Heavens */}
        <div
          className="absolute inset-x-0 -top-[28vh] h-[125vh] flex justify-center overflow-hidden"
          style={{
            opacity: isGateOpen ? 1 : 0.72,
            transition: "opacity 900ms ease-out",
          }}
        >
          {/* Broad golden celestial dome glow */}
          <div
            className="absolute -top-[10vh] w-[140vw] max-w-[1400px] h-[85vh] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(ellipse at 50% 25%, rgba(255, 251, 235, 0.42) 0%, rgba(253, 224, 71, 0.24) 36%, rgba(245, 158, 11, 0.09) 62%, transparent 78%)",
            }}
          />
          {/* Angled Volumetric Heaven Beams */}
          <div
            className="absolute top-0 w-[180px] sm:w-[260px] h-[110vh] blur-xl"
            style={{
              transform: "rotate(-16deg) translateX(-120px)",
              background:
                "linear-gradient(180deg, rgba(255,251,235,0.38) 0%, rgba(253,224,71,0.16) 55%, transparent 92%)",
            }}
          />
          <div
            className="absolute top-0 w-[240px] sm:w-[340px] h-[115vh] blur-xl"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(254,240,138,0.22) 52%, transparent 90%)",
            }}
          />
          <div
            className="absolute top-0 w-[180px] sm:w-[260px] h-[110vh] blur-xl"
            style={{
              transform: "rotate(16deg) translateX(120px)",
              background:
                "linear-gradient(180deg, rgba(255,251,235,0.38) 0%, rgba(253,224,71,0.16) 55%, transparent 92%)",
            }}
          />
        </div>

        {/* Outer Atmospheric Drifting Heaven Clouds (Top, Left, Right & Horizon Sea) */}
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none overflow-hidden"
          style={{
            opacity: isDissolving ? 0 : 0.94,
            transition: "opacity 1350ms ease-out",
          }}
        >
          {/* Distant Top-Left Cumulus Bank */}
          <svg
            viewBox="0 0 520 200"
            className="absolute -top-6 -left-16 w-[58vw] max-w-[600px] opacity-85"
            style={{
              transform: isDissolving
                ? "translate3d(-70px, -24px, 0) scale(1.08)"
                : isGateOpen
                  ? "translate3d(-18px, 0, 0)"
                  : "translate3d(0, 0, 0)",
              transition: "transform 1400ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <path
              d="M 20 145 C 18 102, 68 74, 118 88 C 146 38, 224 28, 272 64 C 312 34, 384 44, 408 88 C 458 82, 502 114, 492 152 C 446 178, 72 178, 20 145 Z"
              fill="url(#intro_cloudBackGrad)"
            />
          </svg>

          {/* Distant Top-Right Cumulus Bank */}
          <svg
            viewBox="0 0 520 200"
            className="absolute -top-4 -right-16 w-[58vw] max-w-[600px] opacity-85"
            style={{
              transform: isDissolving
                ? "translate3d(70px, -24px, 0) scale(1.08)"
                : isGateOpen
                  ? "translate3d(18px, 0, 0)"
                  : "translate3d(0, 0, 0)",
              transition: "transform 1400ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <path
              d="M 500 145 C 502 102, 452 74, 402 88 C 374 38, 296 28, 248 64 C 208 34, 136 44, 112 88 C 62 82, 18 114, 28 152 C 74 178, 448 178, 500 145 Z"
              fill="url(#intro_cloudBackGrad)"
            />
          </svg>

          {/* Mid-Left Drifting Cloud Puff */}
          <svg
            viewBox="0 0 420 170"
            className="hidden sm:block absolute top-[26%] -left-14 w-[40vw] max-w-[430px] opacity-80"
            style={{
              transform: isDissolving
                ? "translate3d(-85px, 12px, 0)"
                : "translate3d(0, 0, 0)",
              transition: "transform 1350ms ease-out",
            }}
          >
            <path
              d="M 18 122 C 12 86, 54 58, 98 68 C 124 30, 190 22, 234 54 C 272 34, 332 48, 350 86 C 392 84, 412 114, 396 138 C 350 158, 60 156, 18 122 Z"
              fill="url(#intro_cloudLeftGrad)"
            />
          </svg>

          {/* Mid-Right Drifting Cloud Puff */}
          <svg
            viewBox="0 0 420 170"
            className="hidden sm:block absolute top-[26%] -right-14 w-[40vw] max-w-[430px] opacity-80"
            style={{
              transform: isDissolving
                ? "translate3d(85px, 12px, 0)"
                : "translate3d(0, 0, 0)",
              transition: "transform 1350ms ease-out",
            }}
          >
            <path
              d="M 402 122 C 408 86, 366 58, 322 68 C 296 30, 230 22, 186 54 C 148 34, 88 48, 70 86 C 28 84, 8 114, 24 138 C 70 158, 360 156, 402 122 Z"
              fill="url(#intro_cloudRightGrad)"
            />
          </svg>

          {/* Sweeping Lower Celestial Cloud Sea */}
          <svg
            viewBox="0 0 1440 280"
            preserveAspectRatio="none"
            className="absolute -bottom-6 inset-x-0 w-full h-[30vh] min-h-[190px] opacity-95"
            style={{
              transform: isDissolving ? "translateY(48px) scale(1.04)" : "translateY(0)",
              transition: "transform 1400ms ease-out",
            }}
          >
            <path
              d="M -40 220 C 10 152, 96 128, 174 148 C 218 92, 324 84, 386 128 C 446 76, 566 78, 622 126 C 686 88, 768 92, 822 132 C 884 78, 1004 78, 1064 128 C 1134 86, 1236 96, 1282 148 C 1356 128, 1438 152, 1480 218 L 1480 290 L -40 290 Z"
              fill="url(#intro_cloudBackGrad)"
            />
            <path
              d="M -20 250 C 48 190, 148 176, 224 198 C 280 150, 392 148, 456 188 C 522 144, 636 146, 696 188 C 756 150, 868 148, 926 190 C 992 148, 1106 150, 1172 194 C 1254 168, 1368 182, 1460 244 L 1460 295 L -20 295 Z"
              fill="#FFFFFF"
              fillOpacity="0.88"
            />
          </svg>
        </div>

        {/* Centerpiece Stage: Clouds + Ornate Golden Gate */}
        <div className="relative flex items-center justify-center w-[92vw] max-w-[780px] h-[440px]">
          {/* Back Cloud Sanctuary Bank */}
          <svg
            viewBox="0 0 800 420"
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            style={{
              transform: isDissolving ? "scale(1.06)" : "scale(1)",
              transition: "transform 1500ms ease-out",
            }}
          >
            <defs>
              <linearGradient
                id="intro_cloudBackGrad"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#FFFDF5" stopOpacity="0.96" />
                <stop offset="48%" stopColor="#F1F5F9" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.82" />
              </linearGradient>
              <linearGradient
                id="intro_cloudLeftGrad"
                x1="80%"
                y1="10%"
                x2="10%"
                y2="95%"
              >
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="40%" stopColor="#F8FAFC" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>
              <linearGradient
                id="intro_cloudRightGrad"
                x1="20%"
                y1="10%"
                x2="90%"
                y2="95%"
              >
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="40%" stopColor="#F8FAFC" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>
              <radialGradient
                id="intro_portalBurst"
                cx="50%"
                cy="50%"
                r="55%"
              >
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="35%" stopColor="#FEF08A" stopOpacity="0.85" />
                <stop offset="70%" stopColor="#F59E0B" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Warm Celestial Glow Behind Gate */}
            <circle
              cx="400"
              cy="205"
              r={isGateOpen ? 210 : 155}
              fill="url(#intro_portalBurst)"
              style={{ transition: "all 900ms cubic-bezier(0.22, 1, 0.36, 1)" }}
            />

            {/* High Crown Cloud Puff Above Gate */}
            <g opacity="0.84">
              <path
                d="M 215 92 C 218 56, 272 36, 316 54 C 344 20, 420 18, 456 50 C 504 32, 566 52, 578 90 C 552 114, 248 114, 215 92 Z"
                fill="url(#intro_cloudBackGrad)"
              />
            </g>

            {/* Upper Heavenly Cloud Canopy */}
            <g opacity="0.94">
              <path
                d="M 75 162 C 75 112, 138 88, 192 108 C 218 62, 298 48, 354 84 C 382 44, 454 44, 482 82 C 538 52, 610 74, 628 118 C 686 106, 738 140, 725 186 C 684 208, 118 210, 75 162 Z"
                fill="url(#intro_cloudBackGrad)"
              />
            </g>

            {/* Wide Mid-Sky Cloud Horizon Shelf */}
            <g opacity="0.88">
              <path
                d="M -60 250 C -50 202, 24 176, 86 194 C 132 152, 216 154, 260 194 L 540 194 C 584 154, 668 152, 714 194 C 776 176, 850 202, 860 250 C 824 282, -24 282, -60 250 Z"
                fill="url(#intro_cloudBackGrad)"
              />
            </g>

            {/* Left Flanking Cloud Cluster */}
            <g
              style={{
                transform: isDissolving
                  ? "translateX(-48px)"
                  : isGateOpen
                    ? "translateX(-14px)"
                    : "translateX(0px)",
                transition: "transform 1300ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <path
                d="M -22 288 C -32 238, 22 198, 78 210 C 102 158, 190 146, 238 184 C 276 172, 318 198, 314 238 C 340 262, 326 312, 278 324 C 208 338, 42 334, -22 288 Z"
                fill="url(#intro_cloudLeftGrad)"
              />
              <path
                d="M 10 342 C 4 304, 52 280, 98 292 C 132 266, 202 270, 232 302 C 266 292, 306 312, 296 346 C 254 368, 48 368, 10 342 Z"
                fill="url(#intro_cloudLeftGrad)"
                opacity="0.92"
              />
            </g>

            {/* Right Flanking Cloud Cluster */}
            <g
              style={{
                transform: isDissolving
                  ? "translateX(48px)"
                  : isGateOpen
                    ? "translateX(14px)"
                    : "translateX(0px)",
                transition: "transform 1300ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <path
                d="M 822 288 C 832 238, 778 198, 722 210 C 698 158, 610 146, 562 184 C 524 172, 482 198, 486 238 C 460 262, 474 312, 522 324 C 592 338, 758 334, 822 288 Z"
                fill="url(#intro_cloudRightGrad)"
              />
              <path
                d="M 790 342 C 796 304, 748 280, 702 292 C 668 266, 598 270, 568 302 C 534 292, 494 312, 504 346 C 546 368, 752 368, 790 342 Z"
                fill="url(#intro_cloudRightGrad)"
                opacity="0.92"
              />
            </g>
          </svg>

          {/* The Ornate Golden Gate (Opens at 2s) */}
          <div className="relative z-10 w-[236px] sm:w-[274px] h-[288px] sm:h-[330px] flex items-center justify-center">
            {/* Inner Portal Illumination (bursts out when doors swing open) */}
            <div
              className="absolute inset-x-[26px] top-[34px] bottom-[20px] rounded-t-full overflow-hidden pointer-events-none"
              style={{
                background: isGateOpen
                  ? "radial-gradient(ellipse at 50% 48%, #FFFFFF 0%, #FEF9C3 38%, #FDE047 68%, #D97706 100%)"
                  : "radial-gradient(ellipse at 50% 50%, #FEF08A 0%, #B45309 55%, #451A03 100%)",
                boxShadow: isGateOpen
                  ? "0 0 65px 22px rgba(254, 240, 138, 0.85), inset 0 0 36px rgba(255,255,255,0.95)"
                  : "0 0 26px 4px rgba(245, 158, 11, 0.35)",
                transition: "all 950ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {/* Soft rotating sunburst streaks inside the open gate */}
              <div
                className="w-full h-full"
                style={{
                  opacity: isGateOpen ? 0.65 : 0.12,
                  background:
                    "conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.85) 0deg, transparent 22deg, rgba(255,255,255,0.7) 45deg, transparent 70deg, rgba(255,255,255,0.85) 95deg, transparent 130deg, rgba(255,255,255,0.75) 165deg, transparent 200deg, rgba(255,255,255,0.85) 235deg, transparent 275deg, rgba(255,255,255,0.75) 315deg, transparent 360deg)",
                  transition: "opacity 800ms ease-out",
                }}
              />
            </div>

            {/* 3D Hinged Twin Golden Gate Doors */}
            <div
              className="absolute inset-x-[26px] top-[34px] bottom-[20px] flex pointer-events-none"
              style={{ perspective: "1100px" }}
            >
              {/* Left Gate Leaf */}
              <div
                className="w-1/2 h-full"
                style={{
                  transformOrigin: "left center",
                  transform: isGateOpen ? "rotateY(-112deg)" : "rotateY(0deg)",
                  transition: "transform 1100ms cubic-bezier(0.22, 1, 0.36, 1)",
                  transformStyle: "preserve-3d",
                }}
              >
                <svg
                  viewBox="0 0 100 240"
                  preserveAspectRatio="none"
                  className="w-full h-full overflow-visible drop-shadow-[0_6px_14px_rgba(180,83,9,0.5)]"
                >
                  <defs>
                    <linearGradient
                      id="intro_doorGoldL"
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor="#FFFBEB" />
                      <stop offset="28%" stopColor="#FDE047" />
                      <stop offset="68%" stopColor="#D97706" />
                      <stop offset="100%" stopColor="#78350F" />
                    </linearGradient>
                  </defs>
                  {/* Arched Half-Door Frame */}
                  <path
                    d="M 2 238 L 2 88 C 2 34, 44 6, 98 4 L 98 238 Z"
                    fill="rgba(254, 240, 138, 0.16)"
                    stroke="url(#intro_doorGoldL)"
                    strokeWidth="6"
                  />
                  {/* Horizontal Crossbars */}
                  <rect
                    x="4"
                    y="92"
                    width="93"
                    height="7"
                    fill="url(#intro_doorGoldL)"
                  />
                  <rect
                    x="4"
                    y="174"
                    width="93"
                    height="7"
                    fill="url(#intro_doorGoldL)"
                  />
                  <rect
                    x="4"
                    y="228"
                    width="93"
                    height="10"
                    fill="url(#intro_doorGoldL)"
                  />
                  {/* Ornate Vertical Spear Bars */}
                  {[22, 46, 70].map((bx, idx) => (
                    <g key={bx}>
                      <rect
                        x={bx}
                        y={idx === 0 ? 52 : idx === 1 ? 26 : 12}
                        width="4.5"
                        height={idx === 0 ? 182 : idx === 1 ? 208 : 222}
                        rx="2"
                        fill="url(#intro_doorGoldL)"
                      />
                      <circle
                        cx={bx + 2.25}
                        cy={idx === 0 ? 50 : idx === 1 ? 24 : 10}
                        r="3.2"
                        fill="#FFFBEB"
                        stroke="#B45309"
                        strokeWidth="1"
                      />
                    </g>
                  ))}
                  {/* Filigree Scrollwork + Central Half Sunburst Medallion */}
                  <path
                    d="M 14 142 C 26 116, 62 116, 76 142 C 62 162, 26 162, 14 142 Z"
                    fill="none"
                    stroke="#FDE047"
                    strokeWidth="2.6"
                  />
                  <path
                    d="M 98 112 A 22 22 0 0 0 98 156"
                    fill="#FEF08A"
                    stroke="#B45309"
                    strokeWidth="2.4"
                  />
                  {/* Center Seam Light */}
                  <line
                    x1="98.5"
                    y1="6"
                    x2="98.5"
                    y2="236"
                    stroke="#FFFBEB"
                    strokeWidth="2"
                    opacity={isGateOpen ? 0 : 0.9}
                  />
                </svg>
              </div>

              {/* Right Gate Leaf */}
              <div
                className="w-1/2 h-full"
                style={{
                  transformOrigin: "right center",
                  transform: isGateOpen ? "rotateY(112deg)" : "rotateY(0deg)",
                  transition: "transform 1100ms cubic-bezier(0.22, 1, 0.36, 1)",
                  transformStyle: "preserve-3d",
                }}
              >
                <svg
                  viewBox="0 0 100 240"
                  preserveAspectRatio="none"
                  className="w-full h-full overflow-visible drop-shadow-[0_6px_14px_rgba(180,83,9,0.5)]"
                >
                  <defs>
                    <linearGradient
                      id="intro_doorGoldR"
                      x1="100%"
                      y1="0%"
                      x2="0%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor="#FFFBEB" />
                      <stop offset="28%" stopColor="#FDE047" />
                      <stop offset="68%" stopColor="#D97706" />
                      <stop offset="100%" stopColor="#78350F" />
                    </linearGradient>
                  </defs>
                  {/* Arched Half-Door Frame */}
                  <path
                    d="M 98 238 L 98 88 C 98 34, 56 6, 2 4 L 2 238 Z"
                    fill="rgba(254, 240, 138, 0.16)"
                    stroke="url(#intro_doorGoldR)"
                    strokeWidth="6"
                  />
                  {/* Horizontal Crossbars */}
                  <rect
                    x="3"
                    y="92"
                    width="93"
                    height="7"
                    fill="url(#intro_doorGoldR)"
                  />
                  <rect
                    x="3"
                    y="174"
                    width="93"
                    height="7"
                    fill="url(#intro_doorGoldR)"
                  />
                  <rect
                    x="3"
                    y="228"
                    width="93"
                    height="10"
                    fill="url(#intro_doorGoldR)"
                  />
                  {/* Ornate Vertical Spear Bars */}
                  {[25.5, 49.5, 73.5].map((bx, idx) => (
                    <g key={bx}>
                      <rect
                        x={bx}
                        y={idx === 2 ? 52 : idx === 1 ? 26 : 12}
                        width="4.5"
                        height={idx === 2 ? 182 : idx === 1 ? 208 : 222}
                        rx="2"
                        fill="url(#intro_doorGoldR)"
                      />
                      <circle
                        cx={bx + 2.25}
                        cy={idx === 2 ? 50 : idx === 1 ? 24 : 10}
                        r="3.2"
                        fill="#FFFBEB"
                        stroke="#B45309"
                        strokeWidth="1"
                      />
                    </g>
                  ))}
                  {/* Filigree Scrollwork + Central Half Sunburst Medallion */}
                  <path
                    d="M 86 142 C 74 116, 38 116, 24 142 C 38 162, 74 162, 86 142 Z"
                    fill="none"
                    stroke="#FDE047"
                    strokeWidth="2.6"
                  />
                  <path
                    d="M 2 112 A 22 22 0 0 1 2 156"
                    fill="#FEF08A"
                    stroke="#B45309"
                    strokeWidth="2.4"
                  />
                </svg>
              </div>
            </div>

            {/* Outer Sculpted Golden Archway & Pillars */}
            <svg
              viewBox="0 0 260 310"
              className="relative z-20 w-full h-full overflow-visible pointer-events-none drop-shadow-[0_14px_30px_rgba(217,119,6,0.45)]"
            >
              <defs>
                <linearGradient
                  id="intro_archGold"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#FFFDF5" />
                  <stop offset="22%" stopColor="#FEF08A" />
                  <stop offset="55%" stopColor="#F59E0B" />
                  <stop offset="85%" stopColor="#B45309" />
                  <stop offset="100%" stopColor="#78350F" />
                </linearGradient>
                <linearGradient
                  id="intro_pillarGold"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <stop offset="0%" stopColor="#92400E" />
                  <stop offset="26%" stopColor="#FEF08A" />
                  <stop offset="52%" stopColor="#FFFBEB" />
                  <stop offset="76%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#78350F" />
                </linearGradient>
              </defs>

              {/* Semicircular Grand Golden Arch */}
              <path
                d="M 24 128 C 24 38, 236 38, 236 128"
                fill="none"
                stroke="url(#intro_archGold)"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <path
                d="M 32 128 C 32 50, 228 50, 228 128"
                fill="none"
                stroke="#FFFBEB"
                strokeWidth="2.2"
                opacity="0.82"
              />

              {/* Left Fluted Pillar + Capital + Plinth */}
              <rect
                x="14"
                y="126"
                width="20"
                height="156"
                rx="3"
                fill="url(#intro_pillarGold)"
                stroke="#B45309"
                strokeWidth="1.2"
              />
              <rect
                x="10"
                y="118"
                width="28"
                height="11"
                rx="3"
                fill="url(#intro_archGold)"
              />
              <rect
                x="8"
                y="280"
                width="32"
                height="14"
                rx="3"
                fill="url(#intro_archGold)"
              />

              {/* Right Fluted Pillar + Capital + Plinth */}
              <rect
                x="226"
                y="126"
                width="20"
                height="156"
                rx="3"
                fill="url(#intro_pillarGold)"
                stroke="#B45309"
                strokeWidth="1.2"
              />
              <rect
                x="222"
                y="118"
                width="28"
                height="11"
                rx="3"
                fill="url(#intro_archGold)"
              />
              <rect
                x="220"
                y="280"
                width="32"
                height="14"
                rx="3"
                fill="url(#intro_archGold)"
              />

              {/* Keystone Celestial Halo & Droplet Crest at the Arch Crown */}
              <g transform="translate(130 44)">
                <ellipse
                  cx="0"
                  cy="-22"
                  rx="22"
                  ry="6"
                  fill="none"
                  stroke="#FEF08A"
                  strokeWidth="3"
                />
                <circle
                  cx="0"
                  cy="0"
                  r="16"
                  fill="url(#intro_archGold)"
                  stroke="#FFFBEB"
                  strokeWidth="2"
                />
                <path
                  d="M 0 -9 C 6 -9, 9 -3, 7 2 C 6 6, 2 9, 0 11 C -2 9, -6 6, -7 2 C -9 -3, -6 -9, 0 -9 Z"
                  fill="#E0F2FE"
                  stroke="#FFFBEB"
                  strokeWidth="1.2"
                />
              </g>
            </svg>
          </div>

          {/* Foreground Cloud Threshold Cushion */}
          <svg
            viewBox="0 0 800 420"
            className="absolute inset-0 z-30 w-full h-full overflow-visible pointer-events-none"
          >
            <defs>
              <linearGradient
                id="intro_cloudFrontGrad"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="42%" stopColor="#F1F5F9" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>
            </defs>
            <g
              style={{
                transform: isDissolving ? "translateY(16px)" : "translateY(0)",
                transition: "transform 1300ms ease-out",
              }}
            >
              <path
                d="M 135 344 C 132 308, 178 286, 224 298 C 254 274, 310 278, 336 306 C 368 292, 434 292, 464 306 C 492 278, 546 274, 576 298 C 624 286, 668 308, 664 344 C 626 372, 174 372, 135 344 Z"
                fill="url(#intro_cloudFrontGrad)"
              />
            </g>
          </svg>
        </div>
      </div>

      {/* Layer 3: Sparkle & Genie Stardust Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-[72] pointer-events-none"
      />

      {/* Layer 4: The Doodle Emerging Out of the Open Golden Gate into Center */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[74] pointer-events-none flex items-center justify-center"
      >
        <div
          style={{
            width: "86px",
            height: "102px",
            transform: doodleEmerging
              ? "translate3d(0px, 0px, 0px) scale(1)"
              : "translate3d(0px, -12px, 0px) scale(0.16)",
            opacity: doodleEmerging ? 1 : 0,
            transition:
              "transform 1150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 520ms ease-out",
            willChange: "transform, opacity",
          }}
        >
          <div ref={doodleFloatRef} className="w-full h-full">
            <svg
              viewBox="-70 -85 140 165"
              className="w-full h-full overflow-visible drop-shadow-[0_14px_26px_rgba(56,189,248,0.45)]"
            >
              <defs>
                <radialGradient
                  id="intro_dropletBodyGrad"
                  cx="34%"
                  cy="24%"
                  r="76%"
                >
                  <stop offset="0%" stopColor="#C4F1FF" />
                  <stop offset="22%" stopColor="#60CFFF" />
                  <stop offset="56%" stopColor="#0F87F5" />
                  <stop offset="86%" stopColor="#094EB8" />
                  <stop offset="100%" stopColor="#062E75" />
                </radialGradient>
                <radialGradient
                  id="intro_causticBellyGrad"
                  cx="52%"
                  cy="74%"
                  r="48%"
                >
                  <stop offset="0%" stopColor="rgba(165, 243, 252, 0.72)" />
                  <stop offset="55%" stopColor="rgba(56, 189, 248, 0.34)" />
                  <stop offset="100%" stopColor="rgba(14, 165, 233, 0)" />
                </radialGradient>
                <linearGradient
                  id="intro_dropletRimGlow"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="rgba(255, 255, 255, 0.9)" />
                  <stop offset="45%" stopColor="rgba(186, 230, 253, 0.5)" />
                  <stop offset="100%" stopColor="rgba(125, 211, 252, 0.8)" />
                </linearGradient>
                <linearGradient
                  id="intro_waterShine"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="rgba(255, 255, 255, 0.94)" />
                  <stop offset="65%" stopColor="rgba(255, 255, 255, 0.35)" />
                  <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
                </linearGradient>
                <radialGradient
                  id="intro_orbitalBallGrad"
                  cx="35%"
                  cy="30%"
                  r="70%"
                >
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="45%" stopColor="#BAE6FD" />
                  <stop offset="100%" stopColor="#0284C7" />
                </radialGradient>
                <filter
                  id="intro_haloGlow"
                  x="-50%"
                  y="-80%"
                  width="200%"
                  height="260%"
                >
                  <feGaussianBlur stdDeviation="3.4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Tilted Orbital Ring */}
              <g transform="translate(0 5) rotate(-12)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="56"
                  ry="17"
                  fill="none"
                  stroke="rgba(56, 189, 248, 0.35)"
                  strokeWidth="1.3"
                  strokeDasharray="3 4"
                />
              </g>

              {/* Glowing Halo */}
              <g filter="url(#intro_haloGlow)">
                <g className="halo-shimmer">
                  <ellipse
                    cx="0"
                    cy="-58"
                    rx="25"
                    ry="7.2"
                    fill="none"
                    stroke="rgba(125, 211, 252, 0.85)"
                    strokeWidth="6.5"
                    opacity="0.55"
                  />
                  <ellipse
                    cx="0"
                    cy="-58"
                    rx="25"
                    ry="7.2"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="3.2"
                  />
                  <ellipse
                    cx="0"
                    cy="-58"
                    rx="25"
                    ry="7.2"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                    opacity="0.9"
                  />
                  <circle
                    ref={haloOrbitRef}
                    cx="25"
                    cy="-58"
                    r="4.2"
                    fill="url(#intro_orbitalBallGrad)"
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                </g>
              </g>

              {/* Upside-down Water Droplet Body */}
              <path
                d="M 0 -42 C 33 -42, 47 -15, 41 11 C 35 33, 14 48, 0 60 C -14 48, -35 33, -41 11 C -47 -15, -33 -42, 0 -42 Z"
                fill="url(#intro_dropletBodyGrad)"
                stroke="url(#intro_dropletRimGlow)"
                strokeWidth="1.8"
              />
              <path
                d="M -30 14 C -24 34, -9 48, 0 57 C 9 48, 24 34, 30 14 C 15 26, -15 26, -30 14 Z"
                fill="url(#intro_causticBellyGrad)"
              />
              <g fill="rgba(224, 242, 254, 0.55)">
                <circle cx="-18" cy="22" r="2.2" />
                <circle cx="19" cy="25" r="1.7" />
                <circle cx="-5" cy="37" r="1.4" />
                <circle cx="26" cy="11" r="1.3" />
              </g>

              {/* Specular Highlights */}
              <path
                d="M -27 -26 C -18 -35, -7 -37, 2 -35 C -6 -28, -16 -22, -23 -11 C -28 -14, -31 -21, -27 -26 Z"
                fill="url(#intro_waterShine)"
                opacity="0.88"
              />
              <circle cx="-29" cy="-5" r="2.9" fill="rgba(255,255,255,0.72)" />
              <path
                d="M 30 -18 C 35 -8, 35 5, 31 15"
                fill="none"
                stroke="rgba(224, 242, 254, 0.42)"
                strokeWidth="2.1"
                strokeLinecap="round"
              />

              {/* Rosy Cheeks */}
              <ellipse
                cx="-23"
                cy="3"
                rx="6.8"
                ry="3.9"
                fill="rgba(244, 114, 182, 0.55)"
              />
              <ellipse
                cx="23"
                cy="3"
                rx="6.8"
                ry="3.9"
                fill="rgba(244, 114, 182, 0.55)"
              />

              {/* Cheerful Radiant Eyes & Smile */}
              <g>
                <ellipse cx="-15" cy="-9" rx="5.5" ry="6.0" fill="#082F49" />
                <ellipse cx="15" cy="-9" rx="5.5" ry="6.0" fill="#082F49" />
                <circle cx="-13.2" cy="-11.2" r="2.2" fill="#FFFFFF" />
                <circle cx="16.8" cy="-11.2" r="2.2" fill="#FFFFFF" />
                <circle
                  cx="-16.8"
                  cy="-7"
                  r="1"
                  fill="rgba(255,255,255,0.65)"
                />
                <circle
                  cx="13.2"
                  cy="-7"
                  r="1"
                  fill="rgba(255,255,255,0.65)"
                />
                <path
                  d="M -8 3.5 Q 0 13 8 3.5"
                  fill="none"
                  stroke="#082F49"
                  strokeWidth="2.7"
                  strokeLinecap="round"
                />
              </g>

              {/* Sparkles beside halo */}
              <g fill="#FDE047" stroke="#FFFBEB" strokeWidth="0.7">
                <path d="M -34 -50 L -32.2 -54 L -30.4 -50 L -26.5 -48.2 L -30.4 -46.4 L -32.2 -42.5 L -34 -46.4 L -37.9 -48.2 Z" />
                <path d="M 33 -52 L 34.6 -55.5 L 36.2 -52 L 39.7 -50.4 L 36.2 -48.8 L 34.6 -45.3 L 33 -48.8 L 29.5 -50.4 Z" />
              </g>

              {/* Side Orbiting Pearls */}
              <circle
                ref={sideOrbARef}
                cx="54"
                cy="-6"
                r="5.6"
                fill="url(#intro_orbitalBallGrad)"
                stroke="#FFFFFF"
                strokeWidth="1.1"
                filter="url(#intro_haloGlow)"
              />
              <circle
                ref={sideOrbBRef}
                cx="-54"
                cy="16"
                r="5.6"
                fill="url(#intro_orbitalBallGrad)"
                stroke="#FFFFFF"
                strokeWidth="1.1"
                filter="url(#intro_haloGlow)"
              />
            </svg>
          </div>
        </div>
      </div>

      {/* Subtle Skip Control (only shown after 0.85s and hides during dissolve) */}
      {showSkip && !isDissolving && (
        <button
          type="button"
          onClick={finishImmediately}
          className="fixed bottom-5 right-5 z-[75] px-3.5 py-2 text-xs font-medium text-amber-100/80 hover:text-white bg-white/5 hover:bg-white/12 border border-amber-200/20 rounded-lg backdrop-blur-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          Skip intro
        </button>
      )}
    </div>
  );
};
