/**
 * The pane-header height sync must re-run when a row is added or
 * removed inside a PINNED pane's header.
 *
 * The sync observes the three `.gf-pane-header` elements with
 * `childList` only. That matches the CENTRE pane, which renders
 * `PaneHeader variant="flex"`: its title row and floating-filter row are
 * direct children. The pinned panes use `variant="table"` and put their filter
 * row inside `<thead>`, so their `.gf-pane-header`'s direct children never
 * change and the observer never fires for them.
 *
 * The mutation is made directly on the pinned header here, so the test asserts
 * the observer's reach rather than any particular feature that mutates it.
 * jsdom lays nothing out: `offsetHeight` is modelled as 40px per header row.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const ROW_PX = 40;
let restore: (() => void) | undefined;

afterEach(() => {
  cleanup();
  restore?.();
  restore = undefined;
});

function stubHeaderHeights(): void {
  const prev = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.className?.toString().includes('gf-pane-header')) return 0;
      // One row per <tr> (table variant) or per direct child (flex variant).
      const rows = this.querySelectorAll('tr').length || this.children.length || 1;
      return rows * ROW_PX;
    },
  });
  restore = () => {
    if (prev) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', prev);
  };
}

interface Row {
  id: number;
  name: string;
  flag: string;
}
const rows: Row[] = [{ id: 1, name: 'n1', flag: 'f1' }];
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80, pinned: 'left' },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
  { id: 'flag', accessorKey: 'flag', header: 'Flag', size: 90, pinned: 'right' },
];

const headers = (c: HTMLElement) => [...c.querySelectorAll('.gf-pane-header')] as HTMLElement[];

function renderGrid() {
  return render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r, col) => (rows[r] as Record<string, unknown>)[col]}
      onCellChange={() => {}}
      config={{ pinning: { enabled: true } as any }}
    />
  );
}

describe('header sync sees changes inside a pinned pane', () => {
  it('re-syncs when a row is added inside a pinned pane’s <thead>', async () => {
    stubHeaderHeights();
    const { container } = renderGrid();

    const panes = headers(container);
    expect(panes.length).toBe(3);
    const before = panes.map((el) => el.style.minHeight);
    expect(before.every((h) => h === `${ROW_PX}px`)).toBe(true);

    // The pinned panes render a <table>; a filter row arrives inside <thead>,
    // which `childList` without `subtree` cannot see.
    const pinnedThead = panes
      .map((el) => el.querySelector('thead'))
      .find((t): t is HTMLTableSectionElement => t != null);
    expect(pinnedThead).toBeTruthy();

    await act(async () => {
      pinnedThead!.appendChild(document.createElement('tr'));
      await Promise.resolve();
    });

    // Pre-fix the observer never fired and every header stayed at one row.
    for (const el of headers(container)) {
      expect(el.style.minHeight).toBe(`${ROW_PX * 2}px`);
    }
  });

  it('re-syncs again when that row goes away', async () => {
    stubHeaderHeights();
    const { container } = renderGrid();
    const pinnedThead = headers(container)
      .map((el) => el.querySelector('thead'))
      .find((t): t is HTMLTableSectionElement => t != null)!;

    await act(async () => {
      pinnedThead.appendChild(document.createElement('tr'));
      await Promise.resolve();
    });
    expect(headers(container)[0].style.minHeight).toBe(`${ROW_PX * 2}px`);

    await act(async () => {
      pinnedThead.removeChild(pinnedThead.lastElementChild!);
      await Promise.resolve();
    });
    for (const el of headers(container)) {
      expect(el.style.minHeight).toBe(`${ROW_PX}px`);
    }
  });
});
