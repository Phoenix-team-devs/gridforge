/**
 * The engine's `document` keydown listener acts only on keys that belong
 * to this grid: target inside its container, or inside the shared portal root every
 * grid-owned portalled surface renders into.
 *
 * Without the guard every keydown in the page was a candidate: `ArrowDown` on a
 * `<div tabindex="0">` outside the grid moved the user's focused cell, and
 * `Cmd+C` / `Cmd+Z` there came back `defaultPrevented`.
 *
 * The constraints this must NOT break are asserted alongside, because the leak class
 * has twice been "fixed" by a change that broke one of them.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import '@gridforge/core/filtering';

afterEach(() => {
  cleanup();
  document.querySelectorAll('[data-outside]').forEach((el) => el.remove());
});

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = [
  { id: 1, name: 'n1' },
  { id: 2, name: 'n2' },
  { id: 3, name: 'n3' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  rows[rowIndex] ? (rows[rowIndex] as unknown as Record<string, unknown>)[columnId] : undefined;

/** `row/column` of the engine's focused cell, as painted. */
function focused(container: HTMLElement): string | null {
  const el = container.querySelector('.gf-cell-focused');
  const host = el?.closest('[data-row-index][data-column-id]');
  return host
    ? `${host.getAttribute('data-row-index')}/${host.getAttribute('data-column-id')}`
    : null;
}

function renderWithFocusedCell() {
  const utils = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{
        editing: { enabled: true, mode: 'inline' },
        selection: { row: 'multi' },
        headerFilter: { enabled: true, layout: 'inline' },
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
  expect(focused(utils.container), 'no engine-focused cell to start from').toBe('1/name');
  return utils;
}

/** A focusable element appended to `document.body`, outside any grid. */
function outsideTarget(tag: 'div' | 'button' | 'input'): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute('data-outside', 'true');
  if (tag === 'div') el.setAttribute('tabindex', '0');
  document.body.appendChild(el);
  el.focus();
  return el;
}

describe('Engine keydown containment', () => {
  it.each([
    ['ArrowDown', { key: 'ArrowDown' }],
    ['ArrowRight', { key: 'ArrowRight' }],
    ['Tab', { key: 'Tab' }],
    ['Cmd+C', { key: 'c', metaKey: true }],
    ['Cmd+Z', { key: 'z', metaKey: true }],
  ] as const)('%s on a <div> outside the grid is ignored entirely', (_label, init) => {
    const utils = renderWithFocusedCell();
    const outside = outsideTarget('div');

    const notPrevented = fireEvent.keyDown(outside, init);

    expect(focused(utils.container), 'the grid must not navigate').toBe('1/name');
    expect(notPrevented, 'the engine must not preventDefault on the page owner').toBe(true);
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
  });

  it('a <button> outside the grid does not get the modifier exception', () => {
    // The modifier exception restores shortcuts for buttons, but that exception is about
    // the grid's OWN buttons. Outside the grid the key is not the grid's at all.
    const utils = renderWithFocusedCell();
    const outside = outsideTarget('button');
    const notPrevented = fireEvent.keyDown(outside, { key: 'c', metaKey: true });
    expect(notPrevented).toBe(true);
    expect(focused(utils.container)).toBe('1/name');
  });

  // `<body>` holds focus when nothing does (focused cell virtualized away, editor closed).
  // The key is the grid's only if the user's last press was inside it.
  it('a key on <body> after a click in the grid reaches the engine', () => {
    const utils = renderWithFocusedCell();
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => {
      fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    });
    expect(focused(utils.container)).toBe('2/name');
  });

  it.each([
    ['ArrowDown', { key: 'ArrowDown' }],
    ['Cmd+C', { key: 'c', metaKey: true }],
  ] as const)('%s on <body> after a click outside the grid is ignored', (_label, init) => {
    const utils = renderWithFocusedCell();
    const text = document.createElement('p');
    document.body.appendChild(text);
    fireEvent.pointerDown(text);
    fireEvent.click(text);
    (document.activeElement as HTMLElement | null)?.blur();

    const notPrevented = fireEvent.keyDown(document.body, init);

    expect(focused(utils.container)).toBe('1/name');
    expect(notPrevented, 'Cmd+C must copy the page selection, not the grid').toBe(true);
  });

  it('Cmd+C on <body> after a press on the empty page margin is ignored', () => {
    const utils = renderWithFocusedCell();
    fireEvent.pointerDown(document.body);
    (document.activeElement as HTMLElement | null)?.blur();
    const notPrevented = fireEvent.keyDown(document.body, { key: 'c', metaKey: true });
    expect(notPrevented).toBe(true);
    expect(focused(utils.container)).toBe('1/name');
  });

  it('keys inside the grid still reach the engine', () => {
    const utils = renderWithFocusedCell();
    const cell = utils.container.querySelector(
      '[data-row-index="1"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.keyDown(cell, { key: 'ArrowDown' });
    });
    expect(focused(utils.container)).toBe('2/name');
  });

  it('the grid OWN header-filter input keeps its skip', () => {
    const utils = renderWithFocusedCell();
    const input = utils.container.querySelector(
      '[data-column-id="name"] input.gf-header-filter-cell__input'
    ) as HTMLInputElement;
    expect(input, 'no header filter input rendered').not.toBeNull();
    act(() => {
      fireEvent.keyDown(input, { key: 'a' });
    });
    // Typing in the filter never opens a cell editor.
    expect(utils.container.querySelector('.gf-cell-editing')).toBeNull();
    expect(focused(utils.container)).toBe('1/name');
  });

  it('a key in the shared portal root counts as inside the grid', () => {
    // Every grid-owned portalled surface (operator menu, GridPopover, date-picker
    // calendar, validation overlay) renders into `#gf-portal-root`, so containment is
    // tested by that root and not by the container alone.
    const utils = renderWithFocusedCell();
    const portalRoot = document.createElement('div');
    portalRoot.setAttribute('data-gf-portal-root', 'true');
    portalRoot.setAttribute('data-outside', 'true');
    const inner = document.createElement('div');
    inner.setAttribute('tabindex', '0');
    portalRoot.appendChild(inner);
    document.body.appendChild(portalRoot);

    act(() => {
      fireEvent.keyDown(inner, { key: 'ArrowDown' });
    });
    expect(focused(utils.container), 'the engine must still act for its own portals').toBe(
      '2/name'
    );
  });
});
