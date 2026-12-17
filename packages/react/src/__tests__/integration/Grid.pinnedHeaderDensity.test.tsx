/**
 * Integration tests — pinned header taller than the centre header at compact density
 * (Path 4: non-virtual + pinned).
 *
 * Tests 1, 3 and 5.
 *
 * A table row's `height` is only a floor, so the pinned `<table>` title row is a flex box
 * (`gf-header-title-row`) whose inline `titleRowHeight` is exact, like the centre div row. jsdom
 * does no layout: tests 1 and 3 check the DOM contract (class, role, inline height), test 5 the
 * computed `display` with the package CSS injected. Pixel heights are proven in the browser
 * (record, Verification Steps).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

type Density = 'compact' | 'standard' | 'comfortable';

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

// F1: `a` pinned left, `c` pinned right, every column with a header filter.
const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 120, pinned: 'left', headerFilter: true },
  { id: 'b', accessorKey: 'b', header: 'B', size: 120, headerFilter: true },
  { id: 'c', accessorKey: 'c', header: 'C', size: 120, pinned: 'right', headerFilter: true },
];

const rows: Row[] = Array.from({ length: 3 }, (_, i) => ({
  id: i,
  a: `a${i}`,
  b: `b${i}`,
  c: `c${i}`,
}));

const TITLE_ROWS = '.gf-pane-header thead > tr:not(.gf-floating-filter-row)';

async function renderF1(density: Density) {
  const utils = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r, cid) => (rows[r] as unknown as Record<string, unknown>)?.[cid]}
      onCellChange={() => {}}
      config={{ density }}
      style={{ width: 800, height: 400 }}
    />
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  const { container } = utils;
  // Path 4 proof: three panes, and the last row is mounted in the centre pane.
  const left = container.querySelector('.gf-pane-left') as HTMLElement;
  const center = container.querySelector('.gf-pane-center') as HTMLElement;
  const right = container.querySelector('.gf-pane-right') as HTMLElement;
  expect(left).toBeTruthy();
  expect(center).toBeTruthy();
  expect(right).toBeTruthy();
  expect(center.querySelector('[data-row-index="2"] [role="gridcell"]')).toBeTruthy();
  return { container, left, center, right };
}

describe('pinned header rows (Path 4)', () => {
  it.each([
    ['compact', '32px'],
    ['standard', '40px'],
    ['comfortable', '52px'],
  ] as const)(
    'pinned title rows are exact-height flex rows at each density (Path 4): %s',
    async (density, height) => {
      const { left, center, right } = await renderF1(density);

      const centerTitle = center.querySelector(
        '.gf-pane-header [role="none"][id]:not(.gf-floating-filter-row)'
      ) as HTMLElement;
      expect(centerTitle).toBeTruthy();
      expect(centerTitle.style.height).toBe(height);

      for (const pane of [left, right]) {
        const titleRows = Array.from(pane.querySelectorAll<HTMLElement>(TITLE_ROWS));
        expect(titleRows.length).toBeGreaterThan(0);
        for (const tr of titleRows) {
          expect(tr.tagName).toBe('TR');
          expect(tr.classList.contains('gf-header-title-row')).toBe(true);
          // The left pane's row is the accessible row; the right pane's part is owned by it.
          expect(tr.getAttribute('role')).toBe(pane === left ? 'row' : 'none');
          expect(tr.style.height).toBe(height);
          expect(tr.style.height).toBe(centerTitle.style.height);
        }
      }
    }
  );

  it.each(['compact', 'standard', 'comfortable'] as const)(
    'pinned filter rows keep the one-row structure and the centre row keeps no inline height: %s',
    async (density) => {
      const { left, center, right } = await renderF1(density);

      for (const pane of [left, right]) {
        const filterRow = pane.querySelector('tr.gf-floating-filter-row') as HTMLElement;
        expect(filterRow).toBeTruthy();
        expect(filterRow.getAttribute('role')).toBe(pane === left ? 'row' : 'none');
      }

      const centerFilter = center.querySelector('.gf-floating-filter-row') as HTMLElement;
      expect(centerFilter).toBeTruthy();
      expect(centerFilter.tagName).toBe('DIV');
      expect(centerFilter.style.height).toBe('');
    }
  );

  describe('with the package CSS loaded', () => {
    const styleEls: HTMLStyleElement[] = [];

    afterEach(() => {
      for (const el of styleEls.splice(0)) el.remove();
    });

    it('computed display of the pinned title row', async () => {
      for (const file of ['base.css', 'headerFilter.css']) {
        const el = document.createElement('style');
        el.textContent = readFileSync(resolve(__dirname, '../../styles', file), 'utf8');
        document.head.appendChild(el);
        styleEls.push(el);
      }

      const { left, right } = await renderF1('compact');

      for (const pane of [left, right]) {
        const titleRow = pane.querySelector(TITLE_ROWS) as HTMLElement;
        expect(titleRow).toBeTruthy();
        expect(getComputedStyle(titleRow).display).toBe('flex');

        const filterRow = pane.querySelector('tr.gf-floating-filter-row') as HTMLElement;
        expect(filterRow).toBeTruthy();
        expect(getComputedStyle(filterRow).display).toBe('flex');
      }
    });
  });
});
