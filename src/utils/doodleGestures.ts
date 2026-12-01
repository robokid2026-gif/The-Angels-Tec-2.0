import type { CompanionMode, DoodleExpression } from "../types";

export type DoodleGestureId =
  | "double-touch"
  | "rub"
  | "circle"
  | "halo-spin"
  | "boundary-hit"
  | "boop"
  | "tickle"
  | "heart"
  | "swipe-up"
  | "lullaby"
  | "triple-tap"
  | "cheek-poke"
  | "swipe-left"
  | "swipe-right"
  | "diagonal-fling"
  | "right-click"
  | "wheel-up"
  | "wheel-down"
  | "deep-breath"
  | "halo-tap";

export interface DoodleGestureInfo {
  id: DoodleGestureId | "listening";
  gesture: string;
  shortGesture: string;
  activationHint: string;
  angelsDemonsGesture: string;
  angelsDemonsShortGesture: string;
  angelsDemonsActivationHint: string;
  angelsEmotion: string;
  angelsDemonsEmotion: string;
  targetExpression: DoodleExpression;
  angelsDemonsExpression: DoodleExpression;
  description: string;
  angelsDemonsDescription: string;
  interactive: boolean;
}

export const DOODLE_GESTURE_CONTROLS: DoodleGestureInfo[] = [
  {
    id: "double-touch",
    gesture: "2 Touch / Double-Tap",
    shortGesture: "2 Touch",
    activationHint: "Double-tap or 2-finger touch doodle",
    angelsDemonsGesture: "2 Touch / Staff Slam",
    angelsDemonsShortGesture: "Staff Slam",
    angelsDemonsActivationHint: "Double-tap or 2-finger touch to slam staff",
    angelsEmotion: "Angry",
    angelsDemonsEmotion: "Ground-Break",
    targetExpression: "angry",
    angelsDemonsExpression: "proud",
    description:
      "Double-tap or touch with 2 fingers on the doodle.",
    angelsDemonsDescription:
      "Double-tap or touch with 2 fingers to fly up and slam the golden staff into the ground.",
    interactive: true,
  },
  {
    id: "rub",
    gesture: "Rub or Hold",
    shortGesture: "Rub / Hold",
    activationHint: "Rub back & forth or hold doodle",
    angelsDemonsGesture: "Twin Aura Rub",
    angelsDemonsShortGesture: "Aura Rub",
    angelsDemonsActivationHint: "Rub across Angel & Demon seam or hold",
    angelsEmotion: "Calm",
    angelsDemonsEmotion: "Harmonized",
    targetExpression: "calm",
    angelsDemonsExpression: "calm",
    description:
      "Rub back and forth or press and hold the doodle.",
    angelsDemonsDescription:
      "Rub across the Angel and Demon halves or hold gently to harmonize both sides.",
    interactive: true,
  },
  {
    id: "circle",
    gesture: "Drag in Circles",
    shortGesture: "Circle Drag",
    activationHint: "Drag doodle in fast circles",
    angelsDemonsGesture: "Circle Loop / Heaven & Hell Clash",
    angelsDemonsShortGesture: "Loop Clash",
    angelsDemonsActivationHint: "Drag in fast loops for locked battle",
    angelsEmotion: "Dizzy",
    angelsDemonsEmotion: "Heaven & Hell Clash",
    targetExpression: "dizzy",
    angelsDemonsExpression: "dizzy",
    description:
      "Drag the doodle around in fast loops.",
    angelsDemonsDescription:
      "Drag in fast loops to summon God & Demon from the sky for a lightning clash.",
    interactive: true,
  },
  {
    id: "halo-spin",
    gesture: "Spin / Flick Halo",
    shortGesture: "Spin Halo",
    activationHint: "Drag or flick the glowing halo",
    angelsDemonsGesture: "Spin Twin Sun-Halo",
    angelsDemonsShortGesture: "Sun-Halo Spin",
    angelsDemonsActivationHint: "Drag or flick the split sun-halo",
    angelsEmotion: "Joyous",
    angelsDemonsEmotion: "Radiant",
    targetExpression: "joyous",
    angelsDemonsExpression: "joyous",
    description:
      "Flick or spin the glowing halo above the doodle.",
    angelsDemonsDescription:
      "Flick or spin the split sun-halo above the twins for radiant joy.",
    interactive: true,
  },
  {
    id: "boundary-hit",
    gesture: "Throw to Wall",
    shortGesture: "Wall Throw",
    activationHint: "Fling doodle hard to screen edge",
    angelsDemonsGesture: "Edge Slam / Twin Split",
    angelsDemonsShortGesture: "Twin Split",
    angelsDemonsActivationHint: "Fling to edge to split Angel & Demon",
    angelsEmotion: "Sad",
    angelsDemonsEmotion: "Split & Reunite",
    targetExpression: "sad",
    angelsDemonsExpression: "sad",
    description:
      "Fling the doodle hard against any screen edge.",
    angelsDemonsDescription:
      "Throw hard to any screen edge to split into Angel & Demon, battle, and reunite.",
    interactive: true,
  },
  {
    id: "boop",
    gesture: "Quick Tap / Nose Boop",
    shortGesture: "Boop",
    activationHint: "Single quick tap on center face",
    angelsDemonsGesture: "Center Seam Tap",
    angelsDemonsShortGesture: "Seam Tap",
    angelsDemonsActivationHint: "Quick single tap right on center seam",
    angelsEmotion: "Surprised",
    angelsDemonsEmotion: "Startled",
    targetExpression: "surprised",
    angelsDemonsExpression: "surprised",
    description:
      "Give the doodle a quick single tap on its center face.",
    angelsDemonsDescription:
      "Give a quick single tap on the center seam between Angel and Demon.",
    interactive: true,
  },
  {
    id: "tickle",
    gesture: "Fast Zig-Zag / Tickle",
    shortGesture: "Tickle",
    activationHint: "Wiggle fast back & forth on doodle",
    angelsDemonsGesture: "Horn & Wing Tickle",
    angelsDemonsShortGesture: "Wing Tickle",
    angelsDemonsActivationHint: "Wiggle fast back & forth across twins",
    angelsEmotion: "Playful",
    angelsDemonsEmotion: "Playful",
    targetExpression: "playful",
    angelsDemonsExpression: "playful",
    description:
      "Wiggle your cursor or finger rapidly back and forth over the doodle.",
    angelsDemonsDescription:
      "Wiggle rapidly back and forth over both halves to make the twins giggle.",
    interactive: true,
  },
  {
    id: "heart",
    gesture: "Long Hold / Send Love",
    shortGesture: "Send Love",
    activationHint: "Press & hold doodle for 1 sec",
    angelsDemonsGesture: "1s Hold / Twin Embrace",
    angelsDemonsShortGesture: "Twin Love",
    angelsDemonsActivationHint: "Hold doodle gently for 1 second",
    angelsEmotion: "Love",
    angelsDemonsEmotion: "Devoted",
    targetExpression: "love",
    angelsDemonsExpression: "love",
    description:
      "Hold gently for 1 second or tap to shower the doodle with love.",
    angelsDemonsDescription:
      "Hold gently for 1 second to unite both halves in golden-rose devotion.",
    interactive: true,
  },
  {
    id: "swipe-up",
    gesture: "Flick Up / Sky Boost",
    shortGesture: "Sky Boost",
    activationHint: "Drag & flick doodle straight up",
    angelsDemonsGesture: "Flick Up / Twin Ascension",
    angelsDemonsShortGesture: "Ascension",
    angelsDemonsActivationHint: "Flick the twins straight upward",
    angelsEmotion: "Proud",
    angelsDemonsEmotion: "Ascended",
    targetExpression: "proud",
    angelsDemonsExpression: "proud",
    description:
      "Fling the doodle upward for an energetic sky boost.",
    angelsDemonsDescription:
      "Fling the Angel and Demon twins upward for a soaring sky boost.",
    interactive: true,
  },
  {
    id: "lullaby",
    gesture: "Pull Down Gently / Lullaby",
    shortGesture: "Lullaby",
    activationHint: "Pull doodle gently down & let go",
    angelsDemonsGesture: "Gentle Pull / Twin Lullaby",
    angelsDemonsShortGesture: "Twin Lullaby",
    angelsDemonsActivationHint: "Pull twins gently down & release",
    angelsEmotion: "Sleepy",
    angelsDemonsEmotion: "Sleepy",
    targetExpression: "sleepy",
    angelsDemonsExpression: "sleepy",
    description:
      "Pull the doodle gently downward and let go (or tap Lullaby).",
    angelsDemonsDescription:
      "Pull the twins gently downward and release to rock them into peaceful sleep.",
    interactive: true,
  },
  {
    id: "triple-tap",
    gesture: "Triple-Tap / Party Spark",
    shortGesture: "Triple Tap",
    activationHint: "Tap doodle 3 times quickly",
    angelsDemonsGesture: "Triple-Tap / Eclipse Burst",
    angelsDemonsShortGesture: "Eclipse Burst",
    angelsDemonsActivationHint: "Tap twins 3 times fast for eclipse burst",
    angelsEmotion: "Joyous",
    angelsDemonsEmotion: "Joyous",
    targetExpression: "joyous",
    angelsDemonsExpression: "joyous",
    description:
      "Tap the doodle 3 times quickly for a rainbow party burst.",
    angelsDemonsDescription:
      "Tap the twins 3 times quickly for a golden-crimson eclipse celebration.",
    interactive: true,
  },
  {
    id: "cheek-poke",
    gesture: "Side Tap / Cheek Squish",
    shortGesture: "Cheek Squish",
    activationHint: "Single tap left or right cheek edge",
    angelsDemonsGesture: "Angel or Demon Cheek Tap",
    angelsDemonsShortGesture: "Twin Cheek",
    angelsDemonsActivationHint: "Tap Angel (left) or Demon (right) cheek",
    angelsEmotion: "Playful",
    angelsDemonsEmotion: "Playful",
    targetExpression: "playful",
    angelsDemonsExpression: "playful",
    description:
      "Tap the left or right cheek edge of the doodle to squish it.",
    angelsDemonsDescription:
      "Tap either the Angel cheek on the left or the Demon cheek on the right.",
    interactive: true,
  },
  {
    id: "swipe-left",
    gesture: "Flick Left / Shy Peek",
    shortGesture: "Flick Left",
    activationHint: "Swipe or flick doodle to the left",
    angelsDemonsGesture: "Wing Flick Left / Angel Peek",
    angelsDemonsShortGesture: "Angel Peek",
    angelsDemonsActivationHint: "Flick left toward the Angel wing",
    angelsEmotion: "Shy",
    angelsDemonsEmotion: "Shy",
    targetExpression: "shy",
    angelsDemonsExpression: "shy",
    description:
      "Swipe or flick the doodle to the left for a bashful dash.",
    angelsDemonsDescription:
      "Swipe or flick left toward the Angel wing for a bashful peek.",
    interactive: true,
  },
  {
    id: "swipe-right",
    gesture: "Flick Right / Hyper Zoom",
    shortGesture: "Flick Right",
    activationHint: "Swipe or flick doodle to the right",
    angelsDemonsGesture: "Flame Flick Right / Demon Dash",
    angelsDemonsShortGesture: "Demon Dash",
    angelsDemonsActivationHint: "Flick right toward the Demon side",
    angelsEmotion: "Excited",
    angelsDemonsEmotion: "Excited",
    targetExpression: "excited",
    angelsDemonsExpression: "excited",
    description:
      "Swipe or flick the doodle to the right for a turbo zoom.",
    angelsDemonsDescription:
      "Swipe or flick right toward the Demon side for a high-speed dash.",
    interactive: true,
  },
  {
    id: "diagonal-fling",
    gesture: "Diagonal Fling / Starburst",
    shortGesture: "Starburst",
    activationHint: "Fling doodle diagonally across sky",
    angelsDemonsGesture: "Diagonal Fling / Twin Comet",
    angelsDemonsShortGesture: "Twin Comet",
    angelsDemonsActivationHint: "Fling twins diagonally across sky",
    angelsEmotion: "Cheerful",
    angelsDemonsEmotion: "Cheerful",
    targetExpression: "cheerful",
    angelsDemonsExpression: "cheerful",
    description:
      "Fling the doodle diagonally across the screen for a star burst.",
    angelsDemonsDescription:
      "Fling the twins diagonally across the sky for a dual comet starburst.",
    interactive: true,
  },
  {
    id: "right-click",
    gesture: "Right-Click / Sanctuary",
    shortGesture: "Right Click",
    activationHint: "Right-click directly on doodle",
    angelsDemonsGesture: "Right-Click / Twin Sanctuary",
    angelsDemonsShortGesture: "Sanctuary",
    angelsDemonsActivationHint: "Right-click directly on the twins",
    angelsEmotion: "Caring",
    angelsDemonsEmotion: "Caring",
    targetExpression: "empathetic",
    angelsDemonsExpression: "empathetic",
    description:
      "Right-click (or two-finger tap) on the doodle for a warm blessing.",
    angelsDemonsDescription:
      "Right-click on the twins for a warm Angel & Demon sanctuary blessing.",
    interactive: true,
  },
  {
    id: "wheel-up",
    gesture: "Scroll Up / Halo Levitate",
    shortGesture: "Scroll Up",
    activationHint: "Scroll wheel up over the doodle",
    angelsDemonsGesture: "Scroll Up / Sky Float",
    angelsDemonsShortGesture: "Sky Float",
    angelsDemonsActivationHint: "Scroll wheel up over the twins",
    angelsEmotion: "Curious",
    angelsDemonsEmotion: "Curious",
    targetExpression: "curious",
    angelsDemonsExpression: "curious",
    description:
      "Scroll up while hovering over the doodle to float it gently higher.",
    angelsDemonsDescription:
      "Scroll up over the twins to levitate them gently higher.",
    interactive: true,
  },
  {
    id: "wheel-down",
    gesture: "Scroll Down / Zen Focus",
    shortGesture: "Scroll Down",
    activationHint: "Scroll wheel down over the doodle",
    angelsDemonsGesture: "Scroll Down / Twin Balance",
    angelsDemonsShortGesture: "Twin Balance",
    angelsDemonsActivationHint: "Scroll wheel down over the twins",
    angelsEmotion: "Focused",
    angelsDemonsEmotion: "Focused",
    targetExpression: "focused",
    angelsDemonsExpression: "focused",
    description:
      "Scroll down while hovering over the doodle to enter focused calm.",
    angelsDemonsDescription:
      "Scroll down over the twins to center them into focused balance.",
    interactive: true,
  },
  {
    id: "deep-breath",
    gesture: "Hold 2s / Deep Breath",
    shortGesture: "Deep Breath",
    activationHint: "Hold doodle still for 2 seconds",
    angelsDemonsGesture: "Hold 2s / Twin Breath",
    angelsDemonsShortGesture: "Twin Breath",
    angelsDemonsActivationHint: "Hold twins still for 2 seconds",
    angelsEmotion: "Calm",
    angelsDemonsEmotion: "Calm",
    targetExpression: "calm",
    angelsDemonsExpression: "calm",
    description:
      "Hold the doodle still for 2 seconds for an aurora breathing pulse.",
    angelsDemonsDescription:
      "Hold the twins still for 2 seconds for a synchronized breathing aura.",
    interactive: true,
  },
  {
    id: "halo-tap",
    gesture: "Tap Halo / Halo Crown",
    shortGesture: "Tap Halo",
    activationHint: "Tap the glowing halo gently once",
    angelsDemonsGesture: "Tap Sun-Halo / Twin Crown",
    angelsDemonsShortGesture: "Sun Crown",
    angelsDemonsActivationHint: "Tap the split sun-halo gently once",
    angelsEmotion: "Proud",
    angelsDemonsEmotion: "Proud",
    targetExpression: "proud",
    angelsDemonsExpression: "proud",
    description:
      "Give the glowing halo a gentle tap for a royal crown chime.",
    angelsDemonsDescription:
      "Give the split sun-halo a gentle tap for a golden crown chime.",
    interactive: true,
  },
  {
    id: "listening",
    gesture: "Type or Voice Talk",
    shortGesture: "Type / Talk",
    activationHint: "Focus chat input or start voice talk",
    angelsDemonsGesture: "Type or Voice Talk",
    angelsDemonsShortGesture: "Type / Talk",
    angelsDemonsActivationHint: "Focus chat input or start voice talk",
    angelsEmotion: "Listening",
    angelsDemonsEmotion: "Attentive",
    targetExpression: "listening",
    angelsDemonsExpression: "listening",
    description:
      "Focus the chat box, type, or start voice talk.",
    angelsDemonsDescription:
      "Focus the chat box, type, or start voice talk so the twins listen.",
    interactive: false,
  },
];

export function getGestureEmotionLabel(
  item: DoodleGestureInfo,
  companionMode: CompanionMode
): string {
  return companionMode === "angels-demons"
    ? item.angelsDemonsEmotion
    : item.angelsEmotion;
}

export function getGestureDisplay(
  item: DoodleGestureInfo,
  companionMode: CompanionMode
) {
  const isAD = companionMode === "angels-demons";
  return {
    gesture: isAD ? item.angelsDemonsGesture : item.gesture,
    shortGesture: isAD ? item.angelsDemonsShortGesture : item.shortGesture,
    activationHint: isAD
      ? item.angelsDemonsActivationHint
      : item.activationHint,
    description: isAD ? item.angelsDemonsDescription : item.description,
    emotion: isAD ? item.angelsDemonsEmotion : item.angelsEmotion,
  };
}
