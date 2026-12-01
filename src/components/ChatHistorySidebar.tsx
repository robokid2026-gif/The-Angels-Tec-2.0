import React, { useMemo, useState } from "react";
import { MessageSquarePlus, Search, Trash2, X } from "lucide-react";
import type { ChatThread } from "../types";
import { soundEffects } from "../utils/soundEffects";

interface ChatHistorySidebarProps {
  threads: ChatThread[];
  activeThreadId: string;
  isOpen: boolean;
  onCloseDrawer: () => void;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onDeleteThread: (threadId: string) => void;
}

function formatThreadTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export const ChatHistorySidebar: React.FC<ChatHistorySidebarProps> = ({
  threads,
  activeThreadId,
  isOpen,
  onCloseDrawer,
  onSelectThread,
  onNewThread,
  onDeleteThread,
}) => {
  const [query, setQuery] = useState("");

  const filteredThreads = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [threads, query]);

  const content = (
    <div className="flex flex-col h-full bg-white/95 backdrop-blur-md border-r border-[#DCE6F2]">
      {/* Prominent New Chat CTA right on top of Chat History */}
      <div className="p-3.5 border-b border-[#E8EFF7] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[#0F1D2E] tracking-tight">
            Chat History
          </h2>
          <button
            type="button"
            onClick={() => {
              soundEffects.playClick();
              onCloseDrawer();
            }}
            aria-label="Close chat history"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl text-[#4D627A] hover:bg-[#EDF4FA] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEffects.playClick();
            onNewThread();
          }}
          className="w-full inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Search History */}
      <div className="px-3.5 py-2.5 border-b border-[#EEF3F9]">
        <label className="relative block">
          <Search className="w-4 h-4 text-[#6B8199] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search chat history"
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#F4F8FC] border border-[#E2EAF2] text-sm text-[#0F1D2E] placeholder:text-[#7A90A8] focus:outline-none focus:border-[#38BDF8] focus:bg-white transition-colors"
          />
        </label>
      </div>

      {/* Thread List */}
      <div className="flex-1 overflow-y-auto thin-scrollbar p-2.5 space-y-1">
        {filteredThreads.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-medium text-[#4D627A]">
              No matching conversations
            </p>
            <p className="text-xs text-[#7A90A8] mt-1">
              Start a new chat or clear your search filter.
            </p>
          </div>
        ) : (
          filteredThreads.map((thread) => {
            const isActive = thread.id === activeThreadId;
            const lastMsg = thread.messages[thread.messages.length - 1];
            const preview = lastMsg
              ? lastMsg.content
              : "Say hello to The Angels Tec";

            return (
              <div
                key={thread.id}
                className={`group relative flex items-start gap-2 rounded-xl transition-colors ${
                  isActive
                    ? "bg-[#E8F4FD] border border-[#BAE6FD]"
                    : "hover:bg-[#F3F8FC] border border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playClick();
                    onSelectThread(thread.id);
                    onCloseDrawer();
                  }}
                  className="flex-1 min-w-0 text-left px-3 py-2.5 min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-xl"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-sm font-semibold truncate ${
                        isActive ? "text-[#0C4A6E]" : "text-[#0F1D2E]"
                      }`}
                    >
                      {thread.title}
                    </span>
                    <span className="font-mono-nums text-[11px] text-[#6B8199] shrink-0">
                      {formatThreadTime(thread.updatedAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[#556B82] truncate mt-0.5">
                    {preview}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#7A90A8] font-mono-nums">
                    <span>{thread.messages.length} messages</span>
                  </div>
                </button>

                {threads.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      soundEffects.playClick();
                      onDeleteThread(thread.id);
                    }}
                    aria-label={`Delete conversation ${thread.title}`}
                    className="mt-2 mr-1.5 w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#7A90A8] hover:text-[#DC2626] hover:bg-red-50 opacity-70 group-hover:opacity-100 transition-colors shrink-0 cursor-pointer focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 overflow-hidden ${
          isOpen ? "w-[248px]" : "w-0"
        }`}
        aria-hidden={!isOpen}
      >
        <div className="w-[248px] h-full">{content}</div>
      </aside>

      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-[#0F1D2E]/30 backdrop-blur-xs"
            onClick={onCloseDrawer}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[85%] max-w-[310px] h-full shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
