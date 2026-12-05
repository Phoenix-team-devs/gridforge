/**
 * An edit under a sort: the edited row stays where
 * it is until the sort is applied again (header click), and Enter / Tab move from that position
 * with each row's own value. Sorted Abe, Bea, Cara, Dan; Abe becomes Zed and stays first.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React, { startTransition, useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => cleanup());

interface Row { id: number; name: string; city: string }
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'city', accessorKey: 'city', header: 'City', size: 140 },
];

function Host({ log, virtualized }: { log: unknown[]; virtualized: boolean }) {
  const [rows, setRows] = useState<Row[]>([
    { id: 1, name: 'Cara', city: 'Oslo' }, { id: 2, name: 'Abe', city: 'Rome' },
    { id: 3, name: 'Bea', city: 'Lima' }, { id: 4, name: 'Dan', city: 'Kyiv' },
  ]);
  const getCellValue = useCallback((r: number, c: string) => (rows[r] as any)?.[c], [rows]);
  const onCellChange = useCallback((r: number, c: string, v: any) => {
    log.push([r, c, v]);
    setRows((cur) => cur.map((row, i) => (i === r ? { ...row, [c]: v } : row)));
  }, [log]);
  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={onCellChange}
      config={{
        editing: { enabled: true, activation: ['double-click', 'enter', 'typing'] },
        virtualization: { enabled: virtualized },
      }}
    />
  );
}

const names = (c: HTMLElement) =>
  Array.from(c.querySelectorAll('[role="gridcell"]')).filter((e) => e.querySelector('[data-column-id="name"]') || e.getAttribute('data-column-id') === 'name')
    // An open editor shows its draft in the input, not as text.
    .map((e) => (e.querySelector('input:not([type=checkbox])') as HTMLInputElement | null)?.value ?? e.textContent);

async function sortAndEdit(commit: 'enter' | 'tab' | 'click', virtualized: boolean) {
  const log: unknown[] = [];
  const { container } = render(<Host log={log} virtualized={virtualized} />);
  const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
  await act(async () => { fireEvent.click(header); });
  const abe = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) => c.textContent === 'Abe') as HTMLElement;
  await act(async () => { fireEvent.mouseDown(abe); fireEvent.mouseUp(abe); fireEvent.click(abe); fireEvent.doubleClick(abe); });
  // The click schedules a DOM focus for the next frame; let it land before typing, as it does
  // for a real user. Otherwise it fires after the commit and blurs the next editor.
  for (let i = 0; i < 2; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
  const input = container.querySelector('input:not([type=checkbox])') as HTMLInputElement;
  expect(input).not.toBeNull();
  await act(async () => { fireEvent.change(input, { target: { value: 'Zed' } }); });
  await act(async () => {
    if (commit === 'enter') fireEvent.keyDown(input, { key: 'Enter' });
    else if (commit === 'tab') fireEvent.keyDown(input, { key: 'Tab' });
    else {
      const other = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) => c.textContent === 'Bea') as HTMLElement;
      fireEvent.mouseDown(other); fireEvent.mouseUp(other); fireEvent.click(other);
    }
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return { log, container };
}

describe('an edit under a sort does not move the row', () => {
  for (const virtualized of [false, true]) {
    for (const commit of ['enter', 'tab', 'click'] as const) {
      it(`${commit} commit, virtualization ${virtualized ? 'on' : 'off'}: session ends, no stale editor`, async () => {
        const { log, container } = await sortAndEdit(commit, virtualized);
        expect(log).toEqual([[1, 'name', 'Zed']]);
        for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
        const open = container.querySelector('input:not([type=checkbox])') as HTMLInputElement | null;
        // An editor may legitimately be closed; if one is open it must not hold the old draft.
        expect(open?.value).not.toBe('Abe');
        // The row keeps its place; jsdom may render only the first rows on the virtualized path.
        const held = ['Zed', 'Bea', 'Cara', 'Dan'];
        const shown = names(container);
        expect(shown.length).toBeGreaterThanOrEqual(3);
        expect(shown).toEqual(held.slice(0, shown.length));
      });
    }
  }
  // Enter goes to the row below the edited one, with that row's own value.
  for (const virtualized of [false, true]) {
    it(`enter opens the editor on the row below with its own value (virtualization ${virtualized ? 'on' : 'off'})`, async () => {
      const { container } = await sortAndEdit('enter', virtualized);
      for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
      await waitFor(
        () => expect((container.querySelector('input:not([type=checkbox])') as HTMLInputElement | null)?.value).toBe('Bea'),
        { timeout: 2000 }
      );
    });
  }
  // Tab goes to the next column of the same row (Zed's City, Rome).
  for (const virtualized of [false, true]) {
    it(`tab opens the next column of the same row (virtualization ${virtualized ? 'on' : 'off'})`, async () => {
      const { container } = await sortAndEdit('tab', virtualized);
      for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
      await waitFor(
        () => expect((container.querySelector('input:not([type=checkbox])') as HTMLInputElement | null)?.value).toBe('Rome'),
        { timeout: 2000 }
      );
    });
  }
  // Applying the sort again (header click) re-sorts with the new value: descending puts Zed first,
  // then Dan, Cara, Bea, an order the held one (Zed, Bea, Cara, Dan) does not match.
  it('clicking the header again re-sorts with the edited value', async () => {
    const { container } = await sortAndEdit('click', false);
    await act(async () => { fireEvent.keyDown(document.activeElement ?? container, { key: 'Escape' }); });
    const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
    await act(async () => { fireEvent.click(header); });
    await waitFor(() => expect(names(container)).toEqual(['Zed', 'Dan', 'Cara', 'Bea']), { timeout: 2000 });
  });
  // Only grid-made changes keep the order: when the app replaces its data on its own (same row
  // count, new values), the sort applies to the new data.
  it('a data change the app makes on its own still re-sorts', async () => {
    const make = (n: string[]) => n.map((name, i) => ({ id: i + 1, name, city: '' }));
    const ui = (data: Row[]) => (
      <GridForge
        rows={data}
        columns={columns}
        getCellValue={(r: number, c: string) => (data[r] as any)?.[c]}
        onCellChange={() => {}}
        config={{ virtualization: { enabled: false } }}
      />
    );
    const { container, rerender } = render(ui(make(['Cara', 'Abe', 'Bea', 'Dan'])));
    const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
    await act(async () => { fireEvent.click(header); });
    expect(names(container)).toEqual(['Abe', 'Bea', 'Cara', 'Dan']);
    await act(async () => { rerender(ui(make(['Zoe', 'Yan', 'Xia', 'Wil']))); });
    expect(names(container)).toEqual(['Wil', 'Xia', 'Yan', 'Zoe']);
  });
  // Review of #141: the grid-made mark covers only the data change that follows it. An edit the
  // app rejects (no new data) must not make a later app-side replacement keep the old order.
  it('after an edit the app rejects, an app data replacement still re-sorts', async () => {
    const make = (n: string[]) => n.map((name, i) => ({ id: i + 1, name, city: '' }));
    const ui = (data: Row[]) => (
      <GridForge
        rows={data}
        columns={columns}
        getCellValue={(r: number, c: string) => (data[r] as any)?.[c]}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['double-click', 'enter', 'typing'] }, virtualization: { enabled: false } }}
      />
    );
    const { container, rerender } = render(ui(make(['Cara', 'Abe', 'Bea', 'Dan'])));
    const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
    await act(async () => { fireEvent.click(header); });
    const abe = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) => c.textContent === 'Abe') as HTMLElement;
    await act(async () => { fireEvent.mouseDown(abe); fireEvent.mouseUp(abe); fireEvent.click(abe); fireEvent.doubleClick(abe); });
    for (let i = 0; i < 2; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    const input = container.querySelector('input:not([type=checkbox])') as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { value: 'Zed' } }); });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    // Close the next row's editor that Enter opened; this test is about the order only.
    const next = container.querySelector('input:not([type=checkbox])');
    if (next) await act(async () => { fireEvent.keyDown(next, { key: 'Escape' }); });
    await act(async () => { rerender(ui(make(['Zoe', 'Yan', 'Xia', 'Wil']))); });
    expect(names(container)).toEqual(['Wil', 'Xia', 'Yan', 'Zoe']);
  });
  // `rows` as a count with an external store: a new `getCellValue` is the data change.
  it('rows as a count: an app data change through a new getCellValue re-sorts', async () => {
    const make = (n: string[]) => n.map((name, i) => ({ id: i + 1, name, city: '' }));
    const ui = (data: Row[]) => (
      <GridForge rows={4} columns={columns} getCellValue={(r: number, c: string) => (data[r] as any)?.[c]} onCellChange={() => {}} config={{ virtualization: { enabled: false } }} />
    );
    const { container, rerender } = render(ui(make(['Cara', 'Abe', 'Bea', 'Dan'])));
    const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
    await act(async () => { fireEvent.click(header); });
    expect(names(container)).toEqual(['Abe', 'Bea', 'Cara', 'Dan']);
    await act(async () => { rerender(ui(make(['Zoe', 'Yan', 'Xia', 'Wil']))); });
    expect(names(container)).toEqual(['Wil', 'Xia', 'Yan', 'Zoe']);
  });
  // The app may apply the edit later (an async save) or inside a transition: the order is still
  // held, because the cell then holds the value the grid wrote.
  for (const mode of ['timeout', 'transition'] as const) {
    it(`an edit the app applies ${mode === 'timeout' ? 'after an async save' : 'in startTransition'} keeps the order`, async () => {
      const make = (n: string[]) => n.map((name, i) => ({ id: i + 1, name, city: '' }));
      function AsyncHost() {
        const [rows, setRows] = useState<Row[]>(make(['Cara', 'Abe', 'Bea', 'Dan']));
        const getCellValue = useCallback((r: number, c: string) => (rows[r] as any)?.[c], [rows]);
        const onCellChange = useCallback((r: number, c: string, v: any) => {
          const apply = () => setRows((cur) => cur.map((row, i) => (i === r ? { ...row, [c]: v } : row)));
          if (mode === 'timeout') setTimeout(apply, 30);
          else startTransition(apply);
        }, []);
        return (
          <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={onCellChange}
            config={{ editing: { enabled: true, activation: ['double-click', 'enter', 'typing'] }, virtualization: { enabled: false } }} />
        );
      }
      const { container } = render(<AsyncHost />);
      const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
      await act(async () => { fireEvent.click(header); });
      const abe = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) => c.textContent === 'Abe') as HTMLElement;
      await act(async () => { fireEvent.mouseDown(abe); fireEvent.mouseUp(abe); fireEvent.click(abe); fireEvent.doubleClick(abe); });
      for (let i = 0; i < 2; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
      const input = container.querySelector('input:not([type=checkbox])') as HTMLInputElement;
      await act(async () => { fireEvent.change(input, { target: { value: 'Zed' } }); });
      await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
      await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
      const next = container.querySelector('input:not([type=checkbox])');
      if (next) await act(async () => { fireEvent.keyDown(next, { key: 'Escape' }); });
      await waitFor(() => expect(names(container)).toEqual(['Zed', 'Bea', 'Cara', 'Dan']), { timeout: 2000 });
    });
  }

  // Two edits whose async saves land in separate data changes (the second committed before the
  // first save returns): each save keeps the order. The test applies the saves itself, one by one.
  it('two edits saved one by one (async) keep the order', async () => {
    const make = (n: string[]) => n.map((name, i) => ({ id: i + 1, name, city: '' }));
    const saves: Array<() => void> = [];
    function AsyncHost() {
      const [rows, setRows] = useState<Row[]>(make(['Cara', 'Abe', 'Bea', 'Dan']));
      const getCellValue = useCallback((r: number, c: string) => (rows[r] as any)?.[c], [rows]);
      const onCellChange = useCallback((r: number, c: string, v: any) => {
        saves.push(() => setRows((cur) => cur.map((row, i) => (i === r ? { ...row, [c]: v } : row))));
      }, []);
      return (
        <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={onCellChange}
          config={{ editing: { enabled: true, activation: ['double-click', 'enter', 'typing'] }, virtualization: { enabled: false } }} />
      );
    }
    const { container } = render(<AsyncHost />);
    const header = Array.from(container.querySelectorAll('[role="columnheader"]')).find((h) => h.textContent?.includes('Name'))!;
    await act(async () => { fireEvent.click(header); });
    const abe = Array.from(container.querySelectorAll('[role="gridcell"]')).find((c) => c.textContent === 'Abe') as HTMLElement;
    await act(async () => { fireEvent.mouseDown(abe); fireEvent.mouseUp(abe); fireEvent.click(abe); fireEvent.doubleClick(abe); });
    for (let i = 0; i < 2; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    const input = container.querySelector('input:not([type=checkbox])') as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { value: 'Zed' } }); });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    for (let i = 0; i < 2; i++) await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    const next = container.querySelector('input:not([type=checkbox])') as HTMLInputElement;
    expect(next.value).toBe('Bea');
    await act(async () => { fireEvent.change(next, { target: { value: 'Aaa' } }); });
    await act(async () => { fireEvent.keyDown(next, { key: 'Enter' }); });
    const open = container.querySelector('input:not([type=checkbox])');
    if (open) await act(async () => { fireEvent.keyDown(open, { key: 'Escape' }); });
    expect(saves).toHaveLength(2);
    await act(async () => { saves[0](); });
    expect(names(container)).toEqual(['Zed', 'Bea', 'Cara', 'Dan']);
    await act(async () => { saves[1](); });
    expect(names(container)).toEqual(['Zed', 'Aaa', 'Cara', 'Dan']);
  });
});
