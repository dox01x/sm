"use client";

import * as React from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface WidgetErrorBoundaryFallbackProps {
  error: Error;
  reset: () => void;
}

export interface WidgetErrorBoundaryProps {
  children: React.ReactNode;
  /** Heading displayed in the default fallback UI. */
  title?: string;
  /** Supporting message displayed in the default fallback UI. */
  description?: string;
  /** Custom fallback node or render function receiving the caught error and reset handler. */
  fallback?:
    | React.ReactNode
    | ((props: WidgetErrorBoundaryFallbackProps) => React.ReactNode);
  /** Optional callback invoked when an error is caught. */
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  /** Optional callback invoked when the user resets the boundary. */
  onReset?: () => void;
  /** Changing any value in this array automatically resets an errored boundary. */
  resetKeys?: ReadonlyArray<unknown>;
  /** Compact visual layout for smaller KPI cards or inline widgets. */
  compact?: boolean;
  className?: string;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function haveResetKeysChanged(
  prevKeys?: ReadonlyArray<unknown>,
  nextKeys?: ReadonlyArray<unknown>,
): boolean {
  if (!prevKeys || !nextKeys) return false;
  if (prevKeys.length !== nextKeys.length) return true;
  for (let i = 0; i < prevKeys.length; i++) {
    if (!Object.is(prevKeys[i], nextKeys[i])) return true;
  }
  return false;
}

/**
 * Reusable React ErrorBoundary for charts, KPI cards, and dashboard widgets.
 * Isolates rendering failures so a broken widget does not crash the entire page.
 */
export class WidgetErrorBoundary extends React.Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  static displayName = "WidgetErrorBoundary";

  constructor(props: WidgetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): WidgetErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("WidgetErrorBoundary caught an error:", error, errorInfo);
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(prevProps: WidgetErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      haveResetKeysChanged(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleReset = (): void => {
    this.props.onReset?.();
    this.setState({ hasError: false, error: null });
  };

  render(): React.ReactNode {
    const { hasError, error } = this.state;
    const {
      children,
      fallback,
      title = "Unable to display widget",
      description = "An unexpected error occurred while rendering this section.",
      compact = false,
      className,
    } = this.props;

    if (!hasError || !error) {
      return children;
    }

    if (typeof fallback === "function") {
      return fallback({ error, reset: this.handleReset });
    }

    if (fallback !== undefined) {
      return fallback;
    }

    return (
      <div
        role="alert"
        className={cn(
          "flex flex-col items-center justify-center rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] text-center",
          compact ? "gap-2 p-4 min-h-[120px]" : "gap-3 p-6 min-h-[200px]",
          className,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-center rounded-md bg-destructive/10 text-destructive",
            compact ? "h-8 w-8" : "h-10 w-10",
          )}
        >
          <AlertTriangle
            className={compact ? "h-4 w-4" : "h-5 w-5"}
            strokeWidth={1.75}
            aria-hidden
          />
        </div>
        <div className="space-y-1 max-w-xs">
          <p
            className={cn(
              "font-semibold text-foreground",
              compact ? "text-xs" : "text-sm",
            )}
          >
            {title}
          </p>
          <p
            className={cn(
              "text-muted-foreground leading-relaxed",
              compact ? "text-[13px]" : "text-xs",
            )}
          >
            {description}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={this.handleReset}
          className="gap-1.5"
        >
          <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
          Retry
        </Button>
      </div>
    );
  }
}

export default WidgetErrorBoundary;
