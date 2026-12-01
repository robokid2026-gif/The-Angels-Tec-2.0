import { useEffect, useState } from "react";

export type TimeOfDayPeriod = "dawn" | "day" | "sunset" | "midnight";

export interface TimeOfDayTheme {
  period: TimeOfDayPeriod;
  hourDecimal: number;
  pageBackground: string;
  radialWashBackground: string;
  shellBackground: string;
  haloStroke: string;
  haloGlowColor: string;
  haloInnerTint: string;
  angelHaloStroke: string;
  angelHaloGlow: string;
  composerFadeColor: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface ThemeKeyframe {
  hour: number;
  bgTop: RGB;
  bgMid: RGB;
  bgBottom: RGB;
  orbPrimary: RGB;
  orbPrimaryAlpha: number;
  orbSecondary: RGB;
  orbSecondaryAlpha: number;
  haloStroke: RGB;
  haloGlow: RGB;
  haloGlowAlpha: number;
  haloInner: RGB;
  angelHalo: RGB;
  angelGlow: RGB;
}

function hex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgba(c: RGB, alpha: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha.toFixed(2)})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
  };
}

const KEYFRAMES: ThemeKeyframe[] = [
  {
    // 00:00 Midnight — cool moonlit indigo / sapphire slate
    hour: 0,
    bgTop: { r: 214, g: 226, b: 247 },
    bgMid: { r: 196, g: 212, b: 242 },
    bgBottom: { r: 176, g: 196, b: 236 },
    orbPrimary: { r: 79, g: 70, b: 229 },
    orbPrimaryAlpha: 0.24,
    orbSecondary: { r: 56, g: 189, b: 248 },
    orbSecondaryAlpha: 0.2,
    haloStroke: { r: 129, g: 140, b: 248 }, // #818CF8 cool midnight indigo
    haloGlow: { r: 99, g: 102, b: 241 },
    haloGlowAlpha: 0.88,
    haloInner: { r: 224, g: 231, b: 255 },
    angelHalo: { r: 191, g: 219, b: 254 }, // moonlit silver-blue gold shift
    angelGlow: { r: 99, g: 102, b: 241 },
  },
  {
    // 04:30 Late Midnight — deep cool pre-dawn blue
    hour: 4.5,
    bgTop: { r: 218, g: 228, b: 246 },
    bgMid: { r: 202, g: 216, b: 242 },
    bgBottom: { r: 186, g: 204, b: 236 },
    orbPrimary: { r: 99, g: 102, b: 241 },
    orbPrimaryAlpha: 0.22,
    orbSecondary: { r: 56, g: 189, b: 248 },
    orbSecondaryAlpha: 0.19,
    haloStroke: { r: 129, g: 140, b: 248 },
    haloGlow: { r: 79, g: 70, b: 229 },
    haloGlowAlpha: 0.84,
    haloInner: { r: 224, g: 231, b: 255 },
    angelHalo: { r: 219, g: 234, b: 254 },
    angelGlow: { r: 129, g: 140, b: 248 },
  },
  {
    // 06:30 Dawn — warm golden-peach sunrise tones
    hour: 6.5,
    bgTop: { r: 255, g: 245, b: 235 },
    bgMid: { r: 254, g: 232, b: 214 },
    bgBottom: { r: 252, g: 219, b: 198 },
    orbPrimary: { r: 251, g: 146, b: 60 },
    orbPrimaryAlpha: 0.28,
    orbSecondary: { r: 244, g: 114, b: 182 },
    orbSecondaryAlpha: 0.2,
    haloStroke: { r: 251, g: 146, b: 60 }, // warm sunrise coral-gold
    haloGlow: { r: 249, g: 115, b: 22 },
    haloGlowAlpha: 0.86,
    haloInner: { r: 255, g: 247, b: 237 },
    angelHalo: { r: 253, g: 186, b: 116 },
    angelGlow: { r: 249, g: 115, b: 22 },
  },
  {
    // 09:00 Morning — crisp celestial sky blue
    hour: 9,
    bgTop: { r: 245, g: 249, b: 253 },
    bgMid: { r: 237, g: 246, b: 254 },
    bgBottom: { r: 228, g: 241, b: 253 },
    orbPrimary: { r: 125, g: 211, b: 252 },
    orbPrimaryAlpha: 0.22,
    orbSecondary: { r: 186, g: 230, b: 253 },
    orbSecondaryAlpha: 0.18,
    haloStroke: { r: 125, g: 211, b: 252 }, // #7DD3FC
    haloGlow: { r: 56, g: 189, b: 248 },
    haloGlowAlpha: 0.85,
    haloInner: { r: 255, g: 255, b: 255 },
    angelHalo: { r: 253, g: 224, b: 71 },
    angelGlow: { r: 251, g: 191, b: 36 },
  },
  {
    // 15:30 Mid-Afternoon — celestial sky blue
    hour: 15.5,
    bgTop: { r: 245, g: 249, b: 253 },
    bgMid: { r: 237, g: 246, b: 254 },
    bgBottom: { r: 228, g: 241, b: 253 },
    orbPrimary: { r: 125, g: 211, b: 252 },
    orbPrimaryAlpha: 0.22,
    orbSecondary: { r: 186, g: 230, b: 253 },
    orbSecondaryAlpha: 0.18,
    haloStroke: { r: 125, g: 211, b: 252 },
    haloGlow: { r: 56, g: 189, b: 248 },
    haloGlowAlpha: 0.85,
    haloInner: { r: 255, g: 255, b: 255 },
    angelHalo: { r: 253, g: 224, b: 71 },
    angelGlow: { r: 251, g: 191, b: 36 },
  },
  {
    // 18:00 Sunset — rich warm golden-amber & rose tones
    hour: 18,
    bgTop: { r: 255, g: 244, b: 230 },
    bgMid: { r: 254, g: 229, b: 205 },
    bgBottom: { r: 252, g: 211, b: 186 },
    orbPrimary: { r: 249, g: 115, b: 22 },
    orbPrimaryAlpha: 0.3,
    orbSecondary: { r: 244, g: 114, b: 182 },
    orbSecondaryAlpha: 0.24,
    haloStroke: { r: 251, g: 146, b: 60 }, // warm sunset orange-amber
    haloGlow: { r: 245, g: 158, b: 11 },
    haloGlowAlpha: 0.9,
    haloInner: { r: 255, g: 247, b: 237 },
    angelHalo: { r: 251, g: 146, b: 60 },
    angelGlow: { r: 234, g: 88, b: 12 },
  },
  {
    // 19:30 Late Dusk — warm sunset fading toward twilight violet
    hour: 19.5,
    bgTop: { r: 242, g: 231, b: 245 },
    bgMid: { r: 231, g: 216, b: 240 },
    bgBottom: { r: 214, g: 205, b: 238 },
    orbPrimary: { r: 244, g: 114, b: 182 },
    orbPrimaryAlpha: 0.24,
    orbSecondary: { r: 129, g: 140, b: 248 },
    orbSecondaryAlpha: 0.24,
    haloStroke: { r: 192, g: 132, b: 252 }, // twilight dusk violet-amber shift
    haloGlow: { r: 168, g: 85, b: 247 },
    haloGlowAlpha: 0.85,
    haloInner: { r: 250, g: 245, b: 255 },
    angelHalo: { r: 245, g: 158, b: 11 },
    angelGlow: { r: 168, g: 85, b: 247 },
  },
  {
    // 21:30 Night — cool midnight indigo tones
    hour: 21.5,
    bgTop: { r: 216, g: 227, b: 247 },
    bgMid: { r: 198, g: 214, b: 242 },
    bgBottom: { r: 180, g: 199, b: 236 },
    orbPrimary: { r: 79, g: 70, b: 229 },
    orbPrimaryAlpha: 0.24,
    orbSecondary: { r: 56, g: 189, b: 248 },
    orbSecondaryAlpha: 0.21,
    haloStroke: { r: 129, g: 140, b: 248 },
    haloGlow: { r: 99, g: 102, b: 241 },
    haloGlowAlpha: 0.88,
    haloInner: { r: 224, g: 231, b: 255 },
    angelHalo: { r: 191, g: 219, b: 254 },
    angelGlow: { r: 99, g: 102, b: 241 },
  },
];

function getPeriodFromHour(hour: number): TimeOfDayPeriod {
  if (hour >= 5.25 && hour < 8.0) return "dawn";
  if (hour >= 8.0 && hour < 16.5) return "day";
  if (hour >= 16.5 && hour < 20.25) return "sunset";
  return "midnight";
}

export function computeTimeOfDayTheme(date: Date = new Date()): TimeOfDayTheme {
  const hourDecimal = date.getHours() + date.getMinutes() / 60;
  const period = getPeriodFromHour(hourDecimal);

  let prev = KEYFRAMES[KEYFRAMES.length - 1];
  let next = KEYFRAMES[0];
  let span = 24 - prev.hour + next.hour;
  let offset = hourDecimal >= prev.hour ? hourDecimal - prev.hour : 24 - prev.hour + hourDecimal;

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (hourDecimal >= a.hour && hourDecimal <= b.hour) {
      prev = a;
      next = b;
      span = b.hour - a.hour;
      offset = hourDecimal - a.hour;
      break;
    }
  }

  const rawT = span > 0 ? Math.max(0, Math.min(1, offset / span)) : 0;
  // Smoothstep interpolation for organic sky shifts
  const t = rawT * rawT * (3 - 2 * rawT);

  const bgTop = lerpRGB(prev.bgTop, next.bgTop, t);
  const bgMid = lerpRGB(prev.bgMid, next.bgMid, t);
  const bgBottom = lerpRGB(prev.bgBottom, next.bgBottom, t);
  const orbPrimary = lerpRGB(prev.orbPrimary, next.orbPrimary, t);
  const orbPrimaryAlpha = lerp(prev.orbPrimaryAlpha, next.orbPrimaryAlpha, t);
  const orbSecondary = lerpRGB(prev.orbSecondary, next.orbSecondary, t);
  const orbSecondaryAlpha = lerp(prev.orbSecondaryAlpha, next.orbSecondaryAlpha, t);
  const haloStrokeRGB = lerpRGB(prev.haloStroke, next.haloStroke, t);
  const haloGlowRGB = lerpRGB(prev.haloGlow, next.haloGlow, t);
  const haloGlowAlpha = lerp(prev.haloGlowAlpha, next.haloGlowAlpha, t);
  const haloInnerRGB = lerpRGB(prev.haloInner, next.haloInner, t);
  const angelHaloRGB = lerpRGB(prev.angelHalo, next.angelHalo, t);
  const angelGlowRGB = lerpRGB(prev.angelGlow, next.angelGlow, t);

  const cTop = hex(bgTop.r, bgTop.g, bgTop.b);
  const cMid = hex(bgMid.r, bgMid.g, bgMid.b);
  const cBottom = hex(bgBottom.r, bgBottom.g, bgBottom.b);

  return {
    period,
    hourDecimal,
    pageBackground: `linear-gradient(155deg, ${cTop} 0%, ${cMid} 52%, ${cBottom} 100%)`,
    radialWashBackground: `radial-gradient(circle at 80% 18%, ${rgba(orbPrimary, orbPrimaryAlpha)}, transparent 46%), radial-gradient(circle at 15% 85%, ${rgba(orbSecondary, orbSecondaryAlpha)}, transparent 50%)`,
    shellBackground: `linear-gradient(155deg, ${cTop} 0%, ${cMid} 52%, ${cBottom} 100%)`,
    haloStroke: hex(haloStrokeRGB.r, haloStrokeRGB.g, haloStrokeRGB.b),
    haloGlowColor: rgba(haloGlowRGB, haloGlowAlpha),
    haloInnerTint: hex(haloInnerRGB.r, haloInnerRGB.g, haloInnerRGB.b),
    angelHaloStroke: hex(angelHaloRGB.r, angelHaloRGB.g, angelHaloRGB.b),
    angelHaloGlow: rgba(angelGlowRGB, 0.78),
    composerFadeColor: rgba(bgBottom, 0.92),
  };
}

export function useTimeOfDayTheme(): TimeOfDayTheme {
  const [theme, setTheme] = useState<TimeOfDayTheme>(() =>
    computeTimeOfDayTheme()
  );

  useEffect(() => {
    const refresh = () => {
      setTheme(computeTimeOfDayTheme());
    };
    const interval = window.setInterval(refresh, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return theme;
}
