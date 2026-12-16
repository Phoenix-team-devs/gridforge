/**
 * ARIA role hierarchy with pinned columns (issue #12).
 *
 * With pinned columns each logical row is drawn as up to three DOM rows, one per pane. The grid
 * exposes exactly one `row` per logical row: the first pane's row (left, else centre) owns the
 * other panes' parts through `aria-owns`, and those parts are `role="none"`. The `role="grid"`
 * element holds only rows and rowgroups: the live regions, the status bar and the synthetic
 * scroll bars are outside it. Every element between a row and its cells has no role
 * (`role="none"`): a generic wrapper there stops VoiceOver moving down a column.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

afterEach(() => cleanup());

type Row = { id: number; name: string; city: string; value: number };
const rows: Row[] = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1,
  name: `N${i}`,
  city: `C${i}`,
  value: i * 10,
}));
const columns = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80, headerFilter: true },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'city', accessorKey: 'city', header: 'City', size: 140 },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 120 },
] as unknown as GridColumn<Row>[];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)?.[c];

const V = { virtualization: { enabled: true, rowHeight: 32 } } as const;
const PINS = {
  left: { left: ['id'] },
  right: { right: ['value'] },
  both: { left: ['id'], right: ['value'] },
} as const;

const renderGrid = (config: GridConfig) =>
  render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{ ...config, selection: { row: 'multi', cell: 'single' } }}
      style={{ width: 800, height: 400 }}
    />
  );

/** The element whose accessibility-tree parent row a cell gets: its DOM row, or that row's owner. */
function accessibleRowOf(cell: Element, root: ParentNode): Element | null {
  // An owned row part is `role="none"` with an id; the layout wrappers inside a row are `role="none"`
  // without one.
  const domRow = cell.closest('[role="row"], [role="none"][id], [role="presentation"]');
  if (domRow == null) return null;
  const role = domRow.getAttribute('role');
  if (role === 'row') return domRow;
  if (role === 'presentation') return null;
  const owners = Array.from(root.querySelectorAll('[role="row"][aria-owns]')).filter((r) =>
    (r.getAttribute('aria-owns') ?? '').split(' ').includes(domRow.id)
  );
  return owners.length === 1 ? owners[0]! : null;
}

/**
 * A synthetic scroll bar is not a Tab stop and sits outside the grid element on every layout. A click
 * focuses it (an open editor blurs and saves), so it is not `aria-hidden`: a focused element cannot be.
 */
function expectScrollbarOutsideGrid(sb: Element): void {
  expect(sb.getAttribute('aria-hidden')).toBeNull();
  expect(sb.closest('[role="grid"]')).toBeNull();
  expect(sb.getAttribute('tabindex')).toBe('-1');
}

/**
 * Every cell's parent chain up to its DOM row (or the owned row part) is role-less: a layout wrapper
 * (column slot, cell host) without `role="none"` is a generic node between the row and its cell, and
 * VoiceOver then cannot move down a column.
 */
function expectCellsDirectlyInRows(container: HTMLElement): void {
  const cells = container.querySelectorAll(
    '[role="gridcell"], [role="columnheader"], [role="rowheader"]'
  );
  expect(cells.length).toBeGreaterThan(0);
  const owned = new Set(
    Array.from(container.querySelectorAll('[role="row"][aria-owns]')).flatMap((r) =>
      r.getAttribute('aria-owns')!.split(' ')
    )
  );
  for (const cell of cells) {
    const between: string[] = [];
    let el = cell.parentElement;
    while (el != null && el.getAttribute('role') !== 'row' && !owned.has(el.id)) {
      const role = el.getAttribute('role');
      if (role !== 'none' && role !== 'presentation') between.push(el.className || el.tagName);
      el = el.parentElement;
    }
    expect(el, 'cell outside any row').not.toBeNull();
    expect(between, cell.getAttribute('data-column-id') ?? cell.textContent ?? '').toEqual([]);
  }
}

/** One accessible row per logical row, checked over the whole grid. */
function expectOneRowPerLogicalRow(container: HTMLElement): void {
  // One grid element, and it holds no live region or status bar.
  const grids = container.querySelectorAll('[role="grid"]');
  expect(grids).toHaveLength(1);
  const grid = grids[0]!;
  expect(grid.getAttribute('aria-rowcount')).toBe(String(rows.length));
  expect(grid.getAttribute('aria-colcount')).toBe('5');
  expect(grid.querySelector('[aria-live], [role="alert"], [role="region"]')).toBeNull();

  // Every rowgroup is inside the grid element (an owned pane's body is not a rowgroup).
  for (const rg of container.querySelectorAll('[role="rowgroup"]')) {
    expect(grid.contains(rg)).toBe(true);
  }

  // No `table` role between a row and the grid (a native `<table>` must be presentational).
  for (const r of grid.querySelectorAll('[role="row"]')) {
    for (let el = r.parentElement; el != null && el !== grid; el = el.parentElement) {
      if (el.tagName === 'TABLE')
        expect(['presentation', 'none']).toContain(el.getAttribute('role'));
    }
  }

  // No `presentation` rows any more.
  expect(container.querySelectorAll('.gf-table-row[role="presentation"]')).toHaveLength(0);

  // Every body cell belongs to exactly one accessible row, inside the grid, and the cells
  // of one logical row share it (left, centre and right panes).
  const byRow = new Map<string, Set<Element>>();
  for (const cell of container.querySelectorAll('[role="gridcell"][data-row-index]')) {
    const row = accessibleRowOf(cell, container);
    expect(row, cell.getAttribute('data-column-id') ?? '').not.toBeNull();
    expect(grid.contains(row!)).toBe(true);
    const key = cell.getAttribute('data-row-index')!;
    if (!byRow.has(key)) byRow.set(key, new Set());
    byRow.get(key)!.add(row!);
  }
  expect(byRow.size).toBeGreaterThan(0);
  for (const [key, set] of byRow) {
    expect(set.size, `row ${key}`).toBe(1);
    const row = [...set][0]!;
    expect(row.getAttribute('aria-rowindex')).toBe(String(Number(key) + 1));
  }

  // Owned rows: outside the grid element, no row state of their own.
  const owned = container.querySelectorAll('.gf-table-row[role="none"]');
  expect(owned.length).toBeGreaterThan(0);
  for (const o of owned) {
    expect(grid.contains(o)).toBe(false);
    expect(o.hasAttribute('aria-rowindex')).toBe(false);
    expect(o.hasAttribute('aria-selected')).toBe(false);
  }

  // Header: one accessible title row and one filter row; their header and filter cells
  // from every pane are owned by it.
  const titleRows = Array.from(grid.querySelectorAll('[role="row"]')).filter((r) =>
    r.querySelector('[role="columnheader"]')
  );
  expect(titleRows).toHaveLength(1);
  for (const h of container.querySelectorAll('[role="columnheader"]')) {
    expect(accessibleRowOf(h, container)).toBe(titleRows[0]);
  }
  for (const f of container.querySelectorAll('.gf-floating-filter-cell')) {
    expect(f.getAttribute('role')).toBe('gridcell');
    const filterRow = accessibleRowOf(f, container);
    expect(filterRow).not.toBeNull();
    expect(grid.contains(filterRow!)).toBe(true);
  }

  // Every aria-owns id exists.
  for (const r of container.querySelectorAll('[aria-owns]')) {
    for (const id of r.getAttribute('aria-owns')!.split(' ')) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  }

  // Synthetic scroll bars sit outside the grid element.
  const scrollbars = container.querySelectorAll('.gf-pane-vscrollbar, .gf-pane-hscrollbar');
  expect(scrollbars.length).toBeGreaterThan(0);
  for (const sb of scrollbars) expectScrollbarOutsideGrid(sb);

  // Every column header is a `columnheader`, the row-checkbox header included.
  expect(container.querySelectorAll('[role="columnheader"]')).toHaveLength(5);

  expectCellsDirectlyInRows(container);
}

describe('pinned panes: one accessible row per logical row', () => {
  for (const [pinName, pinnedColumns] of Object.entries(PINS)) {
    for (const [pathName, base] of Object.entries({ virtual: V, 'non-virtual': {} })) {
      it(`${pathName}, pinned ${pinName}`, () => {
        const { container } = renderGrid({ ...base, pinnedColumns } as GridConfig);

        expectOneRowPerLogicalRow(container);
      });
    }
  }

  it('the owner is the centre pane when only the right side is pinned', () => {
    const { container } = renderGrid({ pinnedColumns: PINS.right } as GridConfig);
    expect(container.querySelector('.gf-pane-center')?.getAttribute('role')).toBe('grid');
    expect(container.querySelector('.gf-pane-right')?.hasAttribute('role')).toBe(false);
  });

  it('the owner is the left pane when the left side is pinned', () => {
    const { container } = renderGrid({ pinnedColumns: PINS.both } as GridConfig);
    expect(container.querySelector('.gf-pane-left')?.getAttribute('role')).toBe('grid');
    expect(container.querySelector('.gf-pane-center')?.hasAttribute('role')).toBe(false);
  });

  for (const [pathName, base] of Object.entries({ virtual: V, 'non-virtual': {} })) {
    it(`${pathName}: two separately hydrated grids on one page do not share row ids`, async () => {
      // Each `hydrateRoot` numbers `useId` from the same start, so the ids also need the per-instance part.
      const cfg = { pinnedColumns: PINS.both } as GridConfig;
      const el = (
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{ ...base, ...cfg, selection: { row: 'multi', cell: 'single' } }}
          style={{ width: 800, height: 400 }}
        />
      );
      const hosts = [document.createElement('div'), document.createElement('div')];
      const roots: Root[] = [];
      for (const host of hosts) {
        host.innerHTML = renderToString(el);
        document.body.appendChild(host);
        await act(async () => {
          roots.push(hydrateRoot(host, el, { onRecoverableError: () => {} }));
        });
      }
      try {
        const ids = (c: HTMLElement) =>
          new Set(Array.from(c.querySelectorAll('[id]')).map((e) => e.id));
        const [a, b] = hosts.map(ids);
        expect(a!.size).toBeGreaterThan(0);
        expect([...a!].filter((id) => b!.has(id))).toEqual([]);
        for (const host of hosts) expectOneRowPerLogicalRow(host);
      } finally {
        act(() => roots.forEach((r) => r.unmount()));
        hosts.forEach((h) => h.remove());
      }
    });
  }

  it('two grids on one page do not share row ids', () => {
    const cfg = { pinnedColumns: PINS.both } as GridConfig;
    const a = renderGrid(cfg);
    const b = renderGrid(cfg);
    const ids = (c: HTMLElement) =>
      new Set(Array.from(c.querySelectorAll('[id]')).map((e) => e.id));
    const shared = [...ids(a.container)].filter((id) => ids(b.container).has(id));
    expect(shared).toEqual([]);
  });

  for (const [pathName, base] of Object.entries({ virtual: V, 'non-virtual': {} })) {
    it(`${pathName}, no pinned columns: the scroll container is the grid, every row a row`, () => {
      const { container } = renderGrid(base as GridConfig);
      const grid = container.querySelector('[role="grid"]');
      expect(grid?.classList.contains('gf-unified-scroll')).toBe(true);
      expect(container.querySelector('.gf-container')?.hasAttribute('role')).toBe(false);
      expect(container.querySelectorAll('[role="none"][id], [aria-owns]')).toHaveLength(0);
      expectCellsDirectlyInRows(container);
      for (const cell of container.querySelectorAll('[role="gridcell"][data-row-index]')) {
        expect(cell.closest('[role="row"]')).not.toBeNull();
      }
      const scrollbars = container.querySelectorAll('.gf-pane-vscrollbar, .gf-pane-hscrollbar');
      expect(scrollbars.length).toBeGreaterThan(0);
      for (const sb of scrollbars) expectScrollbarOutsideGrid(sb);
    });
  }
  for (const [pathName, base] of Object.entries({ virtual: V, 'non-virtual': {} })) {
    it(`${pathName}: changing the pinned sides re-renders the rows with the new owner`, () => {
      const view = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            ...base,
            pinnedColumns: PINS.left,
            selection: { row: 'multi', cell: 'single' },
          }}
          style={{ width: 800, height: 400 }}
        />
      );
      expectOneRowPerLogicalRow(view.container);
      for (const pinnedColumns of [PINS.both, PINS.right, PINS.left]) {
        view.rerender(
          <GridForge
            rows={rows}
            columns={columns}
            getCellValue={getCellValue}
            onCellChange={() => {}}
            config={{ ...base, pinnedColumns, selection: { row: 'multi', cell: 'single' } }}
            style={{ width: 800, height: 400 }}
          />
        );
        expectOneRowPerLogicalRow(view.container);
      }
    });
  }

  for (const [pathName, base] of Object.entries({ virtual: V, 'non-virtual': {} })) {
    for (const [pinName, pinnedColumns] of Object.entries({ none: undefined, both: PINS.both })) {
      it(`${pathName}, column virtualization, pinned ${pinName}: cells sit directly in their rows`, () => {
        const { container } = renderGrid({
          ...base,
          pinnedColumns,
          columnVirtualization: { enabled: true, overscan: 0, activationColumnCount: 1 },
        } as GridConfig);
        expectCellsDirectlyInRows(container);
      });
    }
  }
});
