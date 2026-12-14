import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error): void {
    console.error('App ErrorBoundary caught:', error);
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#24180f] flex items-center justify-center p-6">
          <div className="notebook-paper max-w-lg w-full rounded-xl shadow-2xl border border-[#d6ccb8] p-8 pl-14 text-[#1f1a16]">
            <h1 className="font-hand text-4xl font-bold text-[#b91c1c] mb-2">Desk Hiccup</h1>
            <p className="text-sm text-[#4a3f35] mb-4">
              Something interrupted the match. You can reload to jump right back onto the desk.
            </p>
            <pre className="text-xs font-mono-code bg-[#f1eadc] border border-[#dcd1bc] rounded-lg p-3 mb-5 overflow-x-auto whitespace-pre-wrap break-words text-[#5c4c3c]">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#1d4ed8] text-white font-semibold text-sm hover:bg-[#1e40af] transition-colors"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
