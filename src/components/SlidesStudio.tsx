import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Presentation,
  RefreshCw,
  Sparkles,
  StickyNote,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import PptxGenJS from "pptxgenjs";
import { jsPDF } from "jspdf";
import type {
  DoodleExpression,
  DriveSlideSummary,
  SlideDeck,
  SlideItem,
  SlideLayoutType,
} from "../types";
import { getIdToken, syncDeckToFirestore } from "../lib/firebase";
import { soundEffects } from "../utils/soundEffects";

const DECKS_STORAGE_KEY = "angels-tec-slide-decks-v1";

interface SlidesStudioProps {
  user: User | null;
  accessToken: string | null;
  onSignIn: () => Promise<void>;
  isSigningIn?: boolean;
  onActivity?: (expr: DoodleExpression) => void;
}

interface ConfirmModalState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

const DEFAULT_DECK: SlideDeck = {
  id: "deck_starter_angels_tec",
  title: "The Angels Tec — Living Sanctuary",
  themeColor: "#0284C7",
  updatedAt: Date.now(),
  slides: [
    {
      id: "slide_1",
      title: "The Angels Tec",
      body: "An expressive aquatic companion uniting conversation, motion, sound, and visual storytelling.",
      speakerNotes:
        "Welcome everyone. Today we explore how expressive interfaces feel calmer and more intuitive.",
      layout: "title",
    },
    {
      id: "slide_2",
      title: "Three Senses Architecture",
      body: "• Sight: Luminous water caustics and cursor-tracking gaze\n• Touch: Tactile physics, soothing rubs, and playful bounces\n• Sound: Real-time live voice channel and harmonic chimes",
      speakerNotes:
        "Walk through how sight, touch, and sound reinforce emotional clarity without cluttering the screen.",
      layout: "title_and_body",
    },
    {
      id: "slide_3",
      title: "Ready to Create Together",
      body: "• Generate custom multi-slide presentations in seconds\n• Edit titles, layouts, and speaker notes dynamically\n• Push directly to Google Slides and present full-screen",
      speakerNotes:
        "Invite the audience to try generating or importing a presentation right from this workspace.",
      layout: "two_column",
    },
  ],
};

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadLocalDecks(): SlideDeck[] {
  try {
    const raw = localStorage.getItem(DECKS_STORAGE_KEY);
    if (!raw) return [DEFAULT_DECK];
    const parsed = JSON.parse(raw) as SlideDeck[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Fallback
  }
  return [DEFAULT_DECK];
}

function extractPresentationId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, "");
}

function mapLayoutToGooglePredefined(layout: SlideLayoutType): string {
  switch (layout) {
    case "title":
      return "TITLE";
    case "section":
      return "SECTION_HEADER";
    case "two_column":
      return "TITLE_AND_TWO_COLUMNS";
    case "title_and_body":
    default:
      return "TITLE_AND_BODY";
  }
}

function extractTextFromShape(shape: unknown): string {
  if (!shape || typeof shape !== "object") return "";
  const s = shape as {
    text?: { textElements?: Array<{ textRun?: { content?: string } }> };
  };
  const elements = s.text?.textElements;
  if (!Array.isArray(elements)) return "";
  return elements
    .map((el) => el.textRun?.content || "")
    .join("")
    .trim();
}

export const SlidesStudio: React.FC<SlidesStudioProps> = ({
  user,
  accessToken,
  onSignIn,
  isSigningIn = false,
  onActivity,
}) => {
  const [decks, setDecks] = useState<SlideDeck[]>(loadLocalDecks);
  const [activeDeckId, setActiveDeckId] = useState<string>(
    () => loadLocalDecks()[0].id
  );
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);

  // AI Generator state
  const [topicPrompt, setTopicPrompt] = useState("");
  const [slideCount, setSlideCount] = useState(5);
  const [tone, setTone] = useState("Clean & Executive");
  const [isGenerating, setIsGenerating] = useState(false);

  // AI Slide Rewrite state
  const [rewritePrompt, setRewritePrompt] = useState("");
  const [isRewriting, setIsRewriting] = useState(false);

  // Google Slides / Drive state
  const [driveFiles, setDriveFiles] = useState<DriveSlideSummary[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [showDriveDrawer, setShowDriveDrawer] = useState(false);
  const [externalIdInput, setExternalIdInput] = useState("");
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);

  // Explicit User Confirmation modal (mandatory before Google Workspace mutations/deletions)
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(
    null
  );
  const [isConfirmExecuting, setIsConfirmExecuting] = useState(false);

  // Presenter & export state
  const [isPresenting, setIsPresenting] = useState(false);
  const [showNotesInPresenter, setShowNotesInPresenter] = useState(true);
  const [presenterElapsedSec, setPresenterElapsedSec] = useState(0);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExportingFile, setIsExportingFile] = useState<"pptx" | "pdf" | null>(
    null
  );

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(decks));
    } catch {
      // Ignore quota errors
    }
  }, [decks]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
    }, 4500);
  }, []);

  useEffect(() => {
    if (!showExportMenu) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setShowExportMenu(false);
      }
    };
    window.addEventListener("mousedown", onOutsideClick);
    return () => window.removeEventListener("mousedown", onOutsideClick);
  }, [showExportMenu]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? decks[0],
    [decks, activeDeckId]
  );

  const safeSlideIdx = Math.max(
    0,
    Math.min(selectedSlideIdx, activeDeck.slides.length - 1)
  );
  const activeSlide = activeDeck.slides[safeSlideIdx] ?? activeDeck.slides[0];

  const persistDeckMetadata = useCallback(
    async (deck: SlideDeck) => {
      if (user) {
        syncDeckToFirestore(user, deck).catch((err) => {
          console.error("Deck Firestore sync skipped:", err);
        });
        const idToken = await getIdToken();
        if (idToken) {
          fetch("/api/db/decks", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              id: deck.id,
              title: deck.title,
              presentationId: deck.presentationId ?? null,
              slideCount: deck.slides.length,
              slidesJson: deck.slides,
            }),
          }).catch(() => {});
        }
      }
    },
    [user]
  );

  const updateActiveDeck = useCallback(
    (updater: (deck: SlideDeck) => SlideDeck) => {
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id
            ? { ...updater(d), updatedAt: Date.now(), isDirty: true }
            : d
        )
      );
    },
    [activeDeck.id]
  );

  const updateActiveSlide = useCallback(
    (patch: Partial<SlideItem>) => {
      updateActiveDeck((deck) => ({
        ...deck,
        slides: deck.slides.map((s, idx) =>
          idx === safeSlideIdx ? { ...s, ...patch } : s
        ),
      }));
    },
    [safeSlideIdx, updateActiveDeck]
  );

  // Presenter keyboard & timer
  useEffect(() => {
    if (!isPresenting) return;
    setPresenterElapsedSec(0);
    const interval = window.setInterval(() => {
      setPresenterElapsedSec((sec) => sec + 1);
    }, 1000);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsPresenting(false);
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        setSelectedSlideIdx((idx) =>
          Math.min(activeDeck.slides.length - 1, idx + 1)
        );
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setSelectedSlideIdx((idx) => Math.max(0, idx - 1));
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("keydown", onKey);
    };
  }, [activeDeck.slides.length, isPresenting]);

  // AI Generate Deck
  const handleGenerateDeck = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = topicPrompt.trim();
    if (!clean || isGenerating) return;

    soundEffects.playClick();
    setErrorMessage(null);
    setIsGenerating(true);
    onActivity?.("focused");

    try {
      const res = await fetch("/api/slides/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: clean,
          slideCount,
          tone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to generate presentation.");
      }

      const newDeck: SlideDeck = {
        id: createId("deck"),
        title: String(data.title || clean),
        themeColor: String(data.themeColor || "#0284C7"),
        slides: Array.isArray(data.slides)
          ? data.slides.map((s: SlideItem, idx: number) => ({
              ...s,
              id: s.id || createId(`slide_${idx}`),
            }))
          : DEFAULT_DECK.slides,
        updatedAt: Date.now(),
      };

      setDecks((prev) => [newDeck, ...prev]);
      setActiveDeckId(newDeck.id);
      setSelectedSlideIdx(0);
      setTopicPrompt("");
      soundEffects.playReply("proud");
      onActivity?.("proud");
      flashNotice(`Created "${newDeck.title}" (${newDeck.slides.length} slides).`);
      void persistDeckMetadata(newDeck);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Slide generation failed."
      );
      onActivity?.("empathetic");
    } finally {
      setIsGenerating(false);
    }
  };

  // AI Rewrite Active Slide
  const handleRewriteSlide = async () => {
    if (!activeSlide || isRewriting) return;
    soundEffects.playClick();
    setErrorMessage(null);
    setIsRewriting(true);
    onActivity?.("curious");

    try {
      const res = await fetch("/api/slides/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slide: activeSlide,
          instruction:
            rewritePrompt.trim() ||
            "Make the copy sharper, clearer, and presentation-ready",
          deckTitle: activeDeck.title,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not rewrite slide.");
      }
      updateActiveSlide({
        title: data.title || activeSlide.title,
        body: data.body ?? activeSlide.body,
        speakerNotes: data.speakerNotes ?? activeSlide.speakerNotes,
        layout: data.layout || activeSlide.layout,
      });
      setRewritePrompt("");
      soundEffects.playReply("excited");
      onActivity?.("excited");
      flashNotice("Slide refined with AI.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to rewrite slide."
      );
    } finally {
      setIsRewriting(false);
    }
  };

  // Fetch user's Google Drive Presentations
  const handleLoadDriveFiles = useCallback(async () => {
    if (!accessToken) {
      setErrorMessage("Sign in with Google first to browse your Google Drive.");
      return;
    }
    setIsLoadingDrive(true);
    setErrorMessage(null);
    try {
      const query = encodeURIComponent(
        "mimeType='application/vnd.google-apps.presentation' and trashed=false"
      );
      const fields = encodeURIComponent(
        "files(id,name,modifiedTime,webViewLink,thumbnailLink)"
      );
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=20&orderBy=modifiedTime%20desc`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error?.message || "Could not list presentations from Google Drive."
        );
      }
      setDriveFiles(Array.isArray(data.files) ? data.files : []);
      setShowDriveDrawer(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to fetch Google Drive files."
      );
    } finally {
      setIsLoadingDrive(false);
    }
  }, [accessToken]);

  // Open Google Slides Presentation by ID or URL
  const handleOpenGooglePresentation = async (idOrUrl: string) => {
    if (!accessToken) {
      setErrorMessage("Sign in with Google to open Google Slides decks.");
      return;
    }
    const presentationId = extractPresentationId(idOrUrl);
    if (!presentationId) {
      setErrorMessage("Enter a valid Google Slides link or presentation ID.");
      return;
    }

    soundEffects.playClick();
    setIsLoadingDrive(true);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      const pres = await res.json();
      if (!res.ok) {
        throw new Error(
          pres.error?.message || "Could not load presentation from Google Slides."
        );
      }

      const rawSlides = Array.isArray(pres.slides) ? pres.slides : [];
      const mappedSlides: SlideItem[] = rawSlides.map(
        (sl: Record<string, unknown>, idx: number) => {
          const pageElements = Array.isArray(sl.pageElements)
            ? (sl.pageElements as Array<Record<string, unknown>>)
            : [];
          let titleText = "";
          const bodyParts: string[] = [];

          for (const el of pageElements) {
            const shape = el.shape as Record<string, unknown> | undefined;
            if (!shape) continue;
            const text = extractTextFromShape(shape);
            if (!text) continue;
            const phType = (shape.placeholder as { type?: string } | undefined)
              ?.type;
            if (
              !titleText &&
              (phType === "TITLE" || phType === "CENTERED_TITLE")
            ) {
              titleText = text;
            } else {
              bodyParts.push(text);
            }
          }

          if (!titleText && bodyParts.length > 0) {
            titleText = bodyParts.shift() || `Slide ${idx + 1}`;
          }

          // Extract speaker notes
          let speakerNotes = "";
          const notesPage = (
            sl.slideProperties as
              | { notesPage?: { pageElements?: Array<Record<string, unknown>> } }
              | undefined
          )?.notesPage;
          if (notesPage && Array.isArray(notesPage.pageElements)) {
            for (const nel of notesPage.pageElements) {
              const shape = nel.shape as Record<string, unknown> | undefined;
              const phType = (
                shape?.placeholder as { type?: string } | undefined
              )?.type;
              if (phType === "BODY") {
                speakerNotes = extractTextFromShape(shape);
                break;
              }
            }
          }

          return {
            id: createId(`gslide_${idx}`),
            objectId: typeof sl.objectId === "string" ? sl.objectId : undefined,
            title: titleText || `Slide ${idx + 1}`,
            body: bodyParts.join("\n"),
            speakerNotes,
            layout: idx === 0 ? "title" : "title_and_body",
          };
        }
      );

      const importedDeck: SlideDeck = {
        id: `deck_gs_${presentationId}`,
        presentationId,
        webViewLink: `https://docs.google.com/presentation/d/${presentationId}/edit`,
        title: String(pres.title || "Imported Google Presentation"),
        themeColor: "#0284C7",
        slides:
          mappedSlides.length > 0
            ? mappedSlides
            : [
                {
                  id: createId("slide"),
                  title: String(pres.title || "Slide 1"),
                  body: "",
                  speakerNotes: "",
                  layout: "title",
                },
              ],
        updatedAt: Date.now(),
        isDirty: false,
      };

      setDecks((prev) => {
        const filtered = prev.filter((d) => d.id !== importedDeck.id);
        return [importedDeck, ...filtered];
      });
      setActiveDeckId(importedDeck.id);
      setSelectedSlideIdx(0);
      setExternalIdInput("");
      setShowDriveDrawer(false);
      soundEffects.playReply("proud");
      onActivity?.("proud");
      flashNotice(`Loaded "${importedDeck.title}" from Google Slides.`);
      void persistDeckMetadata(importedDeck);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to open Google Slides deck."
      );
    } finally {
      setIsLoadingDrive(false);
    }
  };

  // Helper to build slides & populate text + speaker notes on Google Slides
  const writeDeckToPresentation = async (
    presentationId: string,
    deck: SlideDeck,
    existingSlideObjectIds: string[],
    token: string
  ) => {
    const createRequests: Array<Record<string, unknown>> = [];
    const textRequests: Array<Record<string, unknown>> = [];
    const suffix = Date.now().toString(36);

    deck.slides.forEach((slide, idx) => {
      const slideObjId = `angels_slide_${suffix}_${idx}`;
      const titleObjId = `angels_title_${suffix}_${idx}`;
      const bodyObjId = `angels_body_${suffix}_${idx}`;
      const predefined = mapLayoutToGooglePredefined(slide.layout);

      const mappings: Array<Record<string, unknown>> = [
        {
          layoutPlaceholder: {
            type: slide.layout === "title" ? "CENTERED_TITLE" : "TITLE",
            index: 0,
          },
          objectId: titleObjId,
        },
      ];

      if (slide.layout !== "section") {
        mappings.push({
          layoutPlaceholder: {
            type: slide.layout === "title" ? "SUBTITLE" : "BODY",
            index: 0,
          },
          objectId: bodyObjId,
        });
      }

      createRequests.push({
        createSlide: {
          objectId: slideObjId,
          insertionIndex: existingSlideObjectIds.length + idx,
          slideLayoutReference: { predefinedLayout: predefined },
          placeholderIdMappings: mappings,
        },
      });

      if (slide.title.trim()) {
        textRequests.push({
          insertText: {
            objectId: titleObjId,
            text: slide.title.trim(),
            insertionIndex: 0,
          },
        });
      }
      if (slide.layout !== "section" && slide.body.trim()) {
        textRequests.push({
          insertText: {
            objectId: bodyObjId,
            text: slide.body.trim(),
            insertionIndex: 0,
          },
        });
      }
    });

    const deleteOldRequests = existingSlideObjectIds.map((oldId) => ({
      deleteObject: { objectId: oldId },
    }));

    const batchRes = await fetch(
      `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: [...createRequests, ...textRequests, ...deleteOldRequests],
        }),
      }
    );

    if (!batchRes.ok) {
      const errBody = await batchRes.json().catch(() => ({}));
      throw new Error(
        errBody?.error?.message || "Failed to update slides in Google Slides."
      );
    }

    // Populate speaker notes if any slide has notes
    if (deck.slides.some((s) => s.speakerNotes.trim().length > 0)) {
      const presRes = await fetch(
        `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (presRes.ok) {
        const presData = await presRes.json();
        const remoteSlides = Array.isArray(presData.slides)
          ? presData.slides
          : [];
        const notesRequests: Array<Record<string, unknown>> = [];
        deck.slides.forEach((slide, idx) => {
          const noteText = slide.speakerNotes.trim();
          if (!noteText) return;
          const notesObjId =
            remoteSlides[idx]?.slideProperties?.notesPage?.notesProperties
              ?.speakerNotesObjectId;
          if (notesObjId) {
            notesRequests.push({
              insertText: {
                objectId: notesObjId,
                text: noteText,
                insertionIndex: 0,
              },
            });
          }
        });

        if (notesRequests.length > 0) {
          await fetch(
            `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ requests: notesRequests }),
            }
          ).catch(() => {});
        }
      }
    }
  };

  // Push / Create or Sync to Google Slides
  const handlePushToGoogleSlides = () => {
    if (!accessToken) {
      setErrorMessage("Sign in with Google first to save to Google Slides.");
      return;
    }

    if (activeDeck.presentationId) {
      // Explicit Confirmation Modal BEFORE overwriting existing Google Slides presentation
      const targetId = activeDeck.presentationId;
      setConfirmModal({
        title: `Overwrite "${activeDeck.title}" in Google Slides?`,
        description: `This will replace the ${activeDeck.slides.length} slide(s) and speaker notes inside your existing Google Slides presentation (${targetId}). Existing remote slide formatting will be replaced with your current editor draft.`,
        confirmLabel: "Sync & Overwrite Slides",
        onConfirm: async () => {
          setIsSyncingGoogle(true);
          setErrorMessage(null);
          try {
            const getRes = await fetch(
              `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(targetId)}`,
              {
                headers: { Authorization: `Bearer ${accessToken}` },
              }
            );
            const pres = await getRes.json();
            if (!getRes.ok) {
              throw new Error(
                pres.error?.message || "Could not access target Google Slides."
              );
            }
            const existingIds = Array.isArray(pres.slides)
              ? pres.slides
                  .map((s: { objectId?: string }) => s.objectId)
                  .filter(Boolean)
              : [];

            await writeDeckToPresentation(
              targetId,
              activeDeck,
              existingIds,
              accessToken
            );
            setDecks((prev) =>
              prev.map((d) =>
                d.id === activeDeck.id
                  ? { ...d, isDirty: false, updatedAt: Date.now() }
                  : d
              )
            );
            soundEffects.playReply("proud");
            onActivity?.("proud");
            flashNotice("Synced all slides to Google Slides.");
            void persistDeckMetadata(activeDeck);
          } finally {
            setIsSyncingGoogle(false);
          }
        },
      });
      return;
    }

    // Create brand-new Google Slides presentation
    void (async () => {
      setIsSyncingGoogle(true);
      setErrorMessage(null);
      soundEffects.playClick();
      try {
        const createRes = await fetch(
          "https://slides.googleapis.com/v1/presentations",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ title: activeDeck.title }),
          }
        );
        const created = await createRes.json();
        if (!createRes.ok || !created.presentationId) {
          throw new Error(
            created.error?.message || "Unable to create Google Slides file."
          );
        }

        const existingIds = Array.isArray(created.slides)
          ? created.slides
              .map((s: { objectId?: string }) => s.objectId)
              .filter(Boolean)
          : [];

        await writeDeckToPresentation(
          created.presentationId,
          activeDeck,
          existingIds,
          accessToken
        );

        const webViewLink = `https://docs.google.com/presentation/d/${created.presentationId}/edit`;
        const updatedDeck: SlideDeck = {
          ...activeDeck,
          presentationId: created.presentationId,
          webViewLink,
          isDirty: false,
          updatedAt: Date.now(),
        };
        setDecks((prev) =>
          prev.map((d) => (d.id === activeDeck.id ? updatedDeck : d))
        );
        soundEffects.playReply("proud");
        onActivity?.("proud");
        flashNotice(`Created "${activeDeck.title}" in Google Slides!`);
        void persistDeckMetadata(updatedDeck);
        void handleLoadDriveFiles();
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not push presentation to Google Slides."
        );
      } finally {
        setIsSyncingGoogle(false);
      }
    })();
  };

  // Delete Google Drive presentation (explicit Confirmation Modal required)
  const requestDeleteDriveFile = (file: DriveSlideSummary) => {
    if (!accessToken) return;
    setConfirmModal({
      title: `Move "${file.name}" to Google Drive Trash?`,
      description:
        "This will move the Google Slides file to your Google Drive trash. You can restore it from Drive trash later if needed.",
      confirmLabel: "Move to Trash",
      danger: true,
      onConfirm: async () => {
        const res = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ trashed: true }),
          }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error?.message || "Could not trash Drive file.");
        }
        setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        flashNotice(`Moved "${file.name}" to Google Drive Trash.`);
      },
    });
  };

  const handleAddSlide = () => {
    soundEffects.playClick();
    const newSlide: SlideItem = {
      id: createId("slide"),
      title: `Slide ${activeDeck.slides.length + 1}`,
      body: "• Add key point one\n• Add key point two",
      speakerNotes: "",
      layout: "title_and_body",
    };
    const nextIdx = safeSlideIdx + 1;
    updateActiveDeck((deck) => {
      const nextSlides = [...deck.slides];
      nextSlides.splice(nextIdx, 0, newSlide);
      return { ...deck, slides: nextSlides };
    });
    setSelectedSlideIdx(nextIdx);
  };

  const handleMoveSlide = (direction: -1 | 1) => {
    const targetIdx = safeSlideIdx + direction;
    if (targetIdx < 0 || targetIdx >= activeDeck.slides.length) return;
    soundEffects.playClick();
    updateActiveDeck((deck) => {
      const next = [...deck.slides];
      const [moved] = next.splice(safeSlideIdx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...deck, slides: next };
    });
    setSelectedSlideIdx(targetIdx);
  };

  const handleDeleteCurrentSlide = () => {
    if (activeDeck.slides.length <= 1) return;
    const targetSlide = activeSlide;
    const performDelete = () => {
      soundEffects.playClick();
      updateActiveDeck((deck) => ({
        ...deck,
        slides: deck.slides.filter((_, idx) => idx !== safeSlideIdx),
      }));
      setSelectedSlideIdx((idx) => Math.max(0, idx - 1));
    };

    if (activeDeck.presentationId) {
      setConfirmModal({
        title: `Delete "${targetSlide.title}" from local draft?`,
        description:
          "This removes the slide from your local deck editor. Click Sync Changes afterwards when you are ready to update Google Slides.",
        confirmLabel: "Remove Slide",
        danger: true,
        onConfirm: async () => {
          performDelete();
        },
      });
    } else {
      performDelete();
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const getDeckSlug = () =>
    (activeDeck.title || "angels-tec-slides")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "angels-tec-slides";

  const handleExportPptx = async () => {
    if (isExportingFile) return;
    soundEffects.playClick();
    setShowExportMenu(false);
    setErrorMessage(null);
    setIsExportingFile("pptx");
    try {
      const pres = new PptxGenJS();
      pres.layout = "LAYOUT_WIDE";
      pres.title = activeDeck.title;
      pres.author = "The Angels Tec";

      const themeHex = (activeDeck.themeColor || "#0284C7")
        .replace("#", "")
        .toUpperCase();

      activeDeck.slides.forEach((sl, idx) => {
        const slide = pres.addSlide();
        const isHero = sl.layout === "title" || sl.layout === "section";
        slide.background = { color: isHero ? themeHex : "FFFFFF" };

        if (isHero) {
          slide.addText(activeDeck.title, {
            x: 0.7,
            y: 0.4,
            w: 11.9,
            h: 0.4,
            fontSize: 12,
            color: "E0F2FE",
          });
          slide.addText(sl.title || `Slide ${idx + 1}`, {
            x: 0.9,
            y: 2.1,
            w: 11.5,
            h: 1.4,
            align: "center",
            fontSize: 36,
            bold: true,
            color: "FFFFFF",
          });
          if (sl.body.trim()) {
            slide.addText(sl.body.trim(), {
              x: 1.4,
              y: 3.7,
              w: 10.5,
              h: 2.2,
              align: "center",
              fontSize: 18,
              color: "E2E8F0",
            });
          }
        } else {
          slide.addShape(pres.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 13.33,
            h: 0.14,
            fill: { color: themeHex },
          });
          slide.addText(sl.title || `Slide ${idx + 1}`, {
            x: 0.7,
            y: 0.45,
            w: 11.9,
            h: 0.9,
            fontSize: 28,
            bold: true,
            color: themeHex,
          });

          const rawLines = sl.body
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

          if (sl.layout === "two_column" && rawLines.length > 1) {
            const mid = Math.ceil(rawLines.length / 2);
            const leftLines = rawLines.slice(0, mid).join("\n");
            const rightLines = rawLines.slice(mid).join("\n");
            slide.addText(leftLines, {
              x: 0.7,
              y: 1.55,
              w: 5.75,
              h: 5.1,
              fontSize: 16,
              color: "0F1D2E",
              valign: "top",
            });
            slide.addText(rightLines, {
              x: 6.85,
              y: 1.55,
              w: 5.75,
              h: 5.1,
              fontSize: 16,
              color: "0F1D2E",
              valign: "top",
            });
          } else {
            slide.addText(sl.body || "", {
              x: 0.7,
              y: 1.55,
              w: 11.9,
              h: 5.1,
              fontSize: 17,
              color: "0F1D2E",
              valign: "top",
            });
          }

          slide.addText(
            `The Angels Tec  ·  ${idx + 1} / ${activeDeck.slides.length}`,
            {
              x: 0.7,
              y: 6.9,
              w: 11.9,
              h: 0.35,
              fontSize: 10,
              color: "64748B",
            }
          );
        }

        if (sl.speakerNotes?.trim()) {
          slide.addNotes(sl.speakerNotes.trim());
        }
      });

      await pres.writeFile({ fileName: `${getDeckSlug()}.pptx` });
      flashNotice(`Exported "${activeDeck.title}" as PPTX.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to export PPTX file."
      );
    } finally {
      setIsExportingFile(null);
    }
  };

  const handleExportPdf = async () => {
    if (isExportingFile) return;
    soundEffects.playClick();
    setShowExportMenu(false);
    setErrorMessage(null);
    setIsExportingFile("pdf");
    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "pt",
        format: [960, 540],
      });

      const rawHex = (activeDeck.themeColor || "#0284C7").replace("#", "");
      const r = parseInt(rawHex.slice(0, 2) || "02", 16) || 2;
      const g = parseInt(rawHex.slice(2, 4) || "84", 16) || 132;
      const b = parseInt(rawHex.slice(4, 6) || "C7", 16) || 199;

      activeDeck.slides.forEach((sl, idx) => {
        if (idx > 0) doc.addPage([960, 540], "landscape");
        const isHero = sl.layout === "title" || sl.layout === "section";

        if (isHero) {
          doc.setFillColor(r, g, b);
          doc.rect(0, 0, 960, 540, "F");
          doc.setTextColor(224, 242, 254);
          doc.setFontSize(12);
          doc.text(activeDeck.title || "Presentation", 52, 46);

          doc.setTextColor(255, 255, 255);
          doc.setFontSize(34);
          const titleLines = doc.splitTextToSize(
            sl.title || `Slide ${idx + 1}`,
            820
          );
          doc.text(titleLines, 480, 210, { align: "center" });

          if (sl.body.trim()) {
            doc.setTextColor(226, 232, 240);
            doc.setFontSize(17);
            const bodyLines = doc.splitTextToSize(sl.body.trim(), 760);
            doc.text(bodyLines, 480, 295, { align: "center" });
          }
        } else {
          doc.setFillColor(255, 255, 255);
          doc.rect(0, 0, 960, 540, "F");
          doc.setFillColor(r, g, b);
          doc.rect(0, 0, 960, 12, "F");

          doc.setTextColor(r, g, b);
          doc.setFontSize(26);
          const titleLines = doc.splitTextToSize(
            sl.title || `Slide ${idx + 1}`,
            856
          );
          doc.text(titleLines, 52, 66);

          const rawLines = sl.body
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

          doc.setTextColor(15, 29, 46);
          doc.setFontSize(15);

          if (sl.layout === "two_column" && rawLines.length > 1) {
            const mid = Math.ceil(rawLines.length / 2);
            const leftWrapped = doc.splitTextToSize(
              rawLines.slice(0, mid).join("\n"),
              405
            );
            const rightWrapped = doc.splitTextToSize(
              rawLines.slice(mid).join("\n"),
              405
            );
            doc.text(leftWrapped, 52, 132);
            doc.text(rightWrapped, 496, 132);
          } else {
            const wrapped = doc.splitTextToSize(sl.body || "", 856);
            doc.text(wrapped, 52, 132);
          }

          doc.setTextColor(100, 116, 139);
          doc.setFontSize(11);
          doc.text("The Angels Tec", 52, 510);
          doc.text(
            `${idx + 1} / ${activeDeck.slides.length}`,
            908,
            510,
            { align: "right" }
          );
        }
      });

      doc.save(`${getDeckSlug()}.pdf`);
      flashNotice(`Exported "${activeDeck.title}" as PDF.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to export PDF file."
      );
    } finally {
      setIsExportingFile(null);
    }
  };

  const isDriveConnected = Boolean(user && accessToken);

  return (
    <div className="flex-1 h-full overflow-y-auto thin-scrollbar px-4 sm:px-6 py-5">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Top Bar: Title, Google Slides Connection, Drive & Present */}
        <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F1D2E] tracking-tight">
                Dynamic Google Slides Studio
              </h1>
              <p className="text-sm text-[#4D627A] mt-0.5">
                Generate presentations with AI, open &amp; edit Google Slides
                from Drive, and present full-screen.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isDriveConnected ? (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => {
                    soundEffects.playClick();
                    void onSignIn();
                  }}
                  className="gsi-material-button"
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
                      {isSigningIn
                        ? "Connecting..."
                        : "Connect Google Slides"}
                    </span>
                  </div>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isLoadingDrive}
                    onClick={handleLoadDriveFiles}
                    className="h-10 px-3.5 rounded-xl bg-[#F0F7FD] hover:bg-[#E0F2FE] border border-[#BAE6FD] text-xs font-semibold text-[#0369A1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {isLoadingDrive ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5" />
                    )}
                    <span>Google Drive Decks</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncingGoogle}
                    onClick={handlePushToGoogleSlides}
                    className="h-10 px-3.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD8E6] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {isSyncingGoogle ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {activeDeck.presentationId
                        ? "Sync to Google Slides"
                        : "Create in Google Slides"}
                    </span>
                  </button>
                </>
              )}

              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  disabled={Boolean(isExportingFile)}
                  onClick={() => {
                    soundEffects.playClick();
                    setShowExportMenu((v) => !v);
                  }}
                  aria-expanded={showExportMenu}
                  className="h-10 px-3.5 rounded-xl bg-[#F0F7FD] hover:bg-[#E0F2FE] border border-[#BAE6FD] text-xs font-semibold text-[#0369A1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {isExportingFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isExportingFile === "pptx"
                      ? "Exporting PPTX..."
                      : isExportingFile === "pdf"
                        ? "Exporting PDF..."
                        : "Export"}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {showExportMenu && (
                  <div className="absolute right-0 top-12 z-30 w-48 rounded-xl bg-white border border-[#DCE6F2] shadow-xl p-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => void handleExportPptx()}
                      className="w-full px-3 py-2 rounded-lg hover:bg-[#F0F7FD] text-left text-xs font-semibold text-[#0F1D2E] flex items-center justify-between cursor-pointer"
                    >
                      <span>PowerPoint (.pptx)</span>
                      <span className="text-[10px] font-mono text-[#0284C7]">
                        PPTX
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportPdf()}
                      className="w-full px-3 py-2 rounded-lg hover:bg-[#F0F7FD] text-left text-xs font-semibold text-[#0F1D2E] flex items-center justify-between cursor-pointer"
                    >
                      <span>Document (.pdf)</span>
                      <span className="text-[10px] font-mono text-[#0284C7]">
                        PDF
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playClick();
                  setIsPresenting(true);
                }}
                className="h-10 px-4 rounded-xl bg-[#0F1D2E] hover:bg-[#1E354D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>Present</span>
              </button>
            </div>
          </div>

          {/* AI Generator Form */}
          <form
            onSubmit={handleGenerateDeck}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-[#EDF3F9]"
          >
            <input
              type="text"
              value={topicPrompt}
              onChange={(e) => setTopicPrompt(e.target.value)}
              placeholder="Generate a new deck: e.g., Solar Ocean Sustainability Roadmap, Q3 Product Launch..."
              className="md:col-span-6 h-10 px-3.5 rounded-xl bg-[#F5F9FD] border border-[#DCE6F2] text-sm text-[#0F1D2E] placeholder:text-[#7A90A8] focus:outline-none focus:border-[#38BDF8] focus:bg-white"
            />
            <select
              aria-label="Slide count"
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
              className="md:col-span-2 h-10 px-3 rounded-xl bg-[#F5F9FD] border border-[#DCE6F2] text-xs font-semibold text-[#0F1D2E] cursor-pointer"
            >
              {[3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} Slides
                </option>
              ))}
            </select>
            <select
              aria-label="Presentation tone"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="md:col-span-2 h-10 px-3 rounded-xl bg-[#F5F9FD] border border-[#DCE6F2] text-xs font-semibold text-[#0F1D2E] cursor-pointer"
            >
              <option value="Clean & Executive">Executive</option>
              <option value="Creative Story">Creative Story</option>
              <option value="Educational">Educational</option>
              <option value="Product Launch">Product Launch</option>
            </select>
            <button
              type="submit"
              disabled={isGenerating || !topicPrompt.trim()}
              className="md:col-span-2 h-10 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#CBD8E6] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Deck</span>
                </>
              )}
            </button>
          </form>

          {/* Deck Selector + Open by Google Slides URL/ID */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[#556B82]">Deck:</span>
              <select
                aria-label="Select presentation deck"
                value={activeDeck.id}
                onChange={(e) => {
                  soundEffects.playClick();
                  setActiveDeckId(e.target.value);
                  setSelectedSlideIdx(0);
                }}
                className="h-9 px-3 rounded-lg border border-[#DCE6F2] bg-[#F8FBFE] font-semibold text-[#0F1D2E] max-w-[260px] cursor-pointer"
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.slides.length})
                  </option>
                ))}
              </select>

              {activeDeck.webViewLink && (
                <a
                  href={activeDeck.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-lg bg-[#E8F4FD] border border-[#BAE6FD] text-[#0369A1] font-semibold inline-flex items-center gap-1.5 hover:bg-[#D7ECFC]"
                >
                  <span>Open in Google Slides</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {isDriveConnected && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={externalIdInput}
                  onChange={(e) => setExternalIdInput(e.target.value)}
                  placeholder="Paste Google Slides URL or ID..."
                  className="h-9 w-56 px-3 rounded-lg bg-[#F5F9FD] border border-[#DCE6F2] text-xs text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8]"
                />
                <button
                  type="button"
                  disabled={!externalIdInput.trim() || isLoadingDrive}
                  onClick={() => handleOpenGooglePresentation(externalIdInput)}
                  className="h-9 px-3 rounded-lg bg-white hover:bg-[#EDF6FD] border border-[#DCE6F2] font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Open</span>
                </button>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-red-800">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {statusNotice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-800 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusNotice}</span>
            </div>
          )}
        </div>

        {/* Google Drive Browser Panel (collapsible) */}
        {showDriveDrawer && (
          <div className="rounded-2xl bg-white border border-[#DCE6F2] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#0F1D2E]">
                Your Google Drive Presentations
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadDriveFiles}
                  className="h-8 px-2.5 rounded-lg bg-[#F5F9FD] border border-[#DCE6F2] text-xs font-semibold text-[#334E68] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDriveDrawer(false)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#556B82] hover:bg-[#EDF4FA] cursor-pointer"
                  aria-label="Close Drive list"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {driveFiles.length === 0 ? (
              <p className="text-xs text-[#6B8199] py-3">
                No Google Slides presentations found in your Drive yet. Generate a
                deck above and click “Create in Google Slides”.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto thin-scrollbar">
                {driveFiles.map((file) => (
                  <div
                    key={file.id}
                    className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFE] p-3 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenGooglePresentation(file.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0F1D2E] truncate">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-[#6B8199] mt-0.5">
                        {file.modifiedTime
                          ? new Date(file.modifiedTime).toLocaleDateString()
                          : "Google Slides"}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDeleteDriveFile(file)}
                      aria-label={`Trash ${file.name}`}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#7A90A8] hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Studio Split: Slide Rail + Live 16:9 Stage + Slide Editor */}
        <div className="grid gap-5 items-start grid-cols-1 lg:grid-cols-12">
          {/* Slide Rail */}
          <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-3.5 space-y-3 lg:col-span-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F1D2E]">
                Slides ({activeDeck.slides.length})
              </span>
              <button
                type="button"
                onClick={handleAddSlide}
                className="h-8 px-2.5 rounded-lg bg-[#E8F4FD] hover:bg-[#D6ECFC] text-xs font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Slide</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-[430px] overflow-y-auto thin-scrollbar">
              {activeDeck.slides.map((sl, idx) => {
                const selected = idx === safeSlideIdx;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => {
                      soundEffects.playClick();
                      setSelectedSlideIdx(idx);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? "bg-[#E8F4FD] border-[#38BDF8]"
                        : "bg-[#F8FBFE] border-transparent hover:border-[#DCE6F2]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono-nums font-semibold text-[#0284C7]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-[#6B8199]">
                        {sl.layout.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F1D2E] truncate mt-0.5">
                      {sl.title || "Untitled Slide"}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live 16:9 Stage + Editor Controls */}
          <div className="space-y-4 lg:col-span-9">
            {/* Interactive Slide Preview Canvas */}
            <div className="rounded-2xl bg-white border border-[#DCE6F2] p-4 sm:p-5">
              <div
                className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#DCE6F2] shadow-sm flex flex-col justify-between p-6 sm:p-10"
                style={{
                  background:
                    activeSlide.layout === "title" ||
                    activeSlide.layout === "section"
                      ? `linear-gradient(135deg, ${activeDeck.themeColor} 0%, #0F1D2E 100%)`
                      : "linear-gradient(180deg, #FFFFFF 0%, #F2F8FD 100%)",
                  color:
                    activeSlide.layout === "title" ||
                    activeSlide.layout === "section"
                      ? "#FFFFFF"
                      : "#0F1D2E",
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-mono-nums opacity-70">
                  <span>{activeDeck.title}</span>
                  <span>
                    {safeSlideIdx + 1} / {activeDeck.slides.length}
                  </span>
                </div>

                {activeSlide.layout === "title" ||
                activeSlide.layout === "section" ? (
                  <div className="my-auto text-center max-w-2xl mx-auto space-y-3">
                    <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-balance">
                      {activeSlide.title}
                    </h2>
                    {activeSlide.body && (
                      <p className="text-sm sm:text-base opacity-90 whitespace-pre-line">
                        {activeSlide.body}
                      </p>
                    )}
                  </div>
                ) : activeSlide.layout === "two_column" ? (
                  <div className="my-auto space-y-4">
                    <h2
                      className="font-display text-xl sm:text-3xl font-bold tracking-tight"
                      style={{ color: activeDeck.themeColor }}
                    >
                      {activeSlide.title}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm leading-relaxed">
                      {(() => {
                        const lines = activeSlide.body
                          .split("\n")
                          .filter(Boolean);
                        const mid = Math.ceil(lines.length / 2);
                        return (
                          <>
                            <div className="rounded-xl bg-white/80 border border-[#DCE6F2] p-3.5 whitespace-pre-line">
                              {lines.slice(0, mid).join("\n")}
                            </div>
                            <div className="rounded-xl bg-white/80 border border-[#DCE6F2] p-3.5 whitespace-pre-line">
                              {lines.slice(mid).join("\n") || " "}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                ) : (
                  <div className="my-auto space-y-4">
                    <h2
                      className="font-display text-xl sm:text-3xl font-bold tracking-tight"
                      style={{ color: activeDeck.themeColor }}
                    >
                      {activeSlide.title}
                    </h2>
                    <div className="text-xs sm:text-base leading-relaxed whitespace-pre-line text-[#1E354D]">
                      {activeSlide.body}
                    </div>
                  </div>
                )}

                <div
                  className="h-1 w-20 rounded-full opacity-80"
                  style={{
                    backgroundColor:
                      activeSlide.layout === "title" ||
                      activeSlide.layout === "section"
                        ? "#7DD3FC"
                        : activeDeck.themeColor,
                  }}
                />
              </div>
            </div>

            {/* Editor Fields & AI Slide Rewrite */}
            <div className="rounded-2xl bg-white/95 border border-[#DCE6F2] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDF3F9]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#0F1D2E]">
                    Edit Slide {safeSlideIdx + 1}
                  </span>
                  <select
                    aria-label="Slide layout"
                    value={activeSlide.layout}
                    onChange={(e) =>
                      updateActiveSlide({
                        layout: e.target.value as SlideLayoutType,
                      })
                    }
                    className="h-8 px-2.5 rounded-lg border border-[#DCE6F2] bg-[#F8FBFE] text-xs font-medium text-[#0F1D2E] cursor-pointer"
                  >
                    <option value="title">Title Hero</option>
                    <option value="title_and_body">Title &amp; Body</option>
                    <option value="two_column">Two Columns</option>
                    <option value="section">Section Divider</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeSlideIdx === 0}
                    onClick={() => handleMoveSlide(-1)}
                    aria-label="Move slide up"
                    className="w-8 h-8 rounded-lg border border-[#DCE6F2] inline-flex items-center justify-center text-[#4D627A] hover:bg-[#EDF4FA] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeSlideIdx === activeDeck.slides.length - 1}
                    onClick={() => handleMoveSlide(1)}
                    aria-label="Move slide down"
                    className="w-8 h-8 rounded-lg border border-[#DCE6F2] inline-flex items-center justify-center text-[#4D627A] hover:bg-[#EDF4FA] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  {activeDeck.slides.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDeleteCurrentSlide}
                      aria-label="Delete current slide"
                      className="h-8 px-2.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334E68] mb-1">
                      Deck Title
                    </label>
                    <input
                      type="text"
                      value={activeDeck.title}
                      onChange={(e) =>
                        updateActiveDeck((d) => ({
                          ...d,
                          title: e.target.value,
                        }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#DCE6F2] bg-[#F9FCFF] text-sm text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334E68] mb-1">
                      Slide Headline
                    </label>
                    <input
                      type="text"
                      value={activeSlide.title}
                      onChange={(e) =>
                        updateActiveSlide({ title: e.target.value })
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#DCE6F2] bg-[#F9FCFF] text-sm text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334E68] mb-1">
                      Speaker Notes
                    </label>
                    <textarea
                      rows={3}
                      value={activeSlide.speakerNotes}
                      onChange={(e) =>
                        updateActiveSlide({ speakerNotes: e.target.value })
                      }
                      placeholder="Speaking cues for Presenter Mode..."
                      className="w-full px-3 py-2 rounded-xl border border-[#DCE6F2] bg-[#F9FCFF] text-xs text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8] resize-none"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334E68] mb-1">
                      Slide Body / Bullet Points
                    </label>
                    <textarea
                      rows={6}
                      value={activeSlide.body}
                      onChange={(e) =>
                        updateActiveSlide({ body: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#DCE6F2] bg-[#F9FCFF] text-sm text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8] resize-none leading-relaxed"
                    />
                  </div>

                  {/* AI Rewrite Bar */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={rewritePrompt}
                      onChange={(e) => setRewritePrompt(e.target.value)}
                      placeholder="AI instruction (e.g., Make more concise)..."
                      className="flex-1 h-9 px-3 rounded-xl border border-[#DCE6F2] bg-[#F5F9FD] text-xs text-[#0F1D2E] focus:outline-none focus:border-[#38BDF8]"
                    />
                    <button
                      type="button"
                      disabled={isRewriting}
                      onClick={handleRewriteSlide}
                      className="h-9 px-3.5 rounded-xl bg-[#E8F4FD] hover:bg-[#D6ECFC] border border-[#BAE6FD] text-xs font-semibold text-[#0369A1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {isRewriting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>AI Rewrite</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal (Mandatory before destructive/overwrite Workspace API ops) */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060E1B]/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#DCE6F2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${
                  confirmModal.danger
                    ? "bg-red-50 text-red-600"
                    : "bg-sky-50 text-[#0284C7]"
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0F1D2E]">
                  {confirmModal.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4D627A]">
                  {confirmModal.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isConfirmExecuting}
                onClick={() => setConfirmModal(null)}
                className="h-10 px-4 rounded-xl border border-[#DCE6F2] text-xs font-semibold text-[#334E68] hover:bg-[#F5F9FD] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isConfirmExecuting}
                onClick={async () => {
                  setIsConfirmExecuting(true);
                  try {
                    await confirmModal.onConfirm();
                    setConfirmModal(null);
                  } catch (err) {
                    setErrorMessage(
                      err instanceof Error ? err.message : "Operation failed."
                    );
                    setConfirmModal(null);
                  } finally {
                    setIsConfirmExecuting(false);
                  }
                }}
                className={`h-10 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer ${
                  confirmModal.danger
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#0284C7] hover:bg-[#0369A1]"
                }`}
              >
                {isConfirmExecuting && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>{confirmModal.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Dynamic Presenter Mode */}
      {isPresenting && (
        <div className="fixed inset-0 z-50 bg-[#07111E] text-white flex flex-col">
          {/* Top Presenter HUD */}
          <div className="h-14 px-5 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-display text-sm font-semibold truncate">
                {activeDeck.title}
              </span>
              <span className="text-xs font-mono-nums text-sky-300 shrink-0">
                Slide {safeSlideIdx + 1} / {activeDeck.slides.length}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="px-2.5 py-1 rounded-lg bg-white/8 text-xs font-mono-nums text-slate-200 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-300" />
                <span>{formatTimer(presenterElapsedSec)}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowNotesInPresenter((v) => !v)}
                className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  showNotesInPresenter
                    ? "bg-sky-500/20 text-sky-200 border border-sky-400/40"
                    : "bg-white/8 text-slate-300"
                }`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>Notes</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPresenting(false)}
                className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit (Esc)</span>
              </button>
            </div>
          </div>

          {/* Center 16:9 Stage */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row items-center justify-center p-4 sm:p-8 gap-6">
            <div className="w-full max-w-5xl aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 flex flex-col justify-between p-8 sm:p-14"
              style={{
                background:
                  activeSlide.layout === "title" ||
                  activeSlide.layout === "section"
                    ? `linear-gradient(135deg, ${activeDeck.themeColor} 0%, #0B192C 100%)`
                    : "linear-gradient(180deg, #FFFFFF 0%, #EFF6FC 100%)",
                color:
                  activeSlide.layout === "title" ||
                  activeSlide.layout === "section"
                    ? "#FFFFFF"
                    : "#0F1D2E",
              }}
            >
              <div className="text-xs font-mono-nums opacity-65">
                {activeDeck.title}
              </div>

              {activeSlide.layout === "title" ||
              activeSlide.layout === "section" ? (
                <div className="my-auto text-center max-w-3xl mx-auto space-y-5">
                  <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight">
                    {activeSlide.title}
                  </h2>
                  {activeSlide.body && (
                    <p className="text-base sm:text-xl opacity-90 whitespace-pre-line leading-relaxed">
                      {activeSlide.body}
                    </p>
                  )}
                </div>
              ) : (
                <div className="my-auto space-y-6">
                  <h2
                    className="font-display text-2xl sm:text-4xl font-bold tracking-tight"
                    style={{ color: activeDeck.themeColor }}
                  >
                    {activeSlide.title}
                  </h2>
                  <div className="text-sm sm:text-xl leading-relaxed whitespace-pre-line">
                    {activeSlide.body}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-xs font-mono-nums opacity-65">
                <span>The Angels Tec</span>
                <span>
                  {safeSlideIdx + 1} / {activeDeck.slides.length}
                </span>
              </div>
            </div>

            {showNotesInPresenter && (
              <div className="w-full lg:w-80 rounded-2xl bg-white/8 border border-white/12 p-4 space-y-2 self-stretch max-h-64 lg:max-h-none overflow-y-auto">
                <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Speaker Notes
                </div>
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {activeSlide.speakerNotes ||
                    "No speaker notes for this slide."}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Controls */}
          <div className="h-16 px-6 border-t border-white/10 flex items-center justify-center gap-4 shrink-0">
            <button
              type="button"
              disabled={safeSlideIdx === 0}
              onClick={() => setSelectedSlideIdx((i) => Math.max(0, i - 1))}
              className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={safeSlideIdx === activeDeck.slides.length - 1}
              onClick={() =>
                setSelectedSlideIdx((i) =>
                  Math.min(activeDeck.slides.length - 1, i + 1)
                )
              }
              className="h-10 px-5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Next Slide</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (document.documentElement.requestFullscreen) {
                  document.documentElement.requestFullscreen().catch(() => {});
                }
              }}
              aria-label="Toggle browser fullscreen"
              className="h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
