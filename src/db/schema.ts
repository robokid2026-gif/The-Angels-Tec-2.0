import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chatThreads = pgTable('chat_threads', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  threadId: text('thread_id')
    .references(() => chatThreads.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  expression: text('expression'),
  source: text('source'),
  modelUsed: text('model_used'),
  groundingMode: text('grounding_mode'),
  metadataJson: text('metadata_json'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const savedDecks = pgTable('saved_decks', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  presentationId: text('presentation_id'),
  title: text('title').notNull(),
  slidesJson: text('slides_json').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  threads: many(chatThreads),
  messages: many(chatMessages),
  decks: many(savedDecks),
}));

export const chatThreadsRelations = relations(chatThreads, ({ one, many }) => ({
  owner: one(users, {
    fields: [chatThreads.userId],
    references: [users.id],
  }),
  messages: many(chatMessages),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  thread: one(chatThreads, {
    fields: [chatMessages.threadId],
    references: [chatThreads.id],
  }),
  owner: one(users, {
    fields: [chatMessages.userId],
    references: [users.id],
  }),
}));

export const savedDecksRelations = relations(savedDecks, ({ one }) => ({
  owner: one(users, {
    fields: [savedDecks.userId],
    references: [users.id],
  }),
}));
