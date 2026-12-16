import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { installRectMocksAuto, dispatchPointerDrag } from './test-utils/column-reorder-harness';

/**
 * Pinned-boundary semantics (spec tests #34–#37 + Observation #1 split):
 *
 * Per Observation #1, test #36 ("right-pane crossings behave symmetrically")
 * is split into two discrete tests (36a center → right; 36b right → center),
 * and a sixth case "right-pinned → left-pinned cross-pinned-pane" is added.
 *
 * jsdom-limited: PointerEvent is unavailable; we synthesize via MouseEvent.
 *
 * Pane and header rects are mocked via `installRectMocksAuto` from the
 * shared harness; the harness derives header coordinates from the pin
 * configuration so pointer x-values resolve to the intended pane and
 * indicator target.
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

const rows: Row[] = [
  { id: 1, a: 'a1', b: 'b1', c: 'c1' },
  { id: 2, a: 'a2', b: 'b2', c: 'c2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
  { id: 'c', accessorKey: 'c', header: 'C', size: 100 },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

type Pane = 'left' | 'center' | 'right';

/**
 * Header ids of one pane, left to right. With no pinned column the
 * grid leaves the three-pane layout, so 'center' falls back to every header in
 * the container. A missing pinned pane reads as `[]`.
 */
function paneIds(container: HTMLElement, pane: Pane): string[] {
  const root =
    container.querySelector<HTMLElement>(`.gf-pane-${pane}`) ??
    (pane === 'center' && !container.querySelector('.gf-pane-row') ? container : null);
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>('.gf-header-cell[data-column-id]'))
    .map((el) => el.getAttribute('data-column-id') ?? '')
    .filter((id) => id !== '__gf_row_select__');
}

describe('column-reorder-pinned', () => {
  it('dropping unpinned column into left pane adds it to pinnedColumns.left, pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, leftPinned: ['a'] });
    // Drag center 'b' to the left pane (clientX in 'a's left half).
    // 'a' is mocked at [-100, 0] with mid -50; clientX=-150 < -50 resolves to
    // "drop before a" → idx 0 → new order [b, a, c] (b auto-pinned to left).
    dispatchPointerDrag(container, 'b', -150, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line.
    expect(paneIds(container, 'left')).toEqual(['b', 'a']);
    expect(paneIds(container, 'center')).toEqual(['c']);
  });

  it('dropping left-pinned column into center pane removes it from pinnedColumns.left, pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a', 'b'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, leftPinned: ['a', 'b'] });
    // Drag left-pinned 'b' to the center pane. center contains only 'c'
    // (mocked at [0, 100] with mid 50). clientX=50 lands exactly on the
    // midpoint → drop AFTER c → target idx 3 → new order [a, c, b] (b
    // auto-unpinned).
    dispatchPointerDrag(container, 'b', 50, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line.
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b']);
  });

  it('right-pane crossings — center → right adds to pinnedColumns.right (Observation #1 split), pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { right: ['c'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, rightPinned: ['c'] });
    dispatchPointerDrag(container, 'b', 250, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line (250 = c's midpoint, drops after c).
    expect(paneIds(container, 'center')).toEqual(['a']);
    expect(paneIds(container, 'right')).toEqual(['c', 'b']);
  });

  it('right-pane crossings — right → center removes from pinnedColumns.right (Observation #1 split), pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { right: ['b', 'c'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, rightPinned: ['b', 'c'] });
    // Drag right-pinned 'b' (initially in right pane) into center.
    // Center has only 'a' (mocked at [0, 100] with mid 50). clientX=25 lies
    // in 'a's left half → drop before a → idx 0 → new order [b, a, c].
    dispatchPointerDrag(container, 'b', 25, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line.
    expect(paneIds(container, 'center')).toEqual(['b', 'a']);
    expect(paneIds(container, 'right')).toEqual(['c']);
  });

  it('cross-pinned-pane drag (left → right) updates both pinnedColumns sets, pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'], right: ['c'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, {
      columns,
      leftPinned: ['a'],
      rightPinned: ['c'],
    });
    // Drag left-pinned 'a' to the right pane.
    dispatchPointerDrag(container, 'a', 600, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line.
    expect(container.querySelector('.gf-pane-left')).toBeNull();
    expect(paneIds(container, 'center')).toEqual(['b']);
    expect(paneIds(container, 'right')).toEqual(['c', 'a']);
  });

  it('Pinned-boundary — single left-pinned column dragged to center evicts the pane (effectiveConfig.pinnedColumns.left === []), no left pane, every column in the centre', () => {
    // Regression test for Grid.tsx:492-499 effectiveConfig conditional-spread
    // defect: `...(left.length ? { left } : {})` failed to override a stale
    // consumer `config.pinnedColumns.left` when the auto-unpin layer collapsed
    // `left` to an empty array. Existing test #2 uses leftPinned: ['a','b'] so
    // left.length collapses to 1 (not 0), masking the bug. This test exercises
    // the single-pinned-column eviction case where left.length collapses to 0.
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, leftPinned: ['a'] });
    // Drag the single left-pinned 'a' to the center pane. Center contains
    // ['b', 'c'] mocked at [0, 100] and [100, 200]; clientX=50 lands on 'b's
    // midpoint → drop before/at b → 'a' auto-unpinned, left pane evicted.
    dispatchPointerDrag(container, 'a', 50, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Observable proof effectiveConfig.pinnedColumns.left is [] (not stale
    // ['a']): the left pane DOM contains no header-cell column elements.
    // Unconditional. With no pinned column left, the left pane
    // unmounts (`PaneLayout.tsx` renders `.gf-pane-left` only when its width > 0),
    // so "no `.gf-pane-left`" is the expected state; an `if (leftPane)` guard
    // passed trivially when the pane was absent.
    expect(container.querySelector('.gf-pane-left')).toBeNull();
    expect(paneIds(container, 'center')).toEqual(['b', 'a', 'c']);
  });

  it('cross-pinned-pane drag (right → left) updates both pinnedColumns sets (Observation #1 added case), pane and order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'], right: ['c'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, {
      columns,
      leftPinned: ['a'],
      rightPinned: ['c'],
    });
    // Drag right-pinned 'c' to the left pane.
    dispatchPointerDrag(container, 'c', -150, { act });
    expect(onColumnOrderChanged).toHaveBeenCalled();
    // Pane and order at the drop line.
    expect(paneIds(container, 'left')).toEqual(['c', 'a']);
    expect(paneIds(container, 'center')).toEqual(['b']);
    expect(container.querySelector('.gf-pane-right')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// A header drop that crosses a pane boundary moves the column to the
// target pane at the drop line, whichever public pin source pinned it
// (`column.pinned` or `config.pinnedColumns`).
//
// Fixture: five columns a..e, 100px each. Every case keeps at least one other
// pinned column after the drop, so the grid stays on the three-pane layout and
// the render-path marker below applies before and after the drag.
//
// Render-path markers (QA Phase 1 cycle 2, correction 2):
//   Path 1 = `.gf-pane-center > .gf-pane-body.gf-virtualized-body` present
//   Path 4 = `.gf-pane-center > .gf-pane-body` present without `gf-virtualized-body`
// ---------------------------------------------------------------------------

interface Row5 {
  id: number;
  a: string;
  b: string;
  c: string;
  d: string;
  e: string;
}

type PinSide = 'left' | 'right';
type RenderPath = 1 | 4;

const COLUMN_IDS = ['a', 'b', 'c', 'd', 'e'] as const;

function makeRows5(count: number): Row5[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    a: `a${i}`,
    b: `b${i}`,
    c: `c${i}`,
    d: `d${i}`,
    e: `e${i}`,
  }));
}

/** Fresh column objects every call; `pins` sets `column.pinned`. */
function makeColumns5(pins: Partial<Record<string, PinSide>> = {}): GridColumn<Row5>[] {
  return COLUMN_IDS.map((id) => ({
    id,
    accessorKey: id,
    header: id.toUpperCase(),
    size: 100,
    ...(pins[id] ? { pinned: pins[id] } : {}),
  }));
}

/** Columns in a given order, for re-installing the static rect mocks after a drop. */
function inOrder(ids: string[]): Array<{ id: string }> {
  return ids.map((id) => ({ id }));
}

function expectRenderPath(container: HTMLElement, path: RenderPath): void {
  const body = container.querySelector('.gf-pane-center > .gf-pane-body');
  expect(body, 'pinned layout: .gf-pane-center > .gf-pane-body').not.toBeNull();
  expect(body!.classList.contains('gf-virtualized-body')).toBe(path === 1);
}

interface Render5Options {
  path: RenderPath;
  columns: GridColumn<Row5>[];
  pinnedColumns?: { left?: string[]; right?: string[] };
  renderHeader?: (props: any) => React.ReactNode;
  renderCell?: (props: any) => React.ReactNode;
}

function gridElement5(o: Render5Options, onColumnOrderChanged = vi.fn()) {
  const rows5 = makeRows5(o.path === 1 ? 120 : 10);
  return (
    <GridForge
      rows={rows5}
      columns={o.columns}
      getCellValue={(rowIndex: number, columnId: string) =>
        (rows5[rowIndex] as unknown as Record<string, unknown> | undefined)?.[columnId]
      }
      onCellChange={() => {}}
      onColumnOrderChanged={onColumnOrderChanged}
      renderHeader={o.renderHeader}
      renderCell={o.renderCell}
      config={{
        columnReorder: { enabled: true },
        virtualization: o.path === 1 ? { enabled: true, overscan: 2 } : { enabled: false },
        ...(o.path === 1 ? { layout: { rowHeight: 40 } } : {}),
        ...(o.pinnedColumns ? { pinnedColumns: o.pinnedColumns } : {}),
      }}
      style={{ width: 800, height: 300 }}
    />
  );
}

function render5(o: Render5Options) {
  return render(gridElement5(o));
}

function headerCount(container: HTMLElement, id: string): number {
  return container.querySelectorAll(`.gf-header-cell[data-column-id="${id}"]`).length;
}

describe('cross-pane drop for column.pinned columns', () => {
  // T1 (red on dev), Path 1 and Path 4.
  // Mocks: left a [-200,-100], b [-100,0]; centre c [0,100], d [100,200], e [200,300].
  // clientX 125: after c's midpoint (50), before d's (150): drop between c and d.
  for (const path of [1, 4] as const) {
    it(`column.pinned left, drop into centre: lands in centre at the drop line (Path ${path})`, () => {
      const columns5 = makeColumns5({ a: 'left', b: 'left' });
      const { container } = render5({ path, columns: columns5 });
      expectRenderPath(container, path);
      installRectMocksAuto(container, { columns: columns5, leftPinned: ['a', 'b'] });
      dispatchPointerDrag(container, 'b', 125, { act });
      expectRenderPath(container, path);
      expect(paneIds(container, 'left')).toEqual(['a']);
      expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
    });
  }

  // T2 (red on dev), Path 1 and Path 4.
  // Mocks: left a, b; centre c [0,100], d [100,200]; right e [200,300].
  // clientX 225: before e's midpoint (250): drop before e in the right pane.
  for (const path of [1, 4] as const) {
    it(`column.pinned left, drop into right pane: lands right at the drop line (Path ${path})`, () => {
      const columns5 = makeColumns5({ a: 'left', b: 'left', e: 'right' });
      const { container } = render5({ path, columns: columns5 });
      expectRenderPath(container, path);
      installRectMocksAuto(container, {
        columns: columns5,
        leftPinned: ['a', 'b'],
        rightPinned: ['e'],
      });
      dispatchPointerDrag(container, 'b', 225, { act });
      expectRenderPath(container, path);
      expect(paneIds(container, 'left')).toEqual(['a']);
      expect(paneIds(container, 'center')).toEqual(['c', 'd']);
      expect(paneIds(container, 'right')).toEqual(['b', 'e']);
    });
  }

  // T3 (red on dev), Path 4.
  // Mocks: left a; centre b [0,100], c [100,200]; right d [200,300], e [300,400].
  // clientX 125: after b, before c.
  it('column.pinned right, drop into centre: lands in centre at the drop line (Path 4)', () => {
    const columns5 = makeColumns5({ a: 'left', d: 'right', e: 'right' });
    const { container } = render5({ path: 4, columns: columns5 });
    expectRenderPath(container, 4);
    installRectMocksAuto(container, {
      columns: columns5,
      leftPinned: ['a'],
      rightPinned: ['d', 'e'],
    });
    dispatchPointerDrag(container, 'e', 125, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['b', 'e', 'c']);
    expect(paneIds(container, 'right')).toEqual(['d']);
  });

  // T4 (green-guard on dev: autoPinLeft wins over pinned: 'right'), Path 4.
  // Mocks: left a [-100,0]; clientX -75 is before a's midpoint (-50).
  it('column.pinned right, drop into left pane: lands left at the drop line (Path 4)', () => {
    const columns5 = makeColumns5({ a: 'left', e: 'right' });
    const { container } = render5({ path: 4, columns: columns5 });
    expectRenderPath(container, 4);
    installRectMocksAuto(container, { columns: columns5, leftPinned: ['a'], rightPinned: ['e'] });
    dispatchPointerDrag(container, 'e', -75, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['e', 'a']);
    expect(paneIds(container, 'center')).toEqual(['b', 'c', 'd']);
    expect(container.querySelector('.gf-pane-right')).toBeNull();
  });

  // T5 (red on dev), Path 4: the playground shape, both sources on the same ids.
  it('both pin sources on the same id (playground shape), drop into centre: lands centre at the drop line (Path 4)', () => {
    const columns5 = makeColumns5({ a: 'left', b: 'left' });
    const { container } = render5({
      path: 4,
      columns: columns5,
      pinnedColumns: { left: ['a', 'b'] },
    });
    expectRenderPath(container, 4);
    installRectMocksAuto(container, { columns: columns5, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(container, 'b', 125, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
  });

  /**
   * Round trip shared by T6, T7 and T8. First drop: b (left) into the centre
   * between c and d (clientX 125 with left a, b; centre c, d; right e).
   * Rect mocks are static, so they are re-installed for the new layout
   * (order a, c, b, d, e; left a; right e) before the second drag.
   */
  function firstRoundTripDrop(
    columns5: GridColumn<Row5>[],
    pinnedColumns?: Render5Options['pinnedColumns']
  ) {
    const view = render5({ path: 4, columns: columns5, pinnedColumns });
    const { container } = view;
    expectRenderPath(container, 4);
    installRectMocksAuto(container, {
      columns: columns5,
      leftPinned: ['a', 'b'],
      rightPinned: ['e'],
    });
    dispatchPointerDrag(container, 'b', 125, { act });
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd']);
    expect(paneIds(container, 'right')).toEqual(['e']);
    installRectMocksAuto(container, {
      columns: inOrder(['a', 'c', 'b', 'd', 'e']),
      leftPinned: ['a'],
      rightPinned: ['e'],
    });
    return view;
  }

  // Second drop to the right pane. Mocks: centre c [0,100], b [100,200], d [200,300];
  // right e [300,400]; clientX 325: before e.
  function secondDropToRight(container: HTMLElement) {
    dispatchPointerDrag(container, 'b', 325, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'd']);
    expect(paneIds(container, 'right')).toEqual(['b', 'e']);
    expect(headerCount(container, 'b')).toBe(1);
  }

  // Second drop back to the left pane. Mocks: left a [-100,0]; clientX -75: before a.
  function secondDropToLeft(container: HTMLElement) {
    dispatchPointerDrag(container, 'b', -75, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['b', 'a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'd']);
    expect(paneIds(container, 'right')).toEqual(['e']);
    expect(headerCount(container, 'b')).toBe(1);
  }

  // T6 (red on dev). After the first drop the id leaves autoUnpinIds (centre source
  // deletes it), so only a mask over autoPinRight keeps pinned: 'left' from winning.
  it('round trip column.pinned left: centre, then right pane (Path 4)', () => {
    const { container } = firstRoundTripDrop(makeColumns5({ a: 'left', b: 'left', e: 'right' }));
    secondDropToRight(container);
  });

  // T7 (red on dev at the first drop).
  it('round trip column.pinned left: centre, then back to the left pane (Path 4)', () => {
    const { container } = firstRoundTripDrop(makeColumns5({ a: 'left', b: 'left', e: 'right' }));
    secondDropToLeft(container);
  });

  // T8 (green-guard on dev): same two round trips, pins from config.pinnedColumns only.
  it('round trip with config.pinnedColumns only: centre, then right pane (Path 4)', () => {
    const { container } = firstRoundTripDrop(makeColumns5(), { left: ['a', 'b'], right: ['e'] });
    secondDropToRight(container);
  });

  it('round trip with config.pinnedColumns only: centre, then back to the left pane (Path 4)', () => {
    const { container } = firstRoundTripDrop(makeColumns5(), { left: ['a', 'b'], right: ['e'] });
    secondDropToLeft(container);
  });

  // T9 (red on dev): the common inline-prop consumer re-renders with new objects
  // of equal value; the drop must survive.
  it('consumer re-render with fresh columns and config literals keeps the drop (Path 4)', () => {
    const onColumnOrderChanged = vi.fn();
    const { container, rerender } = render(
      gridElement5(
        { path: 4, columns: makeColumns5({ a: 'left', b: 'left' }) },
        onColumnOrderChanged
      )
    );
    expectRenderPath(container, 4);
    installRectMocksAuto(container, {
      columns: makeColumns5(),
      leftPinned: ['a', 'b'],
    });
    dispatchPointerDrag(container, 'b', 125, { act });
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
    rerender(
      gridElement5(
        { path: 4, columns: makeColumns5({ a: 'left', b: 'left' }) },
        onColumnOrderChanged
      )
    );
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
  });

  // T10 (green-guard on dev): the consumer's column objects are never mutated.
  it('consumer column objects are not mutated by a cross-pane drop (Path 4)', () => {
    const columns5 = makeColumns5({ a: 'left', b: 'left' });
    const snapshot = columns5.map((c) => ({ ...c }));
    const { container } = render5({ path: 4, columns: columns5 });
    installRectMocksAuto(container, { columns: columns5, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(container, 'b', 125, { act });
    expectRenderPath(container, 4);
    expect(columns5[1].pinned).toBe('left');
    expect(columns5).toEqual(snapshot);
  });

  // T12 (red on dev): custom renderers on (renderHeader + renderCell).
  it('custom renderers on: column.pinned left dropped into centre (Path 4)', () => {
    const pinnedSeenByHeader = new Map<string, unknown>();
    const renderHeader = ({ column }: any) => {
      pinnedSeenByHeader.set(column.id, column.columnDef?.pinned);
      return <span className="t465-custom-header">{`H-${column.id}`}</span>;
    };
    const renderCell = ({ value, columnId }: any) => (
      <span className="t465-custom-cell" data-t465-col={columnId}>
        {String(value)}
      </span>
    );
    const columns5 = makeColumns5({ a: 'left', b: 'left' });
    const { container } = render5({ path: 4, columns: columns5, renderHeader, renderCell });
    expectRenderPath(container, 4);
    installRectMocksAuto(container, { columns: columns5, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(container, 'b', 125, { act });
    expectRenderPath(container, 4);
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
    const center = container.querySelector('.gf-pane-center')!;
    // The custom header renders for the moved column in the centre pane.
    expect(
      center.querySelector('.gf-header-cell[data-column-id="b"] .t465-custom-header')?.textContent
    ).toBe('H-b');
    // The custom cell renders for the moved column in the centre body.
    expect(center.querySelector('.gf-pane-body [data-t465-col="b"]')).not.toBeNull();
    // What the header renderer's column object shows for `pinned` after the move:
    // absent (the engine got a masked copy; the consumer object is untouched).
    expect(pinnedSeenByHeader.get('b')).toBeUndefined();
    expect(columns5[1].pinned).toBe('left');
    // The moved header still carries its drag props: a second drag inside the
    // centre works. Mocks: centre c [0,100], b [100,200], d [200,300], e [300,400];
    // clientX 325: after d, before e.
    installRectMocksAuto(container, {
      columns: inOrder(['a', 'c', 'b', 'd', 'e']),
      leftPinned: ['a'],
    });
    dispatchPointerDrag(container, 'b', 325, { act });
    expect(paneIds(container, 'center')).toEqual(['c', 'd', 'b', 'e']);
  });
});

/**
 * Newest change wins: after a drag, a later pin
 * change from the app for that column applies; an unchanged app pin keeps the drag.
 * Drop: b (left) into the centre between c and d (clientX 125; left a, b; centre c, d, e).
 */
describe('app pin change after a cross-pane drag', () => {
  function dragBToCentre(o: Render5Options) {
    const view = render(gridElement5(o));
    installRectMocksAuto(view.container, { columns: o.columns, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(view.container, 'b', 125, { act });
    expect(paneIds(view.container, 'center')).toEqual(['c', 'b', 'd', 'e']);
    return view;
  }

  for (const path of [1, 4] as const) {
    it(`column.pinned: app sets b right after the drag, b moves right (Path ${path})`, () => {
      const { container, rerender } = dragBToCentre({
        path,
        columns: makeColumns5({ a: 'left', b: 'left' }),
      });
      rerender(gridElement5({ path, columns: makeColumns5({ a: 'left', b: 'right' }) }));
      expectRenderPath(container, path);
      expect(paneIds(container, 'left')).toEqual(['a']);
      expect(paneIds(container, 'center')).toEqual(['c', 'd', 'e']);
      expect(paneIds(container, 'right')).toEqual(['b']);
      expect(headerCount(container, 'b')).toBe(1);
    });
  }

  it('config.pinnedColumns: app moves b to the right list after the drag, b moves right (Path 4)', () => {
    const { container, rerender } = dragBToCentre({
      path: 4,
      columns: makeColumns5(),
      pinnedColumns: { left: ['a', 'b'] },
    });
    rerender(
      gridElement5({
        path: 4,
        columns: makeColumns5(),
        pinnedColumns: { left: ['a'], right: ['b'] },
      })
    );
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'd', 'e']);
    expect(paneIds(container, 'right')).toEqual(['b']);
  });

  it('config.pinnedColumns: fresh literals with the same pins keep the drag (Path 4)', () => {
    const { container, rerender } = dragBToCentre({
      path: 4,
      columns: makeColumns5(),
      pinnedColumns: { left: ['a', 'b'] },
    });
    rerender(
      gridElement5({ path: 4, columns: makeColumns5(), pinnedColumns: { left: ['a', 'b'] } })
    );
    rerender(
      gridElement5({ path: 4, columns: makeColumns5(), pinnedColumns: { left: ['a', 'b'] } })
    );
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd', 'e']);
  });

  it('app changes b to right and back to left: b ends left, the drag does not come back (Path 4)', () => {
    const { container, rerender } = dragBToCentre({
      path: 4,
      columns: makeColumns5({ a: 'left', b: 'left' }),
    });
    rerender(gridElement5({ path: 4, columns: makeColumns5({ a: 'left', b: 'right' }) }));
    expect(paneIds(container, 'right')).toEqual(['b']);
    rerender(gridElement5({ path: 4, columns: makeColumns5({ a: 'left', b: 'left' }) }));
    expect(paneIds(container, 'left')).toEqual(['a', 'b']);
    expect(paneIds(container, 'center')).toEqual(['c', 'd', 'e']);
  });

  // Removing a column is not a pin change. b is pinned by column.pinned only.
  it('b removed by the app and re-added with the same pin keeps the drag (Path 4)', () => {
    const { container, rerender } = dragBToCentre({
      path: 4,
      columns: makeColumns5({ a: 'left', b: 'left' }),
    });
    rerender(
      gridElement5({
        path: 4,
        columns: makeColumns5({ a: 'left', b: 'left' }).filter((c) => c.id !== 'b'),
      })
    );
    expect(headerCount(container, 'b')).toBe(0);
    rerender(gridElement5({ path: 4, columns: makeColumns5({ a: 'left', b: 'left' }) }));
    expect(paneIds(container, 'left')).toEqual(['a']);
    // b keeps its centre pane; its drop position is not kept: the column-order reconcile in
    // Grid.tsx drops a missing id and appends it when it comes back (not touched here).
    expect(paneIds(container, 'center')).toEqual(['c', 'd', 'e', 'b']);
    expect(headerCount(container, 'b')).toBe(1);
  });

  it('an app pin change on another column keeps the drag of b (Path 4)', () => {
    const { container, rerender } = dragBToCentre({
      path: 4,
      columns: makeColumns5({ a: 'left', b: 'left' }),
    });
    rerender(
      gridElement5({ path: 4, columns: makeColumns5({ a: 'left', b: 'left', e: 'right' }) })
    );
    expect(paneIds(container, 'left')).toEqual(['a']);
    expect(paneIds(container, 'center')).toEqual(['c', 'b', 'd']);
    expect(paneIds(container, 'right')).toEqual(['e']);
  });
});

/**
 * An id that only the drag delta holds, whose column the app then
 * removes, is not passed on as a pin id, so the unmatched-pinned-id dev warning stays silent.
 * c has no pin (app pane: centre), so removing it does not change its app pane and the
 * delta keeps it (an unchanged app pin does not drop it).
 */
describe('no unmatched-id warning for a delta-only id', () => {
  it('c dragged into the left pane, then removed by the app: no warning names c (Path 4)', () => {
    window.sessionStorage.clear();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const columns5 = makeColumns5({ a: 'left' });
      const { container, rerender } = render(gridElement5({ path: 4, columns: columns5 }));
      installRectMocksAuto(container, { columns: columns5, leftPinned: ['a'] });
      // Mocks: left a [-100,0]; clientX -75 is before a's midpoint (-50).
      dispatchPointerDrag(container, 'c', -75, { act });
      expect(paneIds(container, 'left')).toEqual(['c', 'a']);
      rerender(
        gridElement5({ path: 4, columns: makeColumns5({ a: 'left' }).filter((c) => c.id !== 'c') })
      );
      expect(headerCount(container, 'c')).toBe(0);
      const named = warn.mock.calls.filter((args) => String(args[0]).includes('references id "c"'));
      expect(named).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});
