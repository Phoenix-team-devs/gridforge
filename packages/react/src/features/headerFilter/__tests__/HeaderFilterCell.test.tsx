/**
 * Unit tests for `HeaderFilterCell` — per-cell value-input dispatcher.
 *
 * Each test asserts the rendered native HTML control matches the operator's
 * declared `valueInputKind` refined by the column's `meta.format.type`.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { defineOperator, type GridColumn } from '@gridforge/react-core';
import { HeaderFilterCell } from '../HeaderFilterCell';
// Side-effect import ensures built-in operators are registered (the public
// barrel side-effect chain) — re-importing through `@gridforge/react-core`
// also pulls it in transitively.
import '@gridforge/core/filtering';

afterEach(() => {
  cleanup();
});

function col(
  meta: Record<string, unknown> | undefined
): GridColumn<{ k: unknown }> {
  return {
    id: 'k',
    accessorKey: 'k',
    header: 'K',
    ...(meta ? { meta } : {}),
  } as unknown as GridColumn<{ k: unknown }>;
}

describe('HeaderFilterCell — input dispatch per operator + column type', () => {
  it('text column + contains operator → renders <input type="text">', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="contains"
        value=""
        onValueChange={() => {}}
        column={col(undefined)}
      />
    );
    const input = container.querySelector('input');
    expect(input).toBeTruthy();
    expect(input!.getAttribute('type')).toBe('text');
  });

  it('number column + gt operator → renders <input type="number">', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="gt"
        value=""
        onValueChange={() => {}}
        column={col({ format: { type: 'number' } })}
      />
    );
    const input = container.querySelector('input');
    expect(input!.getAttribute('type')).toBe('number');
  });

  it('date column + before operator → renders HeaderFilterDatePicker (gf-datepicker-input)', () => {
    // The four date-axis
    // branches switched from native HTML inputs to the custom
    // `HeaderFilterDatePicker`. The dispatcher mounts a single picker.
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value=""
        onValueChange={() => {}}
        column={col({ format: { type: 'date' } })}
      />
    );
    const pickerInput = container.querySelector('input.gf-datepicker-input');
    expect(pickerInput).not.toBeNull();
    // No native <input type="date"> is rendered for this branch anymore.
    expect(container.querySelector('input[type="date"]')).toBeNull();
  });

  it('datetime column + before operator → renders HeaderFilterDatePicker', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value=""
        onValueChange={() => {}}
        column={col({ format: { type: 'datetime' } })}
      />
    );
    const pickerInput = container.querySelector('input.gf-datepicker-input');
    expect(pickerInput).not.toBeNull();
    expect(container.querySelector('input[type="datetime-local"]')).toBeNull();
  });

  it('time column + before operator → renders HeaderFilterDatePicker', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value=""
        onValueChange={() => {}}
        column={col({ format: { type: 'time' } })}
      />
    );
    const pickerInput = container.querySelector('input.gf-datepicker-input');
    expect(pickerInput).not.toBeNull();
    expect(container.querySelector('input[type="time"]')).toBeNull();
  });

  it('boolean column + equals operator → renders <select> with true/false', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value={null}
        onValueChange={() => {}}
        column={col({ format: { type: 'boolean' } })}
      />
    );
    const select = container.querySelector('select');
    expect(select).toBeTruthy();
    const options = Array.from(select!.querySelectorAll('option')).map((o) => o.value);
    expect(options).toEqual(expect.arrayContaining(['true', 'false']));
  });

  it('between number → renders two <input type="number"> side by side', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={() => {}}
        column={col({ format: { type: 'number' } })}
      />
    );
    const inputs = container.querySelectorAll('input');
    expect(inputs.length).toBe(2);
    expect(inputs[0].getAttribute('type')).toBe('number');
    expect(inputs[1].getAttribute('type')).toBe('number');
  });

  it('between date → renders two HeaderFilterDatePicker mounts side by side', () => {
    // Range-date uses TWO independent
    // pickers (NOT react-datepicker selectsRange). Each mount is a full
    // picker with its own input + trigger icon.
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={() => {}}
        column={col({ format: { type: 'date' } })}
      />
    );
    const pickerInputs = container.querySelectorAll('input.gf-datepicker-input');
    expect(pickerInputs.length).toBe(2);
    // No native date inputs.
    expect(container.querySelectorAll('input[type="date"]').length).toBe(0);
    // Two icon-trigger buttons (one per picker).
    const triggers = container.querySelectorAll('button.gf-datepicker-icon-btn');
    expect(triggers.length).toBe(2);
  });

  it('empty-axis operator (is-empty) renders a disabled placeholder input (no select)', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="is-empty"
        value={null}
        onValueChange={() => {}}
        column={col(undefined)}
      />
    );
    // For `ignoresValue` operators the cell renders a
    // disabled, readonly placeholder <input> with empty value so the parent's
    // operator-menu icon does not slide left when the operator changes. The
    // dispatcher must NOT render a <select>.
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(input?.hasAttribute('disabled')).toBe(true);
    expect(input?.hasAttribute('readonly')).toBe(true);
    expect((input as HTMLInputElement).value).toBe('');
    expect(container.querySelector('select')).toBeNull();
  });
});

describe('HeaderFilterCell — onValueChange commit semantics', () => {
  it('commits on blur for scalar text input', () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="contains"
        value=""
        onValueChange={onChange}
        column={col(undefined)}
      />
    );
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'foo' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('foo');
  });

  it('commits on Enter for scalar text input', () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="contains"
        value=""
        onValueChange={onChange}
        column={col(undefined)}
      />
    );
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'foo' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('foo');
  });

  it('boolean <select> commits on change (true / false / null)', () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value={null}
        onValueChange={onChange}
        column={col({ format: { type: 'boolean' } })}
      />
    );
    const select = container.querySelector('select')!;
    fireEvent.change(select, { target: { value: 'true' } });
    expect(onChange).toHaveBeenCalledWith(true);
    fireEvent.change(select, { target: { value: 'false' } });
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('number input commits a parsed number on blur (empty → null)', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <HeaderFilterCell
        operator="gt"
        value=""
        onValueChange={onChange}
        column={col({ format: { type: 'number' } })}
      />
    );
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: '42' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith(42);

    // Re-render with the committed value so defaultValue updates; then clear
    // → onCommit fires with null (empty → null).
    onChange.mockClear();
    rerender(
      <HeaderFilterCell
        operator="gt"
        value={42}
        onValueChange={onChange}
        column={col({ format: { type: 'number' } })}
      />
    );
    const updatedInput = container.querySelector('input')!;
    fireEvent.change(updatedInput, { target: { value: '' } });
    fireEvent.blur(updatedInput);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('range-number commits [v1, v2] tuple on either input blur', () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={onChange}
        column={col({ format: { type: 'number' } })}
      />
    );
    const [a, b] = Array.from(container.querySelectorAll('input'));
    fireEvent.change(a, { target: { value: '10' } });
    fireEvent.blur(a);
    expect(onChange).toHaveBeenCalledWith([10, null]);
    fireEvent.change(b, { target: { value: '100' } });
    fireEvent.blur(b);
    // The stored value is still [null, null] (a half-filled range is dropped),
    // so the pair must come from what was typed, not from the prop.
    expect(onChange).toHaveBeenLastCalledWith([10, 100]);
  });
});

describe('HeaderFilterCell — a11y labels', () => {
  it('uses default "Filter value for {columnHeader}" aria-label when none provided', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="contains"
        value=""
        onValueChange={() => {}}
        column={col(undefined)}
      />
    );
    const input = container.querySelector('input')!;
    expect(input.getAttribute('aria-label')).toBe('Filter value for K');
  });

  it('respects an explicit ariaLabel prop override', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="contains"
        value=""
        onValueChange={() => {}}
        column={col(undefined)}
        ariaLabel="custom label"
      />
    );
    expect(container.querySelector('input')!.getAttribute('aria-label')).toBe('custom label');
  });
});

describe('HeaderFilterCell — custom operator dispatch', () => {
  it("custom operator with valueInputKind: 'text' renders a text input", () => {
    // The operator key must be unique across tests.
    const key = `headerFilterCell-custom-text-${Math.random().toString(36).slice(2)}`;
    try {
      defineOperator({
        key,
        label: 'Custom Text Op',
        appliesToTypes: ['text'],
        valueInputKind: 'text',
        caseSensitive: false,
        ignoresValue: false,
        isValueEmpty: (v) => v == null || v === '',
        applies: () => true,
      });
      const { container } = render(
        <HeaderFilterCell
          operator={key}
          value=""
          onValueChange={() => {}}
          column={col(undefined)}
        />
      );
      expect(container.querySelector('input')!.getAttribute('type')).toBe('text');
    } finally {
      // No public API to unregister — the unique-key strategy guarantees no
      // cross-test interference.
    }
  });

  it('unknown operator key → renders nothing', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="no-such-operator"
        value=""
        onValueChange={() => {}}
        column={col(undefined)}
      />
    );
    expect(container.querySelector('input')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Date-axis picker dispatch + format/locale plumbing                 */
/* ------------------------------------------------------------------ */

describe('HeaderFilterCell — date-axis HeaderFilterDatePicker dispatch', () => {
  it('between-range mounts two independent pickers with separate trigger icons', () => {
    // Independence check: two triggers, two inputs, two distinct popper
    // mounts (each opens independently).
    const { container, baseElement } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={() => {}}
        column={col({ format: { type: 'date' } })}
      />
    );
    const triggers = Array.from(
      container.querySelectorAll('button.gf-datepicker-icon-btn'),
    ) as HTMLButtonElement[];
    expect(triggers.length).toBe(2);
    // Open the FIRST picker only.
    fireEvent.click(triggers[0]);
    // Now exactly one open calendar popper exists in the portal.
    const openCalendars = baseElement.querySelectorAll(
      '.react-datepicker__month',
    );
    expect(openCalendars.length).toBe(1);
  });

  it("between-range commits [start, null] when only the start picker commits", () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={onChange}
        column={col({ format: { type: 'date' } })}
      />
    );
    const triggers = Array.from(
      container.querySelectorAll('button.gf-datepicker-icon-btn'),
    ) as HTMLButtonElement[];
    expect(triggers.length).toBe(2);
    // Open the first picker.
    fireEvent.click(triggers[0]);
    const days = Array.from(
      container.ownerDocument!.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    expect(days.length).toBeGreaterThan(0);
    fireEvent.click(days[days.length - 1]);
    expect(onChange).toHaveBeenCalled();
    const arg = onChange.mock.calls[onChange.mock.calls.length - 1][0] as unknown;
    expect(Array.isArray(arg)).toBe(true);
    const [start, end] = arg as readonly [unknown, unknown];
    expect(typeof start).toBe('string');
    expect(start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // End side untouched.
    expect(end).toBeNull();
  });

  it('date axis picker receives formattingDefaultLocale (de-DE → dot separator)', () => {
    // Verifies that HeaderFilterCell threads `formattingDefaultLocale` into
    // the mounted `HeaderFilterDatePicker`. The picker input must reflect
    // German display formatting (dot separators).
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value="2026-05-25"
        onValueChange={() => {}}
        column={col({ format: { type: 'date' } })}
        formattingDefaultLocale="de-DE"
      />
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.value).toContain('.');
    expect(input!.value).not.toContain('/');
  });

  it("date axis picker commits 'YYYY-MM-DD' wire shape to onValueChange", () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value="2026-05-01"
        onValueChange={onChange}
        column={col({ format: { type: 'date' } })}
        formattingDefaultLocale="en-US"
      />
    );
    const trigger = container.querySelector(
      'button.gf-datepicker-icon-btn',
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    const days = Array.from(
      container.ownerDocument!.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    fireEvent.click(days[days.length - 1]);
    expect(onChange).toHaveBeenCalled();
    const arg = onChange.mock.calls[onChange.mock.calls.length - 1][0] as unknown;
    expect(typeof arg).toBe('string');
    expect(arg).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('column.meta.format.locale on the column overrides formattingDefaultLocale (column wins)', () => {
    // Grid-wide en-US; column overrides to de-DE. The displayed input must
    // reflect German shape regardless of the grid-wide default.
    const { container } = render(
      <HeaderFilterCell
        operator="before"
        value="2026-05-25"
        onValueChange={() => {}}
        column={col({ format: { type: 'date', locale: 'de-DE' } })}
        formattingDefaultLocale="en-US"
      />
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input.value).toContain('.');
    expect(input.value).not.toContain('/');
  });
});

describe('HeaderFilterCell — range draft', () => {
  const numCol = () => col({ format: { type: 'number' } });

  it('switching away from between and back does not bring back a hidden half', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={onChange}
        column={numCol()}
      />
    );
    const a = container.querySelectorAll('input')[0]!;
    fireEvent.change(a, { target: { value: '25' } });
    fireEvent.blur(a);
    rerender(
      <HeaderFilterCell operator="gt" value={null} onValueChange={onChange} column={numCol()} />
    );
    rerender(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={onChange}
        column={numCol()}
      />
    );
    const b = container.querySelectorAll('input')[1]!;
    fireEvent.change(b, { target: { value: '27' } });
    fireEvent.blur(b);
    expect(onChange).toHaveBeenLastCalledWith([null, 27]);
  });

  it('a new stored pair (e.g. set from outside) replaces the typed halves', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null]}
        onValueChange={onChange}
        column={numCol()}
      />
    );
    const a = container.querySelectorAll('input')[0]!;
    fireEvent.change(a, { target: { value: '10' } });
    fireEvent.blur(a);
    rerender(
      <HeaderFilterCell
        operator="between"
        value={[5, 6]}
        onValueChange={onChange}
        column={numCol()}
      />
    );
    const b = container.querySelectorAll('input')[1]!;
    fireEvent.change(b, { target: { value: '100' } });
    fireEvent.blur(b);
    expect(onChange).toHaveBeenLastCalledWith([5, 100]);
  });

  it('date between commits both halves while the stored value is still empty', () => {
    const onChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={onChange}
        column={col({ format: { type: 'date' } })}
      />
    );
    const pickLastDay = (i: number) => {
      const triggers = Array.from(
        container.querySelectorAll('button.gf-datepicker-icon-btn')
      ) as HTMLButtonElement[];
      fireEvent.click(triggers[i]!);
      const days = Array.from(
        container.ownerDocument!.querySelectorAll(
          'div.react-datepicker__day:not(.react-datepicker__day--outside-month)'
        )
      ) as HTMLElement[];
      fireEvent.click(days[days.length - 1]!);
    };
    pickLastDay(0);
    pickLastDay(1);
    const [start, end] = onChange.mock.calls.at(-1)![0] as readonly [unknown, unknown];
    expect(start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('date between: the picked start stays visible while the end is still empty', () => {
    const { container } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={vi.fn()}
        column={col({ format: { type: 'date' } })}
      />
    );
    fireEvent.click(container.querySelectorAll('button.gf-datepicker-icon-btn')[0]!);
    const days = Array.from(
      container.ownerDocument!.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)'
      )
    ) as HTMLElement[];
    fireEvent.click(days[days.length - 1]!);
    const start = container.querySelector('input[aria-label$="(start)"]') as HTMLInputElement;
    expect(start.value).not.toBe('');
  });

  it('date between: switching away and back does not bring back a hidden start', () => {
    const onChange = vi.fn();
    const dateCol = col({ format: { type: 'date' } });
    const { container, rerender } = render(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={onChange}
        column={dateCol}
      />
    );
    const pickLastDay = (i: number) => {
      const triggers = Array.from(
        container.querySelectorAll('button.gf-datepicker-icon-btn')
      ) as HTMLButtonElement[];
      fireEvent.click(triggers[i]!);
      const days = Array.from(
        container.ownerDocument!.querySelectorAll(
          'div.react-datepicker__day:not(.react-datepicker__day--outside-month)'
        )
      ) as HTMLElement[];
      fireEvent.click(days[days.length - 1]!);
    };
    pickLastDay(0);
    rerender(
      <HeaderFilterCell operator="gt" value={null} onValueChange={onChange} column={dateCol} />
    );
    rerender(
      <HeaderFilterCell
        operator="between"
        value={[null, null] as unknown as never}
        onValueChange={onChange}
        column={dateCol}
      />
    );
    pickLastDay(1);
    const [start, end] = onChange.mock.calls.at(-1)![0] as readonly [unknown, unknown];
    expect(start).toBeNull();
    expect(end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
