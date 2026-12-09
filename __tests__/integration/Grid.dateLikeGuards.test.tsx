import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

// One test per guard of the date-like "keep what the picker cannot read" rule: each fails
// when its guard is removed (found-303 R4).
afterEach(() => cleanup());

type Mode = 'immediate' | 'apply';

function setup(
  value: unknown,
  opts: {
    mode?: Mode;
    format?: Record<string, unknown>;
    renderEditCell?: (p: any) => React.ReactNode;
    renderCell?: (p: any) => React.ReactNode;
  } = {}
) {
  const mode = opts.mode ?? 'immediate';
  const data: Record<string, unknown>[] = [
    { d: value, other: 'x' },
    { d: value, other: 'y' },
  ];
  const changes: unknown[] = [];
  const columns: GridColumn<Record<string, unknown>>[] = [
    {
      id: 'd',
      accessorKey: 'd',
      header: 'd',
      size: 200,
      meta: { format: { type: 'date', ...opts.format } },
    },
    { id: 'other', accessorKey: 'other', header: 'other', size: 100 },
  ] as any;
  const utils = render(
    <GridForge
      rows={data}
      columns={columns}
      getCellValue={(r: number, c: string) => data[r]?.[c]}
      onCellChange={(r: number, c: string, v: any) => {
        changes.push(v);
        data[r][c] = v;
      }}
      renderEditCell={opts.renderEditCell}
      renderCell={opts.renderCell}
      config={{
        editing: {
          enabled: true,
          mode: 'inline',
          activation: ['double-click', 'typing'],
          dateLike: { dateCommitMode: mode, timeCommitMode: mode },
        },
      }}
    />
  );
  const cell = (r: number, c: string) =>
    utils.container
      .querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!
      .querySelector<HTMLElement>('.gf-cell')!;
  const tick = () => new Promise((res) => setTimeout(res, 5));
  // One act per browser event: batching them hides the defect.
  const step = async (send: () => void) => {
    await act(async () => {
      send();
      await tick();
    });
  };
  const openEditor = async () => {
    await step(() => fireEvent.doubleClick(cell(0, 'd')));
  };
  const openInput = async () => {
    await openEditor();
    return waitFor(() => {
      const input = utils.container.querySelector<HTMLInputElement>('[data-column-id="d"] input');
      expect(input).not.toBeNull();
      return input!;
    });
  };
  const clickAway = async (input: Element) => {
    const target = cell(1, 'other');
    await step(() => fireEvent.pointerDown(target, { button: 0 }));
    await step(() => fireEvent.mouseDown(target, { button: 0 }));
    await step(() => fireEvent.blur(input, { relatedTarget: target }));
    await step(() => fireEvent.pointerUp(target, { button: 0 }));
    await step(() => fireEvent.mouseUp(target, { button: 0 }));
    await step(() => fireEvent.click(target, { button: 0 }));
  };
  const typeText = (input: HTMLInputElement, text: string) =>
    step(() => fireEvent.change(input, { target: { value: text } }));
  return { data, changes, step, cell, openEditor, openInput, clickAway, typeText, utils };
}

// An app's own editor that sets one value through `setEditCellValue`.
const editorSetting = (v: unknown) => (p: any) => (
  <button type="button" data-testid="set" onClick={() => p.setEditCellValue(v)}>
    set
  </button>
);

async function setThenEnter(g: ReturnType<typeof setup>) {
  await g.openEditor();
  const btn = await waitFor(() => g.utils.getByTestId('set'));
  await g.step(() => fireEvent.click(btn));
  await g.step(() => fireEvent.keyDown(btn.parentElement!, { key: 'Enter' }));
}

describe('found-rf-122 guard: an empty result over a stored value the picker cannot read is not a clear', () => {
  it('mutant 1: an own editor that empties a READABLE Date value (buffer "", not " ") still clears it', async () => {
    const g = setup(new Date(2024, 0, 15), { renderEditCell: editorSetting('') });
    await setThenEnter(g);
    expect(g.changes).toEqual([null]);
    expect(g.data[0].d).toBeNull();
  });

  it("mutant 2: an own editor that sets null over a stored '' clears it to null", async () => {
    // '' is falsy, so it is not "a value the picker cannot read"; the commit is '' -> null.
    const g = setup('', { renderEditCell: editorSetting(null) });
    await setThenEnter(g);
    expect(g.changes).toEqual([null]);
    expect(g.data[0].d).toBeNull();
  });

  it("mutant 3: a null written by renderCell's onValueChange (no editor open) over 'TBD' clears it", async () => {
    // Not an edit session: the picker never showed the value, so an app that writes null means it.
    const g = setup('TBD', {
      renderCell: (p: any) =>
        p.columnId === 'd' ? (
          <button type="button" data-testid={`clear-${p.rowIndex}`} onClick={() => p.onValueChange(null)}>
            clear
          </button>
        ) : undefined,
    });
    await g.step(() => fireEvent.click(g.utils.getByTestId('clear-0')));
    expect(g.changes).toEqual([null]);
    expect(g.data[0].d).toBeNull();
  });
});

describe("readDraft: a buffer that is not an ISO string is not read by Date's own parser", () => {
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    it(`mutant 4: 'Mar 5' with an app format.parse that answers undefined keeps the value (${mode})`, async () => {
      const original = new Date(2024, 0, 15);
      const g = setup(original, {
        mode,
        format: { parse: () => undefined },
        renderEditCell: editorSetting('Mar 5'),
      });
      await g.openEditor();
      const btn = await waitFor(() => g.utils.getByTestId('set'));
      await g.step(() => fireEvent.click(btn));
      await g.clickAway(btn);
      expect(g.changes).toEqual([]);
      expect(g.data[0].d).toBe(original);
    });
  }
});

describe('Ok button of the apply footer', () => {
  it('mutant 5: emptying the input and clicking Ok clears the cell', async () => {
    const g = setup(new Date(2024, 0, 15), { mode: 'apply' });
    const input = await g.openInput();
    await g.typeText(input, '');
    const ok = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.gf-datepicker-apply-btn-primary');
      expect(el).not.toBeNull();
      return el!;
    });
    await g.step(() => fireEvent.click(ok));
    expect(g.changes).toEqual([null]);
    expect(g.data[0].d).toBeNull();
  });
});
