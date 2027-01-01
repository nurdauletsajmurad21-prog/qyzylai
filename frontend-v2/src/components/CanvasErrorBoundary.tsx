import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

export class CanvasErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected 3D error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[CanvasErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center text-xs text-white/55">
          <span className="font-semibold text-[#ffd8c8]">
            {this.props.fallbackTitle || '3D-превью временно недоступно'}
          </span>
          <span className="max-w-sm font-mono text-[11px] text-white/40">
            {this.state.message}
          </span>
        </div>
      );
    }
    return this.props.children;
  }
}
