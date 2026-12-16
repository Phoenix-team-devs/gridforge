/**
 * Header select-all parity — `DivHeaderRows` vs `TableHeaderRows`.
 *
 * The fix must be identical in **both** header components and **both** row
 * renderers (the defect is path-independent), so both header
 * components are an independent combination axis.
 *
 * That combination is NOT reachable through a rendered `<GridForge>`. The
 * row-selection system column `__gf_row_select__` is never pinnable
 * (`packages/react-core/src/hooks/usePinnedColumns.tsx:13`), so it always lands in
 * the scrollable/center group — which renders `DivHeaderRows` in every layout
 * (`UnifiedScrollLayout.tsx:311`, `PinnedPaneLayout.tsx:416`). `TableHeaderRows`
 * renders only the left/right pinned panes (`PinnedPaneLayout.tsx:340, :520`)
 * and therefore never carries the select-all checkbox in production.
 *
 * The parity constraint is real regardless — `TableHeaderRows` still contains
 * the branch, and a divergence would ship silently. It is asserted here at the
 * component level instead: both components are rendered with IDENTICAL props
 * and must produce the same checkbox state and the same command calls.
 */
import React, { useRef, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import type { GridColumn, GridEngineCommands } from '@gridforge/react-core';
import { createTable } from '@gridforge/react-core/table/createTable';
import { DivHeaderRows } from '../../../packages/react/src/components/DivHeaderRows';
import { TableHeaderRows } from '../../../packages/react/src/components/TableHeaderRows';

afterEach(() => cleanup());

const CHECKBOX_COLUMN_ID = '__gf_row_select__';

interface Row {
  id: number;
  name: string;
}

const data: Row[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
];

/** Column group as `Grid.tsx` builds it: system checkbox column prepended. */
const columnGroup: GridColumn<Row>[] = [
  { id: CHECKBOX_COLUMN_ID, header: '', size: 42 } as any,
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
];

const computedWidths = { [CHECKBOX_COLUMN_ID]: 42, name: 140 };

const unifiedLayout = {
  hasPinned: false,
  leftPinnedIds: new Set<string>(),
  rightPinnedIds: new Set<string>(),
  pinnedLeftStickyOffsets: {},
  pinnedRightStickyOffsets: {},
  lastLeftPinnedColumnId: null,
  firstRightPinnedColumnId: null,
} as any;

function makeCommands(): GridEngineCommands {
  return {
    setRowRangeSelection: vi.fn(),
    clearRowSelection: vi.fn(),
    isRowSelected: () => false,
  } as unknown as GridEngineCommands;
}

interface HarnessProps {
  variant: 'div' | 'table';
  displayRowCount: number;
  selectedVisibleCount: number;
  commands: GridEngineCommands;
}

function Harness({ variant, displayRowCount, selectedVisibleCount, commands }: HarnessProps) {
  const [table] = useState(() =>
    createTable({
      data,
      columns: columnGroup.map((c) => ({
        id: c.id,
        accessorKey: (c as any).accessorKey,
        header: c.header as any,
      })) as any,
    })
  );
  const checkboxRowAnchorRef = useRef<number | null>(null);
  const shiftCheckboxRowRangeActiveRef = useRef(false);
  const shared = {
    columnGroup,
    computedWidths,
    table,
    config: undefined,
    renderHeader: undefined,
    resizeEnabled: false,
    autoSizeEnabled: false,
    getResizeHandleProps: () => ({}) as any,
    engineCommands: commands,
    displayRowCount,
    selectedVisibleCount,
    unifiedLayout,
    checkboxColumnId: CHECKBOX_COLUMN_ID,
    effectiveSelectionRow: 'multi' as const,
    checkboxRowAnchorRef,
    shiftCheckboxRowRangeActiveRef,
  };
  return variant === 'div' ? (
    <DivHeaderRows {...shared} />
  ) : (
    // `TableHeaderRows` emits bare `<tr>` rows; production wraps them in a
    // `<thead>` via `PaneHeader`. Mirror that so jsdom does not warn on nesting.
    <table>
      <thead>
        <TableHeaderRows {...shared} pinMode="none" stickyTop={false} />
      </thead>
    </table>
  );
}

function renderVariant(
  variant: 'div' | 'table',
  displayRowCount: number,
  selectedVisibleCount: number
) {
  const commands = makeCommands();
  const { container } = render(
    <Harness
      variant={variant}
      displayRowCount={displayRowCount}
      selectedVisibleCount={selectedVisibleCount}
      commands={commands}
    />
  );
  const checkbox = container.querySelector('.gf-selection-checkbox') as HTMLInputElement;
  if (!checkbox) throw new Error(`${variant} header rendered no select-all checkbox`);
  return { checkbox, commands };
}

const VARIANTS = ['div', 'table'] as const;

describe('header select-all parity (DivHeaderRows vs TableHeaderRows)', () => {
  it.each(VARIANTS)('%s: unchecked when no visible row is selected', (variant) => {
    const { checkbox } = renderVariant(variant, 4, 0);
    expect(checkbox.checked).toBe(false);
    expect(checkbox.indeterminate).toBe(false);
  });

  it.each(VARIANTS)('%s: indeterminate on a partial visible selection', (variant) => {
    const { checkbox } = renderVariant(variant, 4, 2);
    expect(checkbox.checked).toBe(false);
    expect(checkbox.indeterminate).toBe(true);
  });

  it.each(VARIANTS)(
    '%s: genuinely checked when every VISIBLE row is selected',
    (variant) => {
      // The old comparison was `selectedRows.size === rowCount` against the
      // RAW total, so a filtered grid could never reach this state.
      const { checkbox } = renderVariant(variant, 4, 4);
      expect(checkbox.checked).toBe(true);
      expect(checkbox.indeterminate).toBe(false);
    }
  );

  it.each(VARIANTS)("%s: check adds the visible display range (mode 'add')", (variant) => {
    const { checkbox, commands } = renderVariant(variant, 4, 0);
    fireEvent.click(checkbox);
    // 'add', not 'replace' — a 'replace' would discard the preserved off-screen
    // selection the PRESERVE behavior exists to protect.
    expect(commands.setRowRangeSelection).toHaveBeenCalledWith(0, 3, 'add');
    expect(commands.clearRowSelection).not.toHaveBeenCalled();
  });

  it.each(VARIANTS)(
    "%s: uncheck removes the visible display range only (mode 'remove')",
    (variant) => {
      // Current behavior: REMOVE VISIBLE ONLY. A reversal
      // to clear-all makes this `expect(commands.clearRowSelection).toHaveBeenCalled()`.
      const { checkbox, commands } = renderVariant(variant, 4, 4);
      fireEvent.click(checkbox);
      expect(commands.setRowRangeSelection).toHaveBeenCalledWith(0, 3, 'remove');
      expect(commands.clearRowSelection).not.toHaveBeenCalled();
    }
  );

  it.each(VARIANTS)('%s: no command fires when there are zero visible rows', (variant) => {
    const { checkbox, commands } = renderVariant(variant, 0, 0);
    fireEvent.click(checkbox);
    expect(commands.setRowRangeSelection).not.toHaveBeenCalled();
    expect(commands.clearRowSelection).not.toHaveBeenCalled();
  });

  it('both components agree on state and commands for the same props', () => {
    // The parity assertion itself: same inputs → same observable output.
    for (const [displayRowCount, selectedVisibleCount] of [
      [0, 0],
      [4, 0],
      [4, 1],
      [4, 4],
      [1, 1],
    ] as const) {
      const div = renderVariant('div', displayRowCount, selectedVisibleCount);
      const tbl = renderVariant('table', displayRowCount, selectedVisibleCount);
      expect([div.checkbox.checked, div.checkbox.indeterminate]).toEqual([
        tbl.checkbox.checked,
        tbl.checkbox.indeterminate,
      ]);
      fireEvent.click(div.checkbox);
      fireEvent.click(tbl.checkbox);
      expect((div.commands.setRowRangeSelection as any).mock.calls).toEqual(
        (tbl.commands.setRowRangeSelection as any).mock.calls
      );
      expect((div.commands.clearRowSelection as any).mock.calls).toEqual(
        (tbl.commands.clearRowSelection as any).mock.calls
      );
      cleanup();
    }
  });
});
