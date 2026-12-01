import type { CompanionMode } from "../types";

const MALE_VOICE_RE =
  /\b(daniel|alex|david|mark|aaron|fred|george|arthur|oliver|ryan|matthew|james|guy|brian|andrew|christopher|eric|rishi|thomas|nathan|edward|lee|tom|male|man)\b/i;

const FEMALE_VOICE_RE =
  /\b(samantha|aria|jenny|zira|victoria|karen|susan|hazel|serena|moira|tessa|fiona|veena|lekha|alice|amelie|anna|kathy|princess|female|woman)\b/i;

export interface SpeechVoiceConfig {
  voice?: SpeechSynthesisVoice;
  pitch: number;
  rate: number;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // Ignore if speechSynthesis is restricted
  }
}

export function selectSpeechVoiceConfig(
  companionMode: CompanionMode
): SpeechVoiceConfig {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return companionMode === "angels-demons"
      ? { pitch: 0.78, rate: 0.96 }
      : { pitch: 1.06, rate: 1.02 };
  }

  const voices = window.speechSynthesis.getVoices();
  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  const pool = enVoices.length > 0 ? enVoices : voices;

  if (companionMode === "angels-demons") {
    const maleVoice =
      pool.find((v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name)) ||
      voices.find((v) => MALE_VOICE_RE.test(v.name) && !FEMALE_VOICE_RE.test(v.name));

    if (maleVoice) {
      return {
        voice: maleVoice,
        pitch: 0.88,
        rate: 0.97,
      };
    }

    const neutralVoice =
      pool.find((v) => !FEMALE_VOICE_RE.test(v.name)) || pool[0];

    return {
      voice: neutralVoice,
      pitch: 0.72,
      rate: 0.95,
    };
  }

  const femaleVoice =
    pool.find(
      (v) =>
        FEMALE_VOICE_RE.test(v.name) &&
        !MALE_VOICE_RE.test(v.name) &&
        /(natural|samantha|google|aria|jenny)/i.test(v.name)
    ) ||
    pool.find((v) => FEMALE_VOICE_RE.test(v.name) && !MALE_VOICE_RE.test(v.name)) ||
    pool.find((v) => !MALE_VOICE_RE.test(v.name)) ||
    pool[0];

  const isExplicitFemale = femaleVoice
    ? FEMALE_VOICE_RE.test(femaleVoice.name)
    : false;

  return {
    voice: femaleVoice,
    pitch: isExplicitFemale ? 1.06 : 1.12,
    rate: 1.02,
  };
}
