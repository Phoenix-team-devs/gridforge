/**
 * The synthetic scroll bars have a see-through track, are
 * hidden at rest, show while they scroll or their thumb is dragged, and hide about 1s after the
 * last scroll. Pointing at the bar shows it too (CSS `:hover`). Both layouts (unified and pinned).
 */
import React from 'react';
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { SCROLLBAR_HIDE_DELAY_MS } from '../../hooks/useScrollbarAutoHide';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rows = Array.from({ length: 40 }, (_, r) => ({ id: r }));
const col = (id: string, pinned?: 'left' | 'right'): GridColumn<{ id: number }> => ({
  id,
  accessorKey: 'id',
  header: id,
  size: 100,
  ...(pinned ? { pinned } : {}),
});

function bars(columns: GridColumn<{ id: number }>[]) {
  const { container } = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => `${c}:${r}`}
      onCellChange={() => {}}
      config={{ contextMenu: { enabled: false } }}
      style={{ width: 400, height: 300 }}
    />
  );
  return {
    v: container.querySelector('.gf-pane-vscrollbar') as HTMLElement,
    h: container.querySelector('.gf-pane-hscrollbar') as HTMLElement,
  };
}

const visible = (el: HTMLElement) => el.classList.contains('gf-scrollbar-visible');

describe.each([
  ['unified', ['a', 'b', 'c'].map((id) => col(id))],
  ['pinned', [col('a', 'left'), col('b'), col('c', 'right')]],
])('auto-hide (%s layout)', (_label, columns) => {
  it('hidden at rest; a scroll shows only that bar; hidden again after the delay', () => {
    const { v, h } = bars(columns);
    expect(visible(v)).toBe(false);
    expect(visible(h)).toBe(false);
    act(() => {
      fireEvent.scroll(v);
    });
    expect(visible(v)).toBe(true);
    expect(visible(h)).toBe(false);
    act(() => {
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS - 1);
    });
    expect(visible(v)).toBe(true);
    act(() => {
      fireEvent.scroll(v);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS - 1);
    });
    expect(visible(v)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(visible(v)).toBe(false);
  });

  it('stays visible while the thumb is dragged, then hides after the delay', () => {
    const { h } = bars(columns);
    act(() => {
      fireEvent.pointerDown(h);
      fireEvent.scroll(h);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS * 3);
    });
    expect(visible(h)).toBe(true);
    act(() => {
      fireEvent.pointerUp(window);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS);
    });
    expect(visible(h)).toBe(false);
    expect(h.classList.contains('gf-scrollbar-dragging')).toBe(false);
  });

  it('a right click on a bar is not a thumb drag', () => {
    const { v } = bars(columns);
    act(() => {
      fireEvent(v, new MouseEvent('pointerdown', { button: 2, bubbles: true }));
    });
    expect(v.classList.contains('gf-scrollbar-dragging')).toBe(false);
  });

  it('a cancelled press (touch, pen) ends the drag and the hover block like a release', () => {
    const { v, h } = bars(columns);
    act(() => {
      fireEvent.pointerDown(h);
      fireEvent.pointerCancel(window);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS);
    });
    expect(h.classList.contains('gf-scrollbar-dragging')).toBe(false);
    expect(visible(h)).toBe(false);
    const cell = document.querySelector('.gf-cell') as HTMLElement;
    act(() => {
      fireEvent.pointerDown(cell);
      fireEvent.pointerCancel(document);
    });
    expect(v.classList.contains('gf-scrollbar-hover-blocked')).toBe(false);
  });

  it('grabbing the thumb right after a scroll keeps it shown until about 1s after release', () => {
    const { v } = bars(columns);
    act(() => {
      fireEvent.scroll(v);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS / 2);
      fireEvent.pointerDown(v);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS);
      fireEvent.pointerUp(window);
      vi.advanceTimersByTime(SCROLLBAR_HIDE_DELAY_MS - 1);
    });
    expect(visible(v)).toBe(true);
  });

  it('rule 4 (ii): a press held elsewhere (range or fill drag) blocks the hover reveal until release', () => {
    const { v, h } = bars(columns);
    const cell = document.querySelector('.gf-cell') as HTMLElement;
    act(() => {
      fireEvent(cell, new MouseEvent('pointerdown', { button: 2, bubbles: true }));
    });
    expect(v.classList.contains('gf-scrollbar-hover-blocked')).toBe(false);
    act(() => {
      fireEvent(cell, new MouseEvent('pointerdown', { button: 0, bubbles: true }));
    });
    expect(v.classList.contains('gf-scrollbar-hover-blocked')).toBe(true);
    expect(h.classList.contains('gf-scrollbar-hover-blocked')).toBe(true);
    act(() => {
      fireEvent.scroll(v);
    });
    expect(visible(v)).toBe(true);
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(v.classList.contains('gf-scrollbar-hover-blocked')).toBe(false);
    act(() => {
      fireEvent.pointerDown(v);
    });
    expect(h.classList.contains('gf-scrollbar-hover-blocked')).toBe(false);
  });
});

it('re-binds when the layout switches between unified and pinned', () => {
  const props = {
    rows,
    getCellValue: (r: number, c: string) => `${c}:${r}`,
    onCellChange: () => {},
    config: { contextMenu: { enabled: false } },
    style: { width: 400, height: 300 },
  };
  const { container, rerender } = render(
    <GridForge {...props} columns={['a', 'b', 'c'].map((id) => col(id))} />
  );
  rerender(<GridForge {...props} columns={[col('a', 'left'), col('b'), col('c', 'right')]} />);
  const v = container.querySelector('.gf-pane-vscrollbar') as HTMLElement;
  act(() => {
    fireEvent.scroll(v);
  });
  expect(visible(v)).toBe(true);
});

it('fades about 1s after the last scroll', () => {
  expect(SCROLLBAR_HIDE_DELAY_MS).toBe(1000);
});

describe('stylesheet rules', () => {
  const css = readFileSync(resolve(__dirname, '../../styles/base.css'), 'utf8');
  const rule = (selector: string) => {
    const i = css.indexOf(`${selector} {`);
    expect(i).toBeGreaterThanOrEqual(0);
    return css.slice(i, css.indexOf('}', i));
  };

  it('both tracks are see-through', () => {
    expect(rule('.gf-pane-vscrollbar::-webkit-scrollbar-track')).toContain(
      'background: transparent'
    );
    expect(rule('.gf-pane-hscrollbar::-webkit-scrollbar-track')).toContain(
      'background: transparent'
    );
  });

  it('bars are hidden with opacity (still hoverable and grabbable) and shown on hover, scroll and drag', () => {
    expect(rule('.gf-pane-vscrollbar,\n.gf-pane-hscrollbar')).toContain('opacity: 0');
    const shown = css.slice(
      css.indexOf('.gf-pane-vscrollbar:hover:not(.gf-scrollbar-hover-blocked),')
    );
    for (const s of [
      '.gf-pane-vscrollbar:hover',
      '.gf-pane-hscrollbar:hover',
      '.gf-pane-vscrollbar.gf-scrollbar-visible',
      '.gf-pane-hscrollbar.gf-scrollbar-visible',
      '.gf-pane-vscrollbar.gf-scrollbar-dragging',
      '.gf-pane-hscrollbar.gf-scrollbar-dragging',
    ]) {
      expect(shown.slice(0, shown.indexOf('{'))).toContain(s);
    }
    expect(shown.slice(shown.indexOf('{'), shown.indexOf('}'))).toContain('opacity: 1');
  });

  it('neither bar sets scrollbar-width / -color outside the Firefox-only block', () => {
    const ff = css.indexOf('@supports not selector(::-webkit-scrollbar)');
    expect(ff).toBeGreaterThan(0);
    for (const bar of ['.gf-pane-vscrollbar {', '.gf-pane-hscrollbar {']) {
      const body = css.slice(css.indexOf(bar), css.indexOf('}', css.indexOf(bar)));
      expect(body).not.toMatch(/scrollbar-width:\s*thin/);
      // An inherited consumer `html { scrollbar-color }` would bring back the native overlay thumb.
      expect(body).toMatch(/scrollbar-color:\s*auto/);
      expect(body).not.toMatch(/scrollbar-color:\s*var/);
    }
  });

  it('the horizontal thumb is inset too, hover changes only its colour, the track ends 8px early', () => {
    const thumb = rule('.gf-pane-hscrollbar::-webkit-scrollbar-thumb');
    expect(thumb).toContain('border: 2px solid transparent');
    expect(thumb).toContain('background-clip: padding-box');
    const hover = css.slice(css.indexOf('.gf-pane-hscrollbar::-webkit-scrollbar-thumb:hover'));
    const body = hover.slice(hover.indexOf('{'), hover.indexOf('}'));
    expect(body).toContain('background-color:');
    expect(body).not.toMatch(/\bbackground:/);
    expect(rule('.gf-pane-hscrollbar::-webkit-scrollbar-track')).toContain('margin-right: 8px');
  });

  it('rule 4 (ii): the hover reveal is skipped while a press elsewhere is held', () => {
    expect(css).toContain('.gf-pane-vscrollbar:hover:not(.gf-scrollbar-hover-blocked)');
    expect(css).toContain('.gf-pane-hscrollbar:hover:not(.gf-scrollbar-hover-blocked)');
  });

  it('the thumb is inset and hover changes only its colour', () => {
    const thumb = rule('.gf-pane-vscrollbar::-webkit-scrollbar-thumb');
    expect(thumb).toContain('border: 2px solid transparent');
    expect(thumb).toContain('background-clip: padding-box');
    const hover = css.slice(css.indexOf('.gf-pane-vscrollbar::-webkit-scrollbar-thumb:hover'));
    const body = hover.slice(hover.indexOf('{'), hover.indexOf('}'));
    expect(body).toContain('background-color:');
    expect(body).not.toMatch(/\bbackground:/);
  });
});
