import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, renderHook, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge, type GridRef } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { useCellFocusManager } from '../../packages/react/src/hooks/useCellFocusManager';

/**
 * Keyboard focus follow-ups (WCAG 2.1.2 / 2.4.3):
 * a deferred cell focus must not pull focus back after it left the grid,
 * edge Tab in an editor that cannot leave keeps focus on the cell,
 * Tab / Shift+Tab out of a grid in a modal dialog stays in the dialog,
 * Ctrl+Z during an edit with a custom renderCell keeps focus on the cell,
 * the tabbable selector covers contenteditable, summary and iframe,
 * Ctrl+Home on a row-virtualized grid (not reproduced).
 */
afterEach(() => cleanup());

type Row = { id: number; name: string; value: number };

function makeRows(n: number): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `Name ${i + 1}`,
    value: (i + 1) * 10,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 120 },
];

const getCellValue = (rows: Row[]) => (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as any)?.[columnId];

const cellEl = (container: HTMLElement, r: number, c: string) =>
  container.querySelector(`[data-row-index="${r}"][data-column-id="${c}"] .gf-cell`) as HTMLElement;

function clickCell(container: HTMLElement, r: number, c: string) {
  const cell = cellEl(container, r, c);
  act(() => {
    fireEvent.mouseDown(cell, { button: 0, detail: 1 });
    fireEvent.click(cell);
  });
  cell.focus();
  return cell;
}

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

function tab(target: Element, shiftKey = false) {
  act(() => {
    fireEvent.keyDown(target, { key: 'Tab', shiftKey });
  });
}

/** Fires Tab and returns whether the grid kept the key (`preventDefault`). */
function keyKept(target: Element, shiftKey = false) {
  let kept = false;
  act(() => {
    kept = !fireEvent.keyDown(target, { key: 'Tab', shiftKey });
  });
  return kept;
}

async function openEditor(container: HTMLElement, r: number, c: string) {
  const cell = clickCell(container, r, c);
  await flushFrames();
  act(() => {
    fireEvent.keyDown(cell, { key: 'Enter' });
  });
  await flushFrames();
  const input = container.querySelector(
    `[data-row-index="${r}"][data-column-id="${c}"] input`
  ) as HTMLInputElement;
  expect(input, 'Enter must open the editor').not.toBeNull();
  return input;
}

describe('edge Tab in an editor that cannot leave keeps focus on the cell', () => {
  function renderGrid(navigation: { tabExitsGrid?: boolean } | undefined, after: boolean) {
    const rows = makeRows(3);
    return render(
      <div>
        <button data-testid="before">before</button>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            ...(navigation ? { navigation } : {}),
            editing: { enabled: true, activation: ['enter'] },
          }}
        />
        {after && <button data-testid="after">after</button>}
      </div>
    );
  }

  it('tabExitsGrid: false, Tab in the last cell editor commits and focus is on that cell, not the body', async () => {
    const utils = renderGrid({ tabExitsGrid: false }, true);
    const input = await openEditor(utils.container, 2, 'value');
    act(() => {
      fireEvent.change(input, { target: { value: '99' } });
    });
    tab(input);
    await flushFrames();
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
    expect(document.activeElement).toBe(cellEl(utils.container, 2, 'value'));
  });

  it('tabExitsGrid: false, Shift+Tab in the first cell editor: focus is on that cell', async () => {
    const utils = renderGrid({ tabExitsGrid: false }, true);
    const input = await openEditor(utils.container, 0, 'id');
    tab(input, true);
    await flushFrames();
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
    expect(document.activeElement).toBe(cellEl(utils.container, 0, 'id'));
  });

  it('default, nothing focusable after the grid: Tab in the last cell editor leaves focus on that cell (current behaviour)', async () => {
    const utils = renderGrid(undefined, false);
    const input = await openEditor(utils.container, 2, 'value');
    tab(input);
    await flushFrames();
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
    expect(document.activeElement).toBe(cellEl(utils.container, 2, 'value'));
  });

  it('default, a control after the grid: Tab still leaves the grid (unchanged)', async () => {
    const utils = renderGrid(undefined, true);
    const input = await openEditor(utils.container, 2, 'value');
    tab(input);
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('after'));
  });
});

describe('a grid inside a modal dialog keeps Tab / Shift+Tab in the dialog', () => {
  function renderInDialog(
    insideBefore: boolean,
    insideAfter: boolean,
    element: 'div' | 'dialog' = 'div'
  ) {
    const rows = makeRows(3);
    const inner = (
      <>
        {insideBefore && <button data-testid="in-before">in before</button>}
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          // No sortable header, so no header Tab stop: Shift+Tab on the first cell goes to the page.
          config={{ sorting: { enabled: false }, editing: { enabled: true, activation: ['enter'] } }}
        />
        {insideAfter && <button data-testid="in-after">in after</button>}
      </>
    );
    return render(
      <div>
        <button data-testid="behind-before">behind before</button>
        {element === 'dialog' ? (
          <dialog open>{inner}</dialog>
        ) : (
          <div role="dialog" aria-modal="true">
            {inner}
          </div>
        )}
        <button data-testid="behind-after">behind after</button>
      </div>
    );
  }

  it('a non-modal <dialog open> is part of the page: Tab on the last cell goes on to the page control after it (no trap)', async () => {
    const utils = renderInDialog(true, false, 'dialog');
    const cell = clickCell(utils.container, 2, 'value');
    await flushFrames();
    tab(cell);
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('behind-after'));
  });

  it('with sortable headers, Shift+Tab on the first cell goes to the last header stop, not out of the dialog', async () => {
    const rows = makeRows(3);
    const utils = render(
      <div role="dialog" aria-modal="true">
        <button data-testid="in-before">in before</button>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      </div>
    );
    const cell = clickCell(utils.container, 0, 'id');
    await flushFrames();
    tab(cell, true);
    await flushFrames();
    expect(document.activeElement).toBe(
      utils.container.querySelector('[role="columnheader"][data-column-id="value"]')
    );
  });

  it('Shift+Tab on the first cell goes to the control before the grid inside the dialog', async () => {
    const utils = renderInDialog(true, true);
    const cell = clickCell(utils.container, 0, 'id');
    await flushFrames();
    tab(cell, true);
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('in-before'));
  });

  it('Tab on the last cell goes to the control after the grid inside the dialog', async () => {
    const utils = renderInDialog(true, true);
    const cell = clickCell(utils.container, 2, 'value');
    await flushFrames();
    tab(cell);
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('in-after'));
  });

  it('nothing before the grid in the dialog: Shift+Tab on the first cell keeps the key and the cell', async () => {
    const utils = renderInDialog(false, true);
    const cell = clickCell(utils.container, 0, 'id');
    await flushFrames();
    expect(keyKept(cell, true), 'the browser must not take focus behind the dialog').toBe(true);
    await flushFrames();
    expect(document.activeElement).toBe(cell);
  });

  it('a browser without the :modal selector (closest throws a SyntaxError): Tab still moves within the aria-modal dialog', async () => {
    const original = Element.prototype.closest;
    Element.prototype.closest = function (this: Element, sel: string) {
      if (sel.includes(':modal')) throw new DOMException(`'${sel}' is not a valid selector`, 'SyntaxError');
      return original.call(this, sel);
    } as typeof Element.prototype.closest;
    try {
      const utils = renderInDialog(true, true);
      const cell = clickCell(utils.container, 0, 'id');
      await flushFrames();
      tab(cell, true);
      await flushFrames();
      expect(document.activeElement).toBe(utils.getByTestId('in-before'));
    } finally {
      Element.prototype.closest = original;
    }
  });

  it('nothing after the grid in the dialog: Tab in the last cell editor keeps focus on the cell, not behind the dialog', async () => {
    const utils = renderInDialog(true, false);
    const input = await openEditor(utils.container, 2, 'value');
    tab(input);
    await flushFrames();
    expect(document.activeElement).toBe(cellEl(utils.container, 2, 'value'));
  });
});

describe('the tabbable selector', () => {
  for (const [label, el] of [
    [
      'contenteditable',
      <div key="c" data-testid="next" contentEditable suppressContentEditableWarning />,
    ],
    [
      'summary',
      <details key="s">
        <summary data-testid="next">more</summary>
      </details>,
    ],
    ['iframe', <iframe key="i" data-testid="next" title="frame" />],
  ] as const) {
    it(`Tab on the last cell moves to a ${label} after the grid`, async () => {
      const rows = makeRows(3);
      const utils = render(
        <div>
          <GridForge
            rows={rows}
            columns={columns}
            getCellValue={getCellValue(rows)}
            onCellChange={() => {}}
          />
          {el}
          <button data-testid="later">later</button>
        </div>
      );
      const cell = clickCell(utils.container, 2, 'value');
      await flushFrames();
      tab(cell);
      await flushFrames();
      expect(document.activeElement).toBe(utils.getByTestId('next'));
    });
  }
});

describe('an explicit tabindex decides', () => {
  it('a contenteditable with tabindex -1 after the grid is skipped', async () => {
    const rows = makeRows(3);
    const utils = render(
      <div>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
        <div contentEditable suppressContentEditableWarning tabIndex={-1} />
        <button data-testid="next">next</button>
      </div>
    );
    const cell = clickCell(utils.container, 2, 'value');
    await flushFrames();
    tab(cell);
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('next'));
  });
});

describe('Ctrl+Z during an edit with a custom renderCell keeps focus on the cell', () => {
  it('the editor closes, focus is on the cell, and ArrowDown moves on', async () => {
    const rows = makeRows(3);
    const utils = render(
      <div>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{ editing: { enabled: true, activation: ['enter'] } }}
          renderCell={(p: any) => <span>{String(p.value)}</span>}
        />
        <button>after</button>
      </div>
    );
    const input = await openEditor(utils.container, 1, 'name');
    const editingCell = cellEl(utils.container, 1, 'name');
    act(() => {
      fireEvent.change(input, { target: { value: 'typed' } });
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    });
    await flushFrames();
    // The root cause: the cell element of the edit is replaced when the editor closes.
    expect(editingCell.isConnected).toBe(false);
    expect(
      utils.container.querySelector('[data-row-index="1"][data-column-id="name"] input')
    ).toBeNull();
    expect(document.activeElement).toBe(cellEl(utils.container, 1, 'name'));
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    });
    await flushFrames();
    expect(document.activeElement).toBe(cellEl(utils.container, 2, 'name'));
  });
});

describe('a deferred cell focus does not pull focus back after it left the grid', () => {
  const savedResizeObserver = globalThis.ResizeObserver;
  let restoreSize: (() => void) | null = null;
  beforeAll(() => {
    globalThis.ResizeObserver = class ResizeObserver {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) {
        queueMicrotask(() => {
          const contentRect = new DOMRect(0, 0, 600, 400);
          this.callback(
            [
              {
                target,
                contentRect,
                borderBoxSize: [{ inlineSize: 600, blockSize: 400 }],
                contentBoxSize: [{ inlineSize: 600, blockSize: 400 }],
                devicePixelContentBoxSize: [],
              } as unknown as ResizeObserverEntry,
            ],
            this
          );
        });
      }
      unobserve() {}
      disconnect() {}
    } as typeof ResizeObserver;
    const isScroller = (el: HTMLElement) =>
      el.classList?.contains('gf-unified-scroll') === true ||
      el.classList?.contains('gf-pane-center') === true;
    const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return isScroller(this) ? 600 : (ogCW?.get?.call(this) ?? 0);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return isScroller(this) ? 400 : (ogCH?.get?.call(this) ?? 0);
      },
    });
    restoreSize = () => {
      if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
      if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    };
  });
  afterAll(() => {
    globalThis.ResizeObserver = savedResizeObserver;
    restoreSize?.();
  });

  function renderVirt(extra?: Record<string, unknown>) {
    const rows = makeRows(50);
    const ref = React.createRef<GridRef>();
    const utils = render(
      <div>
        <button data-testid="before">before</button>
        <GridForge
          ref={ref}
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            // No sortable header, so no header Tab stop: Shift+Tab on the first cell goes to the page.
            sorting: { enabled: false },
            virtualization: { enabled: true },
            editing: { enabled: true, activation: ['enter'] },
            ...extra,
          }}
        />
        <button data-testid="after">after</button>
      </div>
    );
    return { ...utils, ref };
  }

  it('virtualized grid: ArrowUp then Shift+Tab in the same frame, focus stays on the control before the grid', async () => {
    const utils = renderVirt();
    await flushFrames();
    const cell = clickCell(utils.container, 1, 'id');
    await flushFrames();
    expect(document.activeElement).toBe(cell);
    act(() => {
      fireEvent.keyDown(cell, { key: 'ArrowUp' });
    });
    const first = cellEl(utils.container, 0, 'id');
    first.focus();
    tab(first, true);
    expect(document.activeElement).toBe(utils.getByTestId('before'));
    await flushFrames();
    expect(document.activeElement).toBe(utils.getByTestId('before'));
  });

  it('virtualized grid: ArrowUp alone still focuses the new cell (the reveal frame runs)', async () => {
    const utils = renderVirt();
    await flushFrames();
    const cell = clickCell(utils.container, 1, 'id');
    await flushFrames();
    act(() => {
      fireEvent.keyDown(cell, { key: 'ArrowUp' });
    });
    await flushFrames();
    expect(document.activeElement).toBe(cellEl(utils.container, 0, 'id'));
  });

  it('row-virtualized grid, pinned columns, custom renderers, row selection: Ctrl+Home after Ctrl+End leaves DOM focus on the first cell', async () => {
    const rows = makeRows(100);
    const utils = render(
      <div>
        <button data-testid="before">before</button>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          renderCell={(p: any) => <span>{String(p.value)}</span>}
          config={{
            virtualization: { enabled: true },
            pinnedColumns: { left: ['name'], right: ['value'] },
            selection: { row: 'multi' },
          }}
        />
      </div>
    );
    await flushFrames();
    const start = clickCell(utils.container, 0, 'id');
    await flushFrames();
    act(() => {
      fireEvent.keyDown(start, { key: 'End', ctrlKey: true });
    });
    await flushFrames();
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'Home', ctrlKey: true });
    });
    await flushFrames();
    const active = document.activeElement as HTMLElement;
    expect(active).not.toBe(document.body);
    expect(active.closest('[data-row-index]')?.getAttribute('data-row-index')).toBe('0');
  });

  it('a focusout whose relatedTarget is the page body does not count as leaving (the frame still runs)', async () => {
    const rows = makeRows(3);
    const utils = render(
      <div>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
        <button>after</button>
      </div>
    );
    const cell = clickCell(utils.container, 1, 'name');
    act(() => {
      cell.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })
      );
    });
    (document.activeElement as HTMLElement).blur();
    await flushFrames();
    expect(document.activeElement).toBe(cell);
  });

  it('a widget in a cell that stops focusout propagation does not defeat the guard (capture phase)', async () => {
    const rows = makeRows(3);
    const utils = render(
      <div>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{ navigation: { enabled: false } }}
        />
        <button data-testid="after">after</button>
      </div>
    );
    const cell = clickCell(utils.container, 1, 'name');
    const stop = (e: Event) => e.stopPropagation();
    cell.addEventListener('focusout', stop);
    tab(cell);
    await flushFrames();
    cell.removeEventListener('focusout', stop);
    expect(document.activeElement).toBe(utils.getByTestId('after'));
  });
});

describe('the two retry frames of focusCellDom', () => {
  function setup() {
    const container = document.createElement('div');
    const outside = document.createElement('button');
    document.body.append(container, outside);
    const containerRef = { current: container };
    const { result, unmount } = renderHook(() =>
      useCellFocusManager({
        containerRef,
        scrollableRef: { current: null },
        engineState: { editingCell: null },
        virtualizationEnabled: false,
        setFocusVersion: () => {},
        programmaticFocusActiveRef: { current: false },
        cellSelectionMode: 'single',
      })
    );
    const addCell = (withInput: boolean) => {
      const host = document.createElement('div');
      host.setAttribute('data-row-index', '0');
      host.setAttribute('data-column-id', 'a');
      const cell = document.createElement('div');
      cell.className = 'gf-cell';
      cell.tabIndex = 0;
      host.append(cell);
      const input = document.createElement('input');
      if (withInput) cell.append(input);
      container.append(host);
      return { cell, input };
    };
    const leave = (from: HTMLElement) => {
      from.focus();
      outside.focus();
    };
    const done = () => {
      unmount();
      container.remove();
      outside.remove();
    };
    return { result, container, outside, addCell, leave, done };
  }

  it("focus moving into the grid's own portal (context menu, popover) does not count as leaving the grid", () => {
    const t = setup();
    const { cell } = t.addCell(false);
    const portal = document.createElement('div');
    portal.setAttribute('data-gf-portal-root', 'true');
    const item = document.createElement('button');
    portal.append(item);
    document.body.append(portal);
    cell.focus();
    item.focus();
    expect(t.result.current.getFocusExitCount()).toBe(0);
    cell.focus();
    t.outside.focus();
    expect(t.result.current.getFocusExitCount()).toBe(1);
    portal.remove();
    t.done();
  });

  it('host not rendered yet: the retry frame does not focus the cell after focus left the grid', async () => {
    const t = setup();
    const anchor = document.createElement('button');
    t.container.append(anchor);
    act(() => t.result.current.focusCellDom(0, 'a'));
    const { cell } = t.addCell(false);
    t.leave(anchor);
    await flushFrames();
    expect(document.activeElement).toBe(t.outside);
    expect(cell).toBeTruthy();
    t.done();
  });

  it('host not rendered yet: without a move out, the retry frame focuses the cell', async () => {
    const t = setup();
    act(() => t.result.current.focusCellDom(0, 'a'));
    const { cell } = t.addCell(false);
    await flushFrames();
    expect(document.activeElement).toBe(cell);
    t.done();
  });

  it('commit-navigate: the retry frame does not focus the next editor after focus left the grid', async () => {
    const t = setup();
    const { cell } = t.addCell(false);
    act(() => t.result.current.focusCellDomAfterCommit(0, 'a'));
    const input = document.createElement('input');
    let focused = 0;
    input.addEventListener('focus', () => focused++);
    cell.append(input);
    t.leave(cell);
    await flushFrames();
    expect(focused).toBe(0);
    expect(document.activeElement).toBe(t.outside);
    t.done();
  });

  it('commit-navigate: without a move out, the retry frame focuses the next editor', async () => {
    const t = setup();
    const { cell } = t.addCell(false);
    act(() => t.result.current.focusCellDomAfterCommit(0, 'a'));
    const input = document.createElement('input');
    let focused = 0;
    input.addEventListener('focus', () => focused++);
    cell.append(input);
    await flushFrames();
    expect(focused).toBe(1);
    t.done();
  });
});

describe('a date editor closed by a page scroll does not pull focus back after it left the grid', () => {
  type DRow = { id: number; when: Date };
  const drows: DRow[] = [
    { id: 1, when: new Date(2026, 0, 5) },
    { id: 2, when: new Date(2026, 0, 6) },
  ];
  const dcols: GridColumn<DRow>[] = [
    { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
    {
      id: 'when',
      accessorKey: 'when',
      header: 'When',
      size: 160,
      meta: { format: { type: 'date' } },
    } as any,
  ];
  function renderDate() {
    return render(
      <div>
        <GridForge
          rows={drows}
          columns={dcols}
          getCellValue={(r: number, c: string) => (drows[r] as any)?.[c]}
          onCellChange={() => {}}
          config={{ editing: { enabled: true, activation: ['double-click', 'enter'] } }}
        />
        <button data-testid="after">after</button>
      </div>
    );
  }
  async function openAndScroll(utils: ReturnType<typeof renderDate>, leave: boolean) {
    const cell = clickCell(utils.container, 0, 'when');
    await flushFrames();
    act(() => {
      fireEvent.keyDown(cell, { key: 'Enter' });
    });
    await flushFrames();
    const input = utils.container.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input, 'Enter opens the date editor').not.toBeNull();
    input.focus();
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      if (leave) {
        // The cell gets focus as the editor closes, then the user moves on before the frame.
        cellEl(utils.container, 0, 'when').focus();
        utils.getByTestId('after').focus();
      }
    });
    await flushFrames();
    expect(
      utils.container.querySelector('.gf-datepicker-input'),
      'the scroll closed the editor'
    ).toBeNull();
  }
  it('focus moved out before the frame stays out', async () => {
    const utils = renderDate();
    await openAndScroll(utils, true);
    expect(document.activeElement).toBe(utils.getByTestId('after'));
  });
  it('without a move out, the cell gets focus back', async () => {
    const utils = renderDate();
    await openAndScroll(utils, false);
    expect(document.activeElement).toBe(cellEl(utils.container, 0, 'when'));
  });
});
