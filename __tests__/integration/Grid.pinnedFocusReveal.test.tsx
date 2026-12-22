import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * A cell cut off by a pinned column is revealed whole when focus reaches it without a pointer
 * (a screen reader moving its cursor, Tab). A pointer press leaves a partly visible cell where it
 * is. JSDOM has no layout, so the rects are mocked and the outcome is the centre pane's scrollLeft.
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  a: string;
  b: string;
}
const rows: Row[] = Array.from({ length: 5 }, (_, i) => ({ id: i, a: `a${i}`, b: `b${i}` }));
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];

const rect = (left: number, right: number): DOMRect =>
  ({
    left,
    right,
    top: 0,
    bottom: 30,
    width: right - left,
    height: 30,
    x: left,
    y: 0,
    toJSON() {},
  }) as DOMRect;

function setup(
  side: 'left' | 'right' | 'both' | 'none' = 'left',
  columnId = 'a',
  hostRect?: DOMRect,
  extra: Record<string, unknown> = {},
  cols: GridColumn<Row>[] = columns
) {
  const view = render(
    <GridForge
      rows={rows}
      columns={cols}
      {...extra}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={
        side === 'none'
          ? {}
          : {
              pinnedColumns:
                side === 'both'
                  ? { left: ['id'], right: ['b'] }
                  : side === 'left'
                    ? { left: ['id'] }
                    : { right: ['b'] },
            }
      }
      style={{ width: 400, height: 200 }}
    />
  );
  const centre = view.container.querySelector(
    side === 'none' ? '.gf-unified-scroll' : '.gf-pane-center'
  ) as HTMLElement;
  const host = view.container.querySelector(
    `[data-row-index="1"][data-column-id="${columnId}"]`
  ) as HTMLElement;
  const cell = host.querySelector('.gf-cell') as HTMLElement;
  expect(centre).not.toBeNull();
  // Centre pane spans 80..400 on screen. Left: column A sticks out 40px past the left edge.
  // Right: it sticks out 40px past the right edge (the wide pinned pane is outside the centre pane).
  vi.spyOn(centre, 'getBoundingClientRect').mockReturnValue(rect(80, 400));
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(
    hostRect ?? (side === 'right' ? rect(360, 440) : rect(40, 140))
  );
  centre.scrollLeft = 40;
  return { centre, cell };
}

// Two animation frames: the reveal is scheduled with requestAnimationFrame, so by then it has run or never will.
const frames = () =>
  act(
    async () =>
      void (await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r()))
      ))
  );

describe('focus without a pointer reveals a cell cut off by a pinned column', () => {
  it('scrolls the centre pane so the whole cell is visible', async () => {
    const { centre, cell } = setup();
    act(() => void fireEvent.focus(cell));
    await waitFor(() => expect(centre.scrollLeft).toBe(0));
  });

  it('does the same when the cell is cut off on the right', async () => {
    const { centre, cell } = setup('right');
    act(() => void fireEvent.focus(cell));
    await waitFor(() => expect(centre.scrollLeft).toBeGreaterThan(40));
  });

  it('does not scroll the centre pane for a cell that lives in the pinned pane', async () => {
    const { centre, cell } = setup('left', 'id');
    act(() => void fireEvent.focus(cell));
    await frames();
    expect(centre.scrollLeft).toBe(40);
  });

  it('schedules no reveal for a pinned-pane cell, same as for a wholly visible one', async () => {
    const countFrames = async (columnId: string, hostRect: DOMRect) => {
      cleanup();
      const { cell } = setup('left', columnId, hostRect);
      const spy = vi.spyOn(window, 'requestAnimationFrame');
      act(() => void fireEvent.focus(cell));
      await frames();
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const pinnedPartly = await countFrames('id', rect(40, 140));
    const centreWhole = await countFrames('a', rect(100, 200));
    expect(pinnedPartly).toBe(centreWhole);
  });

  it('keeps the old behaviour in a grid without pinned columns', async () => {
    const countFrames = async (hostRect: DOMRect) => {
      cleanup();
      const { cell } = setup('none', 'a', hostRect);
      const spy = vi.spyOn(window, 'requestAnimationFrame');
      act(() => void fireEvent.focus(cell));
      await frames();
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    // Partly visible and wholly visible give the same result: nothing is scheduled for either.
    expect(await countFrames(rect(40, 140))).toBe(await countFrames(rect(100, 200)));
  });

  it('leaves a partly visible cell in place when a pointer pressed it', async () => {
    const { centre, cell } = setup();
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.focus(cell);
    });
    await frames();
    expect(centre.scrollLeft).toBe(40);
  });

  it.each([
    ['left', 'left', rect(40, 140)],
    ['right', 'right', rect(360, 440)],
    ['both', 'left', rect(40, 140)],
    ['both', 'right', rect(360, 440)],
  ] as const)(
    'reveals the whole tracked cell when Tab leaves the header into the body (pinned %s, cut at the %s)',
    async (side, cutSide, hostRect) => {
      const { centre, cell } = setup(side, 'a', hostRect);
      // The engine tracks this cell, then focus moves to the last header stop and the pane is scrolled.
      act(() => void fireEvent.focus(cell));
      await frames();
      const headers = Array.from(
        centre.ownerDocument.querySelectorAll<HTMLElement>('.gf-header-cell')
      ).filter((h) => h.tabIndex === 0);
      const lastHeader = headers[headers.length - 1] as HTMLElement;
      act(() => lastHeader.focus());
      centre.scrollLeft = 40;
      act(() => void fireEvent.keyDown(lastHeader, { key: 'Tab' }));
      await frames();
      if (cutSide === 'left') await waitFor(() => expect(centre.scrollLeft).toBe(0));
      else await waitFor(() => expect(centre.scrollLeft).toBeGreaterThan(40));
    }
  );

  // A control that stops mousedown (the built-in checkbox cell, an app's own renderCell control)
  // still gets its focus from the pointer: a reveal between press and release loses the click.
  const booleanColumns = columns.map((c) =>
    c.id === 'a' ? { ...c, meta: { format: { type: 'boolean' } } } : c
  ) as GridColumn<Row>[];
  const stopper = {
    renderCell: () => (
      <button type="button" onMouseDown={(e) => e.stopPropagation()}>
        app
      </button>
    ),
  };

  it.each([
    ['built-in checkbox', 'left', 'input[type="checkbox"]', {}, booleanColumns],
    ['built-in checkbox', 'right', 'input[type="checkbox"]', {}, booleanColumns],
    ['renderCell control', 'left', 'button', stopper, columns],
    ['renderCell control', 'right', 'button', stopper, columns],
  ] as const)(
    'leaves the cell in place when a %s that stops mousedown is pressed (pinned %s)',
    async (_name, side, selector, extra, cols) => {
      const { centre, cell } = setup(side, 'a', undefined, extra, cols);
      const control = cell.querySelector(selector) as HTMLElement;
      expect(control).not.toBeNull();
      act(() => {
        fireEvent.mouseDown(control, { button: 0, detail: 1 });
        fireEvent.focus(control);
      });
      await frames();
      expect(centre.scrollLeft).toBe(40);
    }
  );
});
