import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import '@gridforge/core/filtering';

/**
 * Keys pressed on a focused header-filter operator-menu item must not
 * reach the grid's document-level keyboard engine.
 *
 * The menu is portaled, so an uncontained keydown bubbles to `document`, where the
 * engine ran it against the last focused BODY cell: Enter / Space / a printable key
 * opened an editor there. A bare `HeaderFilterInline` render has no engine and no
 * focused cell, so it cannot see this — the full grid with a clicked body cell is
 * the only setup that reproduces it.
 *
 * Tab / Shift+Tab step through
 * the items; at either end they leave the menu exactly like Tab on the operator
 * button. Header controls are walked in grid order (filter input → its operator
 * button → next column, across pinned panes); past the last one Tab enters the body
 * at the grid's focused cell, which must survive. Tab on the operator
 * button itself never runs the engine's cell navigation. Modifier shortcuts
 * (Cmd/Ctrl+C / +X / +V / +Z) pressed on those same header buttons must nonetheless still
 * reach the engine — the form-control skip must not swallow the clipboard and undo bindings.
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  name: string;
  note: string;
}

const rows: Row[] = [
  { id: 1, name: 'n1', note: 'x1' },
  { id: 2, name: 'n2', note: 'x2' },
  { id: 3, name: 'n3', note: 'x3' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, headerFilter: true },
  { id: 'note', accessorKey: 'note', header: 'Note', size: 120, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as unknown as Record<string, unknown>)[columnId] : undefined;
};

async function flushFrame(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) =>
      typeof requestAnimationFrame !== 'undefined'
        ? requestAnimationFrame(() => resolve())
        : setTimeout(resolve, 0)
    );
  });
}

/**
 * Full grid with the body cell (row 2, `name`) focused by click — not the first cell.
 *
 * NOTE: the click leaves ONE ANIMATION FRAME PENDING — `useCellFocusManager.ts:252-253`
 * defers the DOM `.focus()` — and this helper does not flush it. Tests that move DOM focus
 * elsewhere and then flush frames will see that stale frame pull focus back into the body
 * with no key pressed. Such a test must settle the fixture first; see `settle()` in the
 * focused-body-cell Tab block. Tests that never flush
 * are unaffected, which is why this went unnoticed.
 */
function renderWithFocusedBodyCell(config: Record<string, unknown> = {}) {
  const utils = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        headerFilter: { enabled: true, layout: 'inline' },
        ...config,
      }}
    />
  );
  const cell = utils.container.querySelector(
    '[data-row-index="1"][data-column-id="name"] .gf-cell'
  ) as HTMLElement;
  act(() => {
    fireEvent.mouseDown(cell);
    fireEvent.mouseUp(cell);
    fireEvent.click(cell);
  });
  expect(focusedCell(utils.container), 'no engine-focused body cell').toBe('1/name');
  const trigger = (columnId: string) =>
    utils.container.querySelector<HTMLButtonElement>(
      `.gf-floating-filter-cell[data-column-id="${columnId}"] button.gf-floating-filter-cell__operator-trigger, th[data-column-id="${columnId}"] button.gf-floating-filter-cell__operator-trigger, [data-column-id="${columnId}"] button.gf-floating-filter-cell__operator-trigger`
    )!;
  const input = (columnId: string) =>
    utils.container.querySelector<HTMLInputElement>(
      `[data-column-id="${columnId}"] input.gf-header-filter-cell__input`
    )!;
  return { ...utils, cell, trigger, input };
}

/** `row/column` of the engine's focused body cell, as painted. */
function focusedCell(container: HTMLElement): string | null {
  const el = container.querySelector('.gf-cell-focused');
  if (!el) return null;
  const host = el.closest('[data-row-index][data-column-id]');
  return host ? `${host.getAttribute('data-row-index')}/${host.getAttribute('data-column-id')}` : null;
}

async function openMenu(utils: ReturnType<typeof renderWithFocusedBodyCell>, columnId = 'name') {
  act(() => {
    fireEvent.click(utils.trigger(columnId));
  });
  await flushFrame();
  const item = utils.baseElement.querySelector<HTMLLIElement>(
    'ul.gf-floating-filter-cell__operator-menu li[role="menuitemradio"][tabindex="0"]'
  )!;
  expect(item, 'operator menu did not open').not.toBeNull();
  item.focus();
  return item;
}

/** Records keydowns that escaped the menu itself (target inside `[role="menu"]`). */
function spyMenuLeaks(run: () => void): string[] {
  const leaked: string[] = [];
  const spy = (e: KeyboardEvent) => {
    if ((e.target as Element | null)?.closest?.('[role="menu"]')) leaked.push(e.key);
  };
  document.addEventListener('keydown', spy);
  try {
    run();
  } finally {
    document.removeEventListener('keydown', spy);
  }
  return leaked;
}

function pressTab(el: Element, shiftKey = false) {
  act(() => {
    fireEvent.keyDown(el, { key: 'Tab', shiftKey });
  });
}

function activeDescription(): string {
  const a = document.activeElement as HTMLElement;
  const col = a.closest('[data-column-id]')?.getAttribute('data-column-id');
  if (a.classList.contains('gf-cell')) return `cell:${a.closest('[data-row-index]')?.getAttribute('data-row-index')}/${col}`;
  if (a.classList.contains('gf-floating-filter-cell__operator-trigger')) return `trigger:${col}`;
  if (a.tagName === 'INPUT') return `input:${col}`;
  return `${a.tagName}:${col}`;
}

describe('Header-filter operator menu keys stay out of the grid engine', () => {
  it.each(['Enter', ' ', 'a'])('%j on a focused menu item opens no editor and never reaches document', async (key) => {
    const utils = renderWithFocusedBodyCell();
    const item = await openMenu(utils);
    const leaked = spyMenuLeaks(() => {
      act(() => {
        fireEvent.keyDown(item, { key });
      });
    });
    expect(leaked).toEqual([]);
    expect(document.querySelector('.gf-cell-editing')).toBeNull();
  });

  it('Tab moves within the open menu and never reaches document', async () => {
    const utils = renderWithFocusedBodyCell();
    const item = await openMenu(utils);
    const leaked = spyMenuLeaks(() => pressTab(item));
    expect(leaked).toEqual([]);
    const menu = utils.baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu');
    expect(menu).not.toBeNull();
    expect(document.activeElement).not.toBe(item);
    expect(menu!.contains(document.activeElement)).toBe(true);
    expect(focusedCell(utils.container)).toBe('1/name');
  });
});

describe('Tab out of the operator menu follows the grid Tab order', () => {
  it.each([
    ['Shift+Tab on the first item of Name → Name filter input', 'name', 'Home', true, {}, 'input:name'],
    ['Tab on the last item of Name → Note filter input', 'name', 'End', false, {}, 'input:note'],
    ['Tab on the last item of the LAST filter column → the grid focused cell', 'note', 'End', false, {}, 'cell:1/name'],
    [
      'Tab on the last item of the last LEFT-PINNED column → next column filter input',
      'name',
      'End',
      false,
      { pinnedColumns: { left: ['id', 'name'] } },
      'input:note',
    ],
  ] as const)('%s', async (_label, columnId, edgeKey, shiftKey, config, expected) => {
    const utils = renderWithFocusedBodyCell(config);
    const item = await openMenu(utils, columnId);
    act(() => {
      fireEvent.keyDown(item, { key: edgeKey });
    });
    const leaked = spyMenuLeaks(() => pressTab(document.activeElement!, shiftKey));
    expect(leaked).toEqual([]);
    expect(utils.baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')).toBeNull();
    expect(activeDescription()).toBe(expected);
    // The user's cell survives every exit.
    expect(focusedCell(utils.container)).toBe('1/name');
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
  });
});

describe('Header filter row Tab order', () => {
  it.each([
    ['filter input → its own operator button', 'input', 'name', false, {}, 'trigger:name'],
    ['LAST filter input → its own operator button, not the table', 'input', 'note', false, {}, 'trigger:note'],
    ['operator button (menu closed) → next column filter input', 'trigger', 'name', false, {}, 'input:note'],
    ['Shift+Tab on operator button → its own filter input', 'trigger', 'name', true, {}, 'input:name'],
    ['LAST operator button → the grid focused cell', 'trigger', 'note', false, {}, 'cell:1/name'],
    [
      'last LEFT-PINNED operator button → next column filter input, not the pinned body',
      'trigger',
      'name',
      false,
      { pinnedColumns: { left: ['id', 'name'] } },
      'input:note',
    ],
  ] as const)('%s', (_label, kind, columnId, shiftKey, config, expected) => {
    const utils = renderWithFocusedBodyCell(config);
    const el = kind === 'input' ? utils.input(columnId) : utils.trigger(columnId);
    expect(el, `${kind} for ${columnId} not rendered`).not.toBeNull();
    el.focus();
    pressTab(el, shiftKey);
    expect(activeDescription()).toBe(expected);
    // Tab on a header control never moves the engine's focused cell.
    expect(focusedCell(utils.container)).toBe('1/name');
  });

  it('date/time filter input → its operator button, skipping the tabindex="-1" picker icon', () => {
    const timeColumns: GridColumn<Row>[] = [
      ...columns,
      {
        id: 'when',
        accessorKey: 'note',
        header: 'When',
        size: 160,
        headerFilter: true,
        meta: { format: { type: 'time' } },
      } as GridColumn<Row>,
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={timeColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ headerFilter: { enabled: true, layout: 'inline' } }}
      />
    );
    const input = container.querySelector<HTMLInputElement>('[data-column-id="when"] input')!;
    expect(input, 'time filter input not rendered').not.toBeNull();
    expect(
      container.querySelector('[data-column-id="when"] button.gf-datepicker-icon-btn'),
      'picker icon not rendered'
    ).not.toBeNull();
    input.focus();
    pressTab(input);
    expect(activeDescription()).toBe('trigger:when');
  });
});

describe('Header cells are reachable in visual order in a pinned layout', () => {
  // Before the grid-order walk, the browser's DOM order put each pinned
  // pane's BODY right after that pane's header, so Tab from the pinned Salary
  // header landed on Salary's first body cell — one press per row away from the
  // centre headers, i.e. unreachable at real row counts.
  it('Tab walks left pinned → centre → right pinned, never into the body', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          sorting: { enabled: true },
          pinnedColumns: { left: ['note'], right: ['id'] },
        }}
      />
    );
    const first = container.querySelector<HTMLElement>('.gf-header-cell[data-column-id="note"]')!;
    first.focus();
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      seen.push(activeDescription().split(':')[1]!);
      pressTab(document.activeElement!);
    }
    expect(seen).toEqual(['note', 'name', 'id']);
    // Every stop is still a header, not a body cell.
    expect(document.activeElement!.closest('[data-row-index]')).toBeNull();
  });

  // ─── Tab with an engine-focused body cell ──────────────────────────────────
  // The test above renders BARE: no body cell is ever clicked, so the engine's Tab
  // branch short-circuits at `keyboard.ts:316` (`if (!focusedCell) return;`) and the
  // header walk is perfect for a reason that has nothing to do with containment. It
  // is kept verbatim — it locks that early-return path — and the four tests below
  // lock the same walk with an engine-focused body cell, which is the case that
  // matters: `captureTabIntoGrid` consumes the Tab with `preventDefault()` but never
  // `stopPropagation()`, so the engine's document-BUBBLE listener runs on the same
  // event and navigates from the focused cell. A header cell is a `<div
  // role="columnheader">` / `<th>`, so the engine's tag-based skip guard
  // (`keyboard.ts:214-225`) does not match it.
  // Both paths must stay locked.
  //
  // Two authoring rules follow from the focus race and are not optional:
  //  1. FLUSH FRAMES AFTER EVERY PRESS. `useCellFocusManager.ts:250` moves
  //     `.gf-cell-focused` synchronously but `:253-254` defers the DOM `.focus()` by
  //     one animation frame, so it lands AFTER the capture handler's synchronous
  //     `neighbour.focus()` — the body's write is last and wins. Without a flush only
  //     half the symptom is observable, which is why the bare test above could not
  //     have caught this even with a focused cell. Flush TWO frames, not one: one is
  //     enough for this 3-row non-virtualized fixture (`useGridEngine.ts:49,58`:
  //     `enabled ?? rowCount > 50`), two keeps the assertions valid if the fixture
  //     grows past the threshold and the double-defer at `imperative.ts:133-134`
  //     starts to apply.
  //  2. ASSERT INSIDE THE LOOP, not only after it — the theft happens on press #1.
  //
  // Header cells are tab stops only when sortable or reorderable
  // (`DivHeaderRows.tsx:354`), so every test below passes `sorting: { enabled: true }`.

  /**
   * Drains the animation frame `renderWithFocusedBodyCell()` leaves pending.
   *
   * The helper focuses the body cell by CLICK, and `useCellFocusManager.ts:252-253` defers
   * the DOM `.focus()` by one frame. The helper never flushes it, so the frame is still
   * pending when a test then focuses a header cell — and the test's own first flush
   * executes it, dragging DOM focus back into the body with no Tab pressed at all.
   * Measured, no Tab in the dispatch: `after focus header: header:note` →
   * `after 1 frame: cell:1/name`. That artifact is indistinguishable from the real
   * focus theft at the `activeElement` assertion, so every test below settles the fixture first.
   *
   * Placed per-test rather than inside the helper deliberately: the helper is synchronous
   * and the Tab-order `it.each` and the modifier-shortcut tests are
   * synchronous call sites, so making it `async` would force edits to tests that
   * must stay green UNMODIFIED.
   */
  async function settle(): Promise<void> {
    await flushFrame();
    await flushFrame();
  }

  /** Counts keydowns reaching `document` per phase — the propagation contract itself. */
  function spyPhases(run: () => void) {
    const seen = { capture: 0, bubble: 0, capturedDefaultPrevented: null as boolean | null };
    const cap = (e: KeyboardEvent) => {
      seen.capture += 1;
      seen.capturedDefaultPrevented = e.defaultPrevented;
    };
    const bub = () => {
      seen.bubble += 1;
    };
    document.addEventListener('keydown', cap, true);
    document.addEventListener('keydown', bub);
    try {
      run();
    } finally {
      document.removeEventListener('keydown', cap, true);
      document.removeEventListener('keydown', bub);
    }
    return seen;
  }

  it('header Tab walk with a focused body cell never enters the body (pinned)', async () => {
    const utils = renderWithFocusedBodyCell({
      sorting: { enabled: true },
      pinnedColumns: { left: ['note'], right: ['id'] },
    });
    await settle();
    const first = utils.container.querySelector<HTMLElement>(
      '.gf-header-cell[data-column-id="note"]'
    )!;
    expect(first, 'note header cell not rendered').not.toBeNull();
    first.focus();
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      seen.push(activeDescription().split(':')[1]!);
      pressTab(document.activeElement!);
      await flushFrame();
      await flushFrame();
      expect(
        document.activeElement!.closest('[data-row-index]'),
        `press ${i + 1} carried DOM focus into the body`
      ).toBeNull();
      expect(focusedCell(utils.container), `press ${i + 1} moved the engine's focused cell`).toBe(
        '1/name'
      );
    }
    // Same three header cells the bare-render test above walks.
    expect(seen).toEqual(['note', 'name', 'id']);
  });

  it('Shift+Tab on the first header stop does not run engine Tab navigation', async () => {
    const utils = renderWithFocusedBodyCell({ sorting: { enabled: true } });
    await settle();
    // Unpinned, so grid order is `id` → `name` → `note`, and the whole header row ranks
    // before the whole filter row (`Grid.tsx:3547-3551`): the `id` header cell is the
    // first header stop, where `captureTabIntoGrid` finds no backwards neighbour and
    // hands the key to the browser so focus can leave the grid (`Grid.tsx:3565-3566`).
    const first = utils.container.querySelector<HTMLElement>(
      '.gf-header-cell[data-column-id="id"]'
    )!;
    expect(first, 'id header cell not rendered').not.toBeNull();
    first.focus();

    const dispatch = { notCancelled: null as boolean | null };
    const phases = spyPhases(() => {
      act(() => {
        // `cancelable: true` is mandatory. Without it `preventDefault()` is a no-op,
        // `dispatchEvent` returns `true` unconditionally, and the assertion below is
        // vacuous in exactly the direction that hides this bug — the same trap the
        // `pressAt` helper in the modifier-shortcut block documents.
        dispatch.notCancelled = first.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Tab',
            shiftKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });
    });
    await flushFrame();
    await flushFrame();

    // THE LOCK for this path. `dispatchEvent` returns false iff `preventDefault()` was
    // called anywhere in the dispatch, BUBBLE PHASE INCLUDED, and is unaffected by
    // `stopPropagation()`. Pre-fix the engine cancels at `keyboard.ts:551` and the user
    // cannot leave the grid backwards; post-fix nobody cancels, so the browser's native
    // backwards walk carries focus out. It is equally red if an implementer over-corrects
    // by adding `preventDefault()` at `Grid.tsx:3566`, so this one assertion locks the
    // path in BOTH directions. It must not be dropped or substituted.
    expect(
      dispatch.notCancelled,
      'the Shift+Tab was cancelled — focus cannot leave the grid'
    ).toBe(true);
    // Names the mechanism directly: the engine's document-bubble listener must not run.
    expect(phases.bubble, 'the Shift+Tab reached the engine listener on document').toBe(0);
    // OVER-CORRECTION GUARD ONLY — deliberately green before AND after the fix, and NOT
    // this path's lock. The only `preventDefault()` here pre-fix is the engine's, in the
    // bubble phase, strictly after every capture-phase listener has run, so a capture-phase
    // read is `false` on both sides. It fails only if `preventDefault()` is wrongly added
    // at `Grid.tsx:3566`. Never substitute it for the dispatch-return assertion above.
    expect(phases.capture, 'the capture spy never ran').toBeGreaterThan(0);
    expect(
      phases.capturedDefaultPrevented,
      'a capture-phase handler cancelled the grid exit'
    ).toBe(false);

    expect(focusedCell(utils.container)).toBe('1/name');
    expect(document.activeElement!.closest('[data-row-index]')).toBeNull();
  });

  it('Tab consumed on a header stop does not reach the engine listener; Tab on a body cell still does', async () => {
    const utils = renderWithFocusedBodyCell({ sorting: { enabled: true } });
    await settle();
    const header = utils.container.querySelector<HTMLElement>(
      '.gf-header-cell[data-column-id="id"]'
    )!;
    expect(header, 'id header cell not rendered').not.toBeNull();
    header.focus();

    // The handler consumed the key (`preventDefault()` + `neighbour.focus()`), so it must
    // contain it.
    const onHeader = spyPhases(() => pressTab(header));
    await flushFrame();
    await flushFrame();
    expect(onHeader.capture, 'the capture handler never saw the header Tab').toBe(1);
    expect(onHeader.bubble, 'the header Tab reached the engine listener on document').toBe(0);
    expect(focusedCell(utils.container)).toBe('1/name');

    // OVER-CORRECTION GUARD — deliberately green before AND after the fix, and NOT a lock
    // on the focus-theft fix. `Grid.tsx:3525` returns for targets inside `.gf-cell` ("Engine handles
    // cell-to-cell Tab; let it bubble"), so containment there would silently kill ALL
    // cell-to-cell Tab navigation — the highest-consequence way of
    // getting this fix wrong. A guard that is green on both sides is the correct shape for
    // a MUST-NOT path; do not rewrite it chasing redness.
    const cell = utils.container.querySelector<HTMLElement>(
      '[data-row-index="1"][data-column-id="name"] .gf-cell'
    )!;
    cell.focus();
    // Relative, not absolute: pre-fix the header press above has already moved the ring, so
    // an absolute expectation would make this guard red pre-fix for the wrong reason. What
    // it must assert is only that engine Tab navigation still runs at all.
    const ringBefore = focusedCell(utils.container);
    const onCell = spyPhases(() => pressTab(cell));
    await flushFrame();
    await flushFrame();
    expect(onCell.capture).toBe(1);
    expect(onCell.bubble, 'cell-to-cell Tab no longer reaches the engine').toBe(1);
    expect(
      focusedCell(utils.container),
      'cell-to-cell Tab navigation stopped moving the focused cell'
    ).not.toBe(ringBefore);
  });

  it("Tab past the last header cell lands exactly on the engine's focused cell", async () => {
    // `...config` is spread AFTER the baked `headerFilter` in `renderWithFocusedBodyCell`,
    // so the filter row is genuinely off here and the `note` header cell is the last header
    // stop in grid order — the path that falls through into the body at `Grid.tsx:3567`.
    const utils = renderWithFocusedBodyCell({
      sorting: { enabled: true },
      headerFilter: { enabled: false },
    });
    await settle();
    expect(
      utils.container.querySelector('input.gf-header-filter-cell__input'),
      'filter row still rendered — the header filter override did not win'
    ).toBeNull();
    const last = utils.container.querySelector<HTMLElement>(
      '.gf-header-cell[data-column-id="note"]'
    )!;
    expect(last, 'note header cell not rendered').not.toBeNull();
    last.focus();
    pressTab(last);
    await flushFrame();
    await flushFrame();
    // Body entry lands ON the engine's tracked cell, not one stop past it:
    // pre-fix the capture handler focuses 1/name synchronously and the engine's deferred
    // `.focus()` then overwrites it with the cell it navigated to.
    expect(activeDescription()).toBe('cell:1/name');
    expect(focusedCell(utils.container)).toBe('1/name');
  });
});

describe('Modifier shortcuts survive focus on a header-filter button', () => {
  // `BUTTON` was added to the engine's form-control skip list without the modifier
  // exception that was already established for the header select-all
  // checkbox, so Cmd+C / +V / +Z pressed while DOM focus sat on an operator trigger or the
  // clear `×` never reached the clipboard / undo bindings — no copy, no undo, no feedback,
  // and no `preventDefault` either, so the browser's native copy found nothing in a <button>.
  //
  // Clipboard and undo/redo are left at their defaults on purpose: `e.preventDefault()` runs
  // BEFORE the optional callback in every one of those bindings (`keyboard.ts:269` before
  // `:270`, `:303` before `:304`), so `defaultPrevented` at `document` is observable without
  // any config override. (`clipboard: { enabled: true }` is not a valid key — `ClipboardConfig`
  // nests `enabled` under `copy` / `cut` / `paste` — and the harness's `Record<string, unknown>`
  // config parameter would not catch the mistake.)

  // Cmd+C here genuinely reaches the real `onCopy`, which awaits
  // `navigator.clipboard.writeText` (`ClipboardManager.ts:84` ← `useEditCallbacks.ts:515` ←
  // `keyboard.ts:278`). jsdom ships no `navigator.clipboard`, so without a stub that promise
  // rejects unhandled and vitest exits non-zero even with every test green — which fails the
  // required CI check on colour-green runs.
  // Before the fix the guard swallowed the event and the promise never existed,
  // which is why red-first could not surface this.
  //
  // Same intent as the stub at `__tests__/integration/Grid.copy.test.tsx:29-32`, but installed
  // with `defineProperty` on the real `navigator` instead of replacing the global object: this
  // file also hosts other blocks, and a spread
  // replacement would drop every prototype-backed property (`platform`, `userAgent`, …) for
  // the rest of the run. `vi.spyOn` is not available — there is no `clipboard` object to spy on.
  let writeText: ReturnType<typeof vi.fn>;
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard');

  beforeEach(() => {
    writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    } else {
      delete (globalThis.navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  /**
   * Dispatches a keydown ON THE ELEMENT — never on `document`, where `e.target` would not be
   * the button and the whole assertion would go vacuous — and reports
   * `defaultPrevented` as seen by a `document`-level listener, i.e. "the engine handled it".
   */
  function pressAt(el: Element, init: KeyboardEventInit): boolean {
    let seenAtDocument: boolean | null = null;
    const spy = (e: KeyboardEvent) => {
      seenAtDocument = e.defaultPrevented;
    };
    document.addEventListener('keydown', spy);
    try {
      act(() => {
        // `cancelable` matters: without it preventDefault() is a no-op and every
        // defaultPrevented assertion below is silently vacuous.
        el.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
        );
      });
    } finally {
      document.removeEventListener('keydown', spy);
    }
    expect(seenAtDocument, 'keydown never reached document').not.toBeNull();
    return seenAtDocument!;
  }

  it('Cmd+C on the focused operator trigger is handled by the engine', () => {
    const utils = renderWithFocusedBodyCell();
    const trigger = utils.trigger('name');
    expect(trigger, 'operator trigger not rendered').not.toBeNull();
    trigger.focus();

    expect(pressAt(trigger, { key: 'c', metaKey: true })).toBe(true);
    // Beyond "the engine handled the key": the copy actually ran end to end and wrote the
    // focused cell (row 1 / `name`) to the clipboard.
    expect(writeText).toHaveBeenCalledWith('n2');
  });

  it('Cmd+Z on the focused operator trigger is handled by the engine', () => {
    const utils = renderWithFocusedBodyCell();
    const trigger = utils.trigger('name');
    expect(trigger, 'operator trigger not rendered').not.toBeNull();
    trigger.focus();

    expect(pressAt(trigger, { key: 'z', metaKey: true })).toBe(true);
  });

  it('Cmd+C on the clear × button is handled by the engine', () => {
    const utils = renderWithFocusedBodyCell();
    // The `×` only renders once a filter leaf is committed. Enter commits immediately and
    // cancels the pending `'live'` debounce (HeaderFilterCell.tsx:306-310) — no fake timers.
    const input = utils.input('name');
    expect(input, 'filter input not rendered').not.toBeNull();
    act(() => {
      fireEvent.change(input, { target: { value: 'n1' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    const clear = utils.container.querySelector<HTMLButtonElement>(
      '[data-column-id="name"] button.gf-floating-filter-cell__clear'
    )!;
    expect(clear, 'clear × not rendered — the filter leaf did not commit').not.toBeNull();
    clear.focus();

    expect(pressAt(clear, { key: 'c', metaKey: true })).toBe(true);
    // No `writeText` assertion here, deliberately: committing the `n1` leaf filters the body
    // down to one row and drops the engine's focused cell (measured — `.gf-cell-focused` is
    // gone), so `ClipboardManager.copy` has neither a selection nor a focused cell and writes
    // nothing. `defaultPrevented` is still the right probe — `preventDefault()` runs at
    // `keyboard.ts:269`, before the callback — and it is exactly what regressed.
  });
});
