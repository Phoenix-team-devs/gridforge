import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGridStatus } from '@gridforge/react/a11y/useGridStatus';

/**
 * Coverage for `useGridStatus` — the hook that owns the grid's polite + assertive
 * announcement channel.
 */
describe('useGridStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announce writes the polite message immediately when no key is provided', () => {
    const { result } = renderHook(() => useGridStatus());
    expect(result.current.politeMessage).toBe('');
    act(() => {
      result.current.announce('hello');
    });
    expect(result.current.politeMessage).toBe('hello');
    expect(result.current.assertiveMessage).toBe('');
  });

  it('announce with `assertive: true` writes the assertive message, not the polite one', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('error', { assertive: true });
    });
    expect(result.current.assertiveMessage).toBe('error');
    expect(result.current.politeMessage).toBe('');
  });

  it('rapid calls with the same key collapse — only the last message fires after debounce', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('one', { key: 'k' });
      result.current.announce('two', { key: 'k' });
      result.current.announce('three', { key: 'k' });
    });
    // Before debounce window elapses, no message has landed yet.
    expect(result.current.politeMessage).toBe('');
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.politeMessage).toBe('three');
  });

  it('different keys do not interfere — each fires independently', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('a', { key: 'k1' });
      result.current.announce('b', { key: 'k2' });
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    // Both messages targeted the polite channel; the LATER one wins on the same setter.
    // Independent keys means independent timers — neither was cancelled by the other.
    expect(result.current.politeMessage).toBe('b');
  });

  it('announce without a key always fires immediately (no debounce)', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('first');
    });
    expect(result.current.politeMessage).toBe('first');
    act(() => {
      result.current.announce('second');
    });
    expect(result.current.politeMessage).toBe('second');
  });

  it('announcing an empty string clears the polite region', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('something');
    });
    expect(result.current.politeMessage).toBe('something');
    act(() => {
      result.current.announce('');
    });
    expect(result.current.politeMessage).toBe('');
  });

  // A repeat of the text already shown must still change the region.
  it('a repeated message changes the region on every channel and path; empty stays empty', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => result.current.announce('x', { assertive: true }));
    act(() => result.current.announce('x', { assertive: true }));
    expect(result.current.assertiveMessage).toBe('x\u00A0');
    act(() => result.current.announce('x', { assertive: true }));
    expect(result.current.assertiveMessage).toBe('x');
    expect(result.current.politeMessage).toBe('');

    act(() => {
      result.current.announce('y', { key: 'k' });
      vi.advanceTimersByTime(200);
    });
    act(() => {
      result.current.announce('y', { key: 'k' });
      vi.advanceTimersByTime(200);
    });
    expect(result.current.politeMessage).toBe('y\u00A0');

    act(() => result.current.announce(''));
    act(() => result.current.announce(''));
    expect(result.current.politeMessage).toBe('');
  });

  it('identical calls inside one render are one update, not a toggle', () => {
    const { result } = renderHook(() => useGridStatus());
    act(() => {
      result.current.announce('z');
      result.current.announce('z');
    });
    expect(result.current.politeMessage).toBe('z');
  });
});
