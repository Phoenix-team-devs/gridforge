import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, createEvent } from '@testing-library/react';
import { ReadOnlyCell } from '@gridforge/react';
import { formatValue } from '@gridforge/core';
import { getFormatterForColumn } from '@gridforge/react-core';

describe('ReadOnlyCell', () => {
  it('renders value as string', () => {
    render(
      <ReadOnlyCell
        value="Hello"
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('renders value using formatter when provided', () => {
    const formatter = (v: number) => `Formatted: ${v}`;
    render(
      <ReadOnlyCell
        value={42}
        formatter={formatter}
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    expect(screen.getByText('Formatted: 42')).toBeInTheDocument();
  });

  it('renders formatted value from format-based formatter (number with locale)', () => {
    const formatter = (v: unknown) => formatValue(v, { type: 'number', precision: 2, locale: 'en-US' });
    render(
      <ReadOnlyCell
        value={1234.56}
        formatter={formatter}
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    expect(screen.getByText('1,234.56')).toBeInTheDocument();
  });

  it('calls onFocus when focused', () => {
    const onFocus = vi.fn();
    const { container } = render(
      <ReadOnlyCell
        value="x"
        isFocused={false}
        isInRange={false}
        onFocus={onFocus}
        rowIndex={0}
        columnId="col1"
      />
    );
    const cell = container.querySelector('.gf-cell');
    if (cell) fireEvent.focus(cell);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('renders empty string for null value', () => {
    const { container } = render(
      <ReadOnlyCell
        value={null}
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span?.textContent).toBe('');
  });

  it('uses gf-cell-readonly class and does not set inline backgroundColor by default', () => {
    const { container } = render(
      <ReadOnlyCell
        value="x"
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).toHaveClass('gf-cell-readonly');
    expect(cell).not.toHaveClass('gf-cell-changed');
    expect(cell.style.backgroundColor).toBe('');
  });

  it('uses gf-cell-changed when isChanged, still without inline backgroundColor', () => {
    const { container } = render(
      <ReadOnlyCell
        value="x"
        isFocused={false}
        isInRange={false}
        isChanged
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).toHaveClass('gf-cell-changed');
    expect(cell).not.toHaveClass('gf-cell-readonly');
    expect(cell.style.backgroundColor).toBe('');
  });
});

// The menu moved to the Pro package;
// the cell only forwards its `contextmenu` through the optional `onContextMenu` prop.
describe('T35 ReadOnlyCell forwards contextmenu only through its optional prop', () => {
  const props = {
    value: 'x',
    isFocused: false,
    isInRange: false,
    onFocus: vi.fn(),
    rowIndex: 0,
    columnId: 'col1',
  };

  it('standalone without onContextMenu: not defaultPrevented, nothing throws', () => {
    const { container } = render(<ReadOnlyCell {...props} />);
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).not.toBeNull();
    const ev = createEvent.contextMenu(cell, { clientX: 5, clientY: 5 });
    expect(() => fireEvent(cell, ev)).not.toThrow();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('with onContextMenu: called once, currentTarget is the .gf-cell root', () => {
    const targets: Array<EventTarget | null> = [];
    const onContextMenu = vi.fn((e: React.MouseEvent) => {
      targets.push(e.currentTarget);
    });
    const { container } = render(<ReadOnlyCell {...props} onContextMenu={onContextMenu} />);
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    fireEvent.contextMenu(cell);
    expect(onContextMenu).toHaveBeenCalledTimes(1);
    expect(targets).toEqual([cell]);
  });
});

// ---------------------------------------------------------------------------
// Unevaluated formula text skips the built-in formatter.
// ---------------------------------------------------------------------------

/** Column metas whose built-in formatter blanks, mis-dates or NaNs a formula string today. */
const RF001_COLUMNS: [string, Record<string, any>, string[]][] = [
  ['number', { format: { type: 'number' } }, ['=A1+B1']],
  ['currency', { format: { type: 'currency', currency: 'USD' } }, ['=A1+B1']],
  ['percent', { format: { type: 'percent' } }, ['=A1+B1']],
  ['date', { format: { type: 'date' } }, ['=A1+B1', '=2024']],
  ['datetime', { format: { type: 'datetime' } }, ['=A1+B1', '=2024']],
  ['time', { format: { type: 'time' } }, ['=A1+B1', '=2024']],
  ['cellType number (no format)', { cellType: 'number' }, ['=A1+B1']],
];

describe('ReadOnlyCell formula text', () => {
  for (const [name, meta, values] of RF001_COLUMNS) {
    for (const value of values) {
      it(`T2 ${name} column shows ${value} as text`, () => {
        const formatter = getFormatterForColumn({ meta } as any, value);
        const { container } = render(
          <ReadOnlyCell
            value={value}
            formatter={formatter}
            formatType={meta.format?.type}
            formatOptions={meta.format}
            isFocused={false}
            isInRange={false}
            onFocus={vi.fn()}
            rowIndex={0}
            columnId="col1"
          />
        );
        const cell = container.querySelector('.gf-cell') as HTMLElement;
        expect(cell.textContent).toBe(value);
        expect(cell.getAttribute('title')).toBe(value);
      });
    }
  }

  it('T3 a consumer format.display still receives the formula text', () => {
    const display = vi.fn((v: unknown) => 'D:' + String(v));
    const format = { type: 'number' as const, display };
    const formatter = getFormatterForColumn({ meta: { format } } as any, '=A1+B1');
    const { container } = render(
      <ReadOnlyCell
        value="=A1+B1"
        formatter={formatter}
        formatType="number"
        formatOptions={format}
        isFocused={false}
        isInRange={false}
        onFocus={vi.fn()}
        rowIndex={0}
        columnId="col1"
      />
    );
    expect(display).toHaveBeenCalledWith('=A1+B1', expect.anything());
    expect((container.querySelector('.gf-cell') as HTMLElement).textContent).toBe('D:=A1+B1');
  });
});
