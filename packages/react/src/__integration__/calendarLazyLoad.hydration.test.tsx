/**
 * The server markup of the inline date filter row hydrates without a mismatch (hydration half of the SSR
 * coverage; pattern of `watermark-localhost-hydration.test.tsx`).
 *
 * The portal root is switched off for the server render (a real server has no document, so the
 * popper portal renders `null`) and stays off during hydration. A client-side `createPortal` during
 * hydration is a hydration error on its own, whether or not the calendar loads lazily (the shell renders the
 * same `popperContainer`): that is a separate, pre-existing defect.
 * With the portal off on both sides, this test checks the shell's markup.
 *
 * Red before Implementation: `../datePicker/calendarLoader` (via `calendarTestUtils`) does not exist
 * (module not found).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { libraryPending, restorePreload } from '../datePicker/__tests__/calendarTestUtils';

const portal = vi.hoisted(() => ({ off: false }));
vi.mock('../overlay/getPortalRoot', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../overlay/getPortalRoot')>();
  return {
    ...actual,
    getGridForgePortalRoot: (doc?: Document) =>
      portal.off ? null : actual.getGridForgePortalRoot(doc),
  };
});

interface Row {
  name: string;
  birthDate: Date;
}

const ROWS: Row[] = [
  { name: 'A', birthDate: new Date(1990, 4, 15) },
  { name: 'B', birthDate: new Date(1985, 10, 20) },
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
];

const grid = () => (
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

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(async () => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  portal.off = false;
  vi.restoreAllMocks();
  cleanup();
  await restorePreload();
});

describe('hydration of the shell markup', () => {
  it('hydrates with no recoverable error and no hydration warning, and loads nothing', () => {
    const lib = libraryPending();
    portal.off = true; // server render and hydration
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = renderToString(grid());
    quiet.mockRestore();
    expect(html).toContain('react-datepicker__input-container');

    const consoleErrors = vi.spyOn(console, 'error');
    host = document.createElement('div');
    document.body.appendChild(host);
    host.innerHTML = html;
    const recoverable: unknown[] = [];
    act(() => {
      root = hydrateRoot(host!, grid(), {
        onRecoverableError: (e: unknown) => recoverable.push(e),
      });
    });
    expect(recoverable.map(String)).toEqual([]);
    const hydrationWarnings = consoleErrors.mock.calls
      .map((c) => String(c[0]))
      .filter((m) => /hydrat|did not match/i.test(m));
    expect(hydrationWarnings).toEqual([]);
    expect(host.querySelector('input.gf-datepicker-input')).not.toBeNull();
    expect(lib.importer).not.toHaveBeenCalled();
  });
});
