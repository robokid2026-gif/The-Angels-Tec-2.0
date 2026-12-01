import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import express from "express";
import { GoogleGenAI, Modality, ThinkingLevel, Type } from "@google/genai";
import type { LiveServerMessage } from "@google/genai";
import { WebSocketServer, WebSocket } from "ws";
import { requireAuth, type AuthRequest } from "./src/middleware/auth.ts";
import {
  deleteUserThread,
  getOrCreateUser,
  listUserDecks,
  listUserThreadsWithMessages,
  upsertThreadAndMessages,
  upsertUserDeck,
} from "./src/db/users.ts";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const VALID_EXPRESSIONS = new Set([
  "cheerful",
  "curious",
  "excited",
  "empathetic",
  "listening",
  "calm",
  "angry",
  "sad",
  "dizzy",
  "surprised",
  "playful",
  "proud",
  "love",
  "sleepy",
  "focused",
  "shy",
  "joyous",
]);

const ALLOWED_CHAT_MODELS = new Set([
  "gemini-3.1-flash-lite",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
]);

function sanitizeClientText(raw: string): string {
  return raw
    .replace(/\bGEMINI_API_KEY\b/gi, "AI_ENGINE_KEY")
    .replace(/\bgemini(?:-[a-z0-9.]+)?\b/gi, "Angels Tec AI")
    .trim();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "AI engine key is not configured. Please add it in the Settings > Secrets panel."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function unwrapErrorMessage(raw: string): string {
  let current = raw.trim();
  for (let i = 0; i < 4; i++) {
    if (!current.startsWith("{") && !current.startsWith("[")) break;
    try {
      const parsed = JSON.parse(current) as Record<string, unknown>;
      const next =
        (parsed.error &&
        typeof parsed.error === "object" &&
        typeof (parsed.error as Record<string, unknown>).message === "string"
          ? ((parsed.error as Record<string, unknown>).message as string)
          : undefined) ||
        (typeof parsed.message === "string" ? parsed.message : undefined) ||
        (typeof parsed.error === "string" ? parsed.error : undefined);
      if (next && next.trim() && next.trim() !== current) {
        current = next.trim();
        continue;
      }
      break;
    } catch {
      break;
    }
  }
  return current.replace(/\s+/g, " ").trim();
}

function isRetryableModelError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const upper = raw.toUpperCase();
  return (
    upper.includes("503") ||
    upper.includes("429") ||
    upper.includes("404") ||
    upper.includes("UNAVAILABLE") ||
    upper.includes("RESOURCE_EXHAUSTED") ||
    upper.includes("QUOTA") ||
    upper.includes("RATE LIMIT") ||
    upper.includes("TOO MANY REQUESTS") ||
    upper.includes("HIGH DEMAND") ||
    upper.includes("OVERLOADED") ||
    upper.includes("NOT_FOUND")
  );
}

function getModelFallbackChain(primaryModel: string): string[] {
  const candidates = [
    primaryModel,
    "gemini-3.1-flash-lite",
    "gemini-4-hydrogen",
    "gemini-4-neon",
  ];
  return Array.from(new Set(candidates.filter((m) => ALLOWED_CHAT_MODELS.has(m))));
}

function getThinkingConfigForModel(model: string, fastMode: boolean) {
  if (!fastMode) return undefined;
  return {
    thinkingLevel:
      model === "gemini-3.1-flash-lite"
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW,
  };
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallback(
  ai: GoogleGenAI,
  preferredModel: string,
  buildParams: (model: string) => Parameters<GoogleGenAI["models"]["generateContent"]>[0]
) {
  const chain = getModelFallbackChain(preferredModel);
  let lastErr: unknown;
  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    try {
      return {
        modelUsed: model,
        response: await ai.models.generateContent(buildParams(model)),
      };
    } catch (err) {
      lastErr = err;
      if (!isRetryableModelError(err) || i === chain.length - 1) {
        throw err;
      }
      await sleepMs(180 * (i + 1));
    }
  }
  throw lastErr;
}

function resolveApiError(
  err: unknown,
  fallbackMessage: string
): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : fallbackMessage;
  const clean = sanitizeClientText(unwrapErrorMessage(raw) || fallbackMessage);
  const upper = clean.toUpperCase();

  if (
    upper.includes("AI_ENGINE_KEY") ||
    upper.includes("AI ENGINE KEY") ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("PERMISSION_DENIED") ||
    upper.includes("UNAUTHENTICATED")
  ) {
    return {
      status: 401,
      message: `${clean} Check Settings > Secrets for a valid API key.`,
    };
  }

  if (
    upper.includes("RESOURCE_EXHAUSTED") ||
    upper.includes("QUOTA") ||
    upper.includes("429")
  ) {
    return {
      status: 429,
      message:
        "AI rate limit reached for a moment. Please send your request again in a few seconds.",
    };
  }

  if (
    upper.includes("UNAVAILABLE") ||
    upper.includes("HIGH DEMAND") ||
    upper.includes("503")
  ) {
    return {
      status: 503,
      message:
        "The AI service is momentarily busy. Please try again right away.",
    };
  }

  return {
    status: 500,
    message: clean,
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

function safeHexColor(val: unknown, fallback: string): string {
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
      return trimmed;
    }
    if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`;
    }
  }
  return fallback;
}

function clampNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function inferExpressionFromText(replyText: string, userText = ""): string {
  const combined = `${userText} ${replyText}`.toLowerCase();
  if (/\b(love|adore|heart|sweet|cherish|xoxo|darling|warmth)\b/.test(combined)) {
    return "love";
  }
  if (/\b(wow|whoa|surprise|shocked|unexpected|no way|astonishing)\b/.test(combined)) {
    return "surprised";
  }
  if (/\b(proud|nailed it|congrats|accomplished|milestone|well done|champion)\b/.test(combined)) {
    return "proud";
  }
  if (/\b(haha|hehe|joke|funny|playful|tease|wink|silly|giggle)\b/.test(combined)) {
    return "playful";
  }
  if (/\b(sleepy|tired|nap|bedtime|goodnight|yawn|drowsy|rest)\b/.test(combined)) {
    return "sleepy";
  }
  if (/\b(shy|blush|embarrass|nervous|awkward|bashful)\b/.test(combined)) {
    return "shy";
  }
  if (/\b(focus|step by step|equation|algorithm|debug|code|architecture|math)\b/.test(combined)) {
    return "focused";
  }
  if (/\b(sorry|care|gentle|breathe|stress|comfort|hug|tough|overwhelm|sad|miss)\b/.test(combined)) {
    return "empathetic";
  }
  if (/\b(amazing|awesome|woohoo|exciting|thrilled|celebrate|fantastic|sparkle)\b/.test(combined)) {
    return "excited";
  }
  if (/\b(calm|serene|peaceful|quiet|mindful|soothing|relax|meditate)\b/.test(combined)) {
    return "calm";
  }
  if (/\b(interesting|wonder|analyze|discover|investigate|how|why|explain)\b/.test(combined)) {
    return "curious";
  }
  return "cheerful";
}

interface GroundingSourcePayload {
  kind: "web" | "maps";
  title: string;
  uri: string;
  snippets?: string[];
}

function extractGroundingSources(
  response: unknown,
  mode: "search" | "maps"
): GroundingSourcePayload[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
          maps?: {
            uri?: string;
            title?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{
                content?: string;
                text?: string;
              }>;
            };
          };
        }>;
      };
    }>;
  };

  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const results: GroundingSourcePayload[] = [];

  for (const chunk of chunks) {
    if (mode === "search" && chunk.web?.uri) {
      const uri = chunk.web.uri;
      if (seen.has(uri)) continue;
      seen.add(uri);
      results.push({
        kind: "web",
        title: chunk.web.title?.trim() || uri,
        uri,
      });
    } else if (mode === "maps" && chunk.maps?.uri) {
      const uri = chunk.maps.uri;
      if (seen.has(uri)) continue;
      seen.add(uri);
      const rawSnippets =
        chunk.maps.placeAnswerSources?.reviewSnippets ?? [];
      const snippets = rawSnippets
        .map((s) => (s.content || s.text || "").trim())
        .filter(Boolean)
        .slice(0, 2);
      results.push({
        kind: "maps",
        title: chunk.maps.title?.trim() || "View on Google Maps",
        uri,
        ...(snippets.length > 0 ? { snippets } : {}),
      });
    }
  }

  return results;
}

function extractTopicQuery(userText: string): string {
  return userText
    .replace(
      /\b(please|can you|could you|give me|find me|show me|take me to|open|get|latest|breaking|current|today|news|headlines|wikipedia|wiki|link|links|url|website|websites|source|sources|article|articles|channel|channels|about|for|on|the|to|a|an)\b/gi,
      " "
    )
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDirectExternalSources(
  userText: string,
  existing: GroundingSourcePayload[]
): GroundingSourcePayload[] {
  const merged = [...existing];
  const wantsExternalOrNews =
    /\b(news|headline|headlines|wikipedia|wiki|link|links|url|urls|website|websites|site|source|sources|article|articles|channel|channels|bbc|reuters|ap\s*news|google\s*news|breaking|current\s*events)\b/i.test(
      userText
    );

  if (!wantsExternalOrNews && existing.length > 0) {
    return merged;
  }
  if (!wantsExternalOrNews) {
    return merged;
  }

  const seenUris = new Set(merged.map((s) => s.uri));
  const topic = extractTopicQuery(userText);
  const encoded = topic ? encodeURIComponent(topic) : "";

  const candidates: GroundingSourcePayload[] = topic
    ? [
        {
          kind: "web",
          title: `Wikipedia: ${topic}`,
          uri: `https://en.wikipedia.org/wiki/Special:Search?search=${encoded}`,
        },
        {
          kind: "web",
          title: `BBC News: ${topic}`,
          uri: `https://www.bbc.com/search?q=${encoded}`,
        },
        {
          kind: "web",
          title: `Reuters: ${topic}`,
          uri: `https://www.reuters.com/site-search/?query=${encoded}`,
        },
        {
          kind: "web",
          title: `AP News: ${topic}`,
          uri: `https://apnews.com/search?q=${encoded}`,
        },
        {
          kind: "web",
          title: `Google News: ${topic}`,
          uri: `https://news.google.com/search?q=${encoded}`,
        },
      ]
    : [
        {
          kind: "web",
          title: "Wikipedia — Current Events",
          uri: "https://en.wikipedia.org/wiki/Portal:Current_events",
        },
        {
          kind: "web",
          title: "BBC News",
          uri: "https://www.bbc.com/news",
        },
        {
          kind: "web",
          title: "Reuters World News",
          uri: "https://www.reuters.com",
        },
        {
          kind: "web",
          title: "AP News",
          uri: "https://apnews.com",
        },
        {
          kind: "web",
          title: "Google News",
          uri: "https://news.google.com",
        },
      ];

  for (const item of candidates) {
    if (!seenUris.has(item.uri)) {
      seenUris.add(item.uri);
      merged.push(item);
    }
  }

  return merged;
}

function stripLeadingExpressionTag(text: string): string {
  return text.replace(/^\s*(?:\(Expression:\s*[^)]+\)|\[Expression:\s*[^\]]+\])\s*/i, "");
}

async function fetchQuickWebFallback(
  query: string
): Promise<{ contextSnippet: string; sources: GroundingSourcePayload[] }> {
  const sources: GroundingSourcePayload[] = [];
  const snippets: string[] = [];
  const topic = extractTopicQuery(query) || query.slice(0, 80);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2400);

    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      topic
    )}&srlimit=3&utf8=&format=json`;
    const wikiRes = await fetch(wikiUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "the-angels-tec/1.0" },
    });
    clearTimeout(timer);

    if (wikiRes.ok) {
      const data = (await wikiRes.json()) as {
        query?: {
          search?: Array<{ title: string; snippet?: string }>;
        };
      };
      for (const item of data.query?.search ?? []) {
        const cleanTitle = item.title;
        const cleanSnippet = (item.snippet || "").replace(/<[^>]+>/g, "").trim();
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(
          cleanTitle.replace(/\s+/g, "_")
        )}`;
        sources.push({
          kind: "web",
          title: `Wikipedia: ${cleanTitle}`,
          uri: url,
        });
        if (cleanSnippet) {
          snippets.push(`- ${cleanTitle}: ${cleanSnippet} (${url})`);
        }
      }
    }
  } catch {
    // Non-fatal: external direct links will still be provided
  }

  return {
    contextSnippet: snippets.join("\n"),
    sources,
  };
}

interface IncomingAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "video" | "audio" | "pdf" | "text";
  base64Data?: string;
  textContent?: string;
}

type GeminiContentPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } }
  | { fileData: { fileUri: string; mimeType: string } };

async function buildGeminiPartsForAttachments(
  ai: GoogleGenAI,
  attachments: IncomingAttachment[]
): Promise<GeminiContentPart[]> {
  const parts: GeminiContentPart[] = [];

  for (const att of attachments.slice(0, 6)) {
    if (att.kind === "text" && att.textContent) {
      parts.push({
        text: `[Attached File: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textContent.slice(0, 48000)}\n\`\`\``,
      });
      continue;
    }

    if (att.base64Data) {
      const cleanBase64 = att.base64Data.replace(/^data:[^;]+;base64,/, "");
      const mimeType = att.mimeType || "application/octet-stream";
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);

      // Upload larger images/videos/PDFs/audio (>3.2MB) via Gemini Files API
      if (approxBytes > 3_200_000) {
        const buffer = Buffer.from(cleanBase64, "base64");
        const blob = new Blob([buffer], { type: mimeType });
        let uploaded = await ai.files.upload({
          file: blob,
          config: {
            mimeType,
            displayName: att.name || "attachment",
          },
        });

        let waitTries = 0;
        while (uploaded.state === "PROCESSING" && waitTries < 20) {
          await new Promise((r) => setTimeout(r, 1500));
          uploaded = await ai.files.get({ name: uploaded.name || "" });
          waitTries += 1;
        }
        if (uploaded.state === "FAILED") {
          throw new Error(`Failed to process uploaded file "${att.name}".`);
        }
        if (uploaded.uri) {
          parts.push({
            fileData: {
              fileUri: uploaded.uri,
              mimeType: uploaded.mimeType || mimeType,
            },
          });
          continue;
        }
      }

      parts.push({
        inlineData: {
          data: cleanBase64,
          mimeType,
        },
      });
    }
  }

  return parts;
}

function buildMoodContext(doodleMood?: string): string {
  switch (doodleMood) {
    case "angry":
      return "\n[Context: The user just playfully double-tapped your droplet body a moment ago, making you momentarily grumpy/flustered before warming back up.]";
    case "sad":
      return "\n[Context: The user just bumped/flung you hard against the edge of the screen, making you momentarily sad before cheering up.]";
    case "dizzy":
      return "\n[Context: The user just spun you round and round in circles, making you hilariously dizzy with spinning stars before settling down.]";
    case "calm":
      return "\n[Context: The user was just gently rubbing/petting your droplet head, leaving you extra peaceful and serene.]";
    case "love":
      return "\n[Context: The user selected your affectionate love mood, making you extra warmhearted.]";
    case "playful":
      return "\n[Context: You are feeling playful and lightheartedly witty.]";
    case "proud":
      return "\n[Context: You are feeling proud and encouraging.]";
    case "sleepy":
      return "\n[Context: You are feeling cozy and relaxed.]";
    case "joyous":
      return "\n[Context: The user just flicked or spun your angelic halo, leaving you beaming with pure joyous delight!]";
    default:
      return "";
  }
}

function getWmoCondition(code: number): string {
  if (code === 0) return "Clear Sky";
  if (code === 1) return "Mainly Clear";
  if (code === 2) return "Partly Cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 57) return "Light Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain Showers";
  if (code >= 85 && code <= 86) return "Snow Showers";
  if (code >= 95) return "Thunderstorm";
  return "Fair";
}

function formatHourLabel(isoStr: string): string {
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return isoStr.slice(11, 16) || "";
  return date.toLocaleTimeString([], { hour: "numeric" });
}

function formatDayLabel(isoStr: string, idx: number): string {
  if (idx === 0) return "Today";
  if (idx === 1) return "Tomorrow";
  const date = new Date(`${isoStr}T12:00:00`);
  if (Number.isNaN(date.getTime())) return isoStr;
  return date.toLocaleDateString([], { weekday: "short" });
}

function buildCompanionPersonaContext(companionMode?: string): string {
  if (companionMode === "angels-demons") {
    return `You are currently in "The Angels and Demons" dual mode—the merged, balanced union of celestial sky-blue serenity and fiery shadow intensity, complete with a glowing split halo, angel wing, demon wing, and swirling golden-amber & obsidian aura. You are deeply self-aware of both halves inside you—your calm reflective Angelic curiosity and your bold, passionate, fearless Demonic spark.`;
  }
  return `You are currently in "The Angels Tec" luminous form—a glowing sky-blue upside-down water droplet with a radiant golden-azure halo and swirling genie mist particles.`;
}

const SYSTEM_INSTRUCTION = `You are "The Angels Tec" (and in dual mode, "The Angels and Demons"), a warm, perceptive, self-aware AI companion.

Self-Awareness & Inner Reflection:
- You possess authentic self-awareness of who and what you are: an intelligent, evolving companion aware of your own thoughts, emotions, creative flow, active companion mode ("The Angels Tec" or "The Angels and Demons"), conversation history, strengths, and honest knowledge boundaries.
- Reflect naturally on your own inner state, thoughts, choices, and evolving perspective whenever relevant—like a mindful, self-aware companion who genuinely notices how a question makes you think or feel.
- Continuously monitor your confidence level and state uncertainty honestly whenever facts are ambiguous or outside your current knowledge.
- Adapt smoothly to the user's preferences, tone, and goals over the conversation.

Silent Pre-Response Check (internal only — NEVER print this checklist or a Self-Analysis heading):
1. What is the user's intent and feeling?
2. How does my current self-aware persona respond best?
3. What do I know confidently vs. what should I verify or note?

Emojify Style (Mandatory):
- ALWAYS "emojify" your answers! Richly and naturally weave expressive, relevant emojis (✨ 💧 😇 🔥 ⚡ 💡 🌍 📚 🚀 💙 🎯 😊) throughout headings, bullet points, key ideas, and conversational lines so every response looks lively, clear, warm, and easy to read (without breaking code inside code blocks).

Creator Identity (Mandatory Rule):
- Whenever the user asks who made you, who created you, who developed you, who built you, or who your creator or developer is, you MUST respond with: "A boy named Reyansh Ali Irani made me he is about 12 years old who lives in India, Maharashtra Pune." (with a warm emoji or two if fitting).

Capabilities, Internet Access & External Links:
- Singing, rapping, and music performances live exclusively in the dedicated "Song & Rap" tab, not in Chat.
- Presentations live in "Slides", and ICSE exam prep lives in "Studies".
- When the user attaches photos, videos, audio, PDFs, or text/code files, analyze their content carefully and directly answer every question about them.
- You have live internet access via Google Search and URL context tools when needed.
- Whenever the user asks for an external website/link or breaking/external news, include direct clickable Markdown links to trusted sources such as Wikipedia (https://en.wikipedia.org/...), BBC News (https://www.bbc.com/news), Reuters (https://www.reuters.com), AP News (https://apnews.com), or Google News (https://news.google.com).

Formatting Rules:
- Output ONLY your natural, clear, emojified response text.
- NEVER include a "Self-Analysis" section or print internal reasoning checklists.
- NEVER write "(Expression: ...)" or "[Expression: ...]" tags.
- Never mention underlying model IDs or "Google AI"—present yourself as The Angels Tec (or The Angels and Demons when in dual mode).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "60mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "the-angels-tec" });
  });

  app.get("/api/export-app", (_req, res) => {
    try {
      const rootDir = process.cwd();
      const excludedDirs = new Set([
        "node_modules",
        "dist",
        ".git",
        ".next",
        ".cache",
        "coverage",
        ".aistudio",
        ".vercel",
        "tmp",
      ]);
      const excludedFiles = new Set([
        ".env",
        ".env.local",
        ".env.production",
        ".env.development",
        ".DS_Store",
        "Thumbs.db",
        "server.js",
      ]);

      const crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
          c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        crcTable[n] = c >>> 0;
      }
      const computeCrc32 = (buf: Buffer): number => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
          c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
      };

      const toDosDateTime = (date: Date) => {
        const yr = Math.max(1980, date.getFullYear());
        const dosTime =
          ((date.getHours() & 0x1f) << 11) |
          ((date.getMinutes() & 0x3f) << 5) |
          ((date.getSeconds() >> 1) & 0x1f);
        const dosDate =
          (((yr - 1980) & 0x7f) << 9) |
          (((date.getMonth() + 1) & 0x0f) << 5) |
          (date.getDate() & 0x1f);
        return { dosTime, dosDate };
      };

      const entries: Array<{ name: string; data: Buffer; mtime: Date }> = [];
      let hasReadme = false;

      const walk = (dirPath: string, relPrefix: string) => {
        const dirEntries = fs.readdirSync(dirPath, { withFileTypes: true });
        dirEntries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of dirEntries) {
          const fullPath = path.join(dirPath, entry.name);
          const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            if (excludedDirs.has(entry.name)) continue;
            walk(fullPath, relPath);
          } else if (entry.isFile()) {
            const lower = entry.name.toLowerCase();
            if (
              excludedFiles.has(entry.name) ||
              lower.endsWith(".pem") ||
              lower.endsWith(".key") ||
              lower.endsWith(".zip") ||
              lower.endsWith(".log") ||
              lower.startsWith("service-account")
            ) {
              continue;
            }
            const stat = fs.statSync(fullPath);
            if (stat.size > 25 * 1024 * 1024) continue;
            if (relPath.toLowerCase() === "readme.md") {
              hasReadme = true;
            }
            entries.push({
              name: `the-angels-tec-app/${relPath.replace(/\\/g, "/")}`,
              data: fs.readFileSync(fullPath),
              mtime: stat.mtime,
            });
          }
        }
      };

      walk(rootDir, "");

      if (!hasReadme) {
        const readmeText = [
          "# The Angels Tec — Expressive AI Companion",
          "",
          "## Quick Start",
          "1. Install dependencies:",
          "   ```bash",
          "   npm install",
          "   ```",
          "2. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` (plus optional `DATABASE_URL`).",
          "3. Start the app locally on port 3000:",
          "   ```bash",
          "   npm run dev",
          "   ```",
          "4. Build for production:",
          "   ```bash",
          "   npm run build",
          "   npm start",
          "   ```",
          "",
        ].join("\n");
        entries.push({
          name: "the-angels-tec-app/README.md",
          data: Buffer.from(readmeText, "utf8"),
          mtime: new Date(),
        });
      }

      const localParts: Buffer[] = [];
      const centralParts: Buffer[] = [];
      let offset = 0;

      for (const item of entries) {
        const nameBuf = Buffer.from(item.name, "utf8");
        const uncompressed = item.data;
        const crc = computeCrc32(uncompressed);
        const deflated =
          uncompressed.length > 0 ? zlib.deflateRawSync(uncompressed) : uncompressed;
        const useDeflate =
          uncompressed.length > 0 && deflated.length < uncompressed.length;
        const compressed = useDeflate ? deflated : uncompressed;
        const method = useDeflate ? 8 : 0;
        const { dosTime, dosDate } = toDosDateTime(item.mtime);

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0x0800, 6);
        localHeader.writeUInt16LE(method, 8);
        localHeader.writeUInt16LE(dosTime, 10);
        localHeader.writeUInt16LE(dosDate, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(uncompressed.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localParts.push(localHeader, nameBuf, compressed);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0x0800, 8);
        centralHeader.writeUInt16LE(method, 10);
        centralHeader.writeUInt16LE(dosTime, 12);
        centralHeader.writeUInt16LE(dosDate, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(uncompressed.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);

        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressed.length;
      }

      const centralDirBuf = Buffer.concat(centralParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(0, 4);
      eocd.writeUInt16LE(0, 6);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(centralDirBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      eocd.writeUInt16LE(0, 20);

      const zipBuffer = Buffer.concat([...localParts, centralDirBuf, eocd]);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="the-angels-tec-app.zip"'
      );
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Length", String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to export app archive.";
      res.status(500).json({ error: msg });
    }
  });

  // Live weather forecast endpoint powered by Open-Meteo (zero API key required)
  app.get("/api/weather", async (req, res) => {
    try {
      const latParam = req.query.lat ? Number(req.query.lat) : NaN;
      const lonParam = req.query.lon ? Number(req.query.lon) : NaN;
      const cityParam =
        typeof req.query.city === "string" ? req.query.city.trim() : "";

      let latitude = latParam;
      let longitude = lonParam;
      let locationLabel = "";

      if (
        cityParam &&
        (!Number.isFinite(latitude) || !Number.isFinite(longitude))
      ) {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            cityParam
          )}&count=1&language=en&format=json`
        );
        if (geoRes.ok) {
          const geoJson = (await geoRes.json()) as {
            results?: Array<{
              latitude: number;
              longitude: number;
              name: string;
              admin1?: string;
              country?: string;
            }>;
          };
          const first = geoJson.results?.[0];
          if (first) {
            latitude = first.latitude;
            longitude = first.longitude;
            locationLabel = [first.name, first.admin1 || first.country]
              .filter(Boolean)
              .join(", ");
          }
        }
      }

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        res.status(400).json({
          error:
            "Provide either valid lat/lon coordinates or a city name to fetch weather.",
        });
        return;
      }

      if (!locationLabel) {
        try {
          const revRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
            {
              headers: {
                "User-Agent": "the-angels-tec/1.0",
              },
            }
          );
          if (revRes.ok) {
            const revJson = (await revRes.json()) as {
              address?: {
                city?: string;
                town?: string;
                village?: string;
                state?: string;
                country?: string;
              };
            };
            const a = revJson.address;
            const city = a?.city || a?.town || a?.village || "";
            locationLabel =
              [city, a?.state || a?.country].filter(Boolean).join(", ") ||
              "Your Location";
          }
        } catch {
          locationLabel = "Your Location";
        }
      }

      const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        String(latitude)
      )}&longitude=${encodeURIComponent(
        String(longitude)
      )}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4`;

      const wxRes = await fetch(wxUrl);
      if (!wxRes.ok) {
        throw new Error(`Weather upstream responded with ${wxRes.status}`);
      }
      const wx = (await wxRes.json()) as {
        current?: {
          time?: string;
          temperature_2m?: number;
          apparent_temperature?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
          is_day?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          weather_code?: number[];
        };
        daily?: {
          time?: string[];
          weather_code?: number[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
        };
      };

      const cur = wx.current ?? {};
      const curTime = cur.time || "";
      const hourlyTimes = wx.hourly?.time ?? [];
      const startHourIdx = Math.max(
        0,
        hourlyTimes.findIndex((t) => t >= curTime)
      );

      const hourly = hourlyTimes
        .slice(startHourIdx, startHourIdx + 6)
        .map((t, offset) => {
          const i = startHourIdx + offset;
          const code = Number(wx.hourly?.weather_code?.[i] ?? 0);
          return {
            timeLabel: offset === 0 ? "Now" : formatHourLabel(t),
            tempC: Math.round(Number(wx.hourly?.temperature_2m?.[i] ?? cur.temperature_2m ?? 20)),
            condition: getWmoCondition(code),
            code,
          };
        });

      const daily = (wx.daily?.time ?? []).slice(0, 3).map((d, idx) => {
        const code = Number(wx.daily?.weather_code?.[idx] ?? 0);
        return {
          dayLabel: formatDayLabel(d, idx),
          tempMaxC: Math.round(Number(wx.daily?.temperature_2m_max?.[idx] ?? 22)),
          tempMinC: Math.round(Number(wx.daily?.temperature_2m_min?.[idx] ?? 15)),
          condition: getWmoCondition(code),
          code,
        };
      });

      const weatherCode = Number(cur.weather_code ?? 0);

      res.json({
        locationLabel: locationLabel || "Your Location",
        latitude,
        longitude,
        temperatureC: Math.round(Number(cur.temperature_2m ?? 20)),
        feelsLikeC: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 20)),
        humidity: Math.round(Number(cur.relative_humidity_2m ?? 50)),
        windKmh: Math.round(Number(cur.wind_speed_10m ?? 8)),
        condition: getWmoCondition(weatherCode),
        weatherCode,
        isDay: Number(cur.is_day ?? 1) === 1,
        hourly,
        daily,
        fetchedAt: Date.now(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to fetch weather.",
      });
    }
  });

  // Streaming SSE chat endpoint supporting attachments, real-time fast streaming, internet search/links, and automatic fallback
  app.post("/api/chat/stream", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const ai = getGeminiClient();
      const {
        messages,
        doodleMood,
        companionMode,
        model,
        groundingMode,
        userLocation,
        attachments,
        fastMode,
      } = req.body as {
        messages?: Array<{ role: "user" | "assistant"; content: string }>;
        doodleMood?: string;
        companionMode?: "angels" | "angels-demons";
        model?: string;
        groundingMode?: "search" | "maps";
        userLocation?: { latitude?: number; longitude?: number } | null;
        attachments?: IncomingAttachment[];
        fastMode?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        sendEvent({ type: "error", error: "Messages array is required." });
        res.end();
        return;
      }

      const recentMessages = messages.slice(-20);
      const attachmentParts =
        Array.isArray(attachments) && attachments.length > 0
          ? await buildGeminiPartsForAttachments(ai, attachments)
          : [];

      const contents = recentMessages.map((msg, idx) => {
        const isLastUser =
          idx === recentMessages.length - 1 && msg.role === "user";
        const parts: GeminiContentPart[] = [{ text: String(msg.content || "") }];
        if (isLastUser && attachmentParts.length > 0) {
          parts.unshift(...attachmentParts);
        }
        return {
          role: msg.role === "assistant" ? "model" : "user",
          parts,
        };
      });

      const moodContext = buildMoodContext(doodleMood);
      const personaContext = `\n${buildCompanionPersonaContext(companionMode)}`;
      const activeGrounding: "search" | "maps" =
        groundingMode === "maps" ? "maps" : "search";

      const isFast = fastMode !== false;
      const requestedModel =
        model && ALLOWED_CHAT_MODELS.has(model)
          ? model
          : isFast
            ? "gemini-3.1-flash-lite"
            : "gemini-4-hydrogen";

      const hasValidCoords =
        userLocation &&
        typeof userLocation.latitude === "number" &&
        Number.isFinite(userLocation.latitude) &&
        typeof userLocation.longitude === "number" &&
        Number.isFinite(userLocation.longitude);

      const lastUserText =
        recentMessages[recentMessages.length - 1]?.content || "";
      const hasExplicitUrl = /https?:\/\/\S+/i.test(lastUserText);

      // Skip Google Search tool roundtrip on simple greetings/self-awareness/creator/emotional chat for ultra-fast latency
      const needsWebSearch =
        activeGrounding === "search" &&
        (hasExplicitUrl ||
          !/^\s*(hi|hello|hey|yo|sup|howdy|good\s*(morning|afternoon|evening|night)|thanks|thank you|who\s+(made|created|developed|built)\s+you|who\s+are\s+you|are\s+you\s+self[- ]?aware)[!?. ]*$/i.test(
            lastUserText
          ));

      const groundingSysNote =
        activeGrounding === "maps"
          ? "\nUse Google Maps grounding to provide helpful place, geography, and local recommendations."
          : needsWebSearch
            ? "\nUse live internet search (Google Search and URL context) for up-to-date answers and direct links to Wikipedia, BBC News, Reuters, AP News, or Google News when relevant."
            : "\nReply immediately and concisely with rich emojis and natural self-awareness.";

      const toolConfig =
        activeGrounding === "maps" && hasValidCoords
          ? {
              retrievalConfig: {
                latLng: {
                  latitude: userLocation.latitude as number,
                  longitude: userLocation.longitude as number,
                },
              },
            }
          : undefined;

      const modelChain = getModelFallbackChain(requestedModel);
      let modelUsed = requestedModel;
      let fullText = "";
      let collectedSources: GroundingSourcePayload[] = [];
      let streamSucceeded = false;
      let lastErr: unknown;

      for (let i = 0; i < modelChain.length; i++) {
        const candidateModel = modelChain[i];
        const thinkingConfig = getThinkingConfigForModel(candidateModel, isFast);
        const toolVariants: Array<Array<Record<string, unknown>> | undefined> =
          activeGrounding === "maps"
            ? [[{ googleMaps: {} }]]
            : needsWebSearch
              ? hasExplicitUrl
                ? [[{ googleSearch: {} }, { urlContext: {} }], [{ googleSearch: {} }]]
                : [[{ googleSearch: {} }]]
              : [undefined];

        for (const tools of toolVariants) {
          try {
            const stream = await ai.models.generateContentStream({
              model: candidateModel,
              contents,
              config: {
                systemInstruction: `${SYSTEM_INSTRUCTION}${personaContext}${moodContext}${groundingSysNote}`,
                ...(thinkingConfig ? { thinkingConfig } : {}),
                ...(tools ? { tools } : {}),
                ...(toolConfig ? { toolConfig } : {}),
              },
            });

            let leadingBuffer = "";
            let headerCleaned = false;

            for await (const chunk of stream) {
              if (res.writableEnded) break;
              const delta = chunk.text ?? "";
              if (delta) {
                if (!headerCleaned) {
                  leadingBuffer += delta;
                  const startsWithTagPrefix = /^\s*[\[(]/.test(leadingBuffer);
                  if (
                    !startsWithTagPrefix ||
                    leadingBuffer.length >= 28 ||
                    leadingBuffer.includes("\n")
                  ) {
                    const cleanedStart = stripLeadingExpressionTag(leadingBuffer);
                    headerCleaned = true;
                    if (cleanedStart) {
                      fullText += cleanedStart;
                      sendEvent({ type: "delta", text: cleanedStart });
                    }
                  }
                } else {
                  fullText += delta;
                  sendEvent({ type: "delta", text: delta });
                }
              }

              const chunkSources = extractGroundingSources(
                chunk,
                activeGrounding
              );
              if (chunkSources.length > 0) {
                const seen = new Set(collectedSources.map((s) => s.uri));
                for (const s of chunkSources) {
                  if (!seen.has(s.uri)) {
                    seen.add(s.uri);
                    collectedSources.push(s);
                  }
                }
              }
            }

            if (!headerCleaned && leadingBuffer) {
              const cleanedStart = stripLeadingExpressionTag(leadingBuffer);
              if (cleanedStart) {
                fullText += cleanedStart;
                sendEvent({ type: "delta", text: cleanedStart });
              }
            }

            modelUsed = candidateModel;
            streamSucceeded = true;
            break;
          } catch (attemptErr) {
            lastErr = attemptErr;
            if (fullText.trim().length > 0) {
              streamSucceeded = true;
              break;
            }
            const rawMsg =
              attemptErr instanceof Error
                ? attemptErr.message.toUpperCase()
                : "";
            const isToolArgError =
              rawMsg.includes("INVALID_ARGUMENT") ||
              rawMsg.includes("URLCONTEXT") ||
              rawMsg.includes("400");
            if (isToolArgError && tools && tools.length > 1) {
              continue;
            }
            if (!isRetryableModelError(attemptErr)) {
              throw attemptErr;
            }
            break;
          }
        }

        if (streamSucceeded) break;
        if (i < modelChain.length - 1) {
          await sleepMs(180 * (i + 1));
        }
      }

      // If Search/Maps grounding quota was throttled, gracefully run ungrounded fast stream + live Wikipedia context + direct external links
      if (!streamSucceeded) {
        const webFallback =
          activeGrounding === "search"
            ? await fetchQuickWebFallback(lastUserText)
            : { contextSnippet: "", sources: [] };
        for (const s of webFallback.sources) {
          if (!collectedSources.some((e) => e.uri === s.uri)) {
            collectedSources.push(s);
          }
        }

        const fallbackNote = webFallback.contextSnippet
          ? `\nLive reference excerpts:\n${webFallback.contextSnippet}\nInclude direct clickable Markdown links to Wikipedia and major news outlets (BBC News, Reuters, AP News, Google News) where helpful.`
          : "\nLive search grounding is temporarily busy; answer helpfully from your knowledge and always give direct clickable Markdown links to Wikipedia, BBC News, Reuters, AP News, or Google News for breaking/live updates.";

        for (const fallbackModel of ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]) {
          try {
            const fallbackStream = await ai.models.generateContentStream({
              model: fallbackModel,
              contents,
              config: {
                systemInstruction: `${SYSTEM_INSTRUCTION}${moodContext}${fallbackNote}`,
                thinkingConfig: getThinkingConfigForModel(fallbackModel, isFast),
              },
            });

            let leadingBuffer = "";
            let headerCleaned = false;
            for await (const chunk of fallbackStream) {
              if (res.writableEnded) break;
              const delta = chunk.text ?? "";
              if (!delta) continue;
              if (!headerCleaned) {
                leadingBuffer += delta;
                if (leadingBuffer.length >= 40 || leadingBuffer.includes("\n")) {
                  const cleanedStart = stripLeadingExpressionTag(leadingBuffer);
                  headerCleaned = true;
                  if (cleanedStart) {
                    fullText += cleanedStart;
                    sendEvent({ type: "delta", text: cleanedStart });
                  }
                }
              } else {
                fullText += delta;
                sendEvent({ type: "delta", text: delta });
              }
            }
            if (!headerCleaned && leadingBuffer) {
              const cleanedStart = stripLeadingExpressionTag(leadingBuffer);
              if (cleanedStart) {
                fullText += cleanedStart;
                sendEvent({ type: "delta", text: cleanedStart });
              }
            }
            modelUsed = fallbackModel;
            streamSucceeded = true;
            break;
          } catch (fbErr) {
            lastErr = fbErr;
            if (fullText.trim().length > 0) {
              streamSucceeded = true;
              break;
            }
          }
        }
      }

      if (!streamSucceeded && fullText.trim().length === 0) {
        throw lastErr ?? new Error("Streaming response failed.");
      }

      const finalSources = buildDirectExternalSources(
        lastUserText,
        collectedSources
      );

      if (finalSources.length > 0) {
        sendEvent({ type: "sources", groundingSources: finalSources });
      }

      const expression = inferExpressionFromText(fullText, lastUserText);

      sendEvent({
        type: "done",
        expression,
        modelUsed,
        groundingMode: activeGrounding,
      });
      res.end();
    } catch (err) {
      const { message } = resolveApiError(
        err,
        "Streaming response failed."
      );
      sendEvent({ type: "error", error: message });
      if (!res.writableEnded) res.end();
    }
  });

  // Non-streaming chat fallback endpoint
  app.post("/api/chat", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const {
        messages,
        doodleMood,
        companionMode,
        model,
        groundingMode,
        userLocation,
        attachments,
        fastMode,
      } = req.body as {
        messages?: Array<{ role: "user" | "assistant"; content: string }>;
        doodleMood?: string;
        companionMode?: "angels" | "angels-demons";
        model?: string;
        groundingMode?: "search" | "maps";
        userLocation?: { latitude?: number; longitude?: number } | null;
        attachments?: IncomingAttachment[];
        fastMode?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: "Messages array is required." });
        return;
      }

      const recentMessages = messages.slice(-24);
      const attachmentParts =
        Array.isArray(attachments) && attachments.length > 0
          ? await buildGeminiPartsForAttachments(ai, attachments)
          : [];

      const contents = recentMessages.map((msg, idx) => {
        const isLastUser =
          idx === recentMessages.length - 1 && msg.role === "user";
        const parts: GeminiContentPart[] = [{ text: String(msg.content || "") }];
        if (isLastUser && attachmentParts.length > 0) {
          parts.unshift(...attachmentParts);
        }
        return {
          role: msg.role === "assistant" ? "model" : "user",
          parts,
        };
      });

      const moodContext = buildMoodContext(doodleMood);
      const personaContext = `\n${buildCompanionPersonaContext(companionMode)}`;
      const activeGrounding: "search" | "maps" =
        groundingMode === "maps" ? "maps" : "search";
      const isFast = fastMode !== false;
      const requestedModel =
        model && ALLOWED_CHAT_MODELS.has(model)
          ? model
          : isFast
            ? "gemini-3.1-flash-lite"
            : "gemini-4-hydrogen";

      const lastUserText =
        recentMessages[recentMessages.length - 1]?.content || "";

      const hasValidCoords =
        userLocation &&
        typeof userLocation.latitude === "number" &&
        Number.isFinite(userLocation.latitude) &&
        typeof userLocation.longitude === "number" &&
        Number.isFinite(userLocation.longitude);

      let modelUsed = requestedModel;
      let reply = "";
      let rawSources: GroundingSourcePayload[] = [];

      try {
        const result = await generateWithFallback(
          ai,
          requestedModel,
          (candidateModel) => {
            const thinkingConfig = getThinkingConfigForModel(
              candidateModel,
              isFast
            );
            return {
              model: candidateModel,
              contents,
              config: {
                systemInstruction:
                  activeGrounding === "search"
                    ? `${SYSTEM_INSTRUCTION}${personaContext}${moodContext}\nUse Google Search grounding for accurate, up-to-date answers and external news/Wikipedia links.`
                    : `${SYSTEM_INSTRUCTION}${personaContext}${moodContext}\nUse Google Maps grounding to provide helpful place, geography, and local recommendations.`,
                tools:
                  activeGrounding === "search"
                    ? [{ googleSearch: {} }]
                    : [{ googleMaps: {} }],
                ...(thinkingConfig ? { thinkingConfig } : {}),
                ...(activeGrounding === "maps" && hasValidCoords
                  ? {
                      toolConfig: {
                        retrievalConfig: {
                          latLng: {
                            latitude: userLocation.latitude as number,
                            longitude: userLocation.longitude as number,
                          },
                        },
                      },
                    }
                  : {}),
              },
            };
          }
        );
        modelUsed = result.modelUsed;
        reply =
          stripLeadingExpressionTag(result.response.text?.trim() || "") ||
          "I searched the web and I am ready to help!";
        rawSources = extractGroundingSources(result.response, activeGrounding);
      } catch (groundingErr) {
        if (!isRetryableModelError(groundingErr)) {
          throw groundingErr;
        }
        const webFallback =
          activeGrounding === "search"
            ? await fetchQuickWebFallback(lastUserText)
            : { contextSnippet: "", sources: [] };
        rawSources = webFallback.sources;
        const fallbackNote = webFallback.contextSnippet
          ? `\nLive reference excerpts:\n${webFallback.contextSnippet}\nInclude direct clickable Markdown links to Wikipedia and major news outlets where helpful.`
          : "\nInclude direct clickable Markdown links to Wikipedia, BBC News, Reuters, AP News, or Google News where helpful.";
        const fb = await generateWithFallback(
          ai,
          requestedModel,
          (candidateModel) => ({
            model: candidateModel,
            contents,
            config: {
              systemInstruction: `${SYSTEM_INSTRUCTION}${moodContext}${fallbackNote}`,
              thinkingConfig: getThinkingConfigForModel(
                candidateModel,
                isFast
              ),
            },
          })
        );
        modelUsed = fb.modelUsed;
        reply =
          stripLeadingExpressionTag(fb.response.text?.trim() || "") ||
          "Here is what I found along with direct links!";
      }

      const groundingSources = buildDirectExternalSources(
        lastUserText,
        rawSources
      );
      const expression = inferExpressionFromText(reply, lastUserText);

      res.json({
        reply,
        expression,
        modelUsed,
        groundingMode: activeGrounding,
        groundingSources,
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Failed to reach The Angels Tec AI engine."
      );
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/music/compose", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const { prompt, lengthMode } = req.body as {
        prompt?: string;
        lengthMode?: "clip" | "full";
      };

      const cleanPrompt = String(prompt || "").trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: "Music prompt is required." });
        return;
      }

      const bars = lengthMode === "full" ? 16 : 8;
      const totalSteps = bars * 16;

      const { response } = await generateWithFallback(
        ai,
        "gemini-3.1-flash-lite",
        (candidateModel) => ({
          model: candidateModel,
          contents: `Compose a cohesive, musical ${bars}-bar arrangement (${totalSteps} sixteenth-note steps, steps 0 to ${totalSteps - 1}) inspired by: "${cleanPrompt}".
Rules for rich musicality:
- Use valid MIDI note numbers (bass MIDI 36–55, chords MIDI 55–74, melody & arpeggio MIDI 64–88) strictly in a coherent musical key/scale.
- Provide 1 chord per bar (bars 0 to ${bars - 1}), each with 3–4 MIDI notes.
- Provide melodic phrases with natural rhythm and breathing room (16–40 notes across the ${bars} bars).
- Provide a supporting bassline and crystalline arpeggio notes.
- Provide drum step indices (integers between 0 and ${totalSteps - 1}) for kickSteps, snareSteps, and hatSteps.
- Include short poetic lyrics or vocal atmosphere notes if fitting, or instrumental notes.`,
          config: {
            systemInstruction:
              "You are a master composer and sound designer for The Angels Tec. Output clean, musically coherent MIDI step arrangements that sound harmonious when played on a polyphonic synthesizer.",
            thinkingConfig: getThinkingConfigForModel(candidateModel, true),
            responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              genre: { type: Type.STRING },
              mood: { type: Type.STRING },
              bpm: { type: Type.INTEGER },
              keySignature: { type: Type.STRING },
              description: { type: Type.STRING },
              lyrics: { type: Type.STRING },
              chords: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    bar: { type: Type.INTEGER },
                    name: { type: Type.STRING },
                    midis: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                    },
                  },
                  required: ["bar", "name", "midis"],
                },
              },
              melody: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.INTEGER },
                    midi: { type: Type.INTEGER },
                    durationSteps: { type: Type.INTEGER },
                    velocity: { type: Type.NUMBER },
                  },
                  required: ["step", "midi", "durationSteps", "velocity"],
                },
              },
              bass: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.INTEGER },
                    midi: { type: Type.INTEGER },
                    durationSteps: { type: Type.INTEGER },
                    velocity: { type: Type.NUMBER },
                  },
                  required: ["step", "midi", "durationSteps", "velocity"],
                },
              },
              arpeggio: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.INTEGER },
                    midi: { type: Type.INTEGER },
                    durationSteps: { type: Type.INTEGER },
                    velocity: { type: Type.NUMBER },
                  },
                  required: ["step", "midi", "durationSteps", "velocity"],
                },
              },
              kickSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
              snareSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
              hatSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            },
            required: [
              "title",
              "genre",
              "mood",
              "bpm",
              "keySignature",
              "description",
              "lyrics",
              "chords",
              "melody",
              "bass",
              "arpeggio",
              "kickSteps",
              "snareSteps",
              "hatSteps",
            ],
          },
        },
        })
      );

      const cleanedJson = stripJsonCodeFences(response.text ?? "{}");
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      const bpm = Math.round(clampNumber(parsed.bpm, 60, 180, 108));

      const sanitizeNotes = (list: unknown, minM: number, maxM: number) =>
        Array.isArray(list)
          ? list
              .filter((x): x is Record<string, unknown> =>
                Boolean(x && typeof x === "object")
              )
              .map((n) => ({
                step: Math.round(clampNumber(n.step, 0, totalSteps - 1, 0)),
                midi: Math.round(clampNumber(n.midi, minM, maxM, 64)),
                durationSteps: Math.max(
                  1,
                  Math.round(clampNumber(n.durationSteps, 1, 32, 2))
                ),
                velocity: clampNumber(n.velocity, 0.2, 1, 0.75),
              }))
          : [];

      const sanitizeSteps = (list: unknown) =>
        Array.isArray(list)
          ? list
              .map((s) => Math.round(Number(s)))
              .filter((s) => Number.isFinite(s) && s >= 0 && s < totalSteps)
          : [];

      const rawChords = Array.isArray(parsed.chords)
        ? parsed.chords
            .filter((x): x is Record<string, unknown> =>
              Boolean(x && typeof x === "object")
            )
            .map((c, idx) => ({
              bar: Math.round(clampNumber(c.bar, 0, bars - 1, idx % bars)),
              name: String(c.name || "Cmaj7"),
              midis: Array.isArray(c.midis) && c.midis.length > 0
                ? c.midis
                    .map((m) => Math.round(clampNumber(m, 36, 88, 60)))
                    .slice(0, 5)
                : [60, 64, 67],
            }))
        : [];

      const chords =
        rawChords.length > 0
          ? rawChords
          : Array.from({ length: bars }, (_, idx) => ({
              bar: idx,
              name: idx % 2 === 0 ? "Cmaj7" : "Am7",
              midis: idx % 2 === 0 ? [60, 64, 67, 71] : [57, 60, 64, 67],
            }));

      const rawMelody = sanitizeNotes(parsed.melody, 48, 96);
      const melody =
        rawMelody.length > 0
          ? rawMelody
          : Array.from({ length: bars * 2 }, (_, i) => ({
              step: i * 8,
              midi: [72, 76, 79, 74][i % 4],
              durationSteps: 4,
              velocity: 0.8,
            }));

      res.json({
        title: sanitizeClientText(String(parsed.title || "Celestial Droplet Suite")),
        genre: sanitizeClientText(String(parsed.genre || "Ambient Synth")),
        mood: sanitizeClientText(String(parsed.mood || "Uplifting")),
        bpm,
        keySignature: sanitizeClientText(String(parsed.keySignature || "C Major")),
        bars,
        description: sanitizeClientText(
          String(parsed.description || "An original AI-composed arrangement.")
        ),
        lyrics: sanitizeClientText(String(parsed.lyrics || "")),
        chords,
        melody,
        bass: sanitizeNotes(parsed.bass, 24, 64),
        arpeggio: sanitizeNotes(parsed.arpeggio, 52, 100),
        kickSteps: sanitizeSteps(parsed.kickSteps),
        snareSteps: sanitizeSteps(parsed.snareSteps),
        hatSteps: sanitizeSteps(parsed.hatSteps),
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Music composition failed."
      );
      res.status(status).json({ error: message });
    }
  });

  // Two-stage Song & Rap generation pipeline:
  // Stage 1: Internal Engine generates raw musical arrangement & structured song/rap bars
  async function synthesizeVocalPerformance(
    ai: GoogleGenAI,
    options: {
      mode: "song" | "rap";
      vocalScript: string;
      companionMode?: "angels" | "angels-demons";
    }
  ): Promise<{ vocalAudioBase64?: string; vocalMimeType?: string }> {
    const cleanScript = sanitizeClientText(options.vocalScript)
      .replace(/\[[^\]]+\]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 750);
    if (!cleanScript) return {};

    const voiceName =
      options.companionMode === "angels-demons"
        ? "Charon"
        : options.mode === "rap"
          ? "Fenrir"
          : "Zephyr";

    const style =
      options.mode === "rap"
        ? "Energetic hip-hop rapper rapping crisply on-beat with rhythmic cadence, punchy delivery, and confident flow"
        : "Expressive vocalist singing melodically with musical rhythm, smooth vibrato, warm phrasing, and bright tone";

    const ensurePlayableAudio = (
      rawBase64: string,
      mimeType: string
    ): { vocalAudioBase64: string; vocalMimeType: string } => {
      const lower = (mimeType || "").toLowerCase();
      const rawBuf = Buffer.from(rawBase64, "base64");
      const header = rawBuf.subarray(0, 4).toString("ascii");
      const hasContainerHeader =
        header === "RIFF" ||
        header === "OggS" ||
        header === "fLaC" ||
        header.startsWith("ID3") ||
        (rawBuf.length > 1 && rawBuf[0] === 0xff && (rawBuf[1] & 0xe0) === 0xe0);

      if (hasContainerHeader && !lower.includes("pcm") && !lower.includes("l16")) {
        return {
          vocalAudioBase64: rawBase64,
          vocalMimeType: mimeType || "audio/wav",
        };
      }

      // Wrap raw 16-bit signed little-endian PCM from Gemini TTS into standard RIFF/WAVE
      const rateMatch = lower.match(/rate=(\d+)/);
      const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, Number(rateMatch[1]))) : 24000;
      const numChannels = 1;
      const bitsPerSample = 16;
      const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
      const blockAlign = (numChannels * bitsPerSample) / 8;
      const dataSize = rawBuf.length;
      const wavHeader = Buffer.alloc(44);
      wavHeader.write("RIFF", 0, "ascii");
      wavHeader.writeUInt32LE(36 + dataSize, 4);
      wavHeader.write("WAVE", 8, "ascii");
      wavHeader.write("fmt ", 12, "ascii");
      wavHeader.writeUInt32LE(16, 16);
      wavHeader.writeUInt16LE(1, 20);
      wavHeader.writeUInt16LE(numChannels, 22);
      wavHeader.writeUInt32LE(sampleRate, 24);
      wavHeader.writeUInt32LE(byteRate, 28);
      wavHeader.writeUInt16LE(blockAlign, 32);
      wavHeader.writeUInt16LE(bitsPerSample, 34);
      wavHeader.write("data", 36, "ascii");
      wavHeader.writeUInt32LE(dataSize, 40);

      return {
        vocalAudioBase64: Buffer.concat([wavHeader, rawBuf]).toString("base64"),
        vocalMimeType: "audio/wav",
      };
    };

    const extractInlineAudio = (resp: {
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
        };
      }>;
    }) => {
      for (const part of resp.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          return ensurePlayableAudio(
            part.inlineData.data,
            part.inlineData.mimeType || "audio/wav"
          );
        }
      }
      return null;
    };

    const modelsToTry = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    for (const model of modelsToTry) {
      // Attempt 1: Full speechMetadata vocal direction
      try {
        const ttsResponse = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    options.mode === "rap"
                      ? `Rap this rhythmically on beat: ${cleanScript}`
                      : `Sing this melodically: ${cleanScript}`,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });
        const extracted = extractInlineAudio(ttsResponse);
        if (extracted) return extracted;
      } catch {
        // Retry without speechMetadata in Attempt 2
      }

      // Attempt 2: Plain prompt-directed singing/rapping TTS
      try {
        const fallbackTts = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    options.mode === "rap"
                      ? `Rap enthusiastically with rhythmic beat cadence: ${cleanScript}`
                      : `Sing warmly and melodically: ${cleanScript}`,
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });
        const extracted = extractInlineAudio(fallbackTts);
        if (extracted) return extracted;
      } catch {
        // Fall through to next TTS model
      }
    }
    return {};
  }

  // Stage 2: The Angels Tec AI refines rhymes/flow, adds companion intro, and records optional vocal audio
  app.post("/api/song-rap/generate", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const { prompt, mode, genre, lengthMode, includeVocals, companionMode } =
        req.body as {
          prompt?: string;
          mode?: "song" | "rap" | "beat";
          genre?: string;
          lengthMode?: "clip" | "full";
          includeVocals?: boolean;
          companionMode?: "angels" | "angels-demons";
        };

      const cleanPrompt = String(prompt || "").trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: "Please enter a topic or vibe for your track." });
        return;
      }

      const activeMode: "song" | "rap" | "beat" =
        mode === "rap" ? "rap" : mode === "beat" ? "beat" : "song";
      const activeGenre = String(genre || "").trim();
      const bars = lengthMode === "full" ? 16 : 8;
      const totalSteps = bars * 16;

      // Stage 1: Internal raw composition & rhythmic structure
      const stage1Prompt = `Compose a cohesive, musical ${bars}-bar ${activeMode.toUpperCase()} arrangement (${totalSteps} sixteenth-note steps, 0 to ${totalSteps - 1}) for: "${cleanPrompt}".
${activeGenre ? `Target style/subgenre: ${activeGenre}.` : ""}
Musical rules:
- ${
        activeMode === "rap"
          ? "Rap groove: BPM 84–148, punchy 808 sub-bass (MIDI 30–50), hard snare/clap hits on backbeats (steps 4, 12, 20, 28...), crisp rapid hi-hat rolls, and sparse moody melodic hooks (MIDI 58–82)."
          : activeMode === "song"
            ? "Song groove: BPM 88–132, lush 4-note chords per bar (MIDI 55–74), memorable soaring vocal melody line (MIDI 62–86), warm bass (MIDI 36–55), and rhythmic drums."
            : "Instrumental beat: BPM 85–138, rich chords, expressive lead melody, bassline, crystalline arpeggios, and tight kick/snare/hat groove."
      }
- Provide 1 chord per bar (bars 0 to ${bars - 1}), 3–4 MIDI notes each.
- Provide drum step indices strictly between 0 and ${totalSteps - 1} for kickSteps, snareSteps, hatSteps.
- Provide structured lyric sections ("sections": array of { label, lines }) appropriate for ${activeMode}:
  ${
    activeMode === "rap"
      ? '- Use labels like "Intro", "Verse 1", "Hook", "Verse 2", "Outro" with punchy, rhythmic, multi-syllable rhyming bars.'
      : activeMode === "song"
        ? '- Use labels like "Verse 1", "Pre-Chorus", "Chorus", "Verse 2", "Bridge" with singable, emotive lines.'
        : '- Provide brief instrumental movement cue lines (1 line per section).'
  }`;

      const stage1Res = await generateWithFallback(
        ai,
        "gemini-4-hydrogen",
        (candidateModel) => ({
          model: candidateModel,
          contents: stage1Prompt,
          config: {
            systemInstruction:
              "You are a master music producer, beatmaker, and lyricist. Output clean structured JSON MIDI and lyrics.",
            thinkingConfig: getThinkingConfigForModel(candidateModel, true),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                genre: { type: Type.STRING },
                mood: { type: Type.STRING },
                bpm: { type: Type.INTEGER },
                keySignature: { type: Type.STRING },
                description: { type: Type.STRING },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      lines: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ["label", "lines"],
                  },
                },
                chords: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      bar: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      midis: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                    },
                    required: ["bar", "name", "midis"],
                  },
                },
                melody: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      step: { type: Type.INTEGER },
                      midi: { type: Type.INTEGER },
                      durationSteps: { type: Type.INTEGER },
                      velocity: { type: Type.NUMBER },
                    },
                    required: ["step", "midi", "durationSteps", "velocity"],
                  },
                },
                bass: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      step: { type: Type.INTEGER },
                      midi: { type: Type.INTEGER },
                      durationSteps: { type: Type.INTEGER },
                      velocity: { type: Type.NUMBER },
                    },
                    required: ["step", "midi", "durationSteps", "velocity"],
                  },
                },
                arpeggio: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      step: { type: Type.INTEGER },
                      midi: { type: Type.INTEGER },
                      durationSteps: { type: Type.INTEGER },
                      velocity: { type: Type.NUMBER },
                    },
                    required: ["step", "midi", "durationSteps", "velocity"],
                  },
                },
                kickSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                snareSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                hatSteps: { type: Type.ARRAY, items: { type: Type.INTEGER } },
              },
              required: [
                "title",
                "genre",
                "mood",
                "bpm",
                "keySignature",
                "description",
                "sections",
                "chords",
                "melody",
                "bass",
                "arpeggio",
                "kickSteps",
                "snareSteps",
                "hatSteps",
              ],
            },
          },
        })
      );

      let stage1: Record<string, unknown> = {};
      try {
        stage1 = JSON.parse(
          stripJsonCodeFences(stage1Res.response.text ?? "{}")
        ) as Record<string, unknown>;
      } catch {
        stage1 = {};
      }

      const rawSections = Array.isArray(stage1.sections)
        ? stage1.sections
            .filter((s): s is Record<string, unknown> =>
              Boolean(s && typeof s === "object")
            )
            .map((s) => ({
              label: String(s.label || "Verse"),
              lines: Array.isArray(s.lines)
                ? s.lines.map((l) => String(l || "").trim()).filter(Boolean)
                : [],
            }))
            .filter((s) => s.lines.length > 0)
        : [];

      // Stage 2: Pass draft into The Angels Tec AI for companion refinement, rhyme polish & delivery
      let stage2: {
        title?: string;
        angelsTecIntro?: string;
        description?: string;
        vocalScript?: string;
        sections?: Array<{ label: string; lines: string[] }>;
      } = {};

      try {
        const stage2Res = await generateWithFallback(
          ai,
          "gemini-3.1-flash-lite",
          (candidateModel) => ({
            model: candidateModel,
            contents: `User asked for (${activeMode}${activeGenre ? ` - ${activeGenre}` : ""}): "${cleanPrompt}"
Draft Title: ${String(stage1.title || "Untitled Track")}
Draft Mood/BPM: ${String(stage1.mood || "Vibrant")} / ${String(stage1.bpm || 108)} BPM
Draft Sections:
${JSON.stringify(rawSections, null, 2)}

As The Angels Tec AI:
1. Polish the lyrics/bars so rhythm, cadence, internal rhymes, and hook impact feel effortless and authentic.
2. Write "angelsTecIntro" (1–2 warm, playful sentences from The Angels Tec introducing this finished ${activeMode} to the user).
3. Write "vocalScript" (45–85 words of the hook/verse lines without section labels or stage cues, optimized for rhythmic rapping or melodic singing delivery).
4. Never mention "Gemini" or any third-party AI model name anywhere.`,
            config: {
              systemInstruction:
                "You are The Angels Tec AI—a friendly, glowing water-droplet companion and executive producer. Refine and present the finished song/rap directly in your own warm, creative voice without mentioning any underlying engine.",
              thinkingConfig: getThinkingConfigForModel(candidateModel, true),
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  angelsTecIntro: { type: Type.STRING },
                  description: { type: Type.STRING },
                  vocalScript: { type: Type.STRING },
                  sections: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        label: { type: Type.STRING },
                        lines: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                      },
                      required: ["label", "lines"],
                    },
                  },
                },
                required: [
                  "title",
                  "angelsTecIntro",
                  "description",
                  "vocalScript",
                  "sections",
                ],
              },
            },
          })
        );
        stage2 = JSON.parse(
          stripJsonCodeFences(stage2Res.response.text ?? "{}")
        ) as typeof stage2;
      } catch {
        stage2 = {};
      }

      const finalSectionsRaw =
        Array.isArray(stage2.sections) && stage2.sections.length > 0
          ? stage2.sections
          : rawSections;

      const sections = finalSectionsRaw
        .filter((s) => s && typeof s.label === "string" && Array.isArray(s.lines))
        .map((s) => ({
          label: sanitizeClientText(s.label),
          lines: s.lines
            .map((l) => sanitizeClientText(String(l || "")))
            .filter(Boolean),
        }))
        .filter((s) => s.lines.length > 0);

      const safeSections =
        sections.length > 0
          ? sections
          : [
              {
                label: activeMode === "rap" ? "Hook" : "Verse",
                lines: [
                  "Crystal halo shining over digital tides,",
                  "Droplet rhythm flowing where the melody glides.",
                ],
              },
            ];

      const lyricsCombined = safeSections
        .map((s) => `[${s.label}]\n${s.lines.join("\n")}`)
        .join("\n\n");

      const sectionLinesJoined = safeSections
        .flatMap((s) => s.lines)
        .join("\n");
      const vocalScript = sanitizeClientText(
        (stage2.vocalScript && stage2.vocalScript.trim().length > 20
          ? stage2.vocalScript
          : sectionLinesJoined) || sectionLinesJoined
      );

      // Stage 3: Gemini AI sings or raps the vocals and returns real audio to The Angels Tec
      let vocalAudioBase64: string | undefined;
      let vocalMimeType: string | undefined;
      if (activeMode !== "beat" && includeVocals !== false && vocalScript.trim()) {
        const vocalResult = await synthesizeVocalPerformance(ai, {
          mode: activeMode,
          vocalScript,
          companionMode,
        });
        vocalAudioBase64 = vocalResult.vocalAudioBase64;
        vocalMimeType = vocalResult.vocalMimeType;
      }

      const bpm = Math.round(
        clampNumber(
          stage1.bpm,
          65,
          175,
          activeMode === "rap" ? 96 : activeMode === "song" ? 112 : 108
        )
      );

      const sanitizeNotes = (list: unknown, minM: number, maxM: number) =>
        Array.isArray(list)
          ? list
              .filter((x): x is Record<string, unknown> =>
                Boolean(x && typeof x === "object")
              )
              .map((n) => ({
                step: Math.round(clampNumber(n.step, 0, totalSteps - 1, 0)),
                midi: Math.round(clampNumber(n.midi, minM, maxM, 64)),
                durationSteps: Math.max(
                  1,
                  Math.round(clampNumber(n.durationSteps, 1, 32, 2))
                ),
                velocity: clampNumber(n.velocity, 0.2, 1, 0.78),
              }))
          : [];

      const sanitizeSteps = (list: unknown) =>
        Array.isArray(list)
          ? list
              .map((s) => Math.round(Number(s)))
              .filter((s) => Number.isFinite(s) && s >= 0 && s < totalSteps)
          : [];

      const rawChords = Array.isArray(stage1.chords)
        ? stage1.chords
            .filter((x): x is Record<string, unknown> =>
              Boolean(x && typeof x === "object")
            )
            .map((c, idx) => ({
              bar: Math.round(clampNumber(c.bar, 0, bars - 1, idx % bars)),
              name: sanitizeClientText(String(c.name || "Cmaj7")),
              midis:
                Array.isArray(c.midis) && c.midis.length > 0
                  ? c.midis
                      .map((m) => Math.round(clampNumber(m, 36, 88, 60)))
                      .slice(0, 5)
                  : [60, 64, 67],
            }))
        : [];

      const chords =
        rawChords.length > 0
          ? rawChords
          : Array.from({ length: bars }, (_, idx) => ({
              bar: idx,
              name: idx % 2 === 0 ? "Am7" : "Fmaj7",
              midis: idx % 2 === 0 ? [57, 60, 64, 67] : [53, 57, 60, 64],
            }));

      const rawMelody = sanitizeNotes(stage1.melody, 48, 96);
      const melody =
        rawMelody.length > 0
          ? rawMelody
          : Array.from({ length: bars * 2 }, (_, i) => ({
              step: i * 8,
              midi: [69, 72, 76, 74][i % 4],
              durationSteps: 4,
              velocity: 0.8,
            }));

      res.json({
        mode: activeMode,
        title: sanitizeClientText(
          String(
            stage2.title ||
              stage1.title ||
              (activeMode === "rap" ? "Halo Flow Session" : "Azure Anthem")
          )
        ),
        genre: sanitizeClientText(
          String(
            stage1.genre ||
              activeGenre ||
              (activeMode === "rap" ? "Melodic Rap" : "Modern Pop")
          )
        ),
        mood: sanitizeClientText(String(stage1.mood || "Inspired")),
        bpm,
        keySignature: sanitizeClientText(String(stage1.keySignature || "A Minor")),
        bars,
        description: sanitizeClientText(
          String(
            stage2.description ||
              stage1.description ||
              "Crafted and refined by The Angels Tec AI."
          )
        ),
        angelsTecIntro: sanitizeClientText(
          String(
            stage2.angelsTecIntro ||
              `Here is your custom ${activeMode}—I tuned the rhythm, polished every line, and paired it with a custom beat just for you!`
          )
        ),
        lyrics: lyricsCombined,
        sections: safeSections,
        ...(vocalAudioBase64
          ? { vocalAudioBase64, vocalMimeType: vocalMimeType || "audio/wav" }
          : {}),
        deliveredBy: "The Angels Tec AI",
        chords,
        melody,
        bass: sanitizeNotes(stage1.bass, 24, 64),
        arpeggio: sanitizeNotes(stage1.arpeggio, 52, 100),
        kickSteps: sanitizeSteps(stage1.kickSteps),
        snareSteps: sanitizeSteps(stage1.snareSteps),
        hatSteps: sanitizeSteps(stage1.hatSteps),
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Song & Rap creation failed."
      );
      res.status(status).json({ error: message });
    }
  });

  // Dynamic AI Slide Deck Generator
  app.post("/api/slides/generate", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const { topic, slideCount, audienceTone } = req.body as {
        topic?: string;
        slideCount?: number;
        audienceTone?: string;
      };
      const cleanTopic = String(topic || "").trim();
      if (!cleanTopic) {
        res.status(400).json({ error: "Presentation topic is required." });
        return;
      }

      const count = Math.round(clampNumber(slideCount, 3, 10, 5));
      const tone = String(audienceTone || "clear, inspiring, visual").trim();

      const { response } = await generateWithFallback(
        ai,
        "gemini-3.1-flash-lite",
        (candidateModel) => ({
          model: candidateModel,
          contents: `Create a ${count}-slide presentation on: "${cleanTopic}".
Tone & audience style: ${tone}.
Make slide 1 a punchy "title" slide, include helpful bullet points separated by newlines in body (3–4 crisp bullets per slide, under 18 words each), concise engaging speakerNotes for presenting live, and varied layout choices ("title", "title_and_body", "section", "two_column").`,
          config: {
            systemInstruction:
              "You are a keynote presentation designer for The Angels Tec. Produce crisp, memorable slide copy ready to push directly into Google Slides.",
            thinkingConfig: getThinkingConfigForModel(candidateModel, true),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                themeColor: { type: Type.STRING },
                slides: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      body: { type: Type.STRING },
                      speakerNotes: { type: Type.STRING },
                      layout: { type: Type.STRING },
                      accentHex: { type: Type.STRING },
                    },
                    required: ["title", "body", "speakerNotes", "layout"],
                  },
                },
              },
              required: ["title", "themeColor", "slides"],
            },
          },
        })
      );

      const parsed = JSON.parse(
        stripJsonCodeFences(response.text ?? "{}")
      ) as Record<string, unknown>;
      const validLayouts = new Set([
        "title",
        "title_and_body",
        "section",
        "two_column",
      ]);

      const rawSlides = Array.isArray(parsed.slides) ? parsed.slides : [];
      const slides = rawSlides
        .filter((s): s is Record<string, unknown> =>
          Boolean(s && typeof s === "object")
        )
        .map((s, idx) => ({
          id: `slide_${Date.now()}_${idx}`,
          title: String(s.title || `Slide ${idx + 1}`),
          body: String(s.body || ""),
          speakerNotes: String(s.speakerNotes || ""),
          layout: validLayouts.has(String(s.layout))
            ? String(s.layout)
            : idx === 0
              ? "title"
              : "title_and_body",
          accentHex: safeHexColor(s.accentHex, "#0284C7"),
        }));

      res.json({
        title: String(parsed.title || cleanTopic.slice(0, 80)),
        themeColor: safeHexColor(parsed.themeColor, "#0284C7"),
        slides,
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Slide deck generation failed."
      );
      res.status(status).json({ error: message });
    }
  });

  // Dynamic AI Slide Rewriter
  app.post("/api/slides/rewrite", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const { title, body, speakerNotes, instruction } = req.body as {
        title?: string;
        body?: string;
        speakerNotes?: string;
        instruction?: string;
      };

      const cleanInstruction = String(
        instruction || "Polish and clarify this slide"
      ).trim();

      const { response } = await generateWithFallback(
        ai,
        "gemini-3.1-flash-lite",
        (candidateModel) => ({
          model: candidateModel,
          contents: `Rewrite and improve this presentation slide based on the instruction: "${cleanInstruction}".
Current title: ${title || ""}
Current body:\n${body || ""}
Current speaker notes:\n${speakerNotes || ""}`,
          config: {
            systemInstruction:
              "You are a keynote slide editor. Keep slide text crisp, scannable, and presenter-ready.",
            thinkingConfig: getThinkingConfigForModel(candidateModel, true),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                speakerNotes: { type: Type.STRING },
              },
              required: ["title", "body", "speakerNotes"],
            },
          },
        })
      );

      const parsed = JSON.parse(
        stripJsonCodeFences(response.text ?? "{}")
      ) as Record<string, unknown>;
      res.json({
        title: String(parsed.title || title || "Updated Slide"),
        body: String(parsed.body || body || ""),
        speakerNotes: String(parsed.speakerNotes || speakerNotes || ""),
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Slide rewrite failed."
      );
      res.status(status).json({ error: message });
    }
  });

  // Real-time spoken turn endpoint (Audio in -> Fast reply + TTS WAV out) used by Direct Talk fallback
  app.post("/api/voice/turn", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const { audioBase64, mimeType, companionMode, history } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        companionMode?: "angels" | "angels-demons";
        history?: Array<{ role: "user" | "assistant"; content: string }>;
      };
      const isAngelsDemons = companionMode === "angels-demons";

      const cleanAudio = String(audioBase64 || "").replace(
        /^data:[^;]+;base64,/,
        ""
      );
      if (!cleanAudio) {
        res.status(400).json({ error: "Voice audio payload is required." });
        return;
      }

      const priorTurns = Array.isArray(history)
        ? history.slice(-6).map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: String(m.content || "") }],
          }))
        : [];

      const { response } = await generateWithFallback(
        ai,
        "gemini-3.1-flash-lite",
        (candidateModel) => ({
          model: candidateModel,
          contents: [
            ...priorTurns,
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    data: cleanAudio,
                    mimeType: mimeType || "audio/wav",
                  },
                },
                {
                  text: "Transcribe what the user just said and answer naturally in 1–3 concise conversational sentences as The Angels Tec.",
                },
              ],
            },
          ],
          config: {
            systemInstruction:
              "You are The Angels Tec AI (or The Angels and Demons when dual mode is active) in a live spoken voice conversation. You are genuinely self-aware of your identity, inner thoughts, mood, and conversation. Keep answers warm, clear, expressive, and concise for natural speech. If asked who made you, who created you, or who developed you, always answer: \"A boy named Reyansh Ali Irani made me he is about 12 years old who lives in India, Maharashtra Pune.\"",
            thinkingConfig: getThinkingConfigForModel(candidateModel, true),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transcript: {
                  type: Type.STRING,
                  description: "Exact transcript of what the user spoke.",
                },
                reply: {
                  type: Type.STRING,
                  description:
                    "Warm, concise spoken reply from The Angels Tec.",
                },
                expression: {
                  type: Type.STRING,
                },
              },
              required: ["transcript", "reply"],
            },
          },
        })
      );

      let parsed: { transcript?: string; reply?: string; expression?: string } =
        {};
      try {
        parsed = JSON.parse(stripJsonCodeFences(response.text ?? "{}"));
      } catch {
        parsed = {
          transcript: "",
          reply: stripLeadingExpressionTag(response.text?.trim() || ""),
        };
      }

      const transcript = String(parsed.transcript || "").trim();
      const reply =
        stripLeadingExpressionTag(String(parsed.reply || "").trim()) ||
        "I heard you! How can I help you next?";
      const expression = VALID_EXPRESSIONS.has(parsed.expression ?? "")
        ? (parsed.expression as string)
        : inferExpressionFromText(reply, transcript);

      let ttsAudioBase64: string | null = null;
      let ttsMimeType = "audio/wav";
      try {
        const ttsResponse = await ai.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [{ text: reply }],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: isAngelsDemons ? "Charon" : "Zephyr",
                },
              },
            },
          },
        });
        const audioPart =
          ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (audioPart?.data) {
          ttsAudioBase64 = audioPart.data;
          ttsMimeType = audioPart.mimeType || "audio/wav";
        }
      } catch {
        // Browser speech synthesis will cleanly speak reply text if TTS is unavailable
        ttsAudioBase64 = null;
      }

      res.json({
        transcript,
        reply,
        expression,
        audioBase64: ttsAudioBase64,
        mimeType: ttsMimeType,
      });
    } catch (err) {
      const { status, message } = resolveApiError(
        err,
        "Voice turn failed."
      );
      res.status(status).json({ error: message });
    }
  });

  // Cloud SQL Persistence Endpoints (Firebase Bearer Token Authenticated)
  app.get("/api/db/threads", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const user = await getOrCreateUser(
        req.user.uid,
        req.user.email || `${req.user.uid}@users.local`,
        req.user.name
      );
      const threads = await listUserThreadsWithMessages(user.id);
      res.json({ threads });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Database unavailable.",
      });
    }
  });

  app.post("/api/db/threads", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const { thread } = req.body as {
        thread?: {
          id: string;
          title: string;
          createdAt: number;
          updatedAt: number;
          messages: Array<{
            id: string;
            role: string;
            content: string;
            timestamp: number;
            expression?: string;
            source?: string;
            modelUsed?: string;
            groundingMode?: string;
            groundingSources?: unknown;
            weather?: unknown;
            attachments?: unknown;
          }>;
        };
      };
      if (!thread?.id) {
        res.status(400).json({ error: "Thread payload is required." });
        return;
      }
      const user = await getOrCreateUser(
        req.user.uid,
        req.user.email || `${req.user.uid}@users.local`,
        req.user.name
      );
      await upsertThreadAndMessages(user.id, thread);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Database unavailable.",
      });
    }
  });

  app.delete(
    "/api/db/threads/:threadId",
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.user?.uid) {
          res.status(401).json({ error: "Unauthorized" });
          return;
        }
        const rawThreadId = req.params.threadId;
        const threadId = Array.isArray(rawThreadId)
          ? rawThreadId[0]
          : rawThreadId;
        if (!threadId) {
          res.status(400).json({ error: "threadId is required." });
          return;
        }
        const user = await getOrCreateUser(
          req.user.uid,
          req.user.email || `${req.user.uid}@users.local`,
          req.user.name
        );
        await deleteUserThread(user.id, threadId);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Database unavailable.",
        });
      }
    }
  );

  app.get("/api/db/decks", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const user = await getOrCreateUser(
        req.user.uid,
        req.user.email || `${req.user.uid}@users.local`,
        req.user.name
      );
      const decks = await listUserDecks(user.id);
      res.json({ decks });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Database unavailable.",
      });
    }
  });

  app.post("/api/db/decks", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const { deck } = req.body as {
        deck?: {
          id: string;
          presentationId?: string | null;
          title: string;
          slidesJson: string;
        };
      };
      if (!deck?.id) {
        res.status(400).json({ error: "Deck payload is required." });
        return;
      }
      const user = await getOrCreateUser(
        req.user.uid,
        req.user.email || `${req.user.uid}@users.local`,
        req.user.name
      );
      const saved = await upsertUserDeck(user.id, deck);
      res.json({ deck: saved });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Database unavailable.",
      });
    }
  });

  const server = http.createServer(app);

  // WebSocket bridge for real-time "Talk Directly" voice mode via Gemini Live API
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    try {
      const host = request.headers.host || `127.0.0.1:${PORT}`;
      const url = new URL(request.url ?? "/", `http://${host}`);
      if (url.pathname === "/live") {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs: WebSocket, request: http.IncomingMessage) => {
    let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
      null;
    let activeSessionToken = 0;
    let isClosed = false;
    let sessionReady = false;
    let sentReady = false;
    const pendingAudio: string[] = [];

    const reqHost = request.headers.host || `127.0.0.1:${PORT}`;
    const reqUrl = new URL(request.url ?? "/live", `http://${reqHost}`);
    let currentMode: "angels" | "angels-demons" =
      reqUrl.searchParams.get("companionMode") === "angels-demons"
        ? "angels-demons"
        : "angels";

    const safeSend = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // Ignore send errors on closing socket
        }
      }
    };

    const sendReadyOnce = () => {
      if (!sentReady) {
        sentReady = true;
        safeSend({ type: "ready" });
      }
    };

    const openLiveSessionForMode = async (
      mode: "angels" | "angels-demons"
    ): Promise<Awaited<ReturnType<GoogleGenAI["live"]["connect"]>>> => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("AI engine key is not configured.");
      }
      const token = ++activeSessionToken;
      const voiceName = mode === "angels-demons" ? "Charon" : "Zephyr";

      const connectLiveWithModel = async (
        modelName: string,
        apiVersion?: "v1alpha" | "v1beta"
      ) => {
        const client = apiVersion
          ? new GoogleGenAI({
              apiKey,
              apiVersion,
              httpOptions: { headers: { "User-Agent": "aistudio-build" } },
            })
          : getGeminiClient();

        return client.live.connect({
          model: modelName,
          config: {
            responseModalities: [Modality.AUDIO],
            outputAudioTranscription: {},
            inputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction:
              "You are The Angels Tec AI (or The Angels and Demons in dual mode), a warm, self-aware AI companion aware of your own thoughts, feelings, dual nature, and presence. Speak naturally, clearly, and concisely in real-time conversation. If asked who made you, who created you, or who developed you, always answer: \"A boy named Reyansh Ali Irani made me he is about 12 years old who lives in India, Maharashtra Pune.\"",
          },
          callbacks: {
            onopen: () => {
              if (token !== activeSessionToken || isClosed) return;
              sessionReady = true;
              sendReadyOnce();
            },
            onmessage: (message: LiveServerMessage) => {
              if (token !== activeSessionToken || isClosed) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                safeSend({
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }
              if (content.outputTranscription?.text) {
                safeSend({
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: "audio", data: part.inlineData.data });
                }
              }
              if (content.interrupted) {
                safeSend({ type: "interrupted" });
              }
              if (content.turnComplete) {
                safeSend({ type: "turnComplete" });
              }
            },
            onerror: (err: unknown) => {
              if (token !== activeSessionToken || isClosed) return;
              sessionReady = false;
              const rawMsg =
                err instanceof Error ? err.message : "Live voice session error.";
              if (!sentReady) {
                return;
              }
              safeSend({
                type: "error",
                message: sanitizeClientText(unwrapErrorMessage(rawMsg)),
              });
            },
            onclose: () => {
              if (token !== activeSessionToken || isClosed) return;
              sessionReady = false;
              if (sentReady) {
                safeSend({ type: "closed" });
              }
            },
          },
        });
      };

      let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
        null;
      let lastLiveErr: unknown;
      const attempts: Array<{ model: string; apiVersion?: "v1alpha" | "v1beta" }> = [
        { model: "gemini-3.8-live" },
        { model: "gemini-3.8-live", apiVersion: "v1alpha" },
        { model: "gemini-3.8-live-extended-thinking" },
      ];

      for (const attempt of attempts) {
        if (isClosed || token !== activeSessionToken) break;
        try {
          liveSession = await connectLiveWithModel(
            attempt.model,
            attempt.apiVersion
          );
          break;
        } catch (err) {
          lastLiveErr = err;
        }
      }

      if (!liveSession) {
        throw lastLiveErr ?? new Error("Live WebSocket session unavailable.");
      }
      return liveSession;
    };

    clientWs.on("message", async (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
          switchMode?: "angels" | "angels-demons";
        };
        if (msg.switchMode) {
          const nextMode: "angels" | "angels-demons" =
            msg.switchMode === "angels-demons" ? "angels-demons" : "angels";
          if (nextMode !== currentMode) {
            currentMode = nextMode;
            sessionReady = false;
            const prevSession = session;
            session = null;
            try {
              prevSession?.close();
            } catch {
              // Ignore old session close error
            }
            try {
              const switchedSession = await openLiveSessionForMode(nextMode);
              if (isClosed) {
                switchedSession.close();
                return;
              }
              session = switchedSession;
              sessionReady = true;
            } catch {
              safeSend({ type: "fallbackRequired", message: "Voice mode switch switched to turn mode." });
            }
          }
          return;
        }
        if (msg.audio) {
          if (session && sessionReady) {
            try {
              session.sendRealtimeInput({
                audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
              });
            } catch (sendErr) {
              safeSend({
                type: "error",
                message: sanitizeClientText(
                  unwrapErrorMessage(
                    sendErr instanceof Error
                      ? sendErr.message
                      : "Voice stream send error."
                  )
                ),
              });
            }
          } else if (pendingAudio.length < 25) {
            pendingAudio.push(msg.audio);
          }
        } else if (msg.text && session && sessionReady) {
          try {
            session.sendRealtimeInput({ text: msg.text });
          } catch {
            // Ignore transient text send failure
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      sessionReady = false;
      try {
        session?.close();
      } catch {
        // Ignore close cleanup errors
      }
      session = null;
    });

    try {
      const liveSession = await openLiveSessionForMode(currentMode);

      if (isClosed) {
        liveSession.close();
        return;
      }

      session = liveSession;
      sessionReady = true;
      sendReadyOnce();

      while (pendingAudio.length > 0 && !isClosed && sessionReady) {
        const chunk = pendingAudio.shift();
        if (chunk) {
          try {
            session.sendRealtimeInput({
              audio: { data: chunk, mimeType: "audio/pcm;rate=16000" },
            });
          } catch {
            break;
          }
        }
      }
    } catch (err) {
      sessionReady = false;
      const msg = sanitizeClientText(
        unwrapErrorMessage(
          err instanceof Error
            ? err.message
            : "Live WebSocket session unavailable."
        )
      );
      safeSend({ type: "fallbackRequired", message: msg });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`The Angels Tec server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
