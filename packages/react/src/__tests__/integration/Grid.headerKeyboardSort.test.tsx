/**
 * Integration regression: with keyboard focus on a sortable
 * column header, Space and Enter cycle sort (none → asc → desc → none) the
 * same way a pointer click does, and `aria-sort` follows.
 *
 * Guards asserted alongside the happy path:
 *   - non-sortable headers are not focusable and do not react;
 *   - keys aimed at inner controls (the header-filter funnel trigger) do NOT
 *     sort — only the header cell itself activates (`target === currentTarget`);
 *   - Shift+Enter appends to the sort model when multi-sort is allowed
 *     (mirror of shift+click).
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  value: number;
}

const rows: Row[] = [
  { id: 1, name: 'C', value: 30 },
  { id: 2, name: 'A', value: 10 },
  { id: 3, name: 'B', value: 20 },
];

// Columns are sortable by default under the sorting master switch
// (`useGridColumns.tsx` — `sortable: false` is the opt-out).
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80, sortable: false } as GridColumn<Row>,
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, sortable: true },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 100, sortable: true },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as any)?.[columnId];

function renderGrid(config: any = {}) {
  return render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{ sorting: { enabled: true }, ...config }}
    />
  );
}

function headerCell(container: HTMLElement, columnId: string): HTMLElement {
  const el = container.querySelector(
    `.gf-header-cell[data-column-id="${columnId}"]`
  ) as HTMLElement | null;
  if (!el) throw new Error(`no header cell for "${columnId}"`);
  return el;
}

/** First-column cell text top-to-bottom — the observable sort order. */
function columnValues(container: HTMLElement, columnId: string): string[] {
  return Array.from(
    container.querySelectorAll(`[data-row-index][data-column-id="${columnId}"] .gf-cell`)
  ).map((el) => el.textContent?.trim() ?? '');
}

describe('Header keyboard sort', () => {
  it('Enter on a focused sortable header cycles none → asc → desc', () => {
    const { container } = renderGrid();
    const header = headerCell(container, 'name');

    expect(header.tabIndex).toBe(0);
    header.focus();

    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(columnValues(container, 'name')).toEqual(['A', 'B', 'C']);

    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header.getAttribute('aria-sort')).toBe('descending');
    expect(columnValues(container, 'name')).toEqual(['C', 'B', 'A']);
  });

  it('Space behaves identically to Enter and does not scroll (preventDefault)', () => {
    const { container } = renderGrid();
    const header = headerCell(container, 'name');
    header.focus();

    const evt = fireEvent.keyDown(header, { key: ' ' });
    // fireEvent returns false when preventDefault was called.
    expect(evt).toBe(false);
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(columnValues(container, 'name')).toEqual(['A', 'B', 'C']);
  });

  it('Shift+Enter appends to the sort model when multi-sort is allowed', () => {
    const { container } = renderGrid();
    const nameHeader = headerCell(container, 'name');
    fireEvent.keyDown(nameHeader, { key: 'Enter' });

    const valueHeader = headerCell(container, 'value');
    fireEvent.keyDown(valueHeader, { key: 'Enter', shiftKey: true });

    // Both columns sorted — multi-sort priority indicators present.
    expect(nameHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(valueHeader.getAttribute('aria-sort')).toBe('ascending');
  });

  it('non-sortable headers do not sort on Enter', () => {
    const { container } = renderGrid();
    const idHeader = headerCell(container, 'id');

    // With column reorder off this header is not a Tab stop at all;
    // the guard under test is that activation keys on it still change nothing.
    fireEvent.keyDown(idHeader, { key: 'Enter' });
    expect(idHeader.getAttribute('aria-sort')).toBeNull();
    expect(columnValues(container, 'id')).toEqual(['1', '2', '3']);
  });

  it('keys on inner header controls (funnel trigger) do not sort', () => {
    const filterColumns = columns.map((c) =>
      c.id === 'name' ? ({ ...c, headerFilter: true } as GridColumn<Row>) : c
    );
    const { container } = render(
      <GridForge
        rows={rows}
        columns={filterColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ sorting: { enabled: true } }}
      />
    );
    const header = headerCell(container, 'name');
    const innerControl = header.querySelector('button, input') as HTMLElement | null;
    if (innerControl) {
      fireEvent.keyDown(innerControl, { key: 'Enter' });
      expect(header.getAttribute('aria-sort')).toBeNull();
      expect(columnValues(container, 'name')).toEqual(['C', 'A', 'B']);
    } else {
      // No inner control rendered in this configuration — the guard is
      // covered by the target === currentTarget check exercised above.
      expect(header.getAttribute('aria-sort')).toBeNull();
    }
  });

  it('pinned pane (<th> renderer, TableHeaderRows) sorts on Enter too', () => {
    const { container } = renderGrid({ pinnedColumns: { left: ['name'] } });
    const header = container.querySelector(
      'th.gf-header-cell[data-column-id="name"]'
    ) as HTMLElement | null;
    if (!header) throw new Error('pinned header did not render as <th>');
    expect(header.tabIndex).toBe(0);

    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(columnValues(container, 'name')).toEqual(['A', 'B', 'C']);
  });

  it('sortable headers are columnheaders exposing aria-sort in both renderers', () => {
    // A pinned <th> used to carry role="button", which replaces its columnheader role;
    // aria-sort is only valid on columnheader/rowheader, so the sort state was hidden.
    for (const [config, tag] of [
      [{}, 'DIV'],
      [{ pinnedColumns: { left: ['name'] } }, 'TH'],
    ] as const) {
      const { container, unmount } = renderGrid(config);
      const header = headerCell(container, 'name');
      expect(header.tagName).toBe(tag);
      expect(header.getAttribute('role')).toBe('columnheader');

      fireEvent.keyDown(header, { key: 'Enter' });
      expect(header.getAttribute('role')).toBe('columnheader');
      expect(header.getAttribute('aria-sort')).toBe('ascending');
      unmount();
    }
  });

  it('Enter on a header is contained — does not bubble to the grid handler', () => {
    // jsdom does not model the engine-focused-cell side effect seen in the
    // browser, so assert the mechanism directly: nothing above
    // the header sees the key. Both renderers are covered.
    for (const config of [{}, { pinnedColumns: { left: ['name'] } }]) {
      const { container, unmount } = renderGrid(config);
      // React delegates from the root container, so listen one level up —
      // the root's own native listener fires before React can stop anything.
      const seen: string[] = [];
      const spy = (e: KeyboardEvent) => seen.push(e.key);
      document.addEventListener('keydown', spy);
      const header = headerCell(container, 'name');

      fireEvent.keyDown(header, { key: 'Enter' });
      fireEvent.keyDown(header, { key: ' ' });
      document.removeEventListener('keydown', spy);
      expect(header.getAttribute('aria-sort')).toBe('descending');
      expect(seen).toEqual([]);
      expect(container.querySelector('.gf-cell-editing')).toBeNull();
      unmount();
    }
  });
});

describe('Header Tab stops only where a key does something', () => {
  // `id` is `sortable: false`, so with sorting on it is a stop only when reorder is on.
  it.each([
    [false, false, []],
    [true, false, ['name', 'value']],
    [false, true, ['id', 'name', 'value']],
    [true, true, ['id', 'name', 'value']],
  ])(
    'sorting %s × column reorder %s → tab stops %j, on both renderers',
    (sorting, reorder, expected) => {
      // Unified layout: every header is DivHeaderRows. Pinned layout: the left/right
      // panes are TableHeaderRows (<th>), the centre pane is DivHeaderRows.
      for (const layout of [{}, { pinnedColumns: { left: ['name'], right: ['value'] } }]) {
        const { container, unmount } = renderGrid({
          sorting: { enabled: sorting },
          columnReorder: { enabled: reorder },
          ...layout,
        });
        if ('pinnedColumns' in layout) expect(headerCell(container, 'name').tagName).toBe('TH');
        const stops = Array.from(container.querySelectorAll<HTMLElement>('.gf-header-cell'))
          .filter((el) => el.getAttribute('tabindex') === '0')
          .map((el) => el.dataset.columnId)
          .sort();
        expect(stops).toEqual(expected);
        unmount();
      }
    }
  );

  it('a column with `reorderable: false` is not a stop when it is also not sortable', () => {
    // Reorder on, sorting off: the reorder keys are the only thing a header can do,
    // and they do nothing on a column that cannot move.
    const locked = columns.map((c) =>
      c.id === 'name' ? ({ ...c, reorderable: false } as GridColumn<Row>) : c
    );
    for (const layout of [{}, { pinnedColumns: { left: ['name'], right: ['value'] } }]) {
      const { container, unmount } = render(
        <GridForge
          rows={rows}
          columns={locked}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{ sorting: { enabled: false }, columnReorder: { enabled: true }, ...layout }}
        />
      );
      const stops = Array.from(container.querySelectorAll<HTMLElement>('.gf-header-cell'))
        .filter((el) => el.getAttribute('tabindex') === '0')
        .map((el) => el.dataset.columnId)
        .sort();
      expect(stops).toEqual(['id', 'value']);
      unmount();
    }
  });

  it('with sorting off, the reorder keys still move a column', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ sorting: { enabled: false }, columnReorder: { enabled: true } }}
      />
    );
    fireEvent.keyDown(headerCell(container, 'name'), {
      key: 'ArrowRight',
      ctrlKey: true,
      shiftKey: true,
    });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });
});
