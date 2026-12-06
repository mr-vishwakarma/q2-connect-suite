import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface PageErrorBoundaryProps {
  children: ReactNode;
  pageName?: string;
  onRetry?: () => void;
  fallbackHome?: string;
}

interface PageErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Route/page-level Error Boundary so an exception inside a single view
 * (e.g., Fee History) never destroys the surrounding portal sidebar/topbar shell.
 */
export class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  public state: PageErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): PageErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[PageErrorBoundary${this.props.pageName ? `:${this.props.pageName}` : ''}]`, {
      message: error?.message,
      name: error?.name,
      componentStack: errorInfo?.componentStack,
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
    this.props.onRetry?.();
  };

  public render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || '';
      const isDev = import.meta.env.DEV;

      return (
        <div className="min-h-[55vh] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-card border border-border rounded-2xl p-6 text-center shadow-lg space-y-4">
            <div className="w-12 h-12 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-foreground">
                Unable to render {this.props.pageName || 'this section'}
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground">
                An unexpected error occurred while loading this view. Your portal session and financial records remain safe.
              </p>
              {isDev && errorMsg && (
                <div className="mt-2 p-2.5 bg-secondary/50 rounded-lg text-left border border-border/60 overflow-hidden">
                  <p className="text-[11px] font-mono text-destructive break-all line-clamp-3">
                    {errorMsg}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button variant="default" size="sm" onClick={this.handleRetry} className="gap-1.5 text-xs h-9">
                <RotateCcw className="w-3.5 h-3.5" />
                Try Again
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.history.back()}
                className="gap-1.5 text-xs h-9"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Go Back
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
