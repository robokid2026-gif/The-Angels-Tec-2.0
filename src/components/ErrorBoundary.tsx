import React from "react";
import { RefreshCw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error?.message || "An unexpected error occurred.";
    try {
      const parsed = JSON.parse(displayMsg) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed?.error) {
        displayMsg = `Data sync notice (${parsed.operationType || "operation"} on ${parsed.path || "record"}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: displayMsg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen flex items-center justify-center bg-[#F5F9FD] p-6 text-[#0F1D2E]">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#DCE6F2] p-6 shadow-sm space-y-4 text-center">
            <h1 className="font-display text-xl font-semibold">
              The Angels Tec paused safely
            </h1>
            <p className="text-sm text-[#4D627A] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
