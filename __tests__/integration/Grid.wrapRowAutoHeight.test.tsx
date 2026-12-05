import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

// Grid-level wiring: the measured heights must reach the row boxes (Path 3 and
// Path 4) and the header box, and they must follow the content when it changes at the same
// row count (sort, edit, new data). jsdom has no layout, so a wrapped span reports a
// `scrollHeight` of 20px per started 10 characters of its text.
const LINE = 20;
let original: PropertyDescriptor | undefined;
beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (
        !this.classList.contains('gf-cell-text--wrap') &&
        !this.classList.contains('gf-header-text--wrap')
      )
        return 0;
      return Math.ceil((this.textContent ?? '').length / 10) * LINE;
    },
  });
});
afterEach(() => {
  cleanup();
  if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
});

type Row = { id: number; name: string };
const columns = (pinned: boolean): GridColumn<Row>[] => [
  {
    id: 'id',
    accessorKey: 'id',
    header: 'ID',
    size: 60,
    ...(pinned ? { pinned: 'left' as const } : {}),
  },
  { id: 'name', accessorKey: 'name', header: 'A header long enough to wrap twice', size: 100 },
];
const short = 'Ann';
const long = 'A name that wraps onto several lines';

function rowHeights(container: HTMLElement): number[] {
  const seen = new Map<string, number>();
  container.querySelectorAll<HTMLElement>('.gf-table-row[data-row-index]').forEach((el) => {
    const h = parseFloat(el.style.height || '0');
    const i = el.getAttribute('data-row-index')!;
    seen.set(i, Math.max(seen.get(i) ?? 0, h));
  });
  return [...seen.keys()].sort((a, b) => +a - +b).map((k) => seen.get(k)!);
}

function renderGrid(rows: Row[], pinned: boolean) {
  const props = (r: Row[]) => ({
    rows: r,
    columns: columns(pinned),
    getCellValue: (i: number, c: string) => (r[i] as any)?.[c],
    onCellChange: () => {},
    config: { textOverflow: { cell: 'wrap' as const, header: 'wrap' as const } },
  });
  const view = render(<GridForge {...props(rows)} />);
  return { ...view, update: (r: Row[]) => view.rerender(<GridForge {...props(r)} />) };
}

describe.each([false, true])('wrapped auto-height through the grid (pinned: %s)', (pinned) => {
  it('grows only the row whose content wraps', () => {
    const { container } = renderGrid(
      [
        { id: 1, name: short },
        { id: 2, name: long },
      ],
      pinned
    );
    const [a, b] = rowHeights(container);
    expect(a).toBe(40);
    expect(b).toBeGreaterThan(40);
  });

  it('follows the content when it changes at the same row count', () => {
    const { container, update } = renderGrid(
      [
        { id: 1, name: short },
        { id: 2, name: long },
      ],
      pinned
    );
    update([
      { id: 1, name: long },
      { id: 2, name: short },
    ]);
    const [a, b] = rowHeights(container);
    expect(a).toBeGreaterThan(40);
    expect(b).toBe(40);
  });

  // The unified header grows in normal flow (`min-height` in base.css), which jsdom cannot
  // lay out; the pinned panes share one measured height, which is what this pins.
  it.runIf(pinned)('grows every pane header box to the measured height', () => {
    const { container } = renderGrid([{ id: 1, name: short }], pinned);
    const boxes = [...container.querySelectorAll<HTMLElement>('.gf-pane-header')];
    expect(boxes.length).toBeGreaterThan(1);
    expect(new Set(boxes.map((b) => b.style.minHeight)).size).toBe(1);
    const grown = boxes.map((b) => parseFloat(b.style.minHeight || '0'));
    expect(Math.max(...grown, 0)).toBeGreaterThan(40);
  });

  // Browsers ignore `min-height` on table cells, so the pinned `<th>` only keeps its
  // height when its row carries one. It must match the centre div header row, in wrap mode
  // and in the default truncate mode.
  it.runIf(pinned)('gives the pinned title row the centre header row height', () => {
    const { container } = renderGrid([{ id: 1, name: short }], pinned);
    const centreRow = container.querySelector<HTMLElement>(
      '.gf-pane-center .gf-pane-header [style*="height"]'
    );
    const pinnedRow = container.querySelector<HTMLElement>(
      '.gf-pane-header th.gf-header-cell'
    )!.parentElement!;
    expect(parseFloat(pinnedRow.style.height)).toBeGreaterThan(40);
    expect(parseFloat(pinnedRow.style.height)).toBe(parseFloat(centreRow!.style.height));
  });
});

it('keeps the pinned title row at the header height in truncate mode', () => {
  const rows = [{ id: 1, name: short }];
  const { container } = render(
    <GridForge
      rows={rows}
      columns={columns(true)}
      getCellValue={(i: number, c: string) => (rows[i] as any)?.[c]}
      onCellChange={() => {}}
    />
  );
  const pinnedRow = container.querySelector<HTMLElement>(
    '.gf-pane-header th.gf-header-cell'
  )!.parentElement!;
  expect(pinnedRow.style.height).toBe('40px');
});
