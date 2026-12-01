export type DoodleExpression =
  | "cheerful"
  | "curious"
  | "excited"
  | "empathetic"
  | "listening"
  | "calm"
  | "angry"
  | "sad"
  | "dizzy"
  | "surprised"
  | "playful"
  | "proud"
  | "love"
  | "sleepy"
  | "focused"
  | "shy"
  | "joyous";

export const ALL_EXPRESSIONS: Array<{ id: DoodleExpression; label: string }> = [
  { id: "cheerful", label: "Cheerful" },
  { id: "joyous", label: "Joyous" },
  { id: "curious", label: "Curious" },
  { id: "excited", label: "Excited" },
  { id: "empathetic", label: "Caring" },
  { id: "listening", label: "Listening" },
  { id: "calm", label: "Calm" },
  { id: "playful", label: "Playful" },
  { id: "proud", label: "Proud" },
  { id: "love", label: "Love" },
  { id: "surprised", label: "Surprised" },
  { id: "focused", label: "Focused" },
  { id: "shy", label: "Shy" },
  { id: "sleepy", label: "Sleepy" },
  { id: "sad", label: "Sad" },
  { id: "dizzy", label: "Dizzy" },
  { id: "angry", label: "Grumpy" },
];

export type InteractionSource =
  | "idle"
  | "floating"
  | "dragging"
  | "rubbed"
  | "halo-spun"
  | "double-tapped"
  | "boundary-hit"
  | "circled"
  | "booped"
  | "tickled"
  | "loved"
  | "boosted"
  | "lullaby"
  | "triple-tapped"
  | "cheek-poked"
  | "swiped-left"
  | "swiped-right"
  | "diagonal-flung"
  | "right-clicked"
  | "scrolled-up"
  | "scrolled-down"
  | "deep-breathed"
  | "halo-tapped"
  | "typing"
  | "voice-listening"
  | "voice-speaking"
  | "thinking"
  | "reply";

export type AppMode = "chat" | "slides" | "music" | "zen" | "game";

export type CompanionMode = "angels" | "angels-demons";

export type ZenCadenceId = "coherent" | "box" | "478";

export type ZenSoundPreset = "celestial" | "ocean" | "rain";

export type ChatModelId =
  | "gemini-3.1-flash-lite"
  | "gemini-4-hydrogen"
  | "gemini-4-neon"
  | "gemini-4-carbon";

export type ChatGroundingMode = "search" | "maps";

export interface GroundingSource {
  kind: "web" | "maps";
  title: string;
  uri: string;
  snippets?: string[];
}

export interface UserLocation {
  latitude: number;
  longitude: number;
}

export type AttachmentKind = "image" | "video" | "audio" | "pdf" | "text";

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  previewUrl?: string;
  base64Data?: string;
  textContent?: string;
}

export interface ChatMessageAttachmentSummary {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  previewUrl?: string;
}

export interface WeatherHourlyItem {
  timeLabel: string;
  tempC: number;
  condition: string;
  code: number;
}

export interface WeatherDailyItem {
  dayLabel: string;
  tempMaxC: number;
  tempMinC: number;
  condition: string;
  code: number;
}

export interface WeatherForecastData {
  locationLabel: string;
  latitude: number;
  longitude: number;
  temperatureC: number;
  feelsLikeC: number;
  humidity: number;
  windKmh: number;
  condition: string;
  weatherCode: number;
  isDay: boolean;
  hourly: WeatherHourlyItem[];
  daily: WeatherDailyItem[];
  fetchedAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  expression?: DoodleExpression;
  source?: "text" | "voice";
  modelUsed?: ChatModelId;
  groundingMode?: ChatGroundingMode;
  groundingSources?: GroundingSource[];
  attachments?: ChatMessageAttachmentSummary[];
  weather?: WeatherForecastData;
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export type VoiceStatus =
  | "disconnected"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export interface MusicNoteEvent {
  step: number;
  midi: number;
  durationSteps: number;
  velocity: number;
}

export interface MusicChordEvent {
  bar: number;
  name: string;
  midis: number[];
}

export type SongCreationMode = "song" | "rap" | "beat";

export interface SongLyricSection {
  label: string;
  lines: string[];
}

export interface GeneratedTrack {
  id: string;
  createdAt: number;
  prompt: string;
  mode?: SongCreationMode;
  title: string;
  genre: string;
  mood: string;
  bpm: number;
  keySignature: string;
  bars: number;
  description: string;
  angelsTecIntro?: string;
  lyrics: string;
  sections?: SongLyricSection[];
  vocalAudioBase64?: string;
  vocalMimeType?: string;
  deliveredBy?: string;
  chords: MusicChordEvent[];
  melody: MusicNoteEvent[];
  bass: MusicNoteEvent[];
  arpeggio: MusicNoteEvent[];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
}

export type GameGenreMode = "collector" | "dodger" | "shooter";

export interface GeneratedGameConfig {
  id: string;
  createdAt: number;
  prompt: string;
  title: string;
  subtitle: string;
  storyIntro: string;
  genreMode: GameGenreMode;
  playerName: string;
  collectibleName: string;
  hazardName: string;
  powerUpName: string;
  controlHint: string;
  palette: {
    skyTop: string;
    skyBottom: string;
    accent: string;
    player: string;
    collectible: string;
    hazard: string;
    powerUp: string;
  };
  mechanics: {
    playerSpeed: number;
    hazardSpeed: number;
    spawnRate: number;
    hasDash: boolean;
    hasBlaster: boolean;
    startingLives: number;
  };
}

export type SlideLayoutType =
  | "title"
  | "title_and_body"
  | "section"
  | "two_column";

export interface SlideItem {
  id: string;
  objectId?: string;
  title: string;
  body: string;
  speakerNotes: string;
  layout: SlideLayoutType;
  accentHex?: string;
}

export interface SlideDeck {
  id: string;
  presentationId?: string;
  webViewLink?: string;
  title: string;
  themeColor: string;
  slides: SlideItem[];
  updatedAt: number;
  isDirty?: boolean;
}

export interface DriveSlideSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
}
