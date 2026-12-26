import React from 'react';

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
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'هەڵەیەکی چاوەڕواننەکراو ڕوویدا',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white border border-neutral-200 rounded-lg p-6 text-right space-y-4">
            <h2 className="text-lg font-bold text-neutral-900">
              کێشەیەک لە کارپێکردنی سیستەمدا ڕوویدا
            </h2>
            <p className="text-sm text-neutral-600 leading-relaxed">
              تکایە پەڕەکە نوێ بکەوە یان دووبارە هەوڵ بدەوە. ئەگەر کێشەکە بەردەوام بوو، پەیوەندی بە بەڕێوەبەرەوە بکە.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md transition-colors cursor-pointer"
            >
              نوێکردنەوەی پەڕە
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
