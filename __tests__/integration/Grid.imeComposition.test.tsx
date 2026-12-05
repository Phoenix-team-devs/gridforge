import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

/**
 * Keys pressed while an input method is composing (Japanese, Chinese,
 * Korean) are ignored by the grid, like MUI X and Handsontable. Enter confirms a candidate, arrows and
 * Space pick one, Escape cancels it; none of them is a grid command. jsdom has no IME, so the events are
 * synthetic, built by hand with the fields a browser sets: `isComposing`, and `keyCode` 229 on the key that ends a
 * composition in Safari (where `isComposing` is already false).
 */
afterEach(() => cleanup());

type Row = { id: number; name: string };
const rows: Row[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
];
const columns: GridColumn<Row>[] = [{ id: 'name', accessorKey: 'name', header: 'Name', size: 120 }];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];
const CONFIG = {
  editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
} as const satisfies GridConfig;

const COMPOSING = { isComposing: true } as const;
const SAFARI_END = { keyCode: 229 } as const;

function setup(custom: boolean) {
  const changes: unknown[] = [];
  const view = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      isCellEditable={() => true}
      onCellChange={(...a: unknown[]) => changes.push(a)}
      config={CONFIG}
      {...(custom ? { renderCell: () => <input data-testid="app" /> } : {})}
    />
  );
  const cellSel = '[data-row-index="0"][data-column-id="name"]';
  const target = (
    custom
      ? view.container.querySelector(`${cellSel} [data-testid="app"]`)
      : view.container.querySelector(`${cellSel} .gf-cell`)
  ) as HTMLElement;
  act(() => {
    fireEvent.mouseDown(target, { button: 0, detail: 1 });
    fireEvent.click(target);
    target.focus();
  });
  const press = (key: string, init: Record<string, unknown> = {}, el: HTMLElement = target) => {
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(el, { key, ...init });
    });
    return notPrevented;
  };
  const focusedRow = () =>
    view.container
      .querySelector('.gf-cell-focused')
      ?.closest('[data-row-index]')
      ?.getAttribute('data-row-index');
  const editorInput = () => view.container.querySelector(`${cellSel} input:not([data-testid])`);
  return { press, focusedRow, editorInput, changes, target, view };
}

describe.each([
  ['built-in cell', false],
  ['app input in a custom cell', true],
] as const)('%s', (_name, custom) => {
  it('control: ArrowDown moves the grid focus without composition', () => {
    const g = setup(custom);
    expect(g.focusedRow()).toBe('0');
    g.press('ArrowDown');
    expect(g.focusedRow()).toBe('1');
  });

  it('ArrowDown while composing does not move the grid focus and is left alone', () => {
    const g = setup(custom);
    expect(g.press('ArrowDown', COMPOSING)).toBe(true);
    expect(g.focusedRow()).toBe('0');
  });

  it('control: Enter opens the editor without composition', () => {
    const g = setup(custom);
    g.press('Enter');
    expect(g.editorInput()).toBeTruthy();
  });

  it('Enter that confirms a composition opens no editor', () => {
    const g = setup(custom);
    expect(g.press('Enter', COMPOSING)).toBe(true);
    expect(g.editorInput()).toBeNull();
  });

  it('Safari: the Enter that ends a composition (isComposing false, keyCode 229) opens no editor', () => {
    const g = setup(custom);
    expect(g.press('Enter', SAFARI_END)).toBe(true);
    expect(g.editorInput()).toBeNull();
  });

  it('Tab while composing does not move the focus', () => {
    const g = setup(custom);
    expect(g.press('Tab', COMPOSING)).toBe(true);
    expect(g.focusedRow()).toBe('0');
  });
});

describe('the grid editor', () => {
  // Realistic order (compositionstart first): the editor's own flag blocks the commit here, not the engine
  // guard; the test pins that the two together never commit on a confirming Enter.
  it('Enter that confirms a composition inside the open editor does not commit it', () => {
    const g = setup(false);
    g.press('Enter');
    const input = g.editorInput() as HTMLInputElement;
    expect(input).toBeTruthy();
    act(() => {
      fireEvent.change(input, { target: { value: 'Z' } });
    });
    act(() => {
      fireEvent.compositionStart(input);
    });
    g.press('Enter', COMPOSING, input);
    expect(g.editorInput()).toBeTruthy();
    expect(g.changes).toEqual([]);
  });

  it('control: Enter without composition commits it', () => {
    const g = setup(false);
    g.press('Enter');
    const input = g.editorInput() as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'Z' } });
    });
    g.press('Enter', {}, input);
    expect(g.changes.length).toBe(1);
  });

  it('Escape while composing does not cancel the edit', () => {
    const g = setup(false);
    g.press('Enter');
    const input = g.editorInput() as HTMLInputElement;
    act(() => {
      fireEvent.compositionStart(input);
    });
    g.press('Escape', COMPOSING, input);
    expect(g.editorInput()).toBeTruthy();
  });
});
