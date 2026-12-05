/**
 * Integration regression — datetime click-away.
 *
 * `datetime` cells always run in Ok/Cancel mode, so the grid's click-away path
 * used to discard EVERY draft — including text the user typed. Now a typed draft
 * that parses to a different value commits on click-away (like an immediate-mode
 * date cell); a bare picker pick still stays behind the footer because
 * `DateEditor` keeps it out of the engine edit buffer.
 */
import React, { useCallback, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  updated: Date | string;
  other: string;
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  {
    id: 'updated',
    accessorKey: 'updated',
    header: 'Updated',
    size: 220,
    meta: { format: { type: 'datetime' } },
  } as GridColumn<Row>,
  { id: 'other', accessorKey: 'other', header: 'Other', size: 100 },
];

function HostedGrid({
  onCellChange,
  first = new Date(2024, 0, 10, 14, 30),
}: {
  onCellChange: (r: number, c: string, v: any) => void;
  first?: Date | string;
}) {
  const [rows, setRows] = useState<Row[]>(() => [
    { id: 1, updated: first, other: 'x' },
    { id: 2, updated: new Date(2024, 1, 2, 9, 0), other: 'y' },
  ]);
  const getCellValue = useCallback(
    (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId],
    [rows]
  );
  const handleCellChange = useCallback(
    (rowIndex: number, columnId: string, value: any) => {
      onCellChange(rowIndex, columnId, value);
      setRows((cur) => {
        const next = cur.slice();
        next[rowIndex] = { ...next[rowIndex], [columnId]: value };
        return next;
      });
    },
    [onCellChange]
  );
  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={handleCellChange}
      config={{
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        formatting: { defaultLocale: 'en-US' },
      }}
      isCellEditable={() => true}
    />
  );
}

const cellOf = (container: HTMLElement, row: number, col: string) =>
  container.querySelector(
    `[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`
  ) as HTMLElement;

async function openByEnter(container: HTMLElement): Promise<HTMLInputElement> {
  act(() => {
    fireEvent.mouseDown(cellOf(container, 0, 'updated'));
    fireEvent.click(cellOf(container, 0, 'updated'));
  });
  act(() => {
    fireEvent.keyDown(document, { key: 'Enter', bubbles: true });
  });
  let input: HTMLInputElement | null = null;
  await waitFor(() => {
    input = container.querySelector('[data-row-index="0"][data-column-id="updated"] input');
    expect(input).toBeInTheDocument();
  });
  return input!;
}

function clickAway(container: HTMLElement, input: HTMLInputElement) {
  const other = cellOf(container, 1, 'other');
  // Browser order: mousedown on the other cell, then the input blurs, then click.
  // One act() per event: React flushes each discrete event before the next one,
  // as it does in a browser.
  act(() => {
    fireEvent.mouseDown(other);
  });
  act(() => {
    if (document.contains(input)) fireEvent.blur(input);
  });
  act(() => {
    fireEvent.click(other);
  });
}

describe('datetime typed draft commits on click-away', () => {
  it('typed text that parses commits on click-away', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    act(() => {
      fireEvent.input(input, { target: { value: '03/05/2024, 04:15 PM' } });
    });
    clickAway(container, input);
    await waitFor(() => expect(onCellChange).toHaveBeenCalledTimes(1));
    const v = onCellChange.mock.calls[0][2] as Date;
    expect([v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes()]).toEqual([
      2024, 2, 5, 16, 15,
    ]);
  });

  it('a half-typed draft is discarded on click-away, never committed as garbage', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    act(() => {
      fireEvent.input(input, { target: { value: '7' } });
    });
    clickAway(container, input);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCellChange).not.toHaveBeenCalled();
    expect(cellOf(container, 0, 'updated').textContent).toContain('01/10/2024');
  });

  it('a picker pick stays behind the footer: click-away discards it', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    // Keyboard activation keeps the picker closed; open it with the icon button.
    const toggle = container.querySelector(
      '[data-row-index="0"][data-column-id="updated"] button'
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(toggle);
    });
    let day: HTMLElement | null = null;
    await waitFor(() => {
      day = document.querySelector(
        '.react-datepicker__day--015:not(.react-datepicker__day--outside-month)'
      );
      expect(day).toBeInTheDocument();
    });
    act(() => {
      fireEvent.click(day!);
    });
    clickAway(container, input);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCellChange).not.toHaveBeenCalled();
    expect(cellOf(container, 0, 'updated').textContent).toContain('01/10/2024');
  });

  it('a picker pick after typing also stays behind the footer: click-away discards both', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    act(() => {
      fireEvent.input(input, { target: { value: '03/05/2024, 04:15 PM' } });
    });
    const toggle = container.querySelector(
      '[data-row-index="0"][data-column-id="updated"] button'
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(toggle);
    });
    let day: HTMLElement | null = null;
    await waitFor(() => {
      day = document.querySelector(
        '.react-datepicker__day--020:not(.react-datepicker__day--outside-month)'
      );
      expect(day).toBeInTheDocument();
    });
    act(() => {
      fireEvent.click(day!);
    });
    clickAway(container, input);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCellChange).not.toHaveBeenCalled();
    expect(cellOf(container, 0, 'updated').textContent).toContain('01/10/2024');
  });

  it('a value stepped with ArrowUp commits on click-away (steps commit on blur like typing)', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    act(() => {
      fireEvent.keyDown(input, { key: 'ArrowUp' });
    });
    clickAway(container, input);
    await waitFor(() => expect(onCellChange).toHaveBeenCalledTimes(1));
    expect((onCellChange.mock.calls[0][2] as Date).getMonth()).toBe(1);
  });

  it('string data, no typing: click-away changes nothing (no Date written back)', async () => {
    const onCellChange = vi.fn();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} first={new Date(2024, 0, 10, 14, 30).toISOString()} />
    );
    const input = await openByEnter(container);
    clickAway(container, input);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('string data, ArrowUp: click-away still commits the stepped value', async () => {
    const onCellChange = vi.fn();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} first={new Date(2024, 0, 10, 14, 30).toISOString()} />
    );
    const input = await openByEnter(container);
    act(() => {
      fireEvent.keyDown(input, { key: 'ArrowUp' });
    });
    clickAway(container, input);
    await waitFor(() => expect(onCellChange).toHaveBeenCalledTimes(1));
    expect((onCellChange.mock.calls[0][2] as Date).getMonth()).toBe(1);
  });

  it('no typing at all: click-away discards', async () => {
    const onCellChange = vi.fn();
    const { container } = render(<HostedGrid onCellChange={onCellChange} />);
    const input = await openByEnter(container);
    clickAway(container, input);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCellChange).not.toHaveBeenCalled();
  });
});
