/**
 * A resizable header's accessible name is its header text (the resize handle is
 * pointer-only, so it is `aria-hidden` and its old "Resize column <id>" label is gone).
 * All four render paths, with the grid-level custom renderers off and on (`renderHeader` +
 * `renderCell` props, as the playground's Custom renderers toggle passes them). With them on, the
 * header name must be the renderer's own text (`⚙ ID`), which proves the renderer ran.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, within } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

afterEach(() => cleanup());

type Row = { id: number; updatedAt: string };
const rows: Row[] = Array.from({ length: 5 }, (_, i) => ({
  id: i,
  updatedAt: `2026-11-0${i + 1}`,
}));

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'updatedAt', accessorKey: 'updatedAt', header: 'Updated', size: 120 },
];
const LABELS: Record<string, string> = { id: 'ID', updatedAt: 'Updated' };

// Same shape as the playground's Custom renderers (src/dev/playground/App.tsx).
const renderHeader = ({ column }: { column?: { id?: string } }) => (
  <span data-testid="custom-header">⚙ {LABELS[column?.id ?? ''] ?? column?.id}</span>
);
const renderCell = ({ value }: { value: unknown }) => (
  <span data-testid="custom-cell">{String(value ?? '')}</span>
);

const PATHS: [string, GridConfig<Row>][] = [
  [
    'Path 1 (virtual + pinned)',
    { virtualization: { enabled: true }, layout: { rowHeight: 32 }, pinnedColumns: { left: ['id'] } },
  ],
  ['Path 2 (virtual)', { virtualization: { enabled: true }, layout: { rowHeight: 32 } }],
  ['Path 3 (non-virtual)', {}],
  ['Path 4 (non-virtual + pinned)', { pinnedColumns: { left: ['id'] } }],
];

describe.each(PATHS)('%s', (_label, config) => {
  it.each([false, true])(
    'each resizable header is named by its header text, never the resize label (custom renderers %s)',
    (custom) => {
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          renderHeader={custom ? renderHeader : undefined}
          renderCell={custom ? renderCell : undefined}
          getCellValue={(r: number, c: string) => (rows[r] as Record<string, unknown>)?.[c]}
          onCellChange={() => {}}
          config={{ ...config, columnResize: { enabled: true }, contextMenu: { enabled: false } }}
          style={{ width: 400, height: 300 }}
        />
      );
      const view = within(container);
      const name = (text: string) => (custom ? `⚙ ${text}` : text);
      expect(view.getAllByRole('columnheader', { name: name('ID') }).length).toBeGreaterThan(0);
      expect(view.getAllByRole('columnheader', { name: name('Updated') }).length).toBeGreaterThan(
        0
      );
      if (custom) expect(view.getAllByTestId('custom-cell').length).toBeGreaterThan(0);
      expect(view.queryAllByRole('columnheader', { name: /resize/i })).toHaveLength(0);
      // The handle is still there for the pointer, hidden from assistive tech.
      const handles = container.querySelectorAll('[data-resize-handle]');
      expect(handles.length).toBeGreaterThanOrEqual(2);
      handles.forEach((h) => {
        expect(h.getAttribute('aria-hidden')).toBe('true');
        expect(h.hasAttribute('aria-label')).toBe(false);
        expect(h.hasAttribute('role')).toBe(false);
      });
    }
  );
});
