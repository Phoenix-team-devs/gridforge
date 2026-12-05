import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { render, cleanup, fireEvent, act, screen, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { minValueValidator } from '@gridforge/core';

// `renderEditCell`, grid-wide and per column (per column wins), MUI
// names `value` + `setEditCellValue`; Enter saves and moves down, Escape cancels, Tab saves and
// moves right, `stopPropagation()` opts out; returning null keeps the built-in editor. Also the
// per-column `meta.renderCell`, and built-in input CSS no longer styles a developer's
// own input.
afterEach(() => cleanup());

type Row = { name: string; status: string; score: number };

function setup(opts: {
  gridEditor?: (p: any) => React.ReactNode;
  statusMeta?: Record<string, unknown>;
  gridRenderCell?: (p: any) => React.ReactNode;
  editing?: Record<string, unknown>;
}) {
  const data: Row[] = [
    { name: 'Ann', status: 'active', score: 1 },
    { name: 'Bob', status: 'pending', score: 2 },
    { name: 'Cy', status: 'failed', score: 3 },
  ];
  const columns: GridColumn<Row>[] = [
    { id: 'name', accessorKey: 'name', header: 'Name', size: 100 },
    {
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      size: 100,
      meta: opts.statusMeta as any,
    },
    {
      id: 'score',
      accessorKey: 'score',
      header: 'Score',
      size: 80,
      meta: { format: { type: 'number' } },
      validators: [minValueValidator(0)],
    } as any,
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
      config={{
        editing: {
          enabled: true,
          mode: 'inline',
          activation: ['double-click', 'enter', 'typing'],
          ...opts.editing,
        },
      }}
      renderCell={opts.gridRenderCell}
      renderEditCell={opts.gridEditor}
    />
  );
  const cellBox = (r: number, c: string) =>
    utils.container.querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!;
  const open = (r: number, c: string) =>
    act(() => {
      fireEvent.doubleClick(cellBox(r, c).querySelector('.gf-cell')!);
    });
  return { ...utils, data, cellBox, open };
}

const select = (p: any) => (
  <select
    data-testid="ed"
    value={String(p.value ?? '')}
    onChange={(e) => p.setEditCellValue(e.target.value)}
  >
    {['active', 'pending', 'failed', 'success'].map((o) => (
      <option key={o} value={o}>
        {o}
      </option>
    ))}
  </select>
);

const key = (el: Element, k: string) =>
  act(() => {
    fireEvent.keyDown(el, { key: k });
  });

describe('renderEditCell', () => {
  it('shows the developer editor with the cell value, and Enter saves', () => {
    const { open, data } = setup({ statusMeta: { renderEditCell: select } });
    open(0, 'status');
    const ed = screen.getByTestId('ed') as HTMLSelectElement;
    expect(ed.value).toBe('active');
    fireEvent.change(ed, { target: { value: 'success' } });
    key(ed, 'Enter');
    expect(data[0].status).toBe('success');
  });

  // A handled Enter that reached the grid's document listener re-opened the editor on the
  // last row. The frame keeps the keys it handles from the grid.
  it('the grid listener never sees an Enter the editor frame handled', () => {
    const { open } = setup({ statusMeta: { renderEditCell: select } });
    open(2, 'status');
    const seen: string[] = [];
    const spy = (e: KeyboardEvent) => seen.push(e.key);
    document.addEventListener('keydown', spy);
    key(screen.getByTestId('ed'), 'Enter');
    document.removeEventListener('keydown', spy);
    expect(seen).toEqual([]);
  });

  it('Tab saves too', () => {
    const { open, data } = setup({ statusMeta: { renderEditCell: select } });
    open(1, 'status');
    const ed = screen.getByTestId('ed');
    fireEvent.change(ed, { target: { value: 'failed' } });
    key(ed, 'Tab');
    expect(data[1].status).toBe('failed');
  });

  it('Escape cancels', () => {
    const { open, data } = setup({ statusMeta: { renderEditCell: select } });
    open(0, 'status');
    const ed = screen.getByTestId('ed');
    fireEvent.change(ed, { target: { value: 'failed' } });
    key(ed, 'Escape');
    expect(data[0].status).toBe('active');
    expect(screen.queryByTestId('ed')).toBeNull();
  });

  it('a key the editor stops with stopPropagation stays with the editor', () => {
    const editor = (p: any) => (
      <input
        data-testid="ed"
        value={String(p.value ?? '')}
        onChange={(e) => p.setEditCellValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}
      />
    );
    const { open, data } = setup({ statusMeta: { renderEditCell: editor } });
    open(0, 'status');
    const ed = screen.getByTestId('ed');
    fireEvent.change(ed, { target: { value: 'mine' } });
    key(ed, 'Enter');
    expect(data[0].status).toBe('active');
    expect(screen.getByTestId('ed')).toBeTruthy();
  });

  it('returning null keeps the built-in editor', () => {
    const { open, cellBox } = setup({ gridEditor: () => null });
    open(0, 'name');
    expect(screen.queryByTestId('ed')).toBeNull();
    expect(cellBox(0, 'name').querySelector('input')).toBeTruthy();
  });

  it('per column wins over grid-wide', () => {
    const gridEditor = (p: any) => <input data-testid="grid-ed" defaultValue={String(p.value)} />;
    const { open } = setup({ gridEditor, statusMeta: { renderEditCell: select } });
    open(0, 'status');
    expect(screen.getByTestId('ed')).toBeTruthy();
    expect(screen.queryByTestId('grid-ed')).toBeNull();
    act(() => {
      fireEvent.keyDown(screen.getByTestId('ed'), { key: 'Escape' });
    });
    open(0, 'name');
    expect(screen.getByTestId('grid-ed')).toBeTruthy();
  });

  it('a string from the editor is parsed by the column type, and validation shows', async () => {
    const editor = (p: any) => (
      <input
        data-testid="ed"
        value={String(p.value ?? '')}
        onChange={(e) => p.setEditCellValue(e.target.value)}
      />
    );
    const { open, data, container } = setup({ gridEditor: editor });
    open(0, 'score');
    fireEvent.change(screen.getByTestId('ed'), { target: { value: '42' } });
    key(screen.getByTestId('ed'), 'Enter');
    expect(data[0].score).toBe(42);
    open(1, 'score');
    fireEvent.change(screen.getByTestId('ed'), { target: { value: '-5' } });
    key(screen.getByTestId('ed'), 'Enter');
    await waitFor(() => {
      expect(screen.getByText('Value must be at least 0')).toBeInTheDocument();
    });
    expect(container.querySelector('.gf-cell-invalid')).toBeTruthy();
    expect(data[1].score).toBe(2);
  });
});

describe('per-column renderCell', () => {
  it('wins over the grid-level renderCell', () => {
    const { cellBox } = setup({
      gridRenderCell: (p: any) => <span data-testid="grid-view">{String(p.value)}</span>,
      statusMeta: { renderCell: (p: any) => <b data-testid="col-view">{String(p.value)}</b> },
    });
    expect(cellBox(0, 'status').querySelector('[data-testid="col-view"]')).toBeTruthy();
    expect(cellBox(0, 'status').querySelector('[data-testid="grid-view"]')).toBeNull();
    expect(cellBox(0, 'name').querySelector('[data-testid="grid-view"]')).toBeTruthy();
  });
});

describe('built-in input CSS leaves developer inputs alone', () => {
  const css = readFileSync(
    resolve(__dirname, '../../packages/react/src/styles/base.css'),
    'utf8'
  ).replace(/\/\*[\s\S]*?\*\//g, '');
  it('the border/background reset excludes custom cells and custom editors', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((m) => ({ sel: m[1].trim(), body: m[2] }))
      .filter((r) => /border:\s*none/.test(r.body) && /\binput\b/.test(r.sel));
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) {
      expect(r.sel).toContain(':where(:not(.gf-cell-custom input, .gf-cell-editor-custom input))');
    }
    // The exclusion is in :where(), so the selector stays at (0,1,1) and the checkbox size rule
    // (`.gf-cell input.gf-cell-boolean-checkbox`, 0,2,1) still wins.
    expect(css).toMatch(
      /\.gf-cell input\.gf-cell-boolean-checkbox,\s*\.gf-cell input\.gf-selection-checkbox\s*\{[^}]*width:\s*auto/
    );
  });
});

// Each frame hunk needs a test that fails without it.
describe('renderEditCell frame behaviour', () => {
  const input = (p: any) => (
    <input
      data-testid="ed"
      autoFocus
      value={String(p.value ?? '')}
      onChange={(e) => p.setEditCellValue(e.target.value)}
    />
  );
  const flush = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

  it('a click on another cell commits what the editor holds', async () => {
    const { open, data, cellBox } = setup({ statusMeta: { renderEditCell: select } });
    open(0, 'status');
    fireEvent.change(screen.getByTestId('ed'), { target: { value: 'failed' } });
    act(() => {
      const other = cellBox(1, 'name').querySelector('.gf-cell')!;
      fireEvent.mouseDown(other);
      fireEvent.mouseUp(other);
      fireEvent.click(other);
    });
    expect(data[0].status).toBe('failed');
  });

  it('a click outside the grid commits an editor that focused itself', async () => {
    const { open, data } = setup({ statusMeta: { renderEditCell: input } });
    open(0, 'status');
    await flush();
    const ed = screen.getByTestId('ed');
    fireEvent.change(ed, { target: { value: 'outside' } });
    act(() => {
      fireEvent.blur(ed, { relatedTarget: document.body });
    });
    expect(data[0].status).toBe('outside');
  });

  it('setEditCellValue live-validates', () => {
    const { open, container } = setup({ gridEditor: input });
    open(0, 'score');
    act(() => {
      fireEvent.change(screen.getByTestId('ed'), { target: { value: '-5' } });
    });
    expect(container.querySelector('.gf-cell-invalid')).toBeTruthy();
  });

  it('Escape saves when cancelOnEscape is false', () => {
    const { open, data } = setup({
      statusMeta: { renderEditCell: select },
      editing: { cancelOnEscape: false },
    });
    open(0, 'status');
    fireEvent.change(screen.getByTestId('ed'), { target: { value: 'pending' } });
    key(screen.getByTestId('ed'), 'Escape');
    expect(data[0].status).toBe('pending');
  });

  it('Shift+Enter saves and moves up', () => {
    const { open, data, container } = setup({ statusMeta: { renderEditCell: select } });
    open(1, 'status');
    fireEvent.change(screen.getByTestId('ed'), { target: { value: 'success' } });
    act(() => {
      fireEvent.keyDown(screen.getByTestId('ed'), { key: 'Enter', shiftKey: true });
    });
    expect(data[1].status).toBe('success');
    expect(container.querySelector('.gf-cell-focused')?.getAttribute('data-row-index')).toBe('0');
  });

  // AG Grid model: the editor always starts from the cell value and gets the key
  // that opened the edit as `eventKey`; the editor decides what to do with it.
  const typeOn = (u: ReturnType<typeof setup>, r: number, c: string, k: string) => {
    act(() => {
      fireEvent.click(u.cellBox(r, c).querySelector('.gf-cell')!);
    });
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: k });
    });
  };
  const keyEditor = (p: any) => (
    <input
      data-testid="ed"
      data-event-key={String(p.eventKey)}
      value={String(p.value ?? '')}
      onChange={(e) => p.setEditCellValue(e.target.value)}
    />
  );

  it('a typed character reaches the editor as eventKey; the value stays the cell value', () => {
    const u = setup({ gridEditor: keyEditor });
    typeOn(u, 0, 'name', 'Z');
    const ed = screen.getByTestId('ed') as HTMLInputElement;
    expect(ed.dataset.eventKey).toBe('Z');
    expect(ed.value).toBe('Ann');
    key(ed, 'Enter');
    expect(u.data[0].name).toBe('Ann');
  });

  it('Delete reaches the editor as eventKey and nothing is cleared unless the editor does it', () => {
    const u = setup({ statusMeta: { renderEditCell: keyEditor } });
    typeOn(u, 0, 'status', 'Delete');
    const ed = screen.getByTestId('ed') as HTMLInputElement;
    expect(ed.dataset.eventKey).toBe('Delete');
    expect(ed.value).toBe('active');
  });

  // The key that opened one edit belongs to that session only.
  it('a double-click after a typed edit gives eventKey null', () => {
    const u = setup({ statusMeta: { renderEditCell: keyEditor } });
    typeOn(u, 0, 'status', 'p');
    key(screen.getByTestId('ed'), 'Escape');
    u.open(0, 'status');
    expect((screen.getByTestId('ed') as HTMLInputElement).dataset.eventKey).toBe('null');
  });

  // Commit-navigate opens editors without a key, including a return to the typed cell.
  const eventKeyOf = () => (screen.getByTestId('ed') as HTMLInputElement).dataset.eventKey;
  const rowOf = () =>
    screen.getByTestId('ed').closest('[data-row-index]')?.getAttribute('data-row-index');
  const colOf = () =>
    screen.getByTestId('ed').closest('[data-column-id]')?.getAttribute('data-column-id');

  it('Enter after a typed edit opens the next row with eventKey null', () => {
    const u = setup({ statusMeta: { renderEditCell: keyEditor } });
    typeOn(u, 0, 'status', 'p');
    key(screen.getByTestId('ed'), 'Enter');
    expect(rowOf()).toBe('1');
    expect(eventKeyOf()).toBe('null');
  });

  it('Shift+Enter back into the typed cell gives eventKey null', () => {
    const u = setup({ statusMeta: { renderEditCell: keyEditor } });
    typeOn(u, 0, 'status', 'p');
    key(screen.getByTestId('ed'), 'Enter');
    act(() => {
      fireEvent.keyDown(screen.getByTestId('ed'), { key: 'Enter', shiftKey: true });
    });
    expect(rowOf()).toBe('0');
    expect(eventKeyOf()).toBe('null');
  });

  it('Shift+Tab back into the typed cell gives eventKey null', () => {
    const u = setup({ gridEditor: keyEditor });
    typeOn(u, 0, 'name', 'Z');
    key(screen.getByTestId('ed'), 'Tab');
    expect(colOf()).toBe('status');
    act(() => {
      fireEvent.keyDown(screen.getByTestId('ed'), { key: 'Tab', shiftKey: true });
    });
    expect(colOf()).toBe('name');
    expect(eventKeyOf()).toBe('null');
  });

  it('a double-click gives eventKey null', () => {
    const u = setup({ statusMeta: { renderEditCell: keyEditor } });
    u.open(0, 'status');
    expect((screen.getByTestId('ed') as HTMLInputElement).dataset.eventKey).toBe('null');
  });

  // After a key opened the edit, Enter, a click on another cell and a click
  // outside the grid all save the same value (the cell value here, the editor changed nothing).
  it('every commit path saves the same value after a key opened the edit', async () => {
    for (const end of ['enter', 'cell', 'outside'] as const) {
      cleanup();
      const u = setup({ statusMeta: { renderEditCell: input } });
      typeOn(u, 0, 'status', 'Delete');
      await flush();
      const ed = screen.getByTestId('ed');
      act(() => {
        if (end === 'enter') fireEvent.keyDown(ed, { key: 'Enter' });
        else if (end === 'outside') fireEvent.blur(ed, { relatedTarget: document.body });
        else {
          const other = u.cellBox(1, 'name').querySelector('.gf-cell')!;
          fireEvent.mouseDown(other);
          fireEvent.mouseUp(other);
          fireEvent.click(other);
        }
      });
      expect(u.data[0].status, end).toBe('active');
    }
  });

  // After Enter the next row's developer editor gets focus, also when it
  // is a select (the focus lookup only knew input and textarea).
  it("Enter focuses the next row's select editor", async () => {
    const u = setup({ statusMeta: { renderEditCell: select } });
    u.open(0, 'status');
    key(screen.getByTestId('ed'), 'Enter');
    await flush();
    expect(document.activeElement?.tagName).toBe('SELECT');
  });
});
