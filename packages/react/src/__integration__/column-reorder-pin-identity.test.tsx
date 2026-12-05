import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { installRectMocksAuto, dispatchPointerDrag } from './test-utils/column-reorder-harness';

/**
 * After a cross-pane drag, a consumer re-render with a fresh `config` literal (same
 * pins) must not give the column pipeline new pin-list arrays. The pipeline keys the centre
 * geometry (`cvScrollableColumns`, `cvCumulativeColumnLefts`) on those arrays, and
 * `useColumnWindow` resets its slot pool when that geometry changes identity. The pipeline's
 * `config` argument is recorded through a pass-through mock of `useColumnPipeline`.
 */
const seenConfigs: Array<{ pinnedColumns?: { left?: string[]; right?: string[] } } | undefined> =
  [];

vi.mock('../hooks/useColumnPipeline', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useColumnPipeline')>();
  return {
    ...actual,
    useColumnPipeline: (options: Parameters<typeof actual.useColumnPipeline>[0]) => {
      seenConfigs.push(options.config as (typeof seenConfigs)[number]);
      return actual.useColumnPipeline(options);
    },
  };
});

afterEach(() => {
  cleanup();
  seenConfigs.length = 0;
});

interface Row {
  id: number;
  [key: string]: unknown;
}

const IDS = ['a', 'b', 'c', 'd', 'e'];
const rows: Row[] = Array.from(
  { length: 10 },
  (_, i) => Object.fromEntries([['id', i], ...IDS.map((id) => [id, `${id}${i}`])]) as Row
);

function makeColumns(): GridColumn<Row>[] {
  return IDS.map((id) => ({
    id,
    accessorKey: id,
    header: id.toUpperCase(),
    size: 100,
    ...(id === 'a' || id === 'b' ? { pinned: 'left' as const } : {}),
  }));
}

const columns = makeColumns();

function grid(config: Record<string, unknown>) {
  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, id: string) => rows[r]?.[id]}
      onCellChange={() => {}}
      config={{ columnReorder: { enabled: true }, virtualization: { enabled: false }, ...config }}
      style={{ width: 800, height: 300 }}
    />
  );
}

const last = () => seenConfigs[seenConfigs.length - 1]!;

describe('pin lists keep their identity after a drag', () => {
  it('a fresh config literal with the same pins keeps the pipeline pin arrays (column.pinned)', () => {
    const { container, rerender } = render(grid({}));
    installRectMocksAuto(container, { columns, leftPinned: ['a', 'b'] });
    // Mocks: left a, b; centre c [0,100], d [100,200]; clientX 125: drop b between c and d.
    dispatchPointerDrag(container, 'b', 125, { act });
    const before = last().pinnedColumns!;
    expect(before.left).toEqual([]);
    rerender(grid({}));
    const after = last().pinnedColumns!;
    expect(after.left).toBe(before.left);
    expect(after.right).toBe(before.right);
  });

  it('a fresh config.pinnedColumns literal with the same pins keeps the pipeline pin arrays', () => {
    const { container, rerender } = render(grid({ pinnedColumns: { left: ['a', 'b'] } }));
    installRectMocksAuto(container, { columns, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(container, 'b', 125, { act });
    const before = last().pinnedColumns!;
    expect(before.left).toEqual(['a']);
    rerender(grid({ pinnedColumns: { left: ['a', 'b'] } }));
    expect(last().pinnedColumns!.left).toBe(before.left);
  });

  it('a real pin change still reaches the pipeline as new arrays', () => {
    const { container, rerender } = render(grid({ pinnedColumns: { left: ['a', 'b'] } }));
    installRectMocksAuto(container, { columns, leftPinned: ['a', 'b'] });
    dispatchPointerDrag(container, 'b', 125, { act });
    const before = last().pinnedColumns!;
    rerender(grid({ pinnedColumns: { left: ['a', 'b'], right: ['e'] } }));
    expect(last().pinnedColumns!.right).toEqual(['e']);
    expect(last().pinnedColumns!.right).not.toBe(before.right);
  });

  it('with no drag the consumer pin lists reach the pipeline unchanged', () => {
    const config = { columnReorder: { enabled: true }, pinnedColumns: { left: ['a'] } };
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(r: number, id: string) => rows[r]?.[id]}
        onCellChange={() => {}}
        config={config}
        style={{ width: 800, height: 300 }}
      />
    );
    expect(last()!.pinnedColumns).toBe(config.pinnedColumns);
  });
});
