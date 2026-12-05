import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act, screen, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { minValueValidator } from '@gridforge/core';

// `renderCell` gets `renderDefaultCell(options?)` and
// `renderEditCell` gets `renderDefaultEditor(options?)`, the grid's built-in cell content and editor, which the app
// wraps or gives a class / style.
afterEach(() => cleanup());

type Row = { name: string; score: any; when: Date; done: boolean; tag: string };

function setup(opts: {
  meta?: Partial<Record<keyof Row, Record<string, unknown>>>;
  gridRenderCell?: (p: any) => React.ReactNode;
  gridEditor?: (p: any) => React.ReactNode;
  readOnly?: string[];
  getCellClass?: (row: any, column: any) => string | null;
}) {
  const data: Row[] = [
    { name: 'Ann', score: 1234.5, when: new Date(2026, 0, 5), done: true, tag: 'active' },
    { name: 'Bob', score: '=B1', when: new Date(2026, 0, 6), done: false, tag: 'pending' },
    { name: 'Cy', score: 3, when: new Date(2026, 0, 7), done: true, tag: 'active' },
  ];
  const col = (id: keyof Row, meta: Record<string, unknown> = {}) =>
    ({ id, accessorKey: id, header: id, size: 120, meta: { ...meta, ...opts.meta?.[id] } }) as any;
  const columns: GridColumn<Row>[] = [
    col('name'),
    { ...col('score', { format: { type: 'number' } }), validators: [minValueValidator(0)] },
    col('when', { format: { type: 'date' } }),
    col('done', { format: { type: 'boolean' } }),
    col('tag', { formatPreset: 'badge' }),
  ];
  const changes: Array<[number, string, unknown]> = [];
  // Rows live in state, as in an app, so a committed value re-renders the grid.
  function Host() {
    const [rows, setRows] = React.useState(data);
    return (
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(r: number, c: string) => (rows[r] as any)?.[c]}
        onCellChange={(r: number, c: string, v: any) => {
          changes.push([r, c, v]);
          (data[r] as any)[c] = v;
          setRows(data.map((row) => ({ ...row })));
        }}
        config={{
          editing: {
            enabled: true,
            mode: 'inline',
            activation: ['double-click', 'enter', 'typing'],
          },
        }}
        isCellEditable={(_r: number, c: string) => !(opts.readOnly ?? []).includes(c)}
        getCellClass={opts.getCellClass}
        renderCell={opts.gridRenderCell}
        renderEditCell={opts.gridEditor}
      />
    );
  }
  const utils = render(<Host />);
  const box = (r: number, c: string) =>
    utils.container.querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!;
  const cell = (r: number, c: string) =>
    (box(r, c).classList.contains('gf-cell')
      ? box(r, c)
      : box(r, c).querySelector<HTMLElement>('.gf-cell'))!;
  const open = (r: number, c: string) =>
    act(() => {
      fireEvent.doubleClick(cell(r, c));
    });
  const input = (r: number, c: string) => box(r, c).querySelector<HTMLInputElement>('input');
  return { ...utils, data, changes, box, cell, open, input };
}

const key = (el: Element, k: string, mods: Record<string, boolean> = {}) =>
  act(() => {
    fireEvent.keyDown(el, { key: k, ...mods });
  });

const plainText = (r: number, c: string) => {
  // The built-in cell's text for the same cell with no renderer: the reference look.
  const ref = setup({});
  const text = ref.cell(r, c).textContent;
  cleanup();
  return text;
};

describe('renderDefaultCell', () => {
  it('returning it unchanged draws the built-in cell, not the custom shell', () => {
    const expectedScore = plainText(0, 'score');
    const expectedWhen = plainText(0, 'when');
    const { cell } = setup({ gridRenderCell: (p) => p.renderDefaultCell(), readOnly: ['name'] });
    expect(cell(0, 'score').classList.contains('gf-cell-custom')).toBe(false);
    expect(cell(0, 'score').textContent).toBe(expectedScore);
    expect(cell(0, 'when').textContent).toBe(expectedWhen);
    expect(cell(0, 'name').classList.contains('gf-cell-readonly')).toBe(true);
    expect(cell(0, 'name').querySelector('.gf-cell-text')!.textContent).toBe('Ann');
  });

  it('puts className and style on the content root, inside the app wrapper inside .gf-cell', () => {
    const { cell } = setup({
      gridRenderCell: (p) => (
        <span data-testid={`wrap-${p.rowIndex}-${p.columnId}`}>
          {p.renderDefaultCell({ className: 'app-mark', style: { color: 'rgb(220, 38, 38)' } })}
        </span>
      ),
    });
    const wrap = screen.getByTestId('wrap-0-name');
    expect(cell(0, 'name').contains(wrap)).toBe(true);
    const text = wrap.querySelector('.gf-cell-text') as HTMLElement;
    expect(text.classList.contains('app-mark')).toBe(true);
    expect(text.style.color).toBe('rgb(220, 38, 38)');
    // Badge and checkbox roots take the options too.
    const badge = screen.getByTestId('wrap-0-tag').querySelector('.gf-badge') as HTMLElement;
    expect(badge.classList.contains('app-mark')).toBe(true);
    expect(badge.style.color).toBe('rgb(220, 38, 38)');
    const check = screen
      .getByTestId('wrap-0-done')
      .querySelector('.gf-cell-boolean-readonly') as HTMLElement;
    expect(check.classList.contains('app-mark')).toBe(true);
    expect(check.style.color).toBe('rgb(220, 38, 38)');
  });

  it('a read-only cell (ReadOnlyCell) takes the wrapper, className and style the same way', () => {
    const { cell } = setup({
      readOnly: ['score'],
      gridRenderCell: (p) => (
        <span data-testid={`ro-${p.rowIndex}-${p.columnId}`}>
          {p.renderDefaultCell({ className: 'ro-mark', style: { color: 'rgb(220, 38, 38)' } })}
        </span>
      ),
    });
    expect(cell(0, 'score').classList.contains('gf-cell-readonly')).toBe(true);
    const wrap = screen.getByTestId('ro-0-score');
    expect(cell(0, 'score').contains(wrap)).toBe(true);
    const text = wrap.querySelector('.gf-cell-text') as HTMLElement;
    expect(text.classList.contains('ro-mark')).toBe(true);
    expect(text.style.color).toBe('rgb(220, 38, 38)');
  });

  it('keeps the built-in checkbox click toggle on an editable checkbox column', () => {
    const { box, changes } = setup({
      meta: { done: { renderCell: (p: any) => p.renderDefaultCell() } },
    });
    const cb = box(0, 'done').querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    act(() => {
      fireEvent.click(cb);
    });
    expect(changes).toContainEqual([0, 'done', false]);
  });

  it('an editable cell edits with the built-in editor and the wrapper comes back after', () => {
    const { open, input, data, box } = setup({
      meta: {
        name: {
          renderCell: (p: any) => <b data-testid={`b-${p.rowIndex}`}>{p.renderDefaultCell()}</b>,
        },
      },
    });
    open(0, 'name');
    const ed = input(0, 'name')!;
    expect(ed).toBeTruthy();
    fireEvent.change(ed, { target: { value: 'Zed' } });
    key(ed, 'Enter');
    expect(data[0].name).toBe('Zed');
    expect(box(0, 'name').querySelector('[data-testid="b-0"]')!.textContent).toBe('Zed');
  });

  it('per column wins over the grid renderCell', () => {
    const { cell } = setup({
      gridRenderCell: (p) => <span data-testid="grid-rc">{String(p.value)}</span>,
      meta: { name: { renderCell: (p: any) => p.renderDefaultCell({ className: 'col-mark' }) } },
    });
    expect(cell(0, 'name').classList.contains('gf-cell-custom')).toBe(false);
    expect(cell(0, 'name').querySelector('.col-mark')).not.toBeNull();
    expect(cell(0, 'score').classList.contains('gf-cell-custom')).toBe(true);
  });

  it('a second call in one render returns null', () => {
    let second: unknown = 'unset';
    const { cell } = setup({
      meta: {
        name: {
          renderCell: (p: any) => {
            const first = p.renderDefaultCell();
            second = p.renderDefaultCell();
            return first;
          },
        },
      },
    });
    expect(second).toBeNull();
    expect(cell(0, 'name').querySelectorAll('.gf-cell-text').length).toBe(1);
  });

  it('a call made after renderCell returned (from a child component) draws nothing', () => {
    function Late({ p }: { p: any }) {
      return <i data-testid={`late-${p.rowIndex}`}>{p.renderDefaultCell({ className: 'late' })}</i>;
    }
    const { cell } = setup({ meta: { name: { renderCell: (p: any) => <Late p={p} /> } } });
    // Not called while renderCell ran: the custom shell, and the late element has no built-in content.
    expect(cell(0, 'name').classList.contains('gf-cell-custom')).toBe(true);
    expect(screen.getByTestId('late-0').textContent).toBe('');
    expect(cell(0, 'name').querySelector('.late')).toBeNull();
  });

  it('formula text in a number column shows as the built-in cell shows it', () => {
    const expected = plainText(1, 'score');
    expect(expected).toBe('=B1');
    const { cell } = setup({ gridRenderCell: (p) => p.renderDefaultCell() });
    expect(cell(1, 'score').textContent).toBe(expected);
  });

  it('the getCellClass class lands on the built-in .gf-cell, as without renderCell', () => {
    const { cell } = setup({
      getCellClass: (_row, col) => `cb-${(col as { id: string }).id}`,
      gridRenderCell: (p) => <span>{p.renderDefaultCell()}</span>,
    });
    expect(cell(0, 'when').classList.contains('cb-when')).toBe(true);
    expect(cell(0, 'when').classList.contains('gf-cell-custom')).toBe(false);
  });

  it('a renderCell that does not call it keeps the custom shell (unchanged)', () => {
    const { cell } = setup({ gridRenderCell: (p) => <span>{String(p.value)}</span> });
    expect(cell(0, 'name').classList.contains('gf-cell-custom')).toBe(true);
  });
});

describe('renderDefaultEditor', () => {
  it('draws the built-in text editor with the class; typing and Enter commit, no developer frame', () => {
    const { open, input, data, box } = setup({
      gridEditor: (p) =>
        p.renderDefaultEditor({ className: 'ed-mark', style: { outline: '2px solid red' } }),
    });
    open(0, 'name');
    const ed = input(0, 'name')!;
    expect(box(0, 'name').querySelector('.gf-cell-editor-custom')).toBeNull();
    const root = ed.parentElement as HTMLElement;
    expect(root.classList.contains('ed-mark')).toBe(true);
    expect(root.style.outline).toBe('2px solid red');
    expect(root.style.width).toBe('100%');
    fireEvent.change(ed, { target: { value: 'Zed' } });
    key(ed, 'Enter');
    expect(data[0].name).toBe('Zed');
    expect(input(0, 'name')).toBeNull();
  });

  it('Escape cancels and Tab commits and moves right', () => {
    const { open, input, data, container } = setup({ gridEditor: (p) => p.renderDefaultEditor() });
    open(0, 'name');
    fireEvent.change(input(0, 'name')!, { target: { value: 'Nope' } });
    key(input(0, 'name')!, 'Escape');
    expect(data[0].name).toBe('Ann');
    open(0, 'name');
    fireEvent.change(input(0, 'name')!, { target: { value: 'Tab' } });
    key(input(0, 'name')!, 'Tab');
    expect(data[0].name).toBe('Tab');
    expect(
      container
        .querySelector('.gf-cell.gf-cell-focused')
        ?.closest('[data-column-id]')
        ?.getAttribute('data-column-id')
    ).toBe('score');
  });

  it('Shift+Tab and Shift+Enter back into the first wrapped cell open it with the stored value', () => {
    const { open, input, data, container } = setup({
      meta: {
        name: { renderEditCell: (p: any) => <div data-testid="w">{p.renderDefaultEditor()}</div> },
      },
    });
    const focused = () =>
      container
        .querySelector('.gf-cell.gf-cell-focused')
        ?.closest('[data-row-index]') as HTMLElement | null;
    open(0, 'name');
    fireEvent.change(input(0, 'name')!, { target: { value: 'One' } });
    key(input(0, 'name')!, 'Enter');
    expect(data[0].name).toBe('One');
    expect(focused()?.getAttribute('data-row-index')).toBe('1');
    // Shift+Enter from row 1's editor goes back up to row 0.
    open(1, 'name');
    key(input(1, 'name')!, 'Enter', { shiftKey: true });
    expect(focused()?.getAttribute('data-row-index')).toBe('0');
    open(0, 'name');
    expect(input(0, 'name')!.value).toBe('One');
    key(input(0, 'name')!, 'Escape');
    // Shift+Tab from score's built-in editor back into the wrapped name cell.
    open(0, 'score');
    key(input(0, 'score')!, 'Tab', { shiftKey: true });
    expect(focused()?.getAttribute('data-column-id')).toBe('name');
    open(0, 'name');
    expect(screen.getByTestId('w').contains(input(0, 'name'))).toBe(true);
    expect(input(0, 'name')!.value).toBe('One');
  });

  it('a wrapped date editor gets the style; a typed date and Enter commit', async () => {
    const { open, box, data } = setup({
      meta: {
        when: {
          renderEditCell: (p: any) =>
            p.renderDefaultEditor({ style: { outline: '2px solid red' } }),
        },
      },
    });
    open(0, 'when');
    const root = box(0, 'when').querySelector<HTMLElement>('.gf-datepicker-editor')!;
    expect(root).not.toBeNull();
    expect(root.style.outline).toBe('2px solid red');
    expect(root.style.display).toBe('flex');
    const ed = root.querySelector('input')!;
    act(() => {
      ed.focus();
      fireEvent.change(ed, { target: { value: '01/15/2026' } });
    });
    key(ed, 'Enter');
    await waitFor(() => expect(data[0].when.getDate()).toBe(15));
  });

  it('a wrapped checkbox editor gets the class', () => {
    const { box } = setup({
      meta: {
        done: { renderEditCell: (p: any) => p.renderDefaultEditor({ className: 'cb-mark' }) },
      },
    });
    const c = box(0, 'done').querySelector<HTMLElement>('.gf-cell')!;
    act(() => {
      fireEvent.keyDown(c, { key: 'Enter' });
    });
    act(() => {
      c.focus();
      fireEvent.keyDown(c, { key: 'Enter' });
    });
    const root = box(0, 'done').querySelector<HTMLElement>('.gf-cell-boolean-editor');
    expect(root).not.toBeNull();
    expect(root!.classList.contains('cb-mark')).toBe(true);
  });

  it('decided per cell and per edit: built-in, developer frame, or null', () => {
    const useBuiltIn = { current: true };
    const editor = (p: any) =>
      p.rowIndex === 2 ? null : p.rowIndex === 0 && useBuiltIn.current ? (
        p.renderDefaultEditor({ className: 'b-in' })
      ) : (
        <input data-testid="mine" defaultValue={String(p.value)} />
      );
    const { open, box } = setup({ meta: { name: { renderEditCell: editor } } });
    open(0, 'name');
    expect(box(0, 'name').querySelector('.b-in input')).not.toBeNull();
    key(box(0, 'name').querySelector('input')!, 'Escape');
    // Same cell, second edit, the app's condition flipped: the developer editor in the frame.
    useBuiltIn.current = false;
    open(0, 'name');
    expect(
      box(0, 'name').querySelector('.gf-cell-editor-custom [data-testid="mine"]')
    ).not.toBeNull();
    expect(box(0, 'name').querySelector('.b-in')).toBeNull();
    key(screen.getByTestId('mine'), 'Escape');
    open(1, 'name');
    expect(
      box(1, 'name').querySelector('.gf-cell-editor-custom [data-testid="mine"]')
    ).not.toBeNull();
    key(screen.getByTestId('mine'), 'Escape');
    open(2, 'name');
    expect(box(2, 'name').querySelector('.gf-cell-editor-custom')).toBeNull();
    expect(box(2, 'name').querySelector('input')).not.toBeNull();
  });

  it('a developer editor that spreads the params stays in the frame', () => {
    const Mine = (p: any) => <input data-testid="spread" defaultValue={String(p.value)} />;
    const { open, box } = setup({
      meta: { name: { renderEditCell: (p: any) => <Mine {...p} /> } },
    });
    open(0, 'name');
    expect(
      box(0, 'name').querySelector('.gf-cell-editor-custom [data-testid="spread"]')
    ).not.toBeNull();
  });

  it('a failing validator shows the built-in message and keeps the edit open', async () => {
    const { open, input, data } = setup({
      meta: {
        score: { renderEditCell: (p: any) => <span className="w">{p.renderDefaultEditor()}</span> },
      },
    });
    open(0, 'score');
    fireEvent.change(input(0, 'score')!, { target: { value: '-5' } });
    key(input(0, 'score')!, 'Enter');
    expect(data[0].score).toBe(1234.5);
    await waitFor(() =>
      expect(document.querySelector('[data-gf-validation-overlay="true"]')).not.toBeNull()
    );
    expect(input(0, 'score')).not.toBeNull();
  });

  it('a second call returns null, and a call from the developer editor (frame) returns null', () => {
    let second: unknown = 'unset';
    let fromFrame: unknown = 'unset';
    function Mine({ p }: { p: any }) {
      fromFrame = p.renderDefaultEditor();
      return <input data-testid="mine2" />;
    }
    const a = setup({
      meta: {
        name: {
          renderEditCell: (p: any) => {
            const first = p.renderDefaultEditor();
            second = p.renderDefaultEditor();
            return first;
          },
        },
      },
    });
    a.open(0, 'name');
    expect(second).toBeNull();
    expect(a.box(0, 'name').querySelectorAll('input').length).toBe(1);
    cleanup();
    const b = setup({ meta: { name: { renderEditCell: (p: any) => <Mine p={p} /> } } });
    b.open(0, 'name');
    expect(fromFrame).toBeNull();
    expect(
      b.box(0, 'name').querySelector('.gf-cell-editor-custom [data-testid="mine2"]')
    ).not.toBeNull();
  });
});

// The goal is a red border on the built-in date editor
// that follows the typing, so on the `renderDefaultEditor` path `value` is the value the built-in editor holds.
describe('renderDefaultEditor live value', () => {
  const rootOf = (box: HTMLElement, sel: string) => box.querySelector<HTMLElement>(sel)!;

  it('text: renderEditCell runs again on each change with the typed value; the next edit starts fresh', () => {
    const seen: unknown[] = [];
    const { open, input, box, data } = setup({
      meta: {
        name: {
          renderEditCell: (p: any) => {
            seen.push(p.value);
            return p.renderDefaultEditor({ className: p.value === 'Bad' ? 'is-bad' : 'is-ok' });
          },
        },
      },
    });
    open(0, 'name');
    const root = () => input(0, 'name')!.parentElement as HTMLElement;
    expect(root().classList.contains('is-ok')).toBe(true);
    fireEvent.change(input(0, 'name')!, { target: { value: 'Bad' } });
    expect(root().classList.contains('is-bad')).toBe(true);
    expect(seen).toContain('Bad');
    fireEvent.change(input(0, 'name')!, { target: { value: 'Good' } });
    expect(root().classList.contains('is-ok')).toBe(true);
    fireEvent.change(input(0, 'name')!, { target: { value: 'Bad' } });
    key(input(0, 'name')!, 'Escape');
    expect(data[0].name).toBe('Ann');
    // The next edit of the same cell starts from the stored value, not the last typed one.
    open(0, 'name');
    expect(root().classList.contains('is-ok')).toBe(true);
    expect(box(0, 'name').querySelector('.is-bad')).toBeNull();
  });

  it('number: value is the parsed number while typing', () => {
    const { open, input } = setup({
      meta: {
        score: {
          renderEditCell: (p: any) =>
            p.renderDefaultEditor({
              className: typeof p.value === 'number' && p.value > 100 ? 'big' : 'small',
            }),
        },
      },
    });
    open(2, 'score');
    const root = () => input(2, 'score')!.parentElement as HTMLElement;
    expect(root().classList.contains('small')).toBe(true);
    fireEvent.change(input(2, 'score')!, { target: { value: '250' } });
    expect(root().classList.contains('big')).toBe(true);
    fireEvent.change(input(2, 'score')!, { target: { value: '25' } });
    expect(root().classList.contains('small')).toBe(true);
  });

  it('date: the red border clears while an accepted date is typed and comes back for a rejected one', async () => {
    // Rejected: the 5th of any month (row 0 holds 2026-01-05).
    const bad = (v: unknown) => !(v instanceof Date) || v.getDate() === 5;
    const { open, box, data } = setup({
      meta: {
        when: {
          renderEditCell: (p: any) =>
            p.renderDefaultEditor({
              style: bad(p.value) ? { outline: '2px solid red' } : undefined,
            }),
        },
      },
    });
    open(0, 'when');
    const root = () => rootOf(box(0, 'when'), '.gf-datepicker-editor');
    await waitFor(() => expect(root().style.outline).toBe('2px solid red'));
    const ed = root().querySelector('input')!;
    act(() => {
      ed.focus();
      fireEvent.change(ed, { target: { value: '01/15/2026' } });
    });
    expect(root().style.outline).toBe('');
    // Nothing is saved while typing.
    expect(data[0].when.getDate()).toBe(5);
    act(() => {
      fireEvent.change(ed, { target: { value: '01/05/2026' } });
    });
    expect(root().style.outline).toBe('2px solid red');
    act(() => {
      fireEvent.change(ed, { target: { value: '01/16/2026' } });
    });
    expect(root().style.outline).toBe('');
    key(ed, 'Enter');
    await waitFor(() => expect(data[0].when.getDate()).toBe(16));
  });

  it('checkbox: value follows the toggle', () => {
    const { box } = setup({
      meta: {
        done: {
          renderEditCell: (p: any) => p.renderDefaultEditor({ className: p.value ? 'on' : 'off' }),
        },
      },
    });
    const c = box(0, 'done').querySelector<HTMLElement>('.gf-cell')!;
    act(() => {
      c.focus();
      fireEvent.keyDown(c, { key: 'Enter' });
    });
    const root = () => rootOf(box(0, 'done'), '.gf-cell-boolean-editor');
    expect(root().classList.contains('on')).toBe(true);
    act(() => {
      fireEvent.click(root().querySelector('input')!);
    });
    expect(root().classList.contains('off')).toBe(true);
  });

  it('called, then null returned: the built-in editor still edits (null means the built-in editor)', () => {
    const { open, input, data } = setup({
      meta: {
        name: {
          renderEditCell: (p: any) => {
            p.renderDefaultEditor();
            return null;
          },
        },
      },
    });
    open(0, 'name');
    expect(input(0, 'name')).not.toBeNull();
    fireEvent.change(input(0, 'name')!, { target: { value: 'Kept' } });
    key(input(0, 'name')!, 'Enter');
    expect(data[0].name).toBe('Kept');
  });
});

// The element tree around `renderDefaultEditor()` must stay the same while editing.
describe('renderDefaultEditor: element tree around it', () => {
  const typeMinus5 = (open: () => void, input: () => HTMLInputElement | null) => {
    open();
    const first = input()!;
    act(() => {
      first.focus();
    });
    fireEvent.change(first, { target: { value: '-5' } });
    return first;
  };

  it('the documented pattern (class from value, same tree) keeps the same input, its focus and the typed text', () => {
    const { open, input } = setup({
      meta: {
        score: {
          renderEditCell: (p: any) =>
            p.renderDefaultEditor({
              className: typeof p.value === 'number' && p.value < 0 ? 'bad' : undefined,
            }),
        },
      },
    });
    const first = typeMinus5(
      () => open(0, 'score'),
      () => input(0, 'score')
    );
    expect(input(0, 'score')).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(first.value).toBe('-5');
    expect(first.parentElement!.classList.contains('bad')).toBe(true);
  });

  it('a wrapper added or removed by value remounts the editor (documented as not allowed in README / JSDoc)', () => {
    // React rebuilds an element whose parent type changes; no grid code can keep the input across it, so the
    // README and the JSDoc tell apps to keep the tree and change only className / style. This pins that behaviour.
    const { open, input } = setup({
      meta: {
        score: {
          renderEditCell: (p: any) =>
            typeof p.value === 'number' && p.value < 0 ? (
              <span className="bad">{p.renderDefaultEditor()}</span>
            ) : (
              p.renderDefaultEditor()
            ),
        },
      },
    });
    const first = typeMinus5(
      () => open(0, 'score'),
      () => input(0, 'score')
    );
    expect(input(0, 'score')).not.toBe(first);
    expect(document.activeElement).not.toBe(input(0, 'score'));
  });
});

describe('renderDefaultEditor: an edit started by a key reports that key at once', () => {
  const startWithKey = (
    box: (r: number, c: string) => HTMLElement,
    cell: (r: number, c: string) => HTMLElement,
    r: number,
    c: string,
    k: string
  ) =>
    act(() => {
      cell(r, c).focus();
      fireEvent.click(cell(r, c));
      fireEvent.keyDown(document, { key: k });
    });

  it('number: typing 7 on 1234.5 gives value 7 before any other key', () => {
    const seen: unknown[] = [];
    const { box, cell, input } = setup({
      meta: {
        score: {
          renderEditCell: (p: any) => {
            seen.push(p.value);
            return p.renderDefaultEditor({ className: p.value === 7 ? 'is-seven' : 'not-seven' });
          },
        },
      },
    });
    startWithKey(box, cell, 0, 'score', '7');
    expect(input(0, 'score')!.value).toBe('7');
    expect(seen[seen.length - 1]).toBe(7);
    expect(input(0, 'score')!.parentElement!.classList.contains('is-seven')).toBe(true);
  });

  it('a developer editor (frame) started by a key is still probed with the stored value (unchanged path)', () => {
    const seen: unknown[] = [];
    const { box, cell } = setup({
      meta: {
        score: {
          renderEditCell: (p: any) => {
            seen.push(p.value);
            return <input data-testid="mine" defaultValue={String(p.value)} />;
          },
        },
      },
    });
    // Row 1 stores formula text '=B1': the probe must see it, not the frame editor's parsed value.
    startWithKey(box, cell, 1, 'score', '7');
    expect(box(1, 'score').querySelector('[data-testid="mine"]')).not.toBeNull();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === '=B1')).toBe(true);
  });

  it('text: typing x gives value "x"; Delete gives the cleared value (null)', () => {
    const seen: unknown[] = [];
    const meta = {
      name: {
        renderEditCell: (p: any) => {
          seen.push(p.value);
          return p.renderDefaultEditor();
        },
      },
    };
    const a = setup({ meta });
    startWithKey(a.box, a.cell, 0, 'name', 'x');
    expect(a.input(0, 'name')!.value).toBe('x');
    expect(seen[seen.length - 1]).toBe('x');
    cleanup();
    seen.length = 0;
    const b = setup({ meta });
    startWithKey(b.box, b.cell, 0, 'name', 'Delete');
    expect(b.input(0, 'name')!.value).toBe('');
    expect(seen[seen.length - 1]).toBeNull();
  });
});

// A control the app puts next to `renderDefaultCell` content keeps the focus a click gave it,
// as in the custom shell.
describe('renderDefaultCell: an app control in the cell keeps its focus', () => {
  it.each([
    ['an editable cell (EditableCell)', [] as string[]],
    ['a read-only cell (ReadOnlyCell)', ['name']],
  ])('%s', async (_label, readOnly) => {
    const { container } = setup({
      readOnly,
      meta: {
        name: {
          renderCell: (p: any) => (
            <span>
              {p.renderDefaultCell()}
              <input data-testid={`ctl-${p.rowIndex}`} defaultValue="x" />
            </span>
          ),
        },
      },
    });
    const ctl = container.querySelector<HTMLInputElement>('[data-testid="ctl-0"]')!;
    act(() => {
      ctl.focus();
      fireEvent.mouseDown(ctl);
      fireEvent.mouseUp(ctl);
      fireEvent.click(ctl);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.activeElement).toBe(ctl);
  });
});

// Further checks of the default cell and editor helpers.
describe('renderDefaultEditor / renderDefaultCell: further checks', () => {
  it('called, then another editor returned (documented misuse): value stays the start value, never undefined', () => {
    const seen: unknown[] = [];
    const { open, box } = setup({
      meta: {
        name: {
          renderEditCell: (p: any) => {
            seen.push(p.value);
            p.renderDefaultEditor();
            return <input data-testid="other" readOnly value={String(p.value)} />;
          },
        },
      },
    });
    open(0, 'name');
    expect(box(0, 'name').querySelector('[data-testid="other"]')).not.toBeNull();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === 'Ann')).toBe(true);
  });

  // The grid moves DOM focus back to its focused cell after an undo. In a plain cell the grid's own read-view
  // checkbox gives the focus up to the cell; it does the same inside `renderDefaultCell` content, while an app control
  // there keeps it (test above).
  it.each([
    ['plain', false],
    ['wrapped by renderDefaultCell', true],
  ])('%s: after toggling the grid checkbox, undo moves focus to the cell', async (_label, wrapped) => {
    const { box, cell, data } = setup(
      wrapped ? { meta: { done: { renderCell: (p: any) => <span>{p.renderDefaultCell()}</span> } } } : {}
    );
    const settle = () =>
      act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
    const cb = box(0, 'done').querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    act(() => {
      cb.focus();
      fireEvent.click(cb);
    });
    await settle();
    expect(data[0].done).toBe(false);
    const cbNow = box(0, 'done').querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(document.activeElement).toBe(cbNow);
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await settle();
    expect(data[0].done).toBe(true);
    expect(document.activeElement).toBe(cell(0, 'done'));
  });
});
