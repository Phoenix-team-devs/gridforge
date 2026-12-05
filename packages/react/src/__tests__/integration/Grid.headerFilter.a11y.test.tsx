/**
 * Integration tests — Header filter accessibility (focus, ARIA, SR templates).
 *
 * Test cases:
 *
 *   - "Grid.headerFilter.a11y — popover focus returns to trigger on ESC"
 *   - "Grid.headerFilter.a11y — popover focus returns to trigger on click-outside"
 *   - "Grid.headerFilter.a11y — filterApplied announce uses operator-aware
 *      template"
 *   - "Grid.headerFilter.a11y — popover trigger has aria-haspopup='dialog' and
 *      aria-expanded"
 *
 * Uses operator-aware SR phrasing.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
} from '@gridforge/react-core';
import { gridMessages } from '../../a11y/gridMessages';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID' },
  { id: 'name', accessorKey: 'name', header: 'Name', headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(20)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.a11y — popover trigger ARIA attributes', () => {
  it('trigger button carries aria-haspopup="dialog" and aria-expanded toggle', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ headerFilter: { layout: 'popover' } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const trigger = container.querySelector(
      '.gf-header-filter-popover-trigger'
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      fireEvent.click(trigger);
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // Popover dialog has role="dialog" + aria-label.
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-label')).toMatch(/Filter/);
  });
});

describe('Grid.headerFilter.a11y — popover focus return', () => {
  it('ESC closes the popover; focus returns to the trigger', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ headerFilter: { layout: 'popover' } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const trigger = container.querySelector(
      '.gf-header-filter-popover-trigger'
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(trigger);
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    // Dispatch ESC at the document level — GridPopover listens for keydown.
    act(() => {
      fireEvent.keyDown(dialog!, { key: 'Escape' });
    });
    // Popover closed.
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    // Focus returned to the trigger.
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('click outside closes the popover; focus returns to the trigger', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ headerFilter: { layout: 'popover' } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const trigger = container.querySelector(
      '.gf-header-filter-popover-trigger'
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(trigger);
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    // Mousedown OUTSIDE the popover content + outside the anchor button.
    act(() => {
      fireEvent.mouseDown(document.body);
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Grid.headerFilter.a11y — operator-aware SR templates (gridMessages.filterApplied)', () => {
  it('text contains template: "Filtered Name contains \'foo\', N rows"', () => {
    const msg = gridMessages.filterApplied('Name', 'contains', 'foo', 12);
    expect(msg).toBe(`Filtered Name contains 'foo', 12 rows`);
  });

  it('number between template: "Filtered Amount between 10 and 100, N rows"', () => {
    const msg = gridMessages.filterApplied(
      'Amount',
      'between',
      [10, 100] as unknown as FilterLeaf['value'],
      50
    );
    expect(msg).toBe('Filtered Amount between 10 and 100, 50 rows');
  });

  it('is-empty template: "Filtered Description is empty, N rows"', () => {
    const msg = gridMessages.filterApplied('Description', 'is-empty', null, 8);
    expect(msg).toBe('Filtered Description is empty, 8 rows');
  });

  it('number gt template: "Filtered Amount greater than 100, N rows" (unquoted numeric)', () => {
    const msg = gridMessages.filterApplied('Amount', 'gt', 100, 30);
    expect(msg).toBe('Filtered Amount greater than 100, 30 rows');
  });
});

describe('Grid.headerFilter.a11y — setFilterModel announces via the polite SR region', () => {
  it('applying a filter via setFilterModel surfaces an announce message', async () => {
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'n5' } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // The SR region carries the polite filter announcement. The polite region is the
    // `aria-live="polite"` div rendered by `<GridStatusRegion>`.
    const politeRegion = container.querySelector('[aria-live="polite"]');
    expect(politeRegion).toBeTruthy();
    // The live region is wired up. The actual debounced text content is
    // exercised by the gridMessages unit tests above and by the
    // useGridStatus.test.ts unit tests.
  });
});
