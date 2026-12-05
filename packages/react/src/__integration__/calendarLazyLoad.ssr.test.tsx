/**
 * @vitest-environment node
 *
 * Server render of a grid with date columns and the inline date filter row: the shell renders, nothing
 * loads, and it hydrates cleanly. The hydration half is `calendarLazyLoad.hydration.test.tsx` (jsdom).
 *
 * Node environment, not jsdom: in jsdom `getGridForgePortalRoot()` finds a `document` and the
 * popper portal would call `createPortal`, which `renderToString` rejects. On a real server there is no
 * document and the portal renders `null`, as here.
 *
 * Red before Implementation: `../datePicker/calendarLoader` (via `calendarTestUtils`) does not exist
 * (module not found).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { libraryPending, restorePreload } from '../datePicker/__tests__/calendarTestUtils';

interface Row {
  name: string;
  birthDate: Date;
  updatedAt: Date;
}

const ROWS: Row[] = [
  { name: 'A', birthDate: new Date(1990, 4, 15), updatedAt: new Date(2024, 0, 10, 14, 30) },
  { name: 'B', birthDate: new Date(1985, 10, 20), updatedAt: new Date(2024, 1, 1, 9, 15) },
];

const COLUMNS: GridColumn<Row>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120 } as GridColumn<Row>,
  {
    id: 'birthDate',
    accessorKey: 'birthDate',
    header: 'Birth Date',
    size: 140,
    headerFilter: true,
    meta: { format: { type: 'date' } },
  } as GridColumn<Row>,
  {
    id: 'updatedAt',
    accessorKey: 'updatedAt',
    header: 'Updated',
    size: 200,
    headerFilter: true,
    meta: { format: { type: 'datetime' } },
  } as GridColumn<Row>,
];

function ssrGrid(): React.ReactElement {
  return (
    <GridForge
      rows={ROWS}
      columns={COLUMNS}
      getCellValue={(rowIndex: number, columnId: string) =>
        (ROWS[rowIndex] as unknown as Record<string, unknown>)[columnId]
      }
      onCellChange={() => {}}
      style={{ height: 300 }}
      config={{
        formatting: { defaultLocale: 'en-US' },
        headerFilter: { enabled: true, layout: 'inline' },
      }}
    />
  );
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

afterEach(async () => {
  vi.restoreAllMocks();
  await restorePreload();
});

describe('SSR: the inline date filter row renders the shell and loads nothing', () => {
  it('library absent: one shell input per date filter input, importer never called', () => {
    expect(typeof document).toBe('undefined');
    const lib = libraryPending();
    const html = renderToString(ssrGrid());
    expect(count(html, 'react-datepicker__input-container')).toBe(2);
    expect(count(html, 'gf-datepicker-input')).toBe(2);
    expect(lib.importer).not.toHaveBeenCalled();
  });

  it('library already loaded in this process: the server snapshot still renders the shell (L7)', async () => {
    await restorePreload();
    const html = renderToString(ssrGrid());
    expect(count(html, 'react-datepicker__input-container')).toBe(2);
    expect(html).not.toContain('react-datepicker-popper');
  });
});
