/**
 * Unit tests for tree-manipulation helpers used by the popover + inline
 * surfaces. Multi-leaf composition within a column = AND.
 */
import { describe, it, expect } from 'vitest';
import type { FilterExpression, FilterLeaf } from '@gridforge/react-core';
import {
  EMPTY_TREE,
  cloneTree,
  collectLeavesForColumn,
  findFirstLeafForColumn,
  makeLeaf,
  removeLeavesForColumn,
  replaceColumnLeaves,
  upsertSingleLeafForColumn,
} from '../treeOps';

const nameLeaf: FilterLeaf = {
  type: 'filter',
  columnId: 'name',
  operator: 'contains',
  value: 'foo',
};
const amountLeaf: FilterLeaf = {
  type: 'filter',
  columnId: 'amount',
  operator: 'gt',
  value: 100,
};
const otherNameLeaf: FilterLeaf = {
  type: 'filter',
  columnId: 'name',
  operator: 'ends-with',
  value: 'bar',
};

describe('EMPTY_TREE', () => {
  it('is the canonical "no filters active" form', () => {
    expect(EMPTY_TREE).toEqual({ type: 'and', children: [] });
  });
});

describe('collectLeavesForColumn', () => {
  it('returns empty array for empty tree', () => {
    expect(collectLeavesForColumn(EMPTY_TREE, 'name')).toEqual([]);
  });

  it('collects all leaves for the given column from a flat tree', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [nameLeaf, amountLeaf, otherNameLeaf],
    };
    expect(collectLeavesForColumn(tree, 'name')).toEqual([nameLeaf, otherNameLeaf]);
    expect(collectLeavesForColumn(tree, 'amount')).toEqual([amountLeaf]);
    expect(collectLeavesForColumn(tree, 'nope')).toEqual([]);
  });

  it('collects leaves from nested groups (depth-first)', () => {
    const tree: FilterExpression = {
      type: 'or',
      children: [
        { type: 'and', children: [nameLeaf, amountLeaf] },
        otherNameLeaf,
      ],
    };
    expect(collectLeavesForColumn(tree, 'name')).toEqual([nameLeaf, otherNameLeaf]);
  });
});

describe('findFirstLeafForColumn', () => {
  it('returns undefined when no leaf matches', () => {
    expect(findFirstLeafForColumn(EMPTY_TREE, 'name')).toBeUndefined();
  });

  it('returns the first leaf in depth-first order', () => {
    const tree: FilterExpression = {
      type: 'or',
      children: [
        { type: 'and', children: [nameLeaf] },
        otherNameLeaf,
      ],
    };
    expect(findFirstLeafForColumn(tree, 'name')).toBe(nameLeaf);
  });
});

describe('removeLeavesForColumn', () => {
  it('removes all leaves for the column; preserves cross-column leaves', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [nameLeaf, amountLeaf, otherNameLeaf],
    };
    const next = removeLeavesForColumn(tree, 'name');
    expect(next).toEqual({ type: 'and', children: [amountLeaf] });
  });

  it('returns the empty tree when removing the only column leaves', () => {
    const tree: FilterExpression = { type: 'and', children: [nameLeaf] };
    expect(removeLeavesForColumn(tree, 'name')).toEqual(EMPTY_TREE);
  });

  it('preserves the rest when removing from nested groups', () => {
    const tree: FilterExpression = {
      type: 'or',
      children: [
        { type: 'and', children: [nameLeaf, amountLeaf] },
        otherNameLeaf,
      ],
    };
    const next = removeLeavesForColumn(tree, 'name');
    // 'name' leaves removed at every depth; 'amount' branch preserved.
    expect(next).toEqual({
      type: 'or',
      children: [{ type: 'and', children: [amountLeaf] }],
    });
  });

  it('returns the original tree unchanged when no leaves match the column', () => {
    const tree: FilterExpression = { type: 'and', children: [amountLeaf] };
    expect(removeLeavesForColumn(tree, 'name')).toEqual(tree);
  });
});

describe('replaceColumnLeaves', () => {
  const newNameLeaf: FilterLeaf = {
    type: 'filter',
    columnId: 'name',
    operator: 'starts-with',
    value: 'baz',
  };
  const newNameLeaf2: FilterLeaf = {
    type: 'filter',
    columnId: 'name',
    operator: 'ends-with',
    value: 'q',
  };

  it('replaces a single leaf and preserves cross-column leaves', () => {
    const tree: FilterExpression = { type: 'and', children: [nameLeaf, amountLeaf] };
    const next = replaceColumnLeaves(tree, 'name', [newNameLeaf]);
    expect(next).toEqual({ type: 'and', children: [amountLeaf, newNameLeaf] });
  });

  it('composes multi-leaf-per-column under an inner AND sub-group', () => {
    const tree: FilterExpression = { type: 'and', children: [amountLeaf] };
    const next = replaceColumnLeaves(tree, 'name', [newNameLeaf, newNameLeaf2]);
    expect(next).toEqual({
      type: 'and',
      children: [
        amountLeaf,
        { type: 'and', children: [newNameLeaf, newNameLeaf2] },
      ],
    });
  });

  it('empty nextLeaves removes the column entirely', () => {
    const tree: FilterExpression = { type: 'and', children: [nameLeaf, amountLeaf] };
    const next = replaceColumnLeaves(tree, 'name', []);
    expect(next).toEqual({ type: 'and', children: [amountLeaf] });
  });
});

// `joinOrAcrossWithAnd` joins a new column with AND instead of
// building OR across columns under an `or` root. Callers pass it when no module accepts OR across.
describe('replaceColumnLeaves / upsertSingleLeafForColumn — joinOrAcrossWithAnd', () => {
  const n1: FilterLeaf = { type: 'filter', columnId: 'name', operator: 'equals', value: 'Ann' };
  const n2: FilterLeaf = { type: 'filter', columnId: 'name', operator: 'equals', value: 'Bob' };
  const n3: FilterLeaf = { type: 'filter', columnId: 'name', operator: 'equals', value: 'Cara' };
  const a: FilterLeaf = { type: 'filter', columnId: 'age', operator: 'gt', value: 30 };
  const a1: FilterLeaf = { type: 'filter', columnId: 'age', operator: 'gt', value: 30 };
  const a2: FilterLeaf = { type: 'filter', columnId: 'age', operator: 'lt', value: 40 };
  const orNames = (): FilterExpression => ({ type: 'or', children: [n1, n2] });

  it('U1 replaceColumnLeaves: flag off appends under an or root (today)', () => {
    expect(replaceColumnLeaves(orNames(), 'age', [a], false)).toEqual({
      type: 'or',
      children: [n1, n2, a],
    });
  });

  it('U2 replaceColumnLeaves: flag on joins OR across with AND', () => {
    expect(replaceColumnLeaves(orNames(), 'age', [a], true)).toEqual({
      type: 'and',
      children: [orNames(), a],
    });
    expect(replaceColumnLeaves(orNames(), 'age', [a1, a2], true)).toEqual({
      type: 'and',
      children: [orNames(), { type: 'and', children: [a1, a2] }],
    });
  });

  it('U3 replaceColumnLeaves: flag on leaves AND roots and one-child results unchanged', () => {
    expect(replaceColumnLeaves({ type: 'and', children: [n1] }, 'age', [a], true)).toEqual({
      type: 'and',
      children: [n1, a],
    });
    expect(replaceColumnLeaves({ type: 'or', children: [] }, 'age', [a], true)).toEqual({
      type: 'or',
      children: [a],
    });
    expect(replaceColumnLeaves(orNames(), 'name', [n3], true)).toEqual({
      type: 'or',
      children: [n3],
    });
  });

  it('U4 upsertSingleLeafForColumn forwards the flag', () => {
    expect(upsertSingleLeafForColumn(orNames(), 'age', a, true)).toEqual({
      type: 'and',
      children: [orNames(), a],
    });
  });

  it('U5 removal drops emptied nested groups; the root keeps its type', () => {
    expect(
      removeLeavesForColumn({ type: 'and', children: [orNames(), a] }, 'name')
    ).toEqual({ type: 'and', children: [a] });
    expect(
      removeLeavesForColumn(
        { type: 'or', children: [{ type: 'and', children: [n1] }, a] },
        'name'
      )
    ).toEqual({ type: 'or', children: [a] });
    expect(
      removeLeavesForColumn(
        { type: 'and', children: [{ type: 'and', children: [n1] }, a] },
        'name'
      )
    ).toEqual({ type: 'and', children: [a] });
    expect(removeLeavesForColumn(orNames(), 'name')).toEqual({ type: 'or', children: [] });
  });
});

describe('makeLeaf', () => {
  it('builds a leaf without caseSensitive when undefined', () => {
    const leaf = makeLeaf('name', 'contains', 'foo', undefined);
    expect(leaf).toEqual({
      type: 'filter',
      columnId: 'name',
      operator: 'contains',
      value: 'foo',
    });
    expect('caseSensitive' in leaf).toBe(false);
  });

  it('includes caseSensitive when explicitly true or false', () => {
    const leafTrue = makeLeaf('name', 'contains', 'foo', true);
    const leafFalse = makeLeaf('name', 'contains', 'foo', false);
    expect(leafTrue.caseSensitive).toBe(true);
    expect(leafFalse.caseSensitive).toBe(false);
  });
});

describe('upsertSingleLeafForColumn', () => {
  it('inserts a leaf when none exists for the column', () => {
    const next = upsertSingleLeafForColumn(EMPTY_TREE, 'name', nameLeaf);
    expect(next).toEqual({ type: 'and', children: [nameLeaf] });
  });

  it('replaces the column\'s existing leaf', () => {
    const tree: FilterExpression = { type: 'and', children: [nameLeaf, amountLeaf] };
    const replacement: FilterLeaf = {
      type: 'filter',
      columnId: 'name',
      operator: 'equals',
      value: 'baz',
    };
    const next = upsertSingleLeafForColumn(tree, 'name', replacement);
    expect(next).toEqual({ type: 'and', children: [amountLeaf, replacement] });
  });

  it('removes the column leaf when nextLeaf is null', () => {
    const tree: FilterExpression = { type: 'and', children: [nameLeaf, amountLeaf] };
    const next = upsertSingleLeafForColumn(tree, 'name', null);
    expect(next).toEqual({ type: 'and', children: [amountLeaf] });
  });
});

describe('cloneTree', () => {
  it('deep-clones group + leaf nodes (mutation of clone does not affect source)', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'amount', operator: 'between', value: [10, 100] },
      ],
    };
    const clone = cloneTree(tree);
    expect(clone).toEqual(tree);
    expect(clone).not.toBe(tree);
    // The array inside the leaf value is also cloned (no aliasing).
    const leafOriginal = tree.children[0] as FilterLeaf;
    const leafClone = (clone as { children: FilterExpression[] }).children[0] as FilterLeaf;
    expect(leafClone.value).not.toBe(leafOriginal.value);
  });

  it('clones caseSensitive when present', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [
        {
          type: 'filter',
          columnId: 'name',
          operator: 'contains',
          value: 'x',
          caseSensitive: true,
        },
      ],
    };
    const clone = cloneTree(tree);
    expect((clone as { children: FilterExpression[] }).children[0]).toEqual({
      type: 'filter',
      columnId: 'name',
      operator: 'contains',
      value: 'x',
      caseSensitive: true,
    });
  });

  it('clones an empty tree to a structurally-equal empty tree', () => {
    const clone = cloneTree(EMPTY_TREE);
    expect(clone).toEqual(EMPTY_TREE);
    expect(clone).not.toBe(EMPTY_TREE);
  });
});
