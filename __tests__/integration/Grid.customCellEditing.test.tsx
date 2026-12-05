import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

// With a custom renderCell, editing must behave exactly as with
// it off. A custom cell in edit mode shows the grid's own editor (AG Grid's default when no custom
// editor is given), so typing, Enter / Escape, parsing and validation are the built-in ones. The
// shell also takes the built-in cell's alignment and read-only state.
afterEach(() => cleanup());

type Row = { name: string; age: number; score: number };

function setup() {
  const data: Row[] = [
    { name: 'Ann', age: 30, score: 1 },
    { name: 'Bob', age: 40, score: 2 },
  ];
  const num = (id: keyof Row) =>
    ({ id, accessorKey: id, header: id, size: 80, meta: { format: { type: 'number' } } }) as any;
  const columns: GridColumn<Row>[] = [
    { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
    num('age'),
    num('score'),
  ];
  const utils = render(
    <GridForge
      rows={data}
      columns={columns}
      getCellValue={(r: number, c: string) => (data[r] as any)?.[c]}
      onCellChange={(r: number, c: string, v: any) => {
        (data[r] as any)[c] = v;
      }}
      licenseKey="TEST_PRO"
      config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter'] } }}
      isCellEditable={(_r: number, c: string) => c !== 'age'}
      renderCell={(p: any) => <span data-testid="custom">{String(p.value)}</span>}
    />
  );
  const cellBox = (r: number, c: string) =>
    utils.container.querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!;
  const shell = (r: number, c: string) => cellBox(r, c).querySelector<HTMLElement>('.gf-cell')!;
  const editor = (r: number, c: string) => cellBox(r, c).querySelector<HTMLInputElement>('input');
  const open = (r: number, c: string) =>
    act(() => {
      fireEvent.doubleClick(shell(r, c));
    });
  return { ...utils, data, shell, editor, open };
}

describe('custom renderCell editing', () => {
  it('an editing custom cell shows the built-in editor, and Enter commits', () => {
    const { open, editor, data } = setup();
    open(0, 'name');
    const ed = editor(0, 'name')!;
    expect(ed).toBeTruthy();
    expect(ed.value).toBe('Ann');
    fireEvent.change(ed, { target: { value: 'Zed' } });
    act(() => {
      fireEvent.keyDown(ed, { key: 'Enter' });
    });
    expect(data[0].name).toBe('Zed');
  });

  it('Escape discards the edit', () => {
    const { open, editor, data } = setup();
    open(0, 'name');
    const ed = editor(0, 'name')!;
    fireEvent.change(ed, { target: { value: 'Nope' } });
    act(() => {
      fireEvent.keyDown(ed, { key: 'Escape' });
    });
    expect(data[0].name).toBe('Ann');
  });

  it('a number column stores a number, parsed by the built-in editor', () => {
    const { open, editor, data } = setup();
    open(0, 'score');
    const ed = editor(0, 'score')!;
    fireEvent.change(ed, { target: { value: '42' } });
    act(() => {
      fireEvent.keyDown(ed, { key: 'Enter' });
    });
    expect(data[0].score).toBe(42);
  });

  it('the custom content comes back after the edit', () => {
    const { open, editor, shell } = setup();
    open(1, 'name');
    expect(shell(1, 'name').classList.contains('gf-cell-custom')).toBe(false);
    act(() => {
      fireEvent.keyDown(editor(1, 'name')!, { key: 'Escape' });
    });
    expect(shell(1, 'name').classList.contains('gf-cell-custom')).toBe(true);
  });

  it('the shell is focusable like a built-in cell', () => {
    const { shell } = setup();
    expect(shell(0, 'name').tabIndex).toBe(0);
  });

  it('takes the column alignment and read-only state of a built-in cell', () => {
    const { shell } = setup();
    expect(shell(0, 'age').style.justifyContent).toBe('flex-end');
    expect(shell(0, 'age').classList.contains('gf-cell-readonly')).toBe(true);
    expect(shell(0, 'name').style.justifyContent).toBe('flex-start');
    expect(shell(0, 'name').classList.contains('gf-cell-readonly')).toBe(false);
  });
});

// Ctrl/Cmd+Enter while editing commits into the selection only when there is a range;
// with none (the grid's handler returns false) it is exactly plain Enter. Plain Enter / Shift+Enter
// keep committing and navigating.
describe('custom renderCell editing — Enter variants', () => {
  const focusedRow = (container: HTMLElement) =>
    container
      .querySelector('.gf-cell.gf-cell-focused')
      ?.closest('[data-row-index]')
      ?.getAttribute('data-row-index');

  it.each([
    ['Enter', {}, '2'],
    ['Shift+Enter', { shiftKey: true }, '0'],
    ['Ctrl+Enter (no range)', { ctrlKey: true }, '2'],
    ['Cmd+Enter (no range)', { metaKey: true }, '2'],
  ] as const)('%s commits the cell and navigates like plain Enter', (_label, mods, expectedRow) => {
    const { open, editor, data, container } = setup();
    // A third row so Enter has somewhere to go both ways from row 1.
    data.push({ name: 'Cy', age: 50, score: 3 });
    open(1, 'name');
    const ed = editor(1, 'name')!;
    fireEvent.change(ed, { target: { value: 'Zed' } });
    act(() => {
      fireEvent.keyDown(ed, { key: 'Enter', ...mods });
    });
    expect(data[1].name).toBe('Zed');
    expect(editor(1, 'name')).toBeNull();
    expect(focusedRow(container)).toBe(expectedRow);
  });
});

// The focusable shell must not take focus from a consumer's own control.
describe('consumer control inside a custom cell', () => {
  it('keeps focus after a click on it', async () => {
    const data = [{ name: 'Ann' }, { name: 'Bob' }];
    const { container } = render(
      <GridForge
        rows={data}
        columns={[{ id: 'name', accessorKey: 'name', header: 'Name', size: 120 }]}
        getCellValue={(r: number, c: string) => (data[r] as any)?.[c]}
        onCellChange={() => {}}
        licenseKey="TEST_PRO"
        renderCell={(p: any) => <input data-testid={`ctl-${p.rowIndex}`} defaultValue={p.value} />}
      />
    );
    const ctl = container.querySelector<HTMLInputElement>('[data-testid="ctl-0"]')!;
    act(() => {
      ctl.focus();
      fireEvent.mouseDown(ctl);
      fireEvent.mouseUp(ctl);
      fireEvent.click(ctl);
    });
    // The grid moves DOM focus to the clicked cell after the click settles.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.activeElement).toBe(ctl);
  });
});
