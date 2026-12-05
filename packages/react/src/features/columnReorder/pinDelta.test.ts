/**
 * `maskDraggedPins(columns, delta)`.
 *
 * The delta uses the shapes of the Grid's own drag state (`Grid.tsx`):
 * `autoPinLeft: string[]`, `autoPinRight: string[]`, `autoUnpinIds: Set<string>`.
 * Ids are `getColumnId(column, index)`.
 *
 * Each per-set case is a mutation guard: a mask that skips one of the three
 * sets fails exactly one case.
 */
import { describe, it, expect } from 'vitest';
import type { GridColumn } from '@gridforge/react-core';
import { effectivePinnedColumns, maskDraggedPins, reconcilePinDelta } from './pinDelta';

type Row = Record<string, unknown>;

function makeColumns(): GridColumn<Row>[] {
  return [
    { id: 'a', accessorKey: 'a', header: 'A', pinned: 'left' },
    { id: 'b', accessorKey: 'b', header: 'B', pinned: 'left' },
    { id: 'c', accessorKey: 'c', header: 'C' },
    { id: 'd', accessorKey: 'd', header: 'D', pinned: 'right' },
  ];
}

const EMPTY = {
  autoPinLeft: [] as string[],
  autoPinRight: [] as string[],
  autoUnpinIds: new Set<string>(),
};

describe('maskDraggedPins', () => {
  it('returns the same array when the delta is empty', () => {
    const columns = makeColumns();
    expect(maskDraggedPins(columns, EMPTY)).toBe(columns);
  });

  it('masks an id in autoUnpinIds; untouched entries keep their reference', () => {
    const columns = makeColumns();
    const out = maskDraggedPins(columns, { ...EMPTY, autoUnpinIds: new Set(['b']) });
    expect(out).not.toBe(columns);
    expect(out).toHaveLength(4);
    expect('pinned' in out[1]).toBe(false);
    expect(out[1]).toMatchObject({ id: 'b', accessorKey: 'b', header: 'B' });
    expect(out[0]).toBe(columns[0]);
    expect(out[2]).toBe(columns[2]);
    expect(out[3]).toBe(columns[3]);
    // The consumer's object is not mutated.
    expect(columns[1].pinned).toBe('left');
  });

  it('masks an id in autoPinRight (centre-then-right round trip leaves it only there)', () => {
    const columns = makeColumns();
    const out = maskDraggedPins(columns, { ...EMPTY, autoPinRight: ['b'] });
    expect('pinned' in out[1]).toBe(false);
    expect(out[0]).toBe(columns[0]);
    expect(out[2]).toBe(columns[2]);
    expect(out[3]).toBe(columns[3]);
    expect(columns[1].pinned).toBe('left');
  });

  it('masks an id in autoPinLeft (a pinned: right column dragged left)', () => {
    const columns = makeColumns();
    const out = maskDraggedPins(columns, { ...EMPTY, autoPinLeft: ['d'] });
    expect('pinned' in out[3]).toBe(false);
    expect(out[0]).toBe(columns[0]);
    expect(out[1]).toBe(columns[1]);
    expect(out[2]).toBe(columns[2]);
    expect(columns[3].pinned).toBe('right');
  });
});

/**
 * `effectivePinnedColumns(pinnedColumns, delta, columns)`.
 * Rule: an id in any delta set (`autoUnpinIds`, `autoPinLeft`, `autoPinRight`) takes its pane from
 * the delta only; consumer pins apply to every other id. One case per set, each a mutation guard.
 */
/** Ids a to e, no `column.pinned`: every delta id in T15 is a present column. */
function makeColumns5(): GridColumn<Row>[] {
  return ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, accessorKey: id, header: id }));
}

describe('effectivePinnedColumns', () => {
  const consumer = () => ({ left: ['a', 'b'], right: ['e'] });

  it('(i) id in autoPinRight and in consumer left: only on the right (T8a mechanism)', () => {
    const input = consumer();
    const out = effectivePinnedColumns(input, { ...EMPTY, autoPinRight: ['b'] }, makeColumns5());
    expect(out.left).toEqual(['a']);
    expect(out.right).toEqual(['e', 'b']);
    expect(input).toEqual(consumer());
  });

  it('(ii) id in autoPinLeft and in consumer right: only on the left', () => {
    const input = consumer();
    const out = effectivePinnedColumns(input, { ...EMPTY, autoPinLeft: ['e'] }, makeColumns5());
    expect(out.right).toEqual([]);
    expect(out.left).toEqual(['a', 'b', 'e']);
    expect(input).toEqual(consumer());
  });

  it('(iii) id in autoUnpinIds only: on neither side', () => {
    const input = consumer();
    const out = effectivePinnedColumns(
      input,
      { ...EMPTY, autoUnpinIds: new Set(['b']) },
      makeColumns5()
    );
    expect(out.left).toEqual(['a']);
    expect(out.right).toEqual(['e']);
    expect(input).toEqual(consumer());
  });

  it('(iv) returns the input reference when the delta is empty', () => {
    const input = consumer();
    expect(effectivePinnedColumns(input, EMPTY, makeColumns5())).toBe(input);
  });
});

/** A delta id whose column is gone is not appended to the pin lists. */
describe('effectivePinnedColumns skips delta ids with no column', () => {
  const withoutB = () => makeColumns5().filter((c) => c.id !== 'b');

  it('autoPinLeft id with no column is not on the left', () => {
    const out = effectivePinnedColumns(
      { left: ['a'] },
      { ...EMPTY, autoPinLeft: ['b'] },
      withoutB()
    );
    expect(out.left).toEqual(['a']);
  });

  it('autoPinRight id with no column is not on the right', () => {
    const out = effectivePinnedColumns(
      { right: ['e'] },
      { ...EMPTY, autoPinRight: ['b'] },
      withoutB()
    );
    expect(out.right).toEqual(['e']);
  });

  it('a present delta id is still appended', () => {
    const out = effectivePinnedColumns(
      { right: ['e'] },
      { ...EMPTY, autoPinRight: ['b'] },
      makeColumns5()
    );
    expect(out.right).toEqual(['e', 'b']);
  });
});

/**
 * Newest change wins: `reconcilePinDelta(delta, base,
 * pinnedColumns, columns)`. `base` is the app's pane per delta id when the id entered the delta.
 */
describe('reconcilePinDelta', () => {
  const cols = (pins: Record<string, 'left' | 'right'> = {}): GridColumn<Row>[] =>
    makeColumns5().map((c) => (pins[c.id as string] ? { ...c, pinned: pins[c.id as string] } : c));

  it('returns null for an empty delta', () => {
    expect(reconcilePinDelta(EMPTY, new Map(), { left: ['a'] }, cols())).toBeNull();
  });

  it('records the app pane of a new delta id and keeps the delta reference', () => {
    const delta = { ...EMPTY, autoUnpinIds: new Set(['b']) };
    const out = reconcilePinDelta(delta, new Map(), {}, cols({ b: 'left' }));
    expect(out?.delta).toBe(delta);
    expect([...out!.base]).toEqual([['b', 'left']]);
  });

  it('returns null when every delta id is recorded and the app pane is unchanged', () => {
    const delta = { ...EMPTY, autoUnpinIds: new Set(['b']) };
    expect(reconcilePinDelta(delta, new Map([['b', 'left']]), {}, cols({ b: 'left' }))).toBeNull();
  });

  it('app change through column.pinned drops the id from autoUnpinIds', () => {
    const delta = { ...EMPTY, autoUnpinIds: new Set(['b', 'c']) };
    const base = new Map<string, 'left' | 'right' | 'center'>([
      ['b', 'left'],
      ['c', 'center'],
    ]);
    const out = reconcilePinDelta(delta, base, {}, cols({ b: 'right' }));
    expect([...out!.delta.autoUnpinIds]).toEqual(['c']);
    expect([...out!.base]).toEqual([['c', 'center']]);
  });

  it('app change through config.pinnedColumns drops the id from autoPinRight', () => {
    const delta = { ...EMPTY, autoPinRight: ['b'], autoUnpinIds: new Set(['b']) };
    const out = reconcilePinDelta(delta, new Map([['b', 'left']]), { left: [] }, cols());
    expect(out!.delta.autoPinRight).toEqual([]);
    expect(out!.delta.autoUnpinIds.size).toBe(0);
    expect(out!.base.size).toBe(0);
  });

  it('app change drops the id from autoPinLeft', () => {
    const delta = { ...EMPTY, autoPinLeft: ['c'] };
    const out = reconcilePinDelta(delta, new Map([['c', 'center']]), { right: ['c'] }, cols());
    expect(out!.delta.autoPinLeft).toEqual([]);
  });

  it('a delta id whose column is missing keeps its recorded pane', () => {
    const delta = { ...EMPTY, autoUnpinIds: new Set(['b']) };
    const withoutB = cols().filter((c) => c.id !== 'b');
    expect(reconcilePinDelta(delta, new Map([['b', 'left']]), {}, withoutB)).toBeNull();
  });

  it('a missing id keeps its recorded pane while another id enters the delta', () => {
    // b dragged to the centre, app hides b, user drags c left, app brings b back still pinned left.
    const hidden = cols().filter((col) => col.id !== 'b');
    const delta = { ...EMPTY, autoPinLeft: ['c'], autoUnpinIds: new Set(['b']) };
    const pass1 = reconcilePinDelta(delta, new Map([['b', 'left']]), {}, hidden);
    expect(pass1!.base.get('b')).toBe('left');
    // Re-render while b is still hidden, then b back with the same pin: the drag holds.
    const pass2 = reconcilePinDelta(delta, pass1!.base, {}, hidden) ?? pass1!;
    expect(reconcilePinDelta(delta, pass2.base, {}, cols({ b: 'left' }))).toBeNull();
  });

  it('a column pinned only by pinned: right, dragged left, goes to the centre when the app unpins it', () => {
    const delta = { ...EMPTY, autoPinLeft: ['d'] };
    const pass1 = reconcilePinDelta(delta, new Map(), {}, cols({ d: 'right' }));
    expect(pass1!.base.get('d')).toBe('right');
    const out = reconcilePinDelta(delta, pass1!.base, {}, cols());
    expect(out!.delta.autoPinLeft).toEqual([]);
  });

  it('left wins over right in the app pane, as in usePinnedColumns', () => {
    const delta = { ...EMPTY, autoUnpinIds: new Set(['b']) };
    // Both sources say left (list) and right (column): app pane is left, unchanged.
    expect(
      reconcilePinDelta(delta, new Map([['b', 'left']]), { left: ['b'] }, cols({ b: 'right' }))
    ).toBeNull();
  });
});
