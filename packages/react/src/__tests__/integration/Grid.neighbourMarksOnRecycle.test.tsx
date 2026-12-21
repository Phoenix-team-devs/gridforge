/**
 * The focus-NEIGHBOUR marks (`gf-cell-above-focused` /
 * `gf-cell-left-of-focused`) were written on focus changes only. A pool
 * advance recycled the marked `.gf-cell` for another row and the mark rode along, so
 * thin blue top/left lines showed on rows that neighbour nothing. Path 2 (virtual
 * rows, unpinned) and Path 1 (virtual rows, pinned).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

const rows = Array.from({ length: 300 }, (_, r) => ({ id: r }));
const gcv = (r: number, c: string) => `${c}:${r}`;
const col = (id: string, pinned?: 'left' | 'right'): GridColumn<any> => ({
  id,
  accessorKey: id,
  header: id,
  size: 100,
  ...(pinned ? { pinned } : {}),
});

function marks(container: HTMLElement, cls: string): string[] {
  return Array.from(container.querySelectorAll(`.${cls}`)).map((el) => {
    const w = el.closest('[data-column-id]') as HTMLElement;
    return `${w.getAttribute('data-row-index')}/${w.getAttribute('data-column-id')}`;
  });
}

function run(columns: GridColumn<any>[], config: Record<string, unknown> = {}) {
  const { container } = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={gcv}
      onCellChange={() => {}}
      config={{
        virtualization: { enabled: true }, layout: { rowHeight: 40 },
        selection: { cell: 'multi' },
        contextMenu: { enabled: false },
        ...config,
      }}
      style={{ width: 800, height: 400 }}
    />
  );
  const cell = container.querySelector('[data-row-index="1"][data-column-id="b"] .gf-cell')!;
  fireEvent.mouseDown(cell, { button: 0 });
  fireEvent.click(cell);
  expect(marks(container, 'gf-cell-above-focused')).toEqual(['0/b']);
  expect(marks(container, 'gf-cell-left-of-focused')).toEqual(['1/a']);

  // Path 2 scrolls the section; Path 1 scrolls the centre pane.
  const scroller = (container.querySelector('.gf-pane-center') ??
    container.querySelector('.gf-scrollable-section')) as HTMLElement;
  for (const top of [120, 200, 320, 480, 800]) {
    act(() => {
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    });
    // Rows 0 and 1 have left the pool: no mark anywhere, never on a recycled row.
    for (const m of [
      ...marks(container, 'gf-cell-above-focused'),
      ...marks(container, 'gf-cell-left-of-focused'),
    ]) {
      expect(['0/b', '1/a']).toContain(m);
    }
  }
  // Back to the top: the real neighbours get their marks again.
  act(() => {
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);
  });
  expect(marks(container, 'gf-cell-above-focused')).toEqual(['0/b']);
  expect(marks(container, 'gf-cell-left-of-focused')).toEqual(['1/a']);
}

describe('focus-neighbour marks on recycled virtual rows', () => {
  it('Path 2 (unpinned): marks stay on the real neighbours while the pool advances', () => {
    run(['a', 'b', 'c', 'd'].map((id) => col(id)));
  });

  it('Path 1 (pinned): same, across panes', () => {
    run([col('a'), col('b'), col('c'), col('d', 'right')]);
  });

  it('starting an edit clears the pool targets, so a scroll cannot bring the marks back', async () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={['a', 'b', 'c', 'd'].map((id) => col(id))}
        getCellValue={gcv}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 40 },
          selection: { cell: 'multi' },
          contextMenu: { enabled: false },
          editing: { enabled: true, mode: 'inline', activation: ['double-click'] },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    const cell = container.querySelector('[data-row-index="1"][data-column-id="b"] .gf-cell')!;
    fireEvent.mouseDown(cell, { button: 0 });
    fireEvent.click(cell);
    expect(container.querySelector('[data-gf-focus-above]')).not.toBeNull();
    expect(container.querySelector('[data-gf-focus-left-of]')).not.toBeNull();

    await act(async () => {
      fireEvent.doubleClick(cell);
      await Promise.resolve();
    });
    expect(container.querySelector('input, textarea')).not.toBeNull();
    expect(container.querySelector('[data-gf-focus-above]')).toBeNull();
    expect(container.querySelector('[data-gf-focus-left-of]')).toBeNull();

    const scroller = container.querySelector('.gf-scrollable-section') as HTMLElement;
    for (const top of [400, 0]) {
      act(() => {
        scroller.scrollTop = top;
        fireEvent.scroll(scroller);
      });
    }
    expect(marks(container, 'gf-cell-above-focused')).toEqual([]);
    expect(marks(container, 'gf-cell-left-of-focused')).toEqual([]);
  });
});
