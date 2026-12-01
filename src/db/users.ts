import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { chatMessages, chatThreads, savedDecks, users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function listUserThreadsWithMessages(userId: number) {
  try {
    const threadRows = await db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.userId, userId))
      .orderBy(desc(chatThreads.updatedAt));

    if (threadRows.length === 0) return [];

    const messageRows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.userId, userId))
      .orderBy(chatMessages.createdAt);

    const byThread = new Map<string, typeof messageRows>();
    for (const msg of messageRows) {
      const list = byThread.get(msg.threadId) ?? [];
      list.push(msg);
      byThread.set(msg.threadId, list);
    }

    return threadRows.map((t) => ({
      id: t.id,
      title: t.title,
      createdAt: t.createdAt ? t.createdAt.getTime() : Date.now(),
      updatedAt: t.updatedAt ? t.updatedAt.getTime() : Date.now(),
      messages: (byThread.get(t.id) ?? []).map((m) => {
        let extra: Record<string, unknown> = {};
        if (m.metadataJson) {
          try {
            extra = JSON.parse(m.metadataJson) as Record<string, unknown>;
          } catch {
            extra = {};
          }
        }
        return {
          id: m.id,
          role: (m.role === 'assistant' ? 'assistant' : 'user') as
            | 'user'
            | 'assistant',
          content: m.content,
          timestamp: m.createdAt ? m.createdAt.getTime() : Date.now(),
          ...(m.expression ? { expression: m.expression } : {}),
          ...(m.source ? { source: m.source } : {}),
          ...(m.modelUsed ? { modelUsed: m.modelUsed } : {}),
          ...(m.groundingMode ? { groundingMode: m.groundingMode } : {}),
          ...extra,
        };
      }),
    }));
  } catch (error) {
    console.error('Database thread query failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function upsertThreadAndMessages(
  userId: number,
  thread: {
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
  }
) {
  try {
    await db
      .insert(chatThreads)
      .values({
        id: thread.id,
        userId,
        title: thread.title.slice(0, 120) || 'New Conversation',
        createdAt: new Date(thread.createdAt || Date.now()),
        updatedAt: new Date(thread.updatedAt || Date.now()),
      })
      .onConflictDoUpdate({
        target: chatThreads.id,
        set: {
          title: thread.title.slice(0, 120) || 'New Conversation',
          updatedAt: new Date(thread.updatedAt || Date.now()),
        },
      });

    for (const msg of thread.messages.slice(-100)) {
      const metadataObj: Record<string, unknown> = {};
      if (msg.groundingSources) metadataObj.groundingSources = msg.groundingSources;
      if (msg.weather) metadataObj.weather = msg.weather;
      if (msg.attachments) metadataObj.attachments = msg.attachments;

      await db
        .insert(chatMessages)
        .values({
          id: msg.id,
          threadId: thread.id,
          userId,
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: String(msg.content || '').slice(0, 32000),
          expression: msg.expression || null,
          source: msg.source || 'text',
          modelUsed: msg.modelUsed || null,
          groundingMode: msg.groundingMode || 'none',
          metadataJson:
            Object.keys(metadataObj).length > 0
              ? JSON.stringify(metadataObj).slice(0, 32000)
              : null,
          createdAt: new Date(msg.timestamp || Date.now()),
        })
        .onConflictDoUpdate({
          target: chatMessages.id,
          set: {
            content: String(msg.content || '').slice(0, 32000),
            expression: msg.expression || null,
            metadataJson:
              Object.keys(metadataObj).length > 0
                ? JSON.stringify(metadataObj).slice(0, 32000)
                : null,
          },
        });
    }
  } catch (error) {
    console.error('Database thread upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function deleteUserThread(userId: number, threadId: string) {
  try {
    await db
      .delete(chatThreads)
      .where(and(eq(chatThreads.id, threadId), eq(chatThreads.userId, userId)));
  } catch (error) {
    console.error('Database thread delete failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function listUserDecks(userId: number) {
  try {
    return await db
      .select()
      .from(savedDecks)
      .where(eq(savedDecks.userId, userId))
      .orderBy(desc(savedDecks.updatedAt));
  } catch (error) {
    console.error('Database decks query failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function upsertUserDeck(
  userId: number,
  deck: {
    id: string;
    presentationId?: string | null;
    title: string;
    slidesJson: string;
  }
) {
  try {
    const result = await db
      .insert(savedDecks)
      .values({
        id: deck.id,
        userId,
        presentationId: deck.presentationId || null,
        title: deck.title.slice(0, 180) || 'Untitled Presentation',
        slidesJson: deck.slidesJson,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: savedDecks.id,
        set: {
          presentationId: deck.presentationId || null,
          title: deck.title.slice(0, 180) || 'Untitled Presentation',
          slidesJson: deck.slidesJson,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database deck upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}
