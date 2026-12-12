import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Premium+ ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] flex items-center justify-center p-6">
          <div className="crystal-glass-strong rounded-3xl max-w-md w-full p-6 text-center space-y-4">
            <h2 className="text-lg font-extrabold text-[#0F172A]">Something went wrong</h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              Premium+ recovered from a temporary interruption. Tap reload to continue watching seamlessly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-5 rounded-full polish-3d-pill-active text-amber-950 text-xs font-extrabold inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Premium+</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
