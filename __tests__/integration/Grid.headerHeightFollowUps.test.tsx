import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import { basicTheme, builtInDensities } from '@gridforge/react-core';
import type { GridColumn, GridTheme } from '@gridforge/react';

// Follow-ups to the header height fix (wrapped header re-measure, non-px theme height), on all four render paths
// (pinned or not, virtualized or not).

type Row = { id: number; name: string };
const rows: Row[] = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }));
const getCellValue = (i: number, c: string) => rows[i]?.[c as keyof Row];

// 26 characters: three 10-character lines in the jsdom model below.
const LABEL = 'Name of the customer acct.';

const columns = (pinned: boolean): GridColumn<Row>[] => [
  {
    id: 'id',
    accessorKey: 'id',
    header: 'ID',
    size: 60,
    ...(pinned ? { pinned: 'left' as const } : {}),
  },
  { id: 'name', accessorKey: 'name', header: LABEL, size: 100 },
];

const paths = [
  { name: 'Path 1 (pinned, virtual)', pinned: true, virtual: true },
  { name: 'Path 2 (unpinned, virtual)', pinned: false, virtual: true },
  { name: 'Path 3 (unpinned, non-virtual)', pinned: false, virtual: false },
  { name: 'Path 4 (pinned, non-virtual)', pinned: true, virtual: false },
];

/** Height of the title row that holds the given column's header cell (div row or pinned `tr`). */
function titleRowHeight(container: HTMLElement, columnId: string): number {
  const cell = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${columnId}"]`
  )!;
  return parseFloat(cell.closest<HTMLElement>('[role="row"], [role="none"][id]')!.style.height);
}

describe('wrapped header measured again when its label box changes', () => {
  const LINE = 20;
  let original: PropertyDescriptor | undefined;
  // A ResizeObserver that fires once when a target is observed and then only when the test says
  // an observed element changed size, as a browser does. Each instance remembers what it observes.
  let observers: Array<{ cb: ResizeObserverCallback; targets: Set<Element> }> = [];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private entry: { cb: ResizeObserverCallback; targets: Set<Element> };
        constructor(cb: ResizeObserverCallback) {
          this.entry = { cb, targets: new Set() };
          observers.push(this.entry);
        }
        observe(el: Element) {
          this.entry.targets.add(el);
          // Browsers report every new target once, right after `observe`.
          const entry = this.entry;
          queueMicrotask(() => {
            if (entry.targets.has(el)) {
              act(() => entry.cb([{ target: el } as ResizeObserverEntry], {} as ResizeObserver));
            }
          });
        }
        unobserve(el: Element) {
          this.entry.targets.delete(el);
        }
        disconnect() {
          this.entry.targets.clear();
        }
      }
    );
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      fn(0);
      return 0;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    // jsdom has no layout. A wrapped header label reports one 20px line per started 10
    // characters, plus one line while the sort arrow beside it has text (the arrow takes room
    // in the same flex row, so the label wraps once more).
    original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.classList.contains('gf-header-text--wrap')) return 0;
        const arrow = this.parentElement?.querySelector('.gf-sort-indicator');
        const extra = arrow && (arrow.textContent ?? '').trim() !== '' ? 1 : 0;
        return (Math.ceil((this.textContent ?? '').length / 10) + extra) * LINE;
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
  });

  /** Fire the observers watching `el`, the way a browser reports a size change of `el` only. */
  function resized(el: Element) {
    act(() => {
      for (const o of observers) {
        if (o.targets.has(el)) o.cb([{ target: el } as ResizeObserverEntry], {} as ResizeObserver);
      }
    });
  }

  it.each(paths)(
    '$name: grows after a sort adds the arrow and shrinks back',
    ({ pinned, virtual }) => {
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns(pinned)}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            textOverflow: { header: 'wrap' },
            sorting: { enabled: true },
            virtualization: { enabled: virtual },
          }}
        />
      );
      const label = () =>
        container.querySelector<HTMLElement>(
          '.gf-header-cell[data-column-id="name"] .gf-header-text--wrap'
        )!;
      expect(titleRowHeight(container, 'name')).toBe(60);
      // The hook skips mutations inside `[data-row-index]` (body rows and cells); no header
      // label may sit there on any render path.
      const labels = [...container.querySelectorAll('.gf-header-text--wrap')];
      expect(labels.length).toBeGreaterThan(0);
      expect(labels.filter((l) => l.closest('[data-row-index]') !== null)).toEqual([]);

      const header = container.querySelector<HTMLElement>(
        '.gf-header-cell[data-column-id="name"]'
      )!;
      fireEvent.click(header);
      expect(header.querySelector('.gf-sort-indicator')!.textContent!.trim()).not.toBe('');
      resized(label());
      expect(titleRowHeight(container, 'name')).toBe(80);
      if (pinned) expect(titleRowHeight(container, 'id')).toBe(80);

      // asc, desc, then unsorted: the arrow empties and the label fits in three lines again.
      fireEvent.click(header);
      fireEvent.click(header);
      expect(header.querySelector('.gf-sort-indicator')!.textContent!.trim()).toBe('');
      resized(label());
      expect(titleRowHeight(container, 'name')).toBe(60);
    }
  );

  it('observes a wrapped header added after mount', async () => {
    const props = (cols: GridColumn<Row>[]) => ({
      rows,
      columns: cols,
      getCellValue,
      onCellChange: () => {},
      config: { textOverflow: { header: 'wrap' as const }, sorting: { enabled: true } },
    });
    const { container, rerender } = render(<GridForge {...props(columns(false))} />);
    rerender(
      <GridForge
        {...props([
          ...columns(false),
          { id: 'note', accessorKey: 'name', header: 'Notes about this customer row', size: 100 },
        ])}
      />
    );
    // Let the observers report, as they do before the next frame in a browser.
    await act(async () => {});
    // Both labels are three lines. Sorting the new column wraps only its label once more.
    expect(titleRowHeight(container, 'note')).toBe(60);
    const header = container.querySelector<HTMLElement>('.gf-header-cell[data-column-id="note"]')!;
    fireEvent.click(header);
    resized(header.querySelector<HTMLElement>('.gf-header-text--wrap')!);
    expect(titleRowHeight(container, 'note')).toBe(80);
  });
  // Review B1: column virtualization mounts new header cells while scrolling sideways, with no
  // revision change. Each new wrapped label must be observed, or a sort on it is never measured.
  it('observes header labels mounted by a sideways scroll (column virtualization)', async () => {
    const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    const isScroll = (el: HTMLElement) => el.classList?.contains('gf-unified-scroll') === true;
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return isScroll(this) ? 900 : (ogCW?.get?.call(this) ?? 0);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return isScroll(this) ? 400 : (ogCH?.get?.call(this) ?? 0);
      },
    });
    try {
      type Wide = Record<string, string | number>;
      const cols: GridColumn<Wide>[] = Array.from({ length: 60 }, (_, i) => ({
        id: `c${i}`,
        accessorKey: `c${i}`,
        header: `Column number ${String(i).padStart(2, '0')} label`,
        size: 150,
      }));
      const wide: Wide[] = [{ c0: 'a' }];
      const { container } = render(
        <GridForge
          rows={wide}
          columns={cols}
          getCellValue={(i: number, c: string) => wide[i]?.[c]}
          onCellChange={() => {}}
          config={{
            textOverflow: { header: 'wrap' },
            sorting: { enabled: true },
            virtualization: { enabled: false },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      const observed = (el: Element) => observers.some((o) => o.targets.has(el));
      const before = [...container.querySelectorAll('.gf-header-text--wrap')];
      expect(before.length).toBeGreaterThan(0);
      expect(before.every(observed)).toBe(true);

      const scrollEl = container.querySelector<HTMLElement>('.gf-unified-scroll')!;
      await act(async () => {
        scrollEl.scrollLeft = 3000;
        fireEvent.scroll(scrollEl);
      });
      // The column window commits on a timer; under load that can take longer than a frame.
      const header = await waitFor(
        () => {
          const el = container.querySelector<HTMLElement>('.gf-header-cell[data-column-id="c22"]');
          expect(el).not.toBeNull();
          return el!;
        },
        { timeout: 4000 }
      );
      // Let the observers report, as they do before the next frame in a browser.
      await act(async () => {});
      const after = [...container.querySelectorAll('.gf-header-text--wrap')];
      expect(after.every(observed)).toBe(true);

      // 22 characters: three lines (60). Sorting adds a line to that label only.
      expect(titleRowHeight(container, 'c22')).toBe(60);
      fireEvent.click(header);
      resized(header.querySelector('.gf-header-text--wrap')!);
      expect(titleRowHeight(container, 'c22')).toBe(80);
    } finally {
      if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
      if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    }
  });
});

describe('a non-px theme height is not read as a pixel number', () => {
  afterEach(() => cleanup());

  const remTheme: GridTheme = {
    ...basicTheme,
    name: 'rem-theme',
    densities: {
      ...basicTheme.densities!,
      standard: {
        ...builtInDensities.standard,
        spacing: { cellPadding: '8px 12px', rowHeight: '2.5rem', headerHeight: '2.25rem' },
      },
    },
    defaultDensity: 'standard',
  };

  it.each(paths)('$name: header row uses the 40px default, not 2px', ({ pinned, virtual }) => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns(pinned)}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ theme: remTheme, virtualization: { enabled: virtual } }}
      />
    );
    expect(titleRowHeight(container, 'name')).toBe(40);
    if (pinned) expect(titleRowHeight(container, 'id')).toBe(40);
  });
});
