import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { registerGridModule } from '@gridforge/react/internal';

// Guard of paste in the Community grid, with a test that fails without it (found-303 R4):
//  - text that is not a value for the column leaves the cell as it is (`value === undefined`).
// Paste is supplied by a module (Pro). This stand-in does what the real one does for one cell: it parses the
// clipboard text through the grid's `parsePastedValue` and hands the result to the grid's `onCellChange`.
let clipboardText = '';
registerGridModule({
  useGridModule: () => ({
    clipboardPasteCut: {
      cut: async () => {},
      paste: async (startRow: number, startCol: number, _rows: number, columns: any[], onCellChange: any, parse: any) => {
        const column = columns[startCol];
        const columnId = column.id ?? column.accessorKey;
        onCellChange(startRow, columnId, parse ? parse(clipboardText, startRow, columnId, column) : clipboardText);
      },
    },
  }),
} as any);
afterEach(() => cleanup());

type Row = Record<string, number | string | null>;

function setup(untyped: number | string | null) {
  const data: Row[] = [0, 1, 2].map((i) => ({ number: 10 + i, untyped: i === 0 ? untyped : 40 + i }));
  const changes: unknown[][] = [];
  const columns: GridColumn<Row>[] = [
    { id: 'number', accessorKey: 'number', header: 'number', size: 100, meta: { format: { type: 'number' } } },
    { id: 'untyped', accessorKey: 'untyped', header: 'untyped', size: 100 },
  ] as any;
  const utils = render(
    <GridForge
      rows={data}
      columns={columns}
      getCellValue={(r: number, c: string) => data[r]?.[c]}
      onCellChange={(r: number, c: string, v: any) => {
        changes.push([r, c, v]);
        data[r][c] = v;
      }}
      config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click', 'typing'] } }}
    />
  );
  const cell = (r: number, c: string) =>
    utils.container
      .querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!
      .querySelector<HTMLElement>('.gf-cell')!;
  return { data, changes, cell };
}

async function paste(g: ReturnType<typeof setup>, columnId: string, text: string) {
  clipboardText = text;
  await act(async () => void fireEvent.click(g.cell(0, columnId)));
  await act(async () => {
    fireEvent.keyDown(document, { key: 'v', ctrlKey: true });
    await new Promise((res) => setTimeout(res, 20));
  });
}

describe('paste: the stand-in module reaches the grid', () => {
  it("'25' pasted over 10 in a number column writes 25", async () => {
    const g = setup(null);
    await paste(g, 'number', '25');
    expect(g.changes).toEqual([[0, 'number', 25]]);
  });
});

describe('paste: text that is not a value for the column leaves the cell as it is', () => {
  it("'abc' pasted over 10 in a number column writes nothing", async () => {
    const g = setup(null);
    await paste(g, 'number', 'abc');
    expect(g.changes).toEqual([]);
    expect(g.data[0].number).toBe(10);
  });
});
