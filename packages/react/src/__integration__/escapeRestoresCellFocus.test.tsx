/**
 * After Escape cancels an edit, DOM focus must be back on the cell before the
 * next keypress. `afterCancelEdit` calls `focusCellDom`, but that function's "do not steal
 * focus from the active editor" guard reads `engineState.editingCell`, which is still the
 * cancelled cell at that moment (React has not re-rendered yet). The call was a no-op, the
 * editor input unmounted, focus fell to `document.body`, and the browser's next Shift+Tab
 * started from the removed input's position and landed on the cell itself — the "lost" press.
 *
 * In Chrome the built-in editor also ends the edit and unmounts its input inside its own Escape
 * handler, so the engine sees a detached target and `isEditing` false. jsdom keeps the
 * input mounted until the act() flush, so that order is covered in
 * `__tests__/unit/engine/keyboard.test.ts` ("Escape from an editor that already closed itself").
 */
import React from 'react';
import { flushSync } from 'react-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

interface Row { id: number; name: string; age: number }
const rows: Row[] = Array.from({ length: 5 }, (_, i) => ({ id: i, name: `n${i}`, age: i }));
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
  { id: 'age', accessorKey: 'age', header: 'Age', size: 80 },
];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];
const cellAt = (c: HTMLElement, row: number, col: string) =>
  c.querySelector(`[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`) as HTMLElement;

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

describe('Escape restores DOM focus to the cell', () => {
  for (const tabExitsGrid of [true, false]) {
    it(`Enter → Escape leaves document.activeElement on the cell (tabExitsGrid=${tabExitsGrid})`, async () => {
      const { container } = render(
        <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
          config={{ navigation: { tabExitsGrid }, editing: { enabled: true, activation: ['enter', 'double-click'] } }} />
      );
      const cell = cellAt(container, 1, 'name');
      act(() => { fireEvent.mouseDown(cell); fireEvent.mouseUp(cell); fireEvent.click(cell); cell.focus(); });
      act(() => { fireEvent.keyDown(cell, { key: 'Enter' }); });
      await flushFrames();
      const input = container.querySelector('[data-row-index="1"][data-column-id="name"] input') as HTMLElement;
      expect(input).not.toBeNull();
      // jsdom keeps `activeElement` on a removed node's ancestor instead of dropping to body,
      // so assert the restore call itself: after Escape, `.focus()` must be invoked on the cell.
      const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
      act(() => { fireEvent.keyDown(input, { key: 'Escape' }); });
      await flushFrames();
      expect(container.querySelector('[data-row-index="1"][data-column-id="name"] input')).toBeNull();
      const cellAfter = cellAt(container, 1, 'name');
      expect(focusSpy.mock.instances).toContain(cellAfter);
      expect(document.activeElement).toBe(cellAfter);
      focusSpy.mockRestore();
    });
  }
});

/**
 * The browser order. In Chrome the editor's Escape handler ends the edit and React
 * re-renders (microtask checkpoint between listeners) before the native event reaches the
 * grid's `document` listener, so the target is a detached input. The containment
 * guard must still treat it as this grid's key. A `document.body` listener calling `flushSync`
 * reproduces that flush in jsdom, outside `act()`.
 */
describe('Escape from a self-closed editor, browser order', () => {
  async function openEditor(container: HTMLElement, row: number, col: string, by: 'enter' | 'double-click' = 'enter') {
    const cell = cellAt(container, row, col);
    act(() => { fireEvent.mouseDown(cell); fireEvent.mouseUp(cell); fireEvent.click(cell); cell.focus(); });
    await flushFrames();
    act(() => {
      if (by === 'enter') fireEvent.keyDown(cell, { key: 'Enter' });
      else fireEvent.doubleClick(cell);
    });
    await flushFrames();
    const input = container.querySelector(
      `[data-row-index="${row}"][data-column-id="${col}"] input`
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    return input;
  }

  function escapeInBrowserOrder(input: HTMLInputElement, keyCode = 0): boolean {
    let detachedAtBody = false;
    const onBody = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      flushSync(() => {});
      detachedAtBody = !input.isConnected;
    };
    document.body.addEventListener('keydown', onBody);
    const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const prev = g.IS_REACT_ACT_ENVIRONMENT;
    g.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode, bubbles: true, cancelable: true }));
    } finally {
      g.IS_REACT_ACT_ENVIRONMENT = prev;
      document.body.removeEventListener('keydown', onBody);
    }
    return detachedAtBody;
  }

  for (const tabExitsGrid of [true, false]) {
    it(`focus goes back to the cell (tabExitsGrid=${tabExitsGrid})`, async () => {
      const { container } = render(
        <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
          config={{ navigation: { tabExitsGrid }, editing: { enabled: true, activation: ['enter'] } }} />
      );
      const input = await openEditor(container, 1, 'name');
      const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
      // Precondition: the scenario really is the detached-target order.
      expect(escapeInBrowserOrder(input)).toBe(true);
      await flushFrames();
      expect(container.querySelector('[data-row-index="1"][data-column-id="name"] input')).toBeNull();
      expect(focusSpy.mock.instances).toContain(cellAt(container, 1, 'name'));
      focusSpy.mockRestore();
    });
  }

  // Safari fires `compositionend` before the Escape that cancels a composition, so the
  // editor's own flag is already clear and it closes itself; the keydown reaches the grid with
  // keyCode 229. The composition guard must not stop the focus restore.
  it('Safari: Escape that ends a composition (keyCode 229) still puts focus back on the cell', async () => {
    const { container } = render(
      <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }} />
    );
    const input = await openEditor(container, 1, 'name');
    act(() => { fireEvent.compositionStart(input); fireEvent.compositionEnd(input); });
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    expect(escapeInBrowserOrder(input, 229)).toBe(true);
    await flushFrames();
    expect(container.querySelector('[data-row-index="1"][data-column-id="name"] input')).toBeNull();
    expect(focusSpy.mock.instances).toContain(cellAt(container, 1, 'name'));
    focusSpy.mockRestore();
  });

  it('does not move focus in a second grid on the page', async () => {
    const { container } = render(
      <div>
        <div data-testid="a">
          <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
            config={{ editing: { enabled: true, activation: ['enter', 'double-click'] } }} />
        </div>
        <div data-testid="b">
          <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
            config={{ editing: { enabled: true, activation: ['enter', 'double-click'] } }} />
        </div>
      </div>
    );
    const a = container.querySelector('[data-testid="a"]') as HTMLElement;
    const b = container.querySelector('[data-testid="b"]') as HTMLElement;
    // Give grid B a focused cell of its own first, so a leak would have a target.
    const bCell = cellAt(b, 2, 'age');
    act(() => { fireEvent.mouseDown(bCell); fireEvent.mouseUp(bCell); fireEvent.click(bCell); bCell.focus(); });
    // With grid B clicked first, Enter in grid A opens A's editor and B's does not open.
    expect(b.querySelector('.gf-cell input')).toBeNull();
    const aCell = cellAt(a, 1, 'name');
    act(() => {
      fireEvent.mouseDown(aCell);
      fireEvent.mouseUp(aCell);
      fireEvent.click(aCell);
      aCell.focus();
    });
    await flushFrames();
    act(() => {
      fireEvent.keyDown(aCell, { key: 'Enter' });
    });
    await flushFrames();
    expect(b.querySelector('.gf-cell input')).toBeNull();
    const input = a.querySelector(
      '[data-row-index="1"][data-column-id="name"] input'
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    expect(escapeInBrowserOrder(input)).toBe(true);
    await flushFrames();
    const focused = focusSpy.mock.instances as unknown as HTMLElement[];
    expect(focused).toContain(cellAt(a, 1, 'name'));
    expect(focused.some((el) => b.contains(el))).toBe(false);
    focusSpy.mockRestore();
  });
});

describe('Enter after clicking another grid, every render path', () => {
  const paths = [
    { name: 'non-virtual', count: 5, pinned: false },
    { name: 'virtual', count: 80, pinned: false },
    { name: 'non-virtual pinned', count: 5, pinned: true },
    { name: 'virtual pinned', count: 80, pinned: true },
  ];
  for (const p of paths) {
    it(`Enter in grid A after clicking grid B opens only A's editor, ${p.name}`, async () => {
      const data: Row[] = Array.from({ length: p.count }, (_, i) => ({
        id: i,
        name: `n${i}`,
        age: i,
      }));
      const cols: GridColumn<Row>[] = columns.map((c) =>
        p.pinned && c.id === 'id' ? { ...c, pinned: 'left' } : c
      );
      const get = (r: number, c: string) => (data[r] as unknown as Record<string, unknown>)[c];
      const grid = () => (
        <GridForge
          rows={data}
          columns={cols}
          getCellValue={get}
          onCellChange={() => {}}
          config={{ editing: { enabled: true, activation: ['enter', 'double-click'] } }}
        />
      );
      const { container } = render(
        <div>
          <div data-testid="a">{grid()}</div>
          <div data-testid="b">{grid()}</div>
        </div>
      );
      const a = container.querySelector('[data-testid="a"]') as HTMLElement;
      const b = container.querySelector('[data-testid="b"]') as HTMLElement;
      // Path proof: virtual renders fewer row indexes than it has rows; pinned puts `id` in the left pane.
      const rowIndexes = new Set(
        [...a.querySelectorAll('[data-row-index]')].map((el) => el.getAttribute('data-row-index'))
      );
      if (p.count === 80) expect(rowIndexes.size).toBeLessThan(80);
      else expect(rowIndexes.size).toBe(5);
      expect(a.querySelector('.gf-pane-left [data-column-id="id"]') != null).toBe(p.pinned);

      const bCell = cellAt(b, 2, 'age');
      act(() => {
        fireEvent.mouseDown(bCell);
        fireEvent.mouseUp(bCell);
        fireEvent.click(bCell);
        bCell.focus();
      });
      expect(b.querySelector('.gf-cell input')).toBeNull();
      const aCell = cellAt(a, 1, 'name');
      act(() => {
        fireEvent.mouseDown(aCell);
        fireEvent.mouseUp(aCell);
        fireEvent.click(aCell);
        aCell.focus();
      });
      await flushFrames();
      act(() => {
        fireEvent.keyDown(aCell, { key: 'Enter' });
      });
      await flushFrames();
      expect(b.querySelector('.gf-cell input')).toBeNull();
      expect(a.querySelector('[data-row-index="1"][data-column-id="name"] input')).not.toBeNull();
    });
  }
});
