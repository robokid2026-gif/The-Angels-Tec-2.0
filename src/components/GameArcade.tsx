import React, { useState } from "react";
import {
  Compass,
  ExternalLink,
  Gamepad2,
  Search,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { soundEffects } from "../utils/soundEffects";


const ROBLOX_DESTINATIONS = [
  {
    title: "Roblox Home",
    subtitle: "Jump right into your Roblox feed and friends",
    appHref: "roblox://",
    webHref: "https://www.roblox.com/home",
    icon: Gamepad2,
  },
  {
    title: "Discover Experiences",
    subtitle: "Browse trending Roblox worlds & experiences",
    appHref: "roblox://navigation/discover",
    webHref: "https://www.roblox.com/discover",
    icon: Compass,
  },
  {
    title: "Top Charts",
    subtitle: "Explore top rated and most popular games",
    appHref: "roblox://navigation/discover",
    webHref: "https://www.roblox.com/charts",
    icon: Trophy,
  },
  {
    title: "Avatar & Friends",
    subtitle: "Customize your avatar and connect with friends",
    appHref: "roblox://navigation/avatar",
    webHref: "https://www.roblox.com/my/avatar",
    icon: Users,
  },
];

const QUICK_SEARCH_GAMES = [
  "Brookhaven RP",
  "Blox Fruits",
  "Natural Disaster Survival",
  "Adopt Me",
  "Obby",
  "Tower of Hell",
];

export const GameArcade: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);

  const trimmedQuery = searchQuery.trim();
  const robloxSearchUrl = trimmedQuery
    ? `https://www.roblox.com/discover/?Keyword=${encodeURIComponent(trimmedQuery)}`
    : "https://www.roblox.com/discover";

  return (
    <div className="flex-1 h-full overflow-y-auto thin-scrollbar px-4 sm:px-8 py-6 bg-[radial-gradient(circle_at_25%_15%,rgba(56,189,248,0.16),transparent_48%),linear-gradient(180deg,#081426_0%,#0F223D_100%)] text-white">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Direct Roblox App Hero Card */}
        <div className="rounded-3xl bg-[#102442]/92 border border-sky-300/20 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 rounded-lg bg-sky-500/20 border border-sky-400/30 px-2.5 py-1 text-xs font-semibold text-sky-200">
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Direct Roblox Launcher</span>
              </div>
              <h1 className="font-display font-bold tracking-tight text-white text-3xl sm:text-4xl">
                Play on Roblox Directly
              </h1>
              <p className="text-sm text-sky-100/85 leading-relaxed">
                Launch the Roblox app on your device immediately or jump straight
                into Roblox Discover and search for any experience.
              </p>
            </div>
          </div>

          {/* Primary Launch Actions (Protocol Link + Web Direct Link, no window.open) */}
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="roblox://"
              onClick={() => {
                soundEffects.playVoiceStart();
                setLaunchNotice(
                  "Opening the Roblox app on your device. If Roblox is not installed yet, click Open Roblox Website next to it."
                );
              }}
              className="h-12 px-6 rounded-xl bg-[#0284C7] hover:bg-[#0EA5E9] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors shadow-lg cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Open Roblox App</span>
            </a>

            <a
              href="https://www.roblox.com/home"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => soundEffects.playClick()}
              className="h-12 px-5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span>Open Roblox Website</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          {launchNotice && (
            <div className="rounded-xl bg-sky-500/15 border border-sky-300/30 px-4 py-2.5 text-xs text-sky-100">
              {launchNotice}
            </div>
          )}

          {/* Search & Jump to Any Roblox Experience */}
          <div className="pt-2 border-t border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <label className="relative flex-1 block">
                <Search className="w-4 h-4 text-sky-300/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search a Roblox game (e.g., Brookhaven, Blox Fruits, Obby)..."
                  aria-label="Search Roblox game"
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-slate-300 focus:outline-none focus:border-sky-400"
                />
              </label>
              <a
                href={robloxSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => soundEffects.playClick()}
                className="h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#06231C] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <span>Go to Roblox</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-sky-200/75 mr-1 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Quick Jump:
              </span>
              {QUICK_SEARCH_GAMES.map((game) => (
                <a
                  key={game}
                  href={`https://www.roblox.com/discover/?Keyword=${encodeURIComponent(game)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => soundEffects.playClick()}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-sky-100 transition-colors inline-flex items-center gap-1"
                >
                  <span>{game}</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Direct Roblox Sections Grid */}
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
          {ROBLOX_DESTINATIONS.map((dest) => {
            const Icon = dest.icon;
            return (
              <div
                key={dest.title}
                className="rounded-2xl bg-[#102442]/80 border border-white/12 p-5 flex flex-col justify-between gap-4 hover:border-sky-400/40 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      {dest.title}
                    </h2>
                    <p className="text-xs text-slate-300 mt-1">
                      {dest.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={dest.appHref}
                    onClick={() => soundEffects.playClick()}
                    className="flex-1 h-9 px-3 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/30 text-sky-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Launch App</span>
                  </a>
                  <a
                    href={dest.webHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => soundEffects.playClick()}
                    className="flex-1 h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Open Web</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
