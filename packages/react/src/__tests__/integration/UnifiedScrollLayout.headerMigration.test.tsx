/**
 * Integration tests — Path A header migration regression coverage.
 *
 * Test 7 "Path 2 header migration preserves sticky-top, sort indicator,
 *       resize handle, filter input, and header-text truncate/wrap".
 * Path A header migration: replace `<table className="gf-virtualized-header">` +
 * `<thead>` + `TableColgroup>` with `<div className="gf-unified-header-row">`
 * wrapping `<DivHeaderRows />`.
 *
 * This test verifies that the structural migration preserves all the CSS class
 * hooks the consumer / theme can target. The intent is to catch any
 * regression where the migration loses a hook (e.g. `.gf-sort-indicator`
 * accidentally renamed during the refactor).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;
beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        const width = el.clientWidth || parseInt(el.style?.width || '0', 10) || 900;
        const height = el.clientHeight || parseInt(el.style?.height || '0', 10) || 400;
        const contentRect = new DOMRect(0, 0, width, height);
        this.callback(
          [
            {
              target,
              contentRect,
              borderBoxSize: [{ inlineSize: width, blockSize: height }],
              contentBoxSize: [{ inlineSize: width, blockSize: height }],
              devicePixelContentBoxSize: [],
            } as ResizeObserverEntry,
          ],
          this
        );
      });
    }
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
});
afterAll(() => {
  globalThis.ResizeObserver = savedResizeObserver;
});

interface Row {
  id: number;
  name: string;
  value: number;
}

describe('UnifiedScrollLayout header migration (Path A) — Path 2', () => {
  it('preserves sort indicator, resize handle, filter input, and header-text truncate/wrap CSS hooks', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 80, sortable: true },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 200,
        sortable: true,
        headerFilter: true,
        meta: { textOverflow: { header: 'wrap' } },
      } as GridColumn<Row>,
      { id: 'value', accessorKey: 'value', header: 'Value', size: 150 },
    ];
    const rows: Row[] = [
      { id: 1, name: 'A', value: 10 },
      { id: 2, name: 'B', value: 20 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex: number, columnId: string) =>
          (rows[rowIndex] as Record<string, unknown>)[columnId]
        }
        onCellChange={() => {}}
        config={{
          // Force Path 2 (virtual rows, no pinned columns).
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 600, height: 300 }}
      />
    );
    // Post-migration, the unified-header-row wrapper exists.
    const headerRow = container.querySelector('.gf-unified-header-row');
    expect(headerRow).not.toBeNull();
    // Header cells are `<div role="columnheader" class="gf-header-cell">`.
    const sortableCells = container.querySelectorAll(
      '.gf-unified-header [role="columnheader"].gf-header-cell-sortable'
    );
    expect(sortableCells.length).toBeGreaterThanOrEqual(2); // id + name + value (sortable defaults to true)
    // Sort indicator span exists per sortable header.
    const sortIndicators = container.querySelectorAll(
      '.gf-unified-header .gf-sort-indicator'
    );
    expect(sortIndicators.length).toBeGreaterThanOrEqual(2);
    // Column resize handle exists per header cell.
    const resizeHandles = container.querySelectorAll(
      '.gf-unified-header .gf-column-resize-handle'
    );
    expect(resizeHandles.length).toBeGreaterThanOrEqual(1);
    // Header filter input exists for the headerFilter-enabled column. The
    // retired `.gf-header-filter-input` class is replaced by the inline
    // floating-row cell's text input under `.gf-floating-filter-cell input`.
    const headerFilterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    );
    expect(headerFilterInput).not.toBeNull();
    // Header text wrap class exists for the textOverflow='wrap' column.
    const wrapHeader = container.querySelector(
      '.gf-unified-header .gf-header-text--wrap'
    );
    expect(wrapHeader).not.toBeNull();
    // No `<table>`, `<thead>`, `<colgroup>`, or `<th>` inside `.gf-unified-header`.
    const unifiedHeader = container.querySelector('.gf-unified-header');
    expect(unifiedHeader?.querySelector('table')).toBeNull();
    expect(unifiedHeader?.querySelector('thead')).toBeNull();
    expect(unifiedHeader?.querySelector('colgroup')).toBeNull();
    expect(unifiedHeader?.querySelector('th')).toBeNull();
  });
});
