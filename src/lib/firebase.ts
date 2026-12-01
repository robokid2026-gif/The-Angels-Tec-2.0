import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type { ChatMessage, ChatThread, SlideDeck } from "../types";

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.readonly",
] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(
  app,
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
    "(default)"
);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: "select_account" });

// In-memory cache ONLY for Google OAuth access token (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

export function sanitizeFirestoreId(raw: string, fallbackPrefix = "id"): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export function initAuth(
  onAuthChange?: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onAuthChange?.(null, null);
    } else if (!isSigningIn) {
      onAuthChange?.(user, cachedAccessToken);
    }
  });
}

export interface GoogleSignInResult {
  user: User | null;
  accessToken: string | null;
  cancelled: boolean;
}

export async function googleSignIn(): Promise<GoogleSignInResult> {
  if (isSigningIn) {
    return { user: null, accessToken: cachedAccessToken, cancelled: true };
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
    }
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      cancelled: false,
    };
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code || "")
        : "";
    const msg = error instanceof Error ? error.message : String(error ?? "");

    if (
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request" ||
      msg.includes("popup-closed-by-user") ||
      msg.includes("cancelled-popup-request")
    ) {
      return {
        user: auth.currentUser ?? null,
        accessToken: cachedAccessToken,
        cancelled: true,
      };
    }

    if (code === "auth/popup-blocked" || msg.includes("popup-blocked")) {
      throw new Error(
        "The sign-in popup was blocked by your browser. Please allow popups for this site and try again."
      );
    }

    if (code === "auth/network-request-failed") {
      throw new Error(
        "Network error during Google Sign-In. Please check your connection and try again."
      );
    }

    if (code === "auth/unauthorized-domain") {
      throw new Error(
        "Google Sign-In is not authorized for this domain yet."
      );
    }

    throw new Error("Could not complete Google Sign-In. Please try again.");
  } finally {
    isSigningIn = false;
  }
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export async function getIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export async function logout() {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function syncUserProfileToFirestore(
  user: User,
  prefs?: { preferredModel?: string; fastMode?: boolean }
) {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid, "user");
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    await setDoc(
      doc(db, "users", uid),
      {
        userId: uid,
        displayName: (user.displayName || "Explorer").slice(0, 120),
        ...(prefs?.preferredModel
          ? { preferredModel: prefs.preferredModel.slice(0, 64) }
          : {}),
        ...(typeof prefs?.fastMode === "boolean"
          ? { fastMode: prefs.fastMode }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    ).catch(async () => {
      // Update existing profile preserving createdAt
      await setDoc(
        doc(db, "users", uid),
        {
          displayName: (user.displayName || "Explorer").slice(0, 120),
          ...(prefs?.preferredModel
            ? { preferredModel: prefs.preferredModel.slice(0, 64) }
            : {}),
          ...(typeof prefs?.fastMode === "boolean"
            ? { fastMode: prefs.fastMode }
            : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  if (user.email) {
    try {
      await setDoc(
        doc(db, "users", uid, "private", "info"),
        {
          userId: uid,
          email: user.email.slice(0, 254),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function syncThreadToFirestore(
  user: User,
  thread: ChatThread,
  newMessages: ChatMessage[] = []
) {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid, "user");
  const tid = sanitizeFirestoreId(thread.id, "thread");
  const threadPath = `users/${uid}/threads/${tid}`;
  const lastMsg = thread.messages[thread.messages.length - 1];

  try {
    const threadRef = doc(db, "users", uid, "threads", tid);
    await setDoc(
      threadRef,
      {
        id: tid,
        userId: uid,
        title: (thread.title || "New Conversation").slice(0, 120),
        messageCount: Math.min(5000, Math.max(0, thread.messages.length)),
        lastPreview: (lastMsg?.content || "").slice(0, 240),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    ).catch(async () => {
      await setDoc(
        threadRef,
        {
          title: (thread.title || "New Conversation").slice(0, 120),
          messageCount: Math.min(5000, Math.max(0, thread.messages.length)),
          lastPreview: (lastMsg?.content || "").slice(0, 240),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, threadPath);
  }

  for (const msg of newMessages) {
    const mid = sanitizeFirestoreId(msg.id, "msg");
    const msgPath = `${threadPath}/messages/${mid}`;
    try {
      await setDoc(doc(db, "users", uid, "threads", tid, "messages", mid), {
        id: mid,
        threadId: tid,
        userId: uid,
        role: msg.role === "assistant" ? "assistant" : "user",
        content: String(msg.content || "").slice(0, 32000),
        ...(msg.expression
          ? { expression: String(msg.expression).slice(0, 32) }
          : {}),
        ...(msg.source ? { source: msg.source } : {}),
        ...(msg.modelUsed
          ? { modelUsed: String(msg.modelUsed).slice(0, 64) }
          : {}),
        ...(msg.groundingMode ? { groundingMode: msg.groundingMode } : {}),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }
  }
}

export async function deleteThreadFromFirestore(user: User, threadId: string) {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid, "user");
  const tid = sanitizeFirestoreId(threadId, "thread");
  const path = `users/${uid}/threads/${tid}`;
  try {
    await deleteDoc(doc(db, "users", uid, "threads", tid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserThreadsFromFirestore(
  user: User
): Promise<ChatThread[]> {
  const uid = sanitizeFirestoreId(user.uid, "user");
  const listPath = `users/${uid}/threads`;
  try {
    const q = query(
      collection(db, "users", uid, "threads"),
      where("userId", "==", uid),
      orderBy("updatedAt", "desc")
    );
    const snap = await getDocs(q);
    const results: ChatThread[] = [];
    for (const d of snap.docs) {
      const data = d.data() as {
        id: string;
        title: string;
        createdAt?: { toMillis?: () => number };
        updatedAt?: { toMillis?: () => number };
      };
      const msgsPath = `users/${uid}/threads/${d.id}/messages`;
      let messages: ChatMessage[] = [];
      try {
        const mq = query(
          collection(db, "users", uid, "threads", d.id, "messages"),
          where("userId", "==", uid),
          where("threadId", "==", d.id),
          orderBy("createdAt", "asc")
        );
        const mSnap = await getDocs(mq);
        messages = mSnap.docs.map((mDoc) => {
          const md = mDoc.data() as {
            id: string;
            role: "user" | "assistant";
            content: string;
            expression?: ChatMessage["expression"];
            source?: ChatMessage["source"];
            modelUsed?: ChatMessage["modelUsed"];
            groundingMode?: ChatMessage["groundingMode"];
            createdAt?: { toMillis?: () => number };
          };
          return {
            id: md.id,
            role: md.role,
            content: md.content,
            timestamp: md.createdAt?.toMillis?.() ?? Date.now(),
            ...(md.expression ? { expression: md.expression } : {}),
            ...(md.source ? { source: md.source } : {}),
            ...(md.modelUsed ? { modelUsed: md.modelUsed } : {}),
            ...(md.groundingMode ? { groundingMode: md.groundingMode } : {}),
          };
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, msgsPath);
      }

      results.push({
        id: data.id,
        title: data.title,
        createdAt: data.createdAt?.toMillis?.() ?? Date.now(),
        updatedAt: data.updatedAt?.toMillis?.() ?? Date.now(),
        messages,
      });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, listPath);
  }
}

export async function syncDeckToFirestore(user: User, deck: SlideDeck) {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid, "user");
  const did = sanitizeFirestoreId(deck.id, "deck");
  const path = `users/${uid}/decks/${did}`;
  try {
    const deckRef = doc(db, "users", uid, "decks", did);
    await setDoc(
      deckRef,
      {
        id: did,
        userId: uid,
        title: (deck.title || "Untitled Presentation").slice(0, 180),
        ...(deck.presentationId
          ? { presentationId: deck.presentationId.slice(0, 160) }
          : {}),
        slideCount: Math.max(1, Math.min(100, deck.slides.length)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    ).catch(async () => {
      await setDoc(
        deckRef,
        {
          title: (deck.title || "Untitled Presentation").slice(0, 180),
          ...(deck.presentationId
            ? { presentationId: deck.presentationId.slice(0, 160) }
            : {}),
          slideCount: Math.max(1, Math.min(100, deck.slides.length)),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
