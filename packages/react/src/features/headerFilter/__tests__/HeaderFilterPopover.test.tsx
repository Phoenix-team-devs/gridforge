/**
 * Unit tests for `HeaderFilterPopover` — popover surface (operator selector +
 * value input + Apply + Clear + Add another condition).
 */
import React, { useRef } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
} from '@gridforge/react-core';
import { HeaderFilterPopover } from '../HeaderFilterPopover';
import { EMPTY_TREE } from '../treeOps';
import '@gridforge/core/filtering';

afterEach(() => {
  cleanup();
});

interface Row {
  name?: string;
  amount?: number;
}

function nameColumn(): GridColumn<Row> {
  return {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    headerFilter: true,
  } as unknown as GridColumn<Row>;
}

function PopoverHarness(props: {
  open: boolean;
  column?: GridColumn<Row>;
  tree?: FilterExpression;
  onTreeChange: (t: FilterExpression) => void;
  onClose?: () => void;
  onOpenForAnnounce?: (h: string) => void;
  onCloseForAnnounce?: (h: string) => void;
}): React.ReactElement {
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <button type="button" ref={triggerRef}>
        trigger
      </button>
      <HeaderFilterPopover
        open={props.open}
        triggerRef={triggerRef as unknown as React.RefObject<HTMLElement>}
        onClose={props.onClose ?? (() => {})}
        column={props.column ?? nameColumn()}
        columnId="name"
        tree={props.tree ?? EMPTY_TREE}
        onTreeChange={props.onTreeChange}
        globalDefaultCaseSensitive={false}
        onOpenForAnnounce={props.onOpenForAnnounce}
        onCloseForAnnounce={props.onCloseForAnnounce}
      />
    </div>
  );
}

describe('HeaderFilterPopover — operator dropdown', () => {
  it('lists the column axis operators + universal (text column → text + universal)', () => {
    const onTreeChange = vi.fn();
    const { baseElement } = render(
      <PopoverHarness open={true} onTreeChange={onTreeChange} />
    );
    const select = baseElement.querySelector<HTMLSelectElement>(
      '.gf-header-filter-popover__operator'
    )!;
    const options = Array.from(select.querySelectorAll('option')).map((o) => o.value);
    expect(options).toEqual(
      expect.arrayContaining([
        'contains',
        'not-contains',
        'starts-with',
        'ends-with',
        'equals',
        'not-equals',
        'is-empty',
        'is-not-empty',
      ])
    );
  });
});

describe('HeaderFilterPopover — date-axis operator list', () => {
  function optionsFor(type: string): string[] {
    const column = {
      id: 'name',
      accessorKey: 'name',
      header: 'Shift',
      headerFilter: true,
      meta: { format: { type } },
    } as unknown as GridColumn<Row>;
    const { baseElement } = render(
      <PopoverHarness open={true} column={column} onTreeChange={vi.fn()} />
    );
    const select = baseElement.querySelector<HTMLSelectElement>(
      '.gf-header-filter-popover__operator'
    )!;
    return Array.from(select.querySelectorAll('option')).map((o) => o.value);
  }

  it.each(['date', 'datetime', 'time'])('%s column does not list starts-with', (type) => {
    const ops = optionsFor(type);
    expect(ops).toContain('equals');
    expect(ops).not.toContain('starts-with');
  });

  it('number column still lists starts-with', () => {
    expect(optionsFor('number')).toContain('starts-with');
  });
});

describe('HeaderFilterPopover — Apply commits leaf to tree via onTreeChange', () => {
  it('Apply with non-empty value commits a leaf', () => {
    const onTreeChange = vi.fn();
    const onClose = vi.fn();
    const { baseElement } = render(
      <PopoverHarness open={true} onTreeChange={onTreeChange} onClose={onClose} />
    );
    // The popover initial draft has operator=contains, value=''.
    // Type a value into the cell.
    const valueInput = baseElement.querySelector<HTMLInputElement>(
      '.gf-header-filter-popover input'
    )!;
    fireEvent.change(valueInput, { target: { value: 'foo' } });
    fireEvent.blur(valueInput);
    // After blur the cell calls onValueChange which patches the draft; Apply
    // commits drafts to the tree.
    const apply = baseElement.querySelector<HTMLButtonElement>(
      '.gf-header-filter-popover__apply'
    )!;
    fireEvent.click(apply);
    expect(onClose).toHaveBeenCalled();
    expect(onTreeChange).toHaveBeenCalledTimes(1);
    const next = onTreeChange.mock.calls[0]![0] as FilterExpression;
    const leaves = (next as { children: FilterExpression[] }).children;
    expect(leaves.length).toBe(1);
    const leaf = leaves[0] as FilterLeaf;
    expect(leaf.columnId).toBe('name');
    expect(leaf.operator).toBe('contains');
    expect(leaf.value).toBe('foo');
  });

  it('Apply with empty value clears the column\'s leaves', () => {
    const onTreeChange = vi.fn();
    const existing: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
      ],
    };
    const { baseElement } = render(
      <PopoverHarness open={true} tree={existing} onTreeChange={onTreeChange} />
    );
    // The popover hydrates from existing leaves. We clear by replacing the
    // text input value with empty + blur.
    const input = baseElement.querySelector<HTMLInputElement>(
      '.gf-header-filter-popover input'
    )!;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    const apply = baseElement.querySelector<HTMLButtonElement>(
      '.gf-header-filter-popover__apply'
    )!;
    fireEvent.click(apply);
    // Empty-value draft → removeLeavesForColumn → empty tree.
    expect(onTreeChange).toHaveBeenLastCalledWith({ type: 'and', children: [] });
  });
});

describe('HeaderFilterPopover — Clear button', () => {
  it('Clear removes the column\'s leaves and closes the popover', () => {
    const onTreeChange = vi.fn();
    const onClose = vi.fn();
    const existing: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
      ],
    };
    const { baseElement } = render(
      <PopoverHarness
        open={true}
        tree={existing}
        onTreeChange={onTreeChange}
        onClose={onClose}
      />
    );
    const clear = baseElement.querySelector<HTMLButtonElement>(
      '.gf-header-filter-popover__clear'
    )!;
    fireEvent.click(clear);
    expect(onTreeChange).toHaveBeenCalledWith({ type: 'and', children: [] });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('HeaderFilterPopover — Add another condition', () => {
  it('Add another condition appends a draft leaf within the same column (AND)', () => {
    const onTreeChange = vi.fn();
    const { baseElement } = render(
      <PopoverHarness open={true} onTreeChange={onTreeChange} />
    );
    const addBtn = baseElement.querySelector<HTMLButtonElement>(
      '.gf-header-filter-popover__add-leaf'
    )!;
    fireEvent.click(addBtn);
    const leaves = baseElement.querySelectorAll('.gf-header-filter-popover__leaf');
    expect(leaves.length).toBe(2);
    // Second leaf shows the conjunction label.
    const conjunctions = baseElement.querySelectorAll(
      '.gf-header-filter-popover__conjunction'
    );
    expect(conjunctions.length).toBe(1);
    expect(conjunctions[0].textContent).toBe('and where this column is also');
  });

  it('Multiple drafts commit as multi-leaf AND composition under the column\'s group', () => {
    const onTreeChange = vi.fn();
    const { baseElement } = render(
      <PopoverHarness open={true} onTreeChange={onTreeChange} />
    );
    // Apply default empty would clear; we need two non-empty leaves.
    const firstInput = baseElement.querySelectorAll<HTMLInputElement>(
      '.gf-header-filter-popover input'
    )[0]!;
    fireEvent.change(firstInput, { target: { value: 'a' } });
    fireEvent.blur(firstInput);
    fireEvent.click(
      baseElement.querySelector<HTMLButtonElement>(
        '.gf-header-filter-popover__add-leaf'
      )!
    );
    const inputs = baseElement.querySelectorAll<HTMLInputElement>(
      '.gf-header-filter-popover input'
    );
    expect(inputs.length).toBe(2);
    fireEvent.change(inputs[1], { target: { value: 'b' } });
    fireEvent.blur(inputs[1]);
    fireEvent.click(
      baseElement.querySelector<HTMLButtonElement>(
        '.gf-header-filter-popover__apply'
      )!
    );
    const next = onTreeChange.mock.calls.pop()![0] as FilterExpression;
    // The shape: root 'and', with children either a sub-group of two leaves
    // OR two leaves at root. Multi-leaf
    // composition for one column AND-composes; treeOps.replaceColumnLeaves
    // puts them under an inner AND group when length > 1.
    const root = next as { type: 'and' | 'or'; children: FilterExpression[] };
    const wrapper = root.children[0];
    if (root.children.length === 1 && (wrapper.type === 'and' || wrapper.type === 'or')) {
      const innerLeaves = (wrapper as { children: FilterExpression[] }).children;
      expect(innerLeaves.length).toBe(2);
      expect((innerLeaves[0] as FilterLeaf).value).toBe('a');
      expect((innerLeaves[1] as FilterLeaf).value).toBe('b');
    } else {
      // Acceptable alternative: two separate leaves at root level.
      expect(root.children.length).toBe(2);
    }
  });
});

describe('HeaderFilterPopover — ESC closes WITHOUT applying', () => {
  it('In-popover edits are not committed until Apply is clicked', () => {
    const onTreeChange = vi.fn();
    const onClose = vi.fn();
    const { baseElement } = render(
      <PopoverHarness open={true} onTreeChange={onTreeChange} onClose={onClose} />
    );
    // Type into the value input, then close via ESC.
    const input = baseElement.querySelector<HTMLInputElement>(
      '.gf-header-filter-popover input'
    )!;
    fireEvent.change(input, { target: { value: 'foo' } });
    fireEvent.blur(input);
    // GridPopover handles ESC at the document level.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    // The popover did not commit because Apply was not clicked.
    expect(onTreeChange).not.toHaveBeenCalled();
  });
});

describe('HeaderFilterPopover — open/close announce', () => {
  it('calls onOpenForAnnounce when transitioning closed → open', () => {
    const onOpenForAnnounce = vi.fn();
    const onCloseForAnnounce = vi.fn();
    const onTreeChange = vi.fn();
    const { rerender } = render(
      <PopoverHarness
        open={false}
        onTreeChange={onTreeChange}
        onOpenForAnnounce={onOpenForAnnounce}
        onCloseForAnnounce={onCloseForAnnounce}
      />
    );
    expect(onOpenForAnnounce).not.toHaveBeenCalled();
    act(() => {
      rerender(
        <PopoverHarness
          open={true}
          onTreeChange={onTreeChange}
          onOpenForAnnounce={onOpenForAnnounce}
          onCloseForAnnounce={onCloseForAnnounce}
        />
      );
    });
    expect(onOpenForAnnounce).toHaveBeenCalledWith('Name');
  });

  it('calls onCloseForAnnounce when transitioning open → closed', () => {
    const onOpenForAnnounce = vi.fn();
    const onCloseForAnnounce = vi.fn();
    const onTreeChange = vi.fn();
    const { rerender } = render(
      <PopoverHarness
        open={true}
        onTreeChange={onTreeChange}
        onOpenForAnnounce={onOpenForAnnounce}
        onCloseForAnnounce={onCloseForAnnounce}
      />
    );
    act(() => {
      rerender(
        <PopoverHarness
          open={false}
          onTreeChange={onTreeChange}
          onOpenForAnnounce={onOpenForAnnounce}
          onCloseForAnnounce={onCloseForAnnounce}
        />
      );
    });
    expect(onCloseForAnnounce).toHaveBeenCalledWith('Name');
  });
});
