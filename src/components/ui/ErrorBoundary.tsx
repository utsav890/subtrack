import { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from './Button';
import { AlertCircle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(_error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', _error, errorInfo);
  }

  reset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="max-w-4xl mx-auto p-6 flex flex-col items-center justify-center min-h-[60vh] text-center"
        >
          <AlertCircle className="h-12 w-12 text-danger mx-auto mb-gutter-md" />
          <h2 className="text-title-lg font-title text-on-surface mb-gutter-sm">
            Something went wrong
          </h2>
          <p className="text-body-md text-on-surface-variant mb-gutter-lg">
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <div className="flex items-center gap-gutter-sm">
            <Button variant="secondary" onClick={this.reset} className="w-auto">
              Try Again
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                window.location.reload();
              }}
              className="w-auto"
            >
              Reload Page
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
