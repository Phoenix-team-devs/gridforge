import React from 'react';

/**
 * Per-row + grid-level error boundary. Catches throws from consumer-supplied
 * render functions (`column.cell`, `column.header`, `formatter`, `renderCell`,
 * `renderHeader`) and from the `getCellValue` runtime guard, so the host app
 * does not crash.
 *
 * Dev-vs-prod re-throw semantics: in development the boundary captures the
 * error, calls `onError` once, then re-throws on the next render so the
 * consumer's React DevTools and stack trace surface the real error. In
 * production it captures, calls `onError` once, and renders the `fallback`.
 * The `process.env.NODE_ENV !== 'production'` gate is static so the dev
 * branch tree-shakes from consumer production bundles.
 *
 * The only class component in `packages/react/src/`. React's documented
 * boundary primitives (`getDerivedStateFromError`, `componentDidCatch`)
 * require a class — `useErrorBoundary` does not exist as a built-in hook.
 */

export interface GridErrorBoundaryProps {
  scope: 'row' | 'grid';
  rowIndex?: number;
  onError?: (error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => void;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface GridErrorBoundaryState {
  hasError: boolean;
  capturedError: Error | null;
}

export class GridErrorBoundary extends React.Component<
  GridErrorBoundaryProps,
  GridErrorBoundaryState
> {
  state: GridErrorBoundaryState = { hasError: false, capturedError: null };

  static getDerivedStateFromError(error: Error): GridErrorBoundaryState {
    return { hasError: true, capturedError: error };
  }

  componentDidCatch(
    error: Error,
    _errorInfo: React.ErrorInfo
  ): void {
    const { onError, scope, rowIndex } = this.props;
    if (onError) {
      try {
        onError(error, { scope, rowIndex });
      } catch {
        // onError must never escalate the boundary trip; swallow.
      }
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (process.env.NODE_ENV !== 'production' && this.state.capturedError) {
        // Re-throw so the consumer's React DevTools and outer error overlay
        // surface the real stack. Production builds tree-shake this branch.
        throw this.state.capturedError;
      }
      return this.props.fallback;
    }
    return this.props.children;
  }
}
