import React, { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { soundEffects } from "../utils/soundEffects";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          soundEffects.playClick();
          void install();
        }}
        title="Install The Angels Tec app"
        className="h-9 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold border border-[#99A6D3] bg-[#EEF2FB] hover:bg-[#E1E8F8] text-[#1E2F5A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            soundEffects.playClick();
            setShowIOSGuide(true);
          }}
          title="Install on iPhone or iPad"
          className="h-9 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold border border-[#99A6D3] bg-[#EEF2FB] hover:bg-[#E1E8F8] text-[#1E2F5A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F1D2E]/45 backdrop-blur-xs p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white border border-[#DCE6F2] p-5 shadow-2xl space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <h3
                  id="ios-install-title"
                  className="font-display text-base font-semibold text-[#0F1D2E]"
                >
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#556B82] hover:bg-[#EDF4FA] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#334E68] list-decimal list-inside">
                <li>
                  Tap the{" "}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0284C7]">
                    <Share className="w-3.5 h-3.5" /> Share
                  </span>{" "}
                  button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap{" "}
                  <strong className="text-[#0F1D2E]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#0F1D2E]">Add</strong> to launch{" "}
                  <strong className="text-[#0F1D2E]">Angels Tec</strong> like a
                  native app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-10 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
