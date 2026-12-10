/**
 * Unit tests for `HeaderFilterInline` — always-visible floating-filter row.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
} from '@gridforge/react-core';
import { defineOperator } from '@gridforge/react-core';
import { HeaderFilterInline } from '../HeaderFilterInline';
import { EMPTY_TREE } from '../treeOps';
import '@gridforge/core/filtering';

afterEach(() => {
  cleanup();
});

interface Row {
  name?: string;
  amount?: number;
}

function nameColumn(activated = true): GridColumn<Row> {
  return {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    headerFilter: activated,
  } as unknown as GridColumn<Row>;
}

function amountColumn(): GridColumn<Row> {
  return {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as unknown as GridColumn<Row>;
}

function unactivatedColumn(): GridColumn<Row> {
  return {
    id: 'note',
    accessorKey: 'note',
    header: 'Note',
  } as unknown as GridColumn<Row>;
}

function timeColumn(type: 'time' | 'date' | 'datetime' = 'time'): GridColumn<Row> {
  return {
    id: 'shift',
    accessorKey: 'shift',
    header: 'Shift',
    headerFilter: true,
    meta: { format: { type } },
  } as unknown as GridColumn<Row>;
}

function openMenuOperators(
  tree: FilterExpression,
  column: GridColumn<Row>
): string[] {
  const { container, baseElement } = render(
    <HeaderFilterInline
      columns={[{ column, columnId: 'shift', width: 100 }]}
      tree={tree}
      onTreeChange={() => {}}
      globalDefaultCaseSensitive={false}
    />
  );
  const trigger = container.querySelector<HTMLButtonElement>(
    'button.gf-floating-filter-cell__operator-trigger'
  )!;
  fireEvent.click(trigger);
  const menu = baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')!;
  return Array.from(menu.querySelectorAll('li[role="menuitemradio"]')).map(
    (li) => li.getAttribute('data-operator')!
  );
}

describe('HeaderFilterInline — date-axis operator menu', () => {
  it.each(['date', 'datetime', 'time'] as const)('%s column menu has no starts-with', (type) => {
    const ops = openMenuOperators(EMPTY_TREE, timeColumn(type));
    expect(ops).toContain('equals');
    expect(ops).not.toContain('starts-with');
  });
});

describe('HeaderFilterInline — rendering', () => {
  it('renders one cell per column, regardless of activation', () => {
    const { container } = render(
      <HeaderFilterInline
        columns={[
          { column: nameColumn(), columnId: 'name', width: 100 },
          { column: amountColumn(), columnId: 'amount', width: 100 },
          { column: unactivatedColumn(), columnId: 'note', width: 100 },
        ]}
        tree={EMPTY_TREE}
        onTreeChange={() => {}}
        globalDefaultCaseSensitive={false}
      />
    );
    const cells = container.querySelectorAll('.gf-floating-filter-cell');
    expect(cells.length).toBe(3);
  });

  it('cells track the column width via style', () => {
    const { container } = render(
      <HeaderFilterInline
        columns={[{ column: nameColumn(), columnId: 'name', width: 180 }]}
        tree={EMPTY_TREE}
        onTreeChange={() => {}}
        globalDefaultCaseSensitive={false}
      />
    );
    const cell = container.querySelector<HTMLDivElement>('.gf-floating-filter-cell')!;
    expect(cell.style.width).toBe('180px');
  });

  it('unactivated column renders an empty cell (no operator dropdown, no value input)', () => {
    const { container } = render(
      <HeaderFilterInline
        columns={[{ column: unactivatedColumn(), columnId: 'note', width: 100 }]}
        tree={EMPTY_TREE}
        onTreeChange={() => {}}
        globalDefaultCaseSensitive={false}
      />
    );
    const cell = container.querySelector('.gf-floating-filter-cell')!;
    expect(cell.querySelector('select')).toBeNull();
    expect(cell.querySelector('input')).toBeNull();
  });

  it('activated column renders an operator menu trigger + value input', () => {
    const { container } = render(
      <HeaderFilterInline
        columns={[{ column: nameColumn(), columnId: 'name', width: 100 }]}
        tree={EMPTY_TREE}
        onTreeChange={() => {}}
        globalDefaultCaseSensitive={false}
      />
    );
    const cell = container.querySelector('.gf-floating-filter-cell')!;
    const trigger = cell.querySelector<HTMLButtonElement>(
      'button.gf-floating-filter-cell__operator-trigger'
    );
    expect(trigger).not.toBeNull();
    expect(trigger!.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger!.getAttribute('aria-expanded')).toBe('false');
    // OperatorMenuIcon renders an inline SVG glyph inside the trigger.
    expect(trigger!.querySelector('svg')).toBeTruthy();
    expect(cell.querySelector('input')).toBeTruthy();
  });
});

describe('HeaderFilterInline — commit semantics', () => {
  it('value-input commits on blur and on Enter (mid-typing does NOT commit)', () => {
    const onTreeChange = vi.fn();
    const { container } = render(
      <HeaderFilterInline
        columns={[{ column: nameColumn(), columnId: 'name', width: 100 }]}
        tree={EMPTY_TREE}
        onTreeChange={onTreeChange}
        globalDefaultCaseSensitive={false}
      />
    );
    const input = container.querySelector<HTMLInputElement>(
      '.gf-floating-filter-cell input'
    )!;
    fireEvent.change(input, { target: { value: 'f' } });
    fireEvent.change(input, { target: { value: 'fo' } });
    fireEvent.change(input, { target: { value: 'foo' } });
    expect(onTreeChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onTreeChange).toHaveBeenCalledTimes(1);
    // Inspect the tree shape — root AND group, single leaf, columnId 'name'.
    const next = onTreeChange.mock.calls[0]![0] as FilterExpression;
    expect(next.type === 'and' || next.type === 'or').toBe(true);
    const leaf = (next as { children: FilterExpression[] }).children[0] as FilterLeaf;
    expect(leaf.type).toBe('filter');
    expect(leaf.columnId).toBe('name');
    expect(leaf.value).toBe('foo');
  });

  it('operator change commits immediately (no blur required)', () => {
    const onTreeChange = vi.fn();
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
      ],
    };
    const { container, baseElement } = render(
      <HeaderFilterInline
        columns={[{ column: nameColumn(), columnId: 'name', width: 100 }]}
        tree={tree}
        onTreeChange={onTreeChange}
        globalDefaultCaseSensitive={false}
      />
    );
    const cell = container.querySelector('.gf-floating-filter-cell')!;
    const trigger = cell.querySelector<HTMLButtonElement>(
      'button.gf-floating-filter-cell__operator-trigger'
    );
    expect(trigger).not.toBeNull();
    expect(trigger!.getAttribute('aria-expanded')).toBe('false');
    // Open the popover-menu.
    fireEvent.click(trigger!);
    expect(trigger!.getAttribute('aria-expanded')).toBe('true');
    // The menu portals via <GridPopover> — query from baseElement, not the cell.
    const menu = baseElement.querySelector<HTMLUListElement>(
      'ul.gf-floating-filter-cell__operator-menu'
    );
    expect(menu).not.toBeNull();
    // Current operator ('contains') is the only menuitemradio with
    // aria-checked="true"; all others are aria-checked="false".
    const containsItem = menu!.querySelector<HTMLLIElement>(
      'li[role="menuitemradio"][data-operator="contains"]'
    )!;
    expect(containsItem.getAttribute('aria-checked')).toBe('true');
    const startsWithItem = menu!.querySelector<HTMLLIElement>(
      'li[role="menuitemradio"][data-operator="starts-with"]'
    );
    expect(startsWithItem).not.toBeNull();
    expect(startsWithItem!.getAttribute('aria-checked')).toBe('false');
    // Select the new operator — commits immediately, no blur needed.
    fireEvent.click(startsWithItem!);
    expect(onTreeChange).toHaveBeenCalledTimes(1);
    // `contains` and `starts-with` share valueInputKind 'text', so the value
    // is preserved ('foo'). caseSensitive remains undefined.
    const next = onTreeChange.mock.calls[0]![0] as FilterExpression;
    expect(next).toEqual({
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'starts-with', value: 'foo' },
      ],
    });
    // The popover closes after selection — aria-expanded resets to "false".
    expect(trigger!.getAttribute('aria-expanded')).toBe('false');
  });

  it('clear button removes the column leaf', () => {
    const onTreeChange = vi.fn();
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
      ],
    };
    const { container } = render(
      <HeaderFilterInline
        columns={[{ column: nameColumn(), columnId: 'name', width: 100 }]}
        tree={tree}
        onTreeChange={onTreeChange}
        globalDefaultCaseSensitive={false}
      />
    );
    const clear = container.querySelector<HTMLButtonElement>(
      '.gf-floating-filter-cell__clear'
    )!;
    expect(clear).toBeTruthy();
    fireEvent.click(clear);
    expect(onTreeChange).toHaveBeenCalledTimes(1);
    expect(onTreeChange.mock.calls[0]![0]).toEqual({ type: 'and', children: [] });
  });
});

describe('HeaderFilterInline — multi-column tree edits preserve cross-column leaves', () => {
  it('committing one column does not disturb another column\'s leaf', () => {
    const onTreeChange = vi.fn();
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'amount', operator: 'gt', value: 10 } as FilterLeaf,
      ],
    };
    const { container } = render(
      <HeaderFilterInline
        columns={[
          { column: nameColumn(), columnId: 'name', width: 100 },
          { column: amountColumn(), columnId: 'amount', width: 100 },
        ]}
        tree={tree}
        onTreeChange={onTreeChange}
        globalDefaultCaseSensitive={false}
      />
    );
    // Find the name column's input and commit "foo".
    const nameInput = container.querySelectorAll<HTMLInputElement>(
      '.gf-floating-filter-cell input'
    )[0]!;
    fireEvent.change(nameInput, { target: { value: 'foo' } });
    fireEvent.blur(nameInput);
    expect(onTreeChange).toHaveBeenCalledTimes(1);
    const next = onTreeChange.mock.calls[0]![0] as FilterExpression;
    const leaves = (next as { children: FilterExpression[] }).children as FilterLeaf[];
    const columnIds = leaves.map((l) => l.columnId);
    expect(columnIds).toEqual(expect.arrayContaining(['amount', 'name']));
  });
});

describe('HeaderFilterInline — operator change on a number column', () => {
  function Host({
    onTree,
    operator = 'starts-with',
    value = '30',
  }: {
    onTree: (t: FilterExpression) => void;
    operator?: string;
    value?: unknown;
  }) {
    const [tree, setTree] = React.useState<FilterExpression>({
      type: 'and',
      children: [{ type: 'filter', columnId: 'amount', operator, value } as FilterLeaf],
    });
    return (
      <HeaderFilterInline
        columns={[{ column: amountColumn(), columnId: 'amount', width: 100 }]}
        tree={tree}
        onTreeChange={(t) => {
          onTree(t);
          setTree(t);
        }}
        globalDefaultCaseSensitive={false}
      />
    );
  }
  const pick = (container: HTMLElement, baseElement: HTMLElement, op: string) => {
    fireEvent.click(container.querySelector('button.gf-floating-filter-cell__operator-trigger')!);
    fireEvent.click(baseElement.querySelector(`li[role="menuitemradio"][data-operator="${op}"]`)!);
  };
  const checked = (container: HTMLElement, baseElement: HTMLElement) => {
    fireEvent.click(container.querySelector('button.gf-floating-filter-cell__operator-trigger')!);
    const op = baseElement
      .querySelector('li[role="menuitemradio"][aria-checked="true"]')
      ?.getAttribute('data-operator');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    return op;
  };

  it('starts-with "30" → greater-than keeps the value as the number 30', () => {
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} />);
    pick(container, baseElement, 'gt');
    const leaf = (onTree.mock.calls.at(-1)![0] as { children: FilterLeaf[] }).children[0]!;
    expect(leaf.operator).toBe('gt');
    expect(leaf.value).toBe(30);
    expect(checked(container, baseElement)).toBe('gt');
  });

  it('switching to between (value resets, filter dropped) keeps between selected', () => {
    const { container, baseElement } = render(<Host onTree={() => {}} />);
    pick(container, baseElement, 'between');
    expect(container.querySelectorAll('.gf-floating-filter-cell input').length).toBe(2);
    expect(checked(container, baseElement)).toBe('between');
  });

  const lastLeaf = (onTree: ReturnType<typeof vi.fn>) =>
    (onTree.mock.calls.at(-1)![0] as { children: FilterLeaf[] }).children.find(
      (c) => c.columnId === 'amount'
    );

  it('greater-than 30 → starts-with carries the value as the text "30"', () => {
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} operator="gt" value={30} />);
    pick(container, baseElement, 'starts-with');
    expect(lastLeaf(onTree)?.value).toBe('30');
  });

  it('a text value that is not a number is not carried into greater-than', () => {
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} value="abc" />);
    pick(container, baseElement, 'gt');
    const leaf = lastLeaf(onTree);
    expect(leaf === undefined || !Number.isNaN(leaf.value as number)).toBe(true);
    expect(checked(container, baseElement)).toBe('gt');
  });

  it('an empty value is not carried as 0', () => {
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} value="" />);
    pick(container, baseElement, 'gt');
    expect(lastLeaf(onTree)?.value).not.toBe(0);
  });

  it('a whitespace-only value is not carried as 0', () => {
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} value="  " />);
    pick(container, baseElement, 'gt');
    expect(lastLeaf(onTree)?.value).not.toBe(0);
  });

  it('a non-number is not carried even when a custom number operator would keep NaN', () => {
    const key = `hf305-custom-number-${Math.random().toString(36).slice(2)}`;
    defineOperator({
      key,
      label: 'Custom Number Op',
      appliesToTypes: ['number'],
      valueInputKind: 'number',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: (v) => v == null || v === '',
      applies: () => true,
    });
    const onTree = vi.fn();
    const { container, baseElement } = render(<Host onTree={onTree} value="abc" />);
    pick(container, baseElement, key);
    const leaf = lastLeaf(onTree);
    expect(leaf === undefined || !Number.isNaN(leaf.value as number)).toBe(true);
  });
});
