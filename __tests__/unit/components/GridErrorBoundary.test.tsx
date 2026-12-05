/**
 * GridErrorBoundary unit tests.
 *
 * Covers:
 * - `_catchesChildThrow_rendersFallback` (production mode)
 * - `_devMode_rethrowsAfterCapture` (development mode)
 * - `_onError_calledOncePerError` (single onError invocation per trip)
 *
 * The boundary's dev-vs-prod re-throw is gated on a static
 * `process.env.NODE_ENV !== 'production'` check (read at render time). We
 * mutate `process.env.NODE_ENV` between tests to exercise both branches.
 *
 * React's noisy `console.error` from `componentDidCatch` is silenced via a
 * spy so test output stays readable; this is also why we restore it in
 * `afterEach`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { GridErrorBoundary } from '../../../packages/react/src/components/GridErrorBoundary';

function Thrower({ when = true, message = 'boom' }: { when?: boolean; message?: string }): React.ReactElement {
  if (when) throw new Error(message);
  return <span>ok</span>;
}

describe('GridErrorBoundary', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    process.env.NODE_ENV = originalEnv;
  });

  it('GridErrorBoundary_catchesChildThrow_rendersFallback — in production, child throw renders fallback instead of crashing', () => {
    process.env.NODE_ENV = 'production';
    const { container } = render(
      <GridErrorBoundary
        scope="row"
        rowIndex={3}
        fallback={<div data-testid="row-fallback">FALLBACK</div>}
      >
        <Thrower message="bad row" />
      </GridErrorBoundary>
    );

    expect(container.textContent).toContain('FALLBACK');
    expect(container.querySelector('[data-testid="row-fallback"]')).not.toBeNull();
  });

  it('GridErrorBoundary_devMode_rethrowsAfterCapture — in development, getDerivedStateFromError captures, render() re-throws, the throw aborts the commit so componentDidCatch (and therefore onError) does NOT fire; the error propagates up through the boundary', () => {
    process.env.NODE_ENV = 'development';
    const onError = vi.fn();

    // Dev-vs-prod semantics: in dev the boundary captures
    // via getDerivedStateFromError, then re-throws inside render(). The re-throw
    // aborts React's commit phase BEFORE componentDidCatch would fire, so
    // onError is never invoked. The error propagates up to the test harness,
    // matching React's standard "let the dev see the real stack" pattern.
    expect(() =>
      render(
        <GridErrorBoundary
          scope="grid"
          onError={onError}
          fallback={<div>FALLBACK</div>}
        >
          <Thrower message="dev throw" />
        </GridErrorBoundary>
      )
    ).toThrow(/dev throw/);

    // onError is NOT called in dev mode — the re-throw aborts the commit before
    // componentDidCatch would have run.
    expect(onError).not.toHaveBeenCalled();
  });

  it('GridErrorBoundary_onError_calledOncePerError — a single child throw invokes onError exactly once with scope+rowIndex info', () => {
    process.env.NODE_ENV = 'production';
    const onError = vi.fn();

    render(
      <GridErrorBoundary
        scope="row"
        rowIndex={7}
        onError={onError}
        fallback={<div>FALLBACK</div>}
      >
        <Thrower message="single capture" />
      </GridErrorBoundary>
    );

    expect(onError).toHaveBeenCalledTimes(1);
    const [errorArg, infoArg] = onError.mock.calls[0];
    expect(errorArg).toBeInstanceOf(Error);
    expect((errorArg as Error).message).toBe('single capture');
    expect(infoArg).toEqual({ scope: 'row', rowIndex: 7 });
  });

  it('GridErrorBoundary — when no error occurs, renders children unchanged', () => {
    process.env.NODE_ENV = 'production';
    const { container } = render(
      <GridErrorBoundary scope="grid" fallback={<div>FALLBACK</div>}>
        <Thrower when={false} />
      </GridErrorBoundary>
    );
    expect(container.textContent).toContain('ok');
    expect(container.textContent).not.toContain('FALLBACK');
  });

  it('GridErrorBoundary — onError throwing does not escalate beyond the boundary', () => {
    process.env.NODE_ENV = 'production';
    const onError = vi.fn(() => {
      throw new Error('onError must not escalate');
    });

    // No throw should propagate; the boundary swallows onError errors.
    expect(() =>
      render(
        <GridErrorBoundary
          scope="row"
          rowIndex={0}
          onError={onError}
          fallback={<div data-testid="fb">FB</div>}
        >
          <Thrower message="primary" />
        </GridErrorBoundary>
      )
    ).not.toThrow();
  });
});
