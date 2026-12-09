import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act, screen, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import { TextEditor } from '../../packages/react/src/cells/TextEditor';
import type { GridColumn } from '@gridforge/react-core';
import { requiredValidator } from '@gridforge/core';

// An emptied number / currency / percent cell stores empty (null); text that is not a number
// keeps the cell's value.
afterEach(() => cleanup());

type Row = Record<string, number | string | null>;

const FORMATS = ['number', 'currency', 'percent'] as const;
const COLUMN_IDS = [...FORMATS, 'untyped'];

function setup(
  opts: {
    required?: boolean;
    editor?: (p: any) => React.ReactNode;
    nullNumber?: boolean;
    untypedAllNull?: boolean;
    untypedValues?: unknown[];
    untypedParse?: (s: string) => unknown;
  } = {}
) {
  const data: Row[] = [0, 1, 2].map((i) => ({
    number: 10 + i,
    currency: 20 + i,
    percent: 0.3,
    untyped: 40 + i,
    custom: 60 + i,
  }));
  const changes: unknown[][] = [];
  if (opts.nullNumber) data[1].number = null;
  if (opts.untypedAllNull) data.forEach((r) => (r.untyped = null));
  if (opts.untypedValues) data.forEach((r, i) => (r.untyped = opts.untypedValues![i] as any));
  const columns: GridColumn<Row>[] = COLUMN_IDS.map((id) => ({
    id,
    accessorKey: id,
    header: id,
    size: 100,
    meta:
      id === 'untyped'
        ? opts.untypedParse
          ? { format: { parse: opts.untypedParse } }
          : undefined
        : ({ format: { type: id } } as any),
    ...(opts.required ? { validators: [requiredValidator] } : {}),
  })).concat([
    {
      id: 'custom',
      accessorKey: 'custom',
      header: 'custom',
      size: 100,
      // An app's own parse: empty -> null, a number -> Number, anything else -> undefined (keep).
      meta: {
        cellType: 'number',
        format: {
          parse: (s: string) => (s === '' ? null : Number.isNaN(Number(s)) ? undefined : Number(s)),
        },
      },
    },
  ] as any) as any;
  function Harness() {
    const [, setVersion] = React.useState(0);
    return (
      <GridForge
        rows={data}
        columns={columns}
        getCellValue={(r: number, c: string) => data[r]?.[c]}
        onCellChange={(r: number, c: string, v: any) => {
          changes.push([r, c, v]);
          data[r][c] = v;
          setVersion((n) => n + 1);
        }}
        licenseKey="TEST_PRO"
        renderEditCell={opts.editor}
        config={{
          editing: { enabled: true, mode: 'inline', activation: ['double-click', 'typing'] },
        }}
      />
    );
  }
  const utils = render(<Harness />);
  const cell = (r: number, c: string) =>
    utils.container
      .querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!
      .querySelector<HTMLElement>('.gf-cell')!;
  const open = async (r: number, c: string) => {
    await act(async () => {
      fireEvent.doubleClick(cell(r, c));
      await new Promise((res) => setTimeout(res, 5));
    });
    // The editor can mount later than one tick on a loaded machine.
    // A custom editor may render no input: nothing to wait for then.
    if (opts.editor) return null as unknown as HTMLInputElement;
    return waitFor(() => {
      const input = utils.container.querySelector<HTMLInputElement>(
        `[data-row-index="${r}"][data-column-id="${c}"] input`
      );
      expect(input).not.toBeNull();
      return input!;
    });
  };
  return { ...utils, data, changes, cell, open };
}

const type = (input: HTMLInputElement, value: string) =>
  fireEvent.change(input, { target: { value } });

describe('emptying a number cell stores null, other text keeps the value', () => {
  for (const column of COLUMN_IDS) {
    for (const [name, key] of [
      ['Enter', { key: 'Enter' }],
      ['Shift+Enter', { key: 'Enter', shiftKey: true }],
      ['Tab', { key: 'Tab' }],
      ['Shift+Tab', { key: 'Tab', shiftKey: true }],
    ] as const) {
      it(`${column}: ${name}`, async () => {
        const g = setup();
        const input = await g.open(1, column);
        type(input, '');
        await act(async () => void fireEvent.keyDown(input, key));
        expect(g.changes).toEqual([[1, column, null]]);
        expect(g.cell(1, column).textContent).toBe('');
      });
    }

    it(`${column}: blur (click away)`, async () => {
      const g = setup();
      const input = await g.open(1, column);
      input.focus();
      fireEvent.focus(input);
      type(input, '');
      await act(async () => {
        input.blur();
        await new Promise((res) => setTimeout(res, 5));
      });
      expect(g.changes).toEqual([[1, column, null]]);
    });

    it(`${column}: reopening an empty cell and pressing Enter changes nothing`, async () => {
      const g = setup();
      let input = await g.open(1, column);
      type(input, '');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      input = await g.open(1, column);
      expect(input.value).toBe('');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toHaveLength(1);
    });
  }

  // A number typed back into an emptied cell must not be saved as text (main wrote 0 on clear). A cell of
  // a column with no declared type that held a number stays a number cell for the grid's session; a cell
  // that held text does not, so a mixed column behaves as on main.
  describe('an emptied cell of a column with no declared type that held a number', () => {
    const clear = async (g: ReturnType<typeof setup>, row = 1) => {
      const input = await g.open(row, 'untyped');
      type(input, '');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
    };
    it('stores a number typed back (Enter)', async () => {
      const g = setup();
      await clear(g);
      const input = await g.open(1, 'untyped');
      type(input, '25');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([
        [1, 'untyped', null],
        [1, 'untyped', 25],
      ]);
    });
    it('stores a number typed back (click away)', async () => {
      const g = setup();
      await clear(g);
      const input = await g.open(1, 'untyped');
      type(input, '25');
      await clickAway(g);
      expect(g.changes.at(-1)).toEqual([1, 'untyped', 25]);
    });
    it('filters letters and keeps the empty value', async () => {
      const g = setup();
      await clear(g);
      const input = await g.open(1, 'untyped');
      type(input, 'abc');
      expect(input.value).toBe('');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([[1, 'untyped', null]]);
    });
    it('is aligned like a number cell', async () => {
      const g = setup();
      await clear(g);
      expect(g.cell(1, 'untyped').style.textAlign).toBe('right');
    });
    it('is remembered for the other empty cells of the column, after every number was cleared', async () => {
      const g = setup();
      for (const row of [0, 1, 2]) await clear(g, row);
      const input = await g.open(2, 'untyped');
      type(input, '7');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes.at(-1)).toEqual([2, 'untyped', 7]);
    });
    it("does not apply to a column with the app's own format.parse: the parser sees the typed text", async () => {
      const g = setup({ untypedParse: (s) => (s === '' ? null : s === '1h30' ? 90 : undefined) });
      await clear(g);
      const input = await g.open(1, 'untyped');
      type(input, '1h30');
      expect(input.value).toBe('1h30');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes.at(-1)).toEqual([1, 'untyped', 90]);
    });
    it('a mixed column: emptying the text cell and typing text saves the text, as on main', async () => {
      const g = setup({ untypedValues: [101, 'A-7', 'c'] });
      let input = await g.open(0, 'untyped');
      type(input, '102');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      await clear(g, 1);
      input = await g.open(1, 'untyped');
      type(input, 'B-9');
      expect(input.value).toBe('B-9');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([
        [0, 'untyped', 102],
        [1, 'untyped', null],
        [1, 'untyped', 'B-9'],
      ]);
    });
    it('a cell that held a number and was later replaced by text is not remembered once it is edited', async () => {
      const g = setup({ untypedValues: [101, 'A-7', 'c'] });
      let input = await g.open(0, 'untyped');
      type(input, '102');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      g.data[0].untyped = 'T-1'; // the app replaces the number with text
      await clear(g, 0);
      input = await g.open(0, 'untyped');
      type(input, 'B-9');
      expect(input.value).toBe('B-9');
    });
    it('follows the row when the grid is sorted between the clear and the typing', async () => {
      const g = setup({ untypedValues: [30, 10, 20] });
      await clear(g, 1);
      const header = g.container.querySelector<HTMLElement>(
        '[data-column-id="untyped"][role="columnheader"]'
      )!;
      await act(async () => void fireEvent.click(header));
      const order = [0, 1, 2].map((r) => g.cell(r, 'untyped').textContent);
      const emptyRow = order.findIndex((t) => t === '');
      expect(order.join('|')).not.toBe('30||20'); // the sort really moved the rows
      const input = await g.open(emptyRow, 'untyped');
      type(input, 'abc');
      expect(input.value).toBe('');
      const other = [0, 1, 2].find((r) => r !== emptyRow && order[r] === '20')!;
      const input2 = await g.open(other, 'untyped');
      expect(input2.value).toBe('20');
    });
    it('does not apply to a column whose cells never held a number', async () => {
      const g = setup({ untypedAllNull: true });
      const input = await g.open(1, 'untyped');
      type(input, 'abc');
      expect(input.value).toBe('abc');
    });
  });

  it('a consumer required rule sees null and keeps precedence', async () => {
    const g = setup({ required: true });
    const input = await g.open(1, 'number');
    type(input, '');
    // live validation: the message shows while typing, before any commit
    expect(
      screen
        .getAllByRole('alert')
        .map((e) => e.textContent)
        .join()
    ).toMatch(/required/i);
    await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
    expect(g.changes).toEqual([]);
    expect(g.data[1].number).toBe(11);
  });

  it('a letter on a selected number cell keeps the value on Enter', async () => {
    const g = setup();
    await act(async () => void fireEvent.click(g.cell(1, 'number')));
    await act(async () => {
      fireEvent.keyDown(g.cell(1, 'number'), { key: 'a' });
      await new Promise((res) => setTimeout(res, 5));
    });
    const input = g.container.querySelector<HTMLInputElement>('input[type="text"]')!;
    expect(input.value).toBe('a');
    await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
    expect(g.changes).toEqual([]);
    expect(g.data[1].number).toBe(11);
  });

  it('a custom editor that sets an empty string commits null', async () => {
    const g = setup({
      editor: (p) => (
        <button type="button" data-testid="clear" onClick={() => p.setEditCellValue('')}>
          clear
        </button>
      ),
    });
    await g.open(1, 'currency');
    await act(async () => void fireEvent.click(screen.getByTestId('clear')));
    await act(
      async () =>
        void fireEvent.keyDown(screen.getByTestId('clear').parentElement!, { key: 'Enter' })
    );
    expect(g.changes).toEqual([[1, 'currency', null]]);
  });

  // Letters the input filter removes are not "empty input": the cell keeps its value.
  describe('letters typed inside an open number editor', () => {
    const gestures = {
      Enter: (input: HTMLInputElement) => fireEvent.keyDown(input, { key: 'Enter' }),
      Tab: (input: HTMLInputElement) => fireEvent.keyDown(input, { key: 'Tab' }),
      blur: (input: HTMLInputElement) => input.blur(),
    };
    for (const column of ['number', 'currency', 'percent', 'untyped'] as const) {
      for (const [name, commit] of Object.entries(gestures)) {
        it(`${column}: ${name} keeps the value`, async () => {
          const g = setup();
          const input = await g.open(1, column);
          input.focus();
          fireEvent.focus(input);
          type(input, 'a');
          type(input, 'bc');
          expect(input.value).toBe('');
          await act(async () => {
            commit(input);
            await new Promise((res) => setTimeout(res, 5));
          });
          expect(g.changes).toEqual([]);
        });
      }
    }

    it('an app format.parse sees the typed text and may return undefined to keep the value', async () => {
      const g = setup();
      const input = await g.open(1, 'custom');
      type(input, 'abc');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([]);
    });

    it('click on another cell keeps the value', async () => {
      const g = setup();
      const input = await g.open(1, 'number');
      type(input, 'abc');
      await act(async () => {
        fireEvent.pointerDown(g.cell(2, 'currency'), { button: 0 });
        fireEvent.mouseDown(g.cell(2, 'currency'), { button: 0 });
        fireEvent.click(g.cell(2, 'currency'));
        await new Promise((res) => setTimeout(res, 5));
      });
      expect(g.changes).toEqual([]);
    });

    it('a second letter on a selected cell keeps the value', async () => {
      const g = setup();
      await act(async () => void fireEvent.click(g.cell(1, 'number')));
      await act(async () => {
        fireEvent.keyDown(g.cell(1, 'number'), { key: 'a' });
        await new Promise((res) => setTimeout(res, 5));
      });
      const input = g.container.querySelector<HTMLInputElement>('input[type="text"]')!;
      type(input, 'ab');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([]);
    });

    it('letters then a digit then deleting it is empty input again', async () => {
      const g = setup();
      const input = await g.open(1, 'number');
      type(input, 'abc');
      type(input, '5');
      type(input, '');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([[1, 'number', null]]);
    });

    it('a stored-null number cell filters letters like any number cell: Enter keeps null', async () => {
      const g = setup({ nullNumber: true });
      const input = await g.open(1, 'number');
      type(input, 'abc');
      expect(input.value).toBe('');
      await act(async () => void gestures.Enter(input));
      expect(g.changes).toEqual([]);
    });

    it('the filtered-out mark does not carry over to the next session', async () => {
      const g = setup();
      let input = await g.open(1, 'number');
      type(input, 'abc');
      await act(async () => void fireEvent.keyDown(input, { key: 'Escape' }));
      input = await g.open(1, 'number');
      type(input, '');
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes.at(-1)).toEqual([1, 'number', null]);
    });
  });

  const clickAway = async (g: ReturnType<typeof setup>) => {
    await act(async () => {
      fireEvent.pointerDown(g.cell(2, 'currency'), { button: 0 });
      fireEvent.mouseDown(g.cell(2, 'currency'), { button: 0 });
      fireEvent.click(g.cell(2, 'currency'));
      await new Promise((res) => setTimeout(res, 5));
    });
  };

  it('a stored-null number cell filters letters: click on another cell keeps null', async () => {
    const g = setup({ nullNumber: true });
    const input = await g.open(1, 'number');
    type(input, 'abc');
    await clickAway(g);
    expect(g.changes).toEqual([]);
  });

  it('letters after Delete, then click on another cell, keep the value', async () => {
    const g = setup();
    await act(async () => void fireEvent.click(g.cell(1, 'number')));
    await act(async () => {
      fireEvent.keyDown(g.cell(1, 'number'), { key: 'Delete' });
      await new Promise((res) => setTimeout(res, 5));
    });
    type(g.container.querySelector<HTMLInputElement>('input[type="text"]')!, 'abc');
    await clickAway(g);
    expect(g.changes).toEqual([]);
  });

  it('after a cancelled session with letters, Delete and Enter is empty input', async () => {
    const g = setup();
    const input = await g.open(1, 'number');
    type(input, 'abc');
    await act(async () => void fireEvent.keyDown(input, { key: 'Escape' }));
    await act(async () => void fireEvent.click(g.cell(1, 'number')));
    await act(async () => {
      fireEvent.keyDown(g.cell(1, 'number'), { key: 'Delete' });
      await new Promise((res) => setTimeout(res, 5));
    });
    const next = g.container.querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(async () => void fireEvent.keyDown(next, { key: 'Enter' }));
    expect(g.changes).toEqual([[1, 'number', null]]);
  });

  it('live validation does not read filtered-out letters as empty', async () => {
    const g = setup({ required: true });
    const input = await g.open(1, 'number');
    type(input, 'abc');
    expect(screen.queryByText(/required/i)).toBeNull();
  });

  it('TextEditor without a parser: filtered-out letters keep the value', () => {
    const ref = React.createRef<any>();
    const { container } = render(
      <TextEditor
        ref={ref}
        value={5}
        cellType="number"
        isEditing
        editValue=""
        setEditValue={() => {}}
        onValueChange={() => {}}
        onBlur={() => {}}
        onFocusReceived={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />
    );
    type(container.querySelector('input')!, 'abc');
    expect(ref.current.getValue()).toBe(5);
  });

  it('TextEditor with a parser: filtered letters are collected, the parser gets "na"', () => {
    const ref = React.createRef<any>();
    const { container } = render(
      <TextEditor
        ref={ref}
        value={5}
        cellType="number"
        parser={(s: string) => (s === 'na' ? null : undefined)}
        isEditing
        editValue=""
        setEditValue={() => {}}
        onValueChange={() => {}}
        onBlur={() => {}}
        onFocusReceived={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />
    );
    const input = container.querySelector('input')!;
    type(input, 'n');
    type(input, 'a');
    expect(ref.current.getValue()).toBeNull();
  });

  it('TextEditor without a parser also returns null for an empty buffer', () => {
    const ref = React.createRef<any>();
    render(
      <TextEditor
        ref={ref}
        value={5}
        cellType="number"
        isEditing
        editValue=""
        setEditValue={() => {}}
        onValueChange={() => {}}
        onBlur={() => {}}
        onFocusReceived={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />
    );
    expect(ref.current.getValue()).toBeNull();
  });
});

// Double-click the first cell, let a macrotask pass, then wait for its editor input.
const openFirstCell = async (container: HTMLElement) => {
  await act(async () => {
    fireEvent.doubleClick(container.querySelector('[data-row-index="0"] .gf-cell')!);
    await new Promise((res) => setTimeout(res, 5));
  });
  return waitFor(() => {
    const input = container.querySelector<HTMLInputElement>('[data-row-index="0"] input');
    expect(input).not.toBeNull();
    return input!;
  });
};

describe('review findings on found-303', () => {
  for (const key of ['Backspace', 'Delete']) {
    it(`a filtered-out letter then ${key} empties the cell: Enter`, async () => {
      const g = setup();
      const input = await g.open(1, 'number');
      type(input, 'a');
      await act(async () => void fireEvent.keyDown(input, { key }));
      await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
      expect(g.changes).toEqual([[1, 'number', null]]);
    });
  }

  it("a time column's own `format.parse` reads what is typed", async () => {
    const data = [{ t: new Date(2026, 0, 1, 14, 0) as Date | null }];
    const parse = (s: string) =>
      s === '930' ? new Date(2026, 0, 1, 9, 30) : (undefined as unknown as Date);
    function Harness() {
      const [, setVersion] = React.useState(0);
      return (
        <GridForge
          rows={data}
          columns={[
            {
              id: 't',
              accessorKey: 't',
              header: 't',
              meta: { format: { type: 'time', parse } },
            } as any,
          ]}
          getCellValue={(r: number) => data[r]?.t}
          onCellChange={(r: number, _c: string, v: any) => {
            data[r].t = v;
            setVersion((x) => x + 1);
          }}
          config={{ editing: { enabled: true, activation: ['double-click'] } }}
        />
      );
    }
    const { container } = render(<Harness />);
    const input = await openFirstCell(container);
    await act(async () => void fireEvent.change(input, { target: { value: '930' } }));
    await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
    expect([data[0].t!.getHours(), data[0].t!.getMinutes()]).toEqual([9, 30]);
  });

  // Found in Chrome (run-893): react-datepicker's own Enter handling for a time-only list selects the
  // time it still holds and calls `onChange`, which wrote the old time back right after the clear.
  it('emptying a time cell and pressing Enter writes empty once, and the old time does not come back', async () => {
    const data = [{ t: new Date(2026, 0, 1, 14, 0) as Date | null }];
    const writes: unknown[] = [];
    function Harness() {
      const [, setVersion] = React.useState(0);
      return (
        <GridForge
          rows={data}
          columns={[{ id: 't', accessorKey: 't', header: 't', meta: { format: { type: 'time' } } } as any]}
          getCellValue={(r: number) => data[r]?.t}
          onCellChange={(r: number, _c: string, v: any) => {
            writes.push(v);
            data[r].t = v;
            setVersion((x) => x + 1);
          }}
          config={{ editing: { enabled: true, activation: ['double-click'] } }}
        />
      );
    }
    const { container } = render(<Harness />);
    const input = await openFirstCell(container);
    await act(async () => void fireEvent.change(input, { target: { value: '' } }));
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' });
      await new Promise((res) => setTimeout(res, 20));
    });
    expect(writes).toEqual([null]);
    expect(data[0].t).toBeNull();
  });

  // Review round 2: the number letter filter must not run before an app's own parser sees the text.
  it('a column with only `format.parse` and a null cell passes the typed text to the parser', async () => {
    const data: { d: number | null }[] = [{ d: null }, { d: 45 }];
    const seen: string[] = [];
    const writes: unknown[] = [];
    function Harness() {
      const [, setVersion] = React.useState(0);
      return (
        <GridForge
          rows={data}
          columns={[
            {
              id: 'd',
              accessorKey: 'd',
              header: 'd',
              meta: {
                format: {
                  parse: (s: string) => {
                    seen.push(s);
                    return s === '1h30' ? 90 : (undefined as unknown as number);
                  },
                },
              },
            } as any,
          ]}
          getCellValue={(r: number) => data[r]?.d}
          onCellChange={(r: number, _c: string, v: any) => {
            writes.push(v);
            data[r].d = v;
            setVersion((x) => x + 1);
          }}
          config={{ editing: { enabled: true, activation: ['double-click'] } }}
        />
      );
    }
    const { container } = render(<Harness />);
    const input = await openFirstCell(container);
    type(input, '1h30');
    expect(input.value).toBe('1h30');
    await act(async () => void fireEvent.keyDown(input, { key: 'Enter' }));
    expect(seen).toContain('1h30');
    expect(writes).toEqual([90]);
  });

  // Review round 2: a refused clear (required validator) must not make the next calendar pick a no-op.
  it('after a refused clear, a calendar pick still selects the day', async () => {
    const data = [{ t: new Date(2026, 0, 1, 14, 0) as Date | null }];
    function Harness() {
      const [, setVersion] = React.useState(0);
      return (
        <GridForge
          rows={data}
          columns={[
            {
              id: 't',
              accessorKey: 't',
              header: 't',
              validators: [requiredValidator],
              meta: { format: { type: 'datetime' } },
            } as any,
          ]}
          getCellValue={(r: number) => data[r]?.t}
          onCellChange={(r: number, _c: string, v: any) => {
            data[r].t = v;
            setVersion((x) => x + 1);
          }}
          config={{ editing: { enabled: true, activation: ['double-click'] } }}
        />
      );
    }
    const { container } = render(<Harness />);
    const input = await openFirstCell(container);
    await act(async () => void fireEvent.change(input, { target: { value: '' } }));
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' });
      await new Promise((res) => setTimeout(res, 20));
    });
    const before = input.value;
    await act(async () => void fireEvent.click(input));
    const day = await waitFor(() => {
      const d = document.querySelector<HTMLElement>('.react-datepicker__day--015:not(.react-datepicker__day--outside-month)');
      expect(d).not.toBeNull();
      return d!;
    });
    await act(async () => void fireEvent.click(day));
    expect(input.value).not.toBe(before);
    expect(input.value).toContain('15');
  });

  for (const id of ['number', 'currency', 'percent']) {
    it(`a stored-null ${id} cell filters letters (typed by its format)`, async () => {
      const g = setup({ nullNumber: true });
      const column = id;
      g.data[1][column] = null;
      const input = await g.open(1, column);
      type(input, 'abc');
      expect(input.value).toBe('');
    });
  }
});
