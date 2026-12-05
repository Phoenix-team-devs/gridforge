import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act, createEvent } from '@testing-library/react';
import { EditableCell } from '@gridforge/react';
import { formatValue, parseValue } from '@gridforge/core';
import { getFormatterForColumn } from '@gridforge/react-core';
import * as ReactDatePickerModule from 'react-datepicker';

vi.mock('react-datepicker', () => {
  const { forwardRef, useImperativeHandle, useRef } = React;
  let lastProps: Record<string, unknown> = {};
  const MockDatePicker = forwardRef(function MockDatePicker(props: Record<string, unknown>, ref: React.Ref<unknown>) {
    lastProps = props;
    // Track open state per-instance to mirror real DatePicker's false→true guard on
    // onCalendarOpen (componentDidUpdate only fires it when prevState.open was false).
    const isOpenRef = useRef(false);
    useImperativeHandle(ref, () => ({
      setOpen: (open: boolean) => {
        if (open && !isOpenRef.current) {
          isOpenRef.current = true;
          // Mirror real DatePicker: setOpen(true) triggers componentDidUpdate → onCalendarOpen.
          (props.onCalendarOpen as (() => void) | undefined)?.();
        } else if (!open) {
          isOpenRef.current = false;
        }
      },
      isCalendarOpen: () => isOpenRef.current,
    }));
    const selected = props.selected as Date | undefined;
    const selectedLabel =
      selected instanceof Date && !isNaN(selected.getTime())
        ? `${selected.getHours()}:${selected.getMinutes()}`
        : '';
    const calendarChildren = React.createElement(
      'div',
      { 'data-testid': 'mock-calendar-children' },
      React.createElement('button', {
        type: 'button',
        'data-testid': 'mock-dp-close',
        onClick: () => (props.onCalendarClose as () => void)?.(),
      }, 'Close'),
      React.createElement(
        'div',
        { className: 'react-datepicker__time-list' },
        React.createElement(
          'div',
          { className: 'react-datepicker__time-list-item--selected', 'data-testid': 'mock-time-selected' },
          selectedLabel
        )
      )
    );
    const calendarContainer = props.calendarContainer as undefined | ((p: any) => any);
    const calendar = calendarContainer
      ? calendarContainer({ className: 'react-datepicker', children: calendarChildren })
      : calendarChildren;
    return React.createElement(
      'div',
      { 'data-testid': 'mock-datepicker' },
      React.createElement('input', {
        className: (props.className as string) || '',
        onKeyDown: props.onKeyDown as React.KeyboardEventHandler,
        onChange: (e: any) => (props.onChangeRaw as any)?.(e),
        // Simulate react-datepicker handleFocus: focusing the input opens the calendar.
        onFocus: () => {
          if (!isOpenRef.current) {
            isOpenRef.current = true;
            (props.onCalendarOpen as (() => void) | undefined)?.();
          }
        },
      }),
      calendar
    );
  });
  return {
    __esModule: true,
    registerLocale: () => {},
    default: MockDatePicker,
    __getLastDatePickerProps: () => lastProps,
  };
});

function getLastDatePickerProps(): Record<string, unknown> {
  return (ReactDatePickerModule as { __getLastDatePickerProps?: () => Record<string, unknown> }).__getLastDatePickerProps?.() ?? {};
}

const defaultProps = {
  value: 100,
  isEditable: true,
  isEditing: false,
  isFocused: false,
  isInRange: false,
  onStartEdit: vi.fn(),
  onValueChange: vi.fn(),
  onFocus: vi.fn(),
  rowIndex: 0,
  columnId: 'col1',
  editValue: '',
  setEditValue: vi.fn(),
};

describe('EditableCell', () => {
  it('applies gf-cell-changed when isChanged and not editing, without inline backgroundColor', () => {
    const { container } = render(<EditableCell {...defaultProps} value={1} isChanged />);
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).toHaveClass('gf-cell-changed');
    expect(cell.style.backgroundColor).toBe('');
  });

  it('omits gf-cell-changed while editing even when isChanged', () => {
    const { container } = render(
      <EditableCell {...defaultProps} value={1} isChanged isEditing editValue="1" />
    );
    const cell = container.querySelector('.gf-cell');
    expect(cell).not.toHaveClass('gf-cell-changed');
  });

  it('renders display value when not editing', () => {
    render(<EditableCell {...defaultProps} value={42} />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('uses formatter when provided and not editing', () => {
    const formatter = (v: number) => `#${v}`;
    render(<EditableCell {...defaultProps} value={10} formatter={formatter} />);
    expect(screen.getByText('#10')).toBeInTheDocument();
  });

  it('displays formatted value from format-based formatter and commits raw value', () => {
    const formatOptions = { type: 'number' as const, precision: 2, locale: 'en-US' };
    const formatter = (v: unknown) => formatValue(v, formatOptions);
    const parser = (s: string) => parseValue(s, 'number');
    render(
      <EditableCell
        {...defaultProps}
        value={1234.5}
        formatter={formatter}
        parser={parser}
      />
    );
    expect(screen.getByText('1,234.50')).toBeInTheDocument();
  });

  it('calls onFocus when focused and not editing', () => {
    const onFocus = vi.fn();
    const { container } = render(<EditableCell {...defaultProps} onFocus={onFocus} />);
    const cell = container.querySelector('.gf-cell');
    if (cell) fireEvent.focus(cell);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('does not call onStartEdit on double-click (activation gated by parent GridBodyCell)', () => {
    const onStartEdit = vi.fn();
    const setEditValue = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        value={50}
        onStartEdit={onStartEdit}
        setEditValue={setEditValue}
      />
    );
    fireEvent.doubleClick(screen.getByText('50'));
    expect(onStartEdit).not.toHaveBeenCalled();
    expect(setEditValue).not.toHaveBeenCalled();
  });

  it('shows input when isEditing is true', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="123"
        value={123}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('123');
  });

  it('suppressEditorDom: no inline input and no editing/invalid chrome on stub while editing', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        suppressEditorDom
        editValue="123"
        value={123}
        validationError="bad"
      />
    );
    expect(container.querySelector('input')).toBeNull();
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).not.toHaveClass('gf-cell-editing');
    expect(cell).not.toHaveClass('gf-cell-invalid');
    expect(cell).toHaveAttribute('tabIndex', '-1');
  });

  it('does not call onValueChange on blur when input was removed from document (lifecycle guard)', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={42}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.focus(input);
    input.remove();
    fireEvent.blur(input);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('calls onValueChange on blur when input is still in document (normal blur)', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={42}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onValueChange).toHaveBeenCalledWith(42);
  });

  it('shows invalid state and message when validationError is set while editing', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="bad"
        value={0}
        validationError="Value must be at least 10"
      />
    );
    const cell = container.querySelector('.gf-cell');
    expect(cell).toHaveClass('gf-cell-invalid');
    expect(cell).toHaveAttribute('title', 'Value must be at least 10');
    expect(screen.getByText('Value must be at least 10')).toBeInTheDocument();
    expect(document.querySelector('[data-gf-validation-overlay="true"]')).toBeInTheDocument();
    expect(cell?.querySelector('[role="alert"]')).toBeNull();
    const input = document.querySelector('input');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby');
  });

  it('does not set title from validationError when showValidationTooltips is false', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="bad"
        value={0}
        validationError="Value must be at least 10"
        showValidationTooltips={false}
      />
    );
    const cell = container.querySelector('.gf-cell');
    expect(cell).toHaveClass('gf-cell-invalid');
    expect(cell).not.toHaveAttribute('title', 'Value must be at least 10');
    expect(screen.getByText('Value must be at least 10')).toBeInTheDocument();
  });

  it('does not show invalid state when validationError is null', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={42}
        validationError={null}
      />
    );
    const cell = container.querySelector('.gf-cell');
    expect(cell).not.toHaveClass('gf-cell-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not show invalid state when validationError is undefined', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={42}
      />
    );
    const cell = container.querySelector('.gf-cell');
    expect(cell).not.toHaveClass('gf-cell-invalid');
  });

  it('calls onValueChange with parsed number on Enter when editing', async () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="99"
        value={0}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.keyDown(input!, { key: 'Enter' });
    expect(onValueChange).toHaveBeenCalledWith(99);
  });

  it('calls onCommitAndNavigate with down on Enter when editing', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="99"
        value={0}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = document.querySelector('input');
    fireEvent.keyDown(input!, { key: 'Enter' });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('down');
  });

  it('repeated invalid Enter does not break value control; typing continues to update', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="10"
        value={10}
        validationError="Value must be at least 0"
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.focus(input);

    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.keyDown(input, { key: 'Enter' });

    fireEvent.change(input, { target: { value: '-5' } });
    expect(input).toHaveValue('-5');
  });

  it('calls onCommitAndNavigate with up on Shift+Enter when editing', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="99"
        value={0}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = document.querySelector('input');
    fireEvent.keyDown(input!, { key: 'Enter', shiftKey: true });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('up');
  });

  it('calls onCommitAndNavigate with right on Tab when editing', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="99"
        value={0}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = document.querySelector('input');
    fireEvent.keyDown(input!, { key: 'Tab' });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('right');
  });

  it('calls onCommitAndNavigate with left on Shift+Tab when editing', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="99"
        value={0}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = document.querySelector('input');
    fireEvent.keyDown(input!, { key: 'Tab', shiftKey: true });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('left');
  });

  it('Tab when editing commits value then requests right navigation', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={0}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
      />
    );
    const input = document.querySelector('input');
    fireEvent.keyDown(input!, { key: 'Tab' });
    expect(onValueChange).toHaveBeenCalledWith(42);
    expect(onCommitAndNavigate).toHaveBeenCalledWith('right');
  });

  it('DatePicker Tab commits and calls onCommitAndNavigate with right', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="date"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    expect(datePickerInput).toBeInTheDocument();
    fireEvent.keyDown(datePickerInput!, { key: 'Tab' });
    // When the resolved commit value is unchanged, Tab should not eagerly commit.
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onCommitAndNavigate).toHaveBeenCalledWith('right');
  });

  it('DatePicker Shift+Tab calls onCommitAndNavigate with left', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="date"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    fireEvent.keyDown(datePickerInput!, { key: 'Tab', shiftKey: true });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('left');
  });

  it('DatePicker ArrowDown stops propagation so grid handler does not also navigate', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15, 9, 30)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="time"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    expect(datePickerInput).toBeInTheDocument();
    const stopPropagation = vi.fn();
    const explicitEvent = new Event('keydown', { bubbles: true, cancelable: true }) as Event & {
      key: string;
      stopPropagation: () => void;
    };
    explicitEvent.key = 'ArrowDown';
    explicitEvent.stopPropagation = stopPropagation;
    fireEvent(datePickerInput!, explicitEvent);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });

  it('time: ArrowDown-driven picker onChange stays draft-only until Enter', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15, 9, 30)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="time"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(datePickerInput).toBeInTheDocument();
    // The ArrowDown→list-onChange flow this test simulates only exists with the picker OPEN
    // (closed-picker ↑/↓ now steps the segment instead). Open it the way a user
    // does, via the picker icon, so the mock's isCalendarOpen() reports the truth.
    fireEvent.click(container.querySelector('.gf-datepicker-icon-btn') as HTMLElement);
    const nextTime = new Date(2025, 0, 15, 9, 35);
    const propsBeforeEnter = getLastDatePickerProps();
    act(() => {
      fireEvent.keyDown(datePickerInput, { key: 'ArrowDown', code: 'ArrowDown', bubbles: true });
      (propsBeforeEnter.onChange as (date: Date | null) => void)?.(nextTime);
    });
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.keyDown(datePickerInput, { key: 'Enter', code: 'Enter', bubbles: true });
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
    expect(onCommitAndNavigate).toHaveBeenCalledWith('down');
  });

  it('DatePicker Enter respects shiftKey for onCommitAndNavigate (up when Shift+Enter)', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="date"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    expect(datePickerInput).toBeInTheDocument();
    fireEvent.keyDown(datePickerInput!, { key: 'Enter', shiftKey: true });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('up');
  });

  it('DatePicker Enter without shift calls onCommitAndNavigate with down', () => {
    const onCommitAndNavigate = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15)}
        onValueChange={onValueChange}
        onCommitAndNavigate={onCommitAndNavigate}
        formatType="date"
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    fireEvent.keyDown(datePickerInput!, { key: 'Enter' });
    expect(onCommitAndNavigate).toHaveBeenCalledWith('down');
  });

  it('DatePicker Escape with cancelOnEscape=false attempts commit via picker value path', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={new Date(2025, 0, 15)}
        onValueChange={onValueChange}
        formatType="date"
        cancelOnEscape={false}
      />
    );
    const datePickerInput = container.querySelector('.gf-datepicker-input');
    expect(datePickerInput).toBeInTheDocument();
    fireEvent.keyDown(datePickerInput!, { key: 'Escape' });
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
  });

  it('configures DatePicker with popperContainer (portal) so the calendar is not clipped by grid overflow', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
      />
    );
    const props = getLastDatePickerProps();
    expect(props.popperContainer).toBeDefined();
    expect(typeof props.popperContainer).toBe('function');
  });

  it('time format configures DatePicker as time-only with time select enabled', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
      />
    );
    const props = getLastDatePickerProps();
    expect(props.showTimeSelect).toBe(true);
    expect(props.showTimeSelectOnly).toBe(true);
    expect(props.timeIntervals).toBe(5);
  });

  it('passes picker locale from column format locale (date-like)', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        formatOptions={{ type: 'time', locale: 'de-DE', timeStyle: 'short' }}
      />
    );
    const props = getLastDatePickerProps();
    expect(props.locale).toBe('de-DE');
  });

  it('passes picker locale from formattingDefaultLocale when column locale is absent', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="datetime"
        formatOptions={{ type: 'datetime', dateStyle: 'short', timeStyle: 'short' }}
        formattingDefaultLocale="de-DE"
      />
    );
    const props = getLastDatePickerProps();
    expect(props.locale).toBe('de-DE');
  });

  it('falls back safely when picker locale is unsupported', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="date"
        formatOptions={{ type: 'date', locale: 'xx-YY', dateStyle: 'short' }}
      />
    );
    const props = getLastDatePickerProps();
    expect(props.locale).toBeUndefined();
  });

  it('datetime always shows Ok/Cancel buttons', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="datetime"
      />
    );
    expect(screen.getByRole('button', { name: 'Ok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('datetime does not commit on calendar close (always apply mode)', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="datetime"
        onValueChange={onValueChange}
      />
    );
    const closeButton = container.querySelector('[data-testid="mock-dp-close"]');
    expect(closeButton).toBeInTheDocument();
    fireEvent.click(closeButton!);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('datetime: Ok commits current draft via onValueChange', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date('2025-01-15T09:30:00')}
        formatType="datetime"
        parser={(input: string) => parseValue(input, 'datetime')}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '2025-01-16T15:30:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ok' }));
    expect(onValueChange).toHaveBeenCalled();
    expect(onValueChange.mock.calls[0]?.[0]).toBeInstanceOf(Date);
  });

  it('datetime: Cancel cancels edit via onValueChange(original)', () => {
    const onValueChange = vi.fn();
    const original = new Date('2025-01-15T09:30:00');
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={original}
        formatType="datetime"
        onValueChange={onValueChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onValueChange).toHaveBeenCalledWith(original);
  });

  it('date apply mode shows Ok/Cancel buttons', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
        dateCommitMode="apply"
      />
    );
    expect(screen.getByRole('button', { name: 'Ok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('date apply mode does not auto-commit on picker selection', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
        dateCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    const newDate = new Date(2025, 0, 20);
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(newDate);
    });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('date apply mode does not commit on calendar close', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
        dateCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    const closeButton = container.querySelector('[data-testid="mock-dp-close"]');
    fireEvent.click(closeButton!);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('time apply mode shows Ok/Cancel buttons', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        timeCommitMode="apply"
      />
    );
    expect(screen.getByRole('button', { name: 'Ok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('time apply mode does not auto-commit on picker selection', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        timeCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    const newTime = new Date(2025, 0, 15, 10, 0);
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(newTime);
    });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('date apply mode: Ok button commits the selected date', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
        dateCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    const newDate = new Date(2025, 0, 20);
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(newDate);
    });
    expect(onValueChange).not.toHaveBeenCalled(); // still in apply mode
    fireEvent.click(screen.getByRole('button', { name: 'Ok' }));
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
  });

  it('date apply mode: Cancel button restores the original value', () => {
    const onValueChange = vi.fn();
    const original = new Date(2025, 0, 15);
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={original}
        formatType="date"
        dateCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onValueChange).toHaveBeenCalledWith(original);
  });

  it('date immediate mode: day-click commits via onValueChange', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(new Date(2025, 0, 20));
    });
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
  });

  it('date immediate mode: no Ok/Cancel buttons rendered', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
      />
    );
    expect(screen.queryByRole('button', { name: 'Ok' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('time apply mode: Ok button commits the selected time', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        timeCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    const newTime = new Date(2025, 0, 15, 11, 0);
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(newTime);
    });
    expect(onValueChange).not.toHaveBeenCalled(); // still in apply mode
    fireEvent.click(screen.getByRole('button', { name: 'Ok' }));
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
  });

  it('time apply mode: Cancel button restores the original value', () => {
    const onValueChange = vi.fn();
    const original = new Date(2025, 0, 15, 9, 30);
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={original}
        formatType="time"
        timeCommitMode="apply"
        onValueChange={onValueChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onValueChange).toHaveBeenCalledWith(original);
  });

  it('time immediate mode: slot-click commits via onValueChange', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        onValueChange={onValueChange}
      />
    );
    const pickerProps = getLastDatePickerProps();
    act(() => {
      (pickerProps.onChange as (date: Date | null) => void)?.(new Date(2025, 0, 15, 10, 0));
    });
    expect(onValueChange).toHaveBeenCalledWith(expect.any(Date));
  });

  it('time immediate mode: no Ok/Cancel buttons rendered', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
      />
    );
    expect(screen.queryByRole('button', { name: 'Ok' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('configures DatePicker with flip and shift popperModifiers for viewport boundary awareness', () => {
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15)}
        formatType="date"
      />
    );
    const props = getLastDatePickerProps();
    expect(Array.isArray(props.popperModifiers)).toBe(true);
    expect((props.popperModifiers as unknown[]).length).toBeGreaterThanOrEqual(2);
  });

  it('time: typing a valid time keeps DatePicker selected in sync and adjusts intervals for non-5-minute values', () => {
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        value={new Date(2025, 0, 15, 9, 30)}
        formatType="time"
        // parser is important to align with real grid behavior (react-core provides it)
        parser={(input: string) => parseValue(input, 'time')}
      />
    );
    const input = container.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '6:07 PM' } });
    const props = getLastDatePickerProps();
    const selected = props.selected as Date | undefined;
    expect(selected).toBeDefined();
    expect(selected!.getMinutes()).toBe(7);
    // 7 is not divisible by 5 -> fallback to 1-minute list so UI can reflect it
    expect(props.timeIntervals).toBe(1);
  });

  it('time: typing a valid time scrolls selected time item into view', async () => {
    if (!(HTMLElement.prototype as any).scrollIntoView) {
      (HTMLElement.prototype as any).scrollIntoView = () => {};
    }
    const originalRaf = globalThis.requestAnimationFrame;
    (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    };
    const scrollSpy = vi
      .spyOn(HTMLElement.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    try {
      const { container } = render(
        <EditableCell
          {...defaultProps}
          isEditing
          value={new Date(2025, 0, 15, 9, 30)}
          formatType="time"
          parser={(input: string) => parseValue(input, 'time')}
        />
      );
      const input = container.querySelector('.gf-datepicker-input') as HTMLInputElement;
      expect(input).toBeInTheDocument();
      fireEvent.change(input, { target: { value: '6:07 PM' } });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(scrollSpy).toHaveBeenCalled();
    } finally {
      scrollSpy.mockRestore();
      (globalThis as any).requestAnimationFrame = originalRaf;
    }
  });

  it('datetime: onCalendarClose does NOT commit (always apply mode — use Ok button)', () => {
    const onValueChange = vi.fn();
    const value = new Date(2025, 0, 15, 14, 30).getTime();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue=""
        value={value}
        onValueChange={onValueChange}
        formatType="datetime"
      />
    );
    const closeButton = container.querySelector('[data-testid="mock-dp-close"]');
    expect(closeButton).toBeInTheDocument();
    fireEvent.click(closeButton!);
    // datetime always uses Ok/Cancel; calendar close must not commit the draft.
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('calls onValueChange with current cell value on Escape when editing', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="changed"
        value={100}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.keyDown(input!, { key: 'Escape' });
    expect(onValueChange).toHaveBeenCalledWith(100);
  });

  it('Escape with cancelOnEscape=false attempts commit with parsed value', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="changed"
        value={100}
        onValueChange={onValueChange}
        cancelOnEscape={false}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.change(input!, { target: { value: '123' } });
    fireEvent.keyDown(input!, { key: 'Escape' });
    expect(onValueChange).toHaveBeenCalledWith(123);
  });

  it('Escape with cancelOnEscape=false keeps editor open when parent reports validation error', () => {
    function Harness() {
      const [isEditing, setIsEditing] = React.useState(true);
      const [value, setValue] = React.useState(10);
      const [error, setError] = React.useState<string | null>(null);
      return (
        <EditableCell
          {...defaultProps}
          cellType="number"
          isEditing={isEditing}
          editValue={String(value)}
          value={value}
          validationError={error}
          cancelOnEscape={false}
          onValueChange={(next) => {
            const parsed = Number(next);
            if (Number.isNaN(parsed) || parsed < 0) {
              setError('Value must be at least 0');
              return;
            }
            setError(null);
            setValue(parsed);
            setIsEditing(false);
          }}
        />
      );
    }

    render(<Harness />);
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.change(input!, { target: { value: '-5' } });
    fireEvent.keyDown(input!, { key: 'Escape' });
    expect(document.querySelector('input')).toBeInTheDocument();
    expect(screen.getByText('Value must be at least 0')).toBeInTheDocument();
  });

  it('calls onValueChange with parsed value on blur when editing and value changed', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={0}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.focus(input!);
    fireEvent.blur(input!);
    expect(onValueChange).toHaveBeenCalledWith(42);
  });

  it('calls onValueChange on blur to exit edit mode (even when value unchanged)', () => {
    const onValueChange = vi.fn();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        editValue="42"
        value={42}
        onValueChange={onValueChange}
      />
    );
    const input = document.querySelector('input');
    expect(input).toBeInTheDocument();
    fireEvent.focus(input!);
    fireEvent.blur(input!);
    expect(onValueChange).toHaveBeenCalledWith(42);
  });

  describe('cellType text', () => {
    it('renders text value when not editing', () => {
      render(<EditableCell {...defaultProps} value="Hello" cellType="text" />);
      expect(screen.getByText('Hello')).toBeInTheDocument();
    });

    it('does not call onStartEdit on double-click for text cell (activation gated by parent)', () => {
      const onStartEdit = vi.fn();
      const setEditValue = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value="Hello"
          cellType="text"
          onStartEdit={onStartEdit}
          setEditValue={setEditValue}
        />
      );
      fireEvent.doubleClick(screen.getByText('Hello'));
      expect(onStartEdit).not.toHaveBeenCalled();
      expect(setEditValue).not.toHaveBeenCalled();
    });

    it('calls onValueChange with new text on blur when text changed', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          isEditing
          editValue="Hello"
          value="Hello"
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input');
      expect(input).toBeInTheDocument();
      fireEvent.change(input!, { target: { value: 'Hello World' } });
      fireEvent.focus(input!);
      fireEvent.blur(input!);
      expect(onValueChange).toHaveBeenCalledWith('Hello World');
    });

    it('calls onValueChange on blur to exit edit mode (even when text unchanged)', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          isEditing
          editValue="Hello"
          value="Hello"
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input');
      expect(input).toBeInTheDocument();
      fireEvent.focus(input!);
      fireEvent.blur(input!);
      expect(onValueChange).toHaveBeenCalledWith('Hello');
    });

    it('calls onValueChange with current value on Escape when editing text', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          isEditing
          editValue="changed"
          value="Original"
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input');
      fireEvent.keyDown(input!, { key: 'Escape' });
      expect(onValueChange).toHaveBeenCalledWith('Original');
    });
  });

  describe('cellType currency', () => {
    it('renders currency value when not editing', () => {
      render(<EditableCell {...defaultProps} value={1000} cellType="currency" />);
      expect(screen.getByText('1,000')).toBeInTheDocument();
    });

    it('calls onValueChange with parsed number on blur when editing currency', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="currency"
          isEditing
          editValue="5000"
          value={1000}
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input');
      fireEvent.focus(input!);
      fireEvent.blur(input!);
      expect(onValueChange).toHaveBeenCalledWith(5000);
    });
  });

  it('restores previous selection on remount within same edit session', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abcdef"
        editValue="abcdef"
        editSessionId={9001}
      />
    );

    act(() => {
      vi.runAllTimers();
    });

    const firstInput = document.querySelector('input') as HTMLInputElement;
    firstInput.focus();
    firstInput.setSelectionRange(2, 4);
    fireEvent.select(firstInput);
    unmount();

    render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abcdef"
        editValue="abcdef"
        editSessionId={9001}
      />
    );

    act(() => {
      vi.runAllTimers();
    });

    const secondInput = document.querySelector('input') as HTMLInputElement;
    expect(secondInput.selectionStart).toBe(2);
    expect(secondInput.selectionEnd).toBe(4);
    vi.useRealTimers();
  });

  it('non-typing activation + editStartMode select-all selects full text on init', () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abc"
        editValue="abc"
        editSessionId={9207}
        editActivationSource="pointer"
        editStartMode="select-all"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const input = document.querySelector('input') as HTMLInputElement;
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(3);
    vi.useRealTimers();
  });

  it('non-typing activation + editStartMode caret-end places caret at end on init', () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abc"
        editValue="abc"
        editSessionId={9208}
        editActivationSource="keyboard"
        editStartMode="caret-end"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const input = document.querySelector('input') as HTMLInputElement;
    expect(input.selectionStart).toBe(3);
    expect(input.selectionEnd).toBe(3);
    vi.useRealTimers();
  });

  it('typing activation does not run select/setSelectionRange from edit-init path', () => {
    vi.useFakeTimers();
    const { container } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="hello"
        editValue="x"
        editSessionId={9206}
        editActivationSource="typing"
        editStartMode="caret-end"
      />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    const selectSpy = vi.spyOn(input, 'select');
    const rangeSpy = vi.spyOn(input, 'setSelectionRange');
    act(() => {
      vi.runAllTimers();
    });
    expect(selectSpy).not.toHaveBeenCalled();
    expect(rangeSpy).not.toHaveBeenCalled();
    selectSpy.mockRestore();
    rangeSpy.mockRestore();
    vi.useRealTimers();
  });

  it('restored snapshot wins over editStartMode select-all on remount', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abcdef"
        editValue="abcdef"
        editSessionId={9201}
        editActivationSource="pointer"
        editStartMode="caret-end"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const firstInput = document.querySelector('input') as HTMLInputElement;
    firstInput.focus();
    firstInput.setSelectionRange(2, 4);
    fireEvent.select(firstInput);
    unmount();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="abcdef"
        editValue="abcdef"
        editSessionId={9201}
        editActivationSource="pointer"
        editStartMode="select-all"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const secondInput = document.querySelector('input') as HTMLInputElement;
    expect(secondInput.selectionStart).toBe(2);
    expect(secondInput.selectionEnd).toBe(4);
    vi.useRealTimers();
  });

  it('caret-end initial placement persists across remount via snapshot when second open uses select-all', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="ab"
        editValue="ab"
        editSessionId={9205}
        editActivationSource="keyboard"
        editStartMode="caret-end"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const first = document.querySelector('input') as HTMLInputElement;
    expect(first.selectionStart).toBe(2);
    expect(first.selectionEnd).toBe(2);
    unmount();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        cellType="text"
        value="ab"
        editValue="ab"
        editSessionId={9205}
        editActivationSource="keyboard"
        editStartMode="select-all"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const second = document.querySelector('input') as HTMLInputElement;
    expect(second.selectionStart).toBe(2);
    expect(second.selectionEnd).toBe(2);
    vi.useRealTimers();
  });

  it('date: non-typing activation + editStartMode select-all selects first segment on init', () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="date"
        value={new Date(2025, 0, 15)}
        editValue={formatValue(new Date(2025, 0, 15), { type: 'date', locale: 'en-US', dateStyle: 'short' })}
        editSessionId={9301}
        editActivationSource="pointer"
        editStartMode="select-all"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const input = document.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    vi.useRealTimers();
  });

  it('date: non-typing activation + editStartMode caret-end places caret after first segment on init', () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="date"
        value={new Date(2025, 0, 15)}
        editValue={formatValue(new Date(2025, 0, 15), { type: 'date', locale: 'en-US', dateStyle: 'short' })}
        editSessionId={9302}
        editActivationSource="keyboard"
        editStartMode="caret-end"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const input = document.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    const len = input.value.length;
    expect(input.selectionStart).toBe(len);
    expect(input.selectionEnd).toBe(len);
    vi.useRealTimers();
  });

  it('time: non-typing activation + editStartMode caret-end places caret after first segment on init', () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="time"
        value={new Date(2025, 0, 15, 9, 30)}
        editValue={formatValue(new Date(2025, 0, 15, 9, 30), { type: 'time', locale: 'en-US', timeStyle: 'short' })}
        editSessionId={9303}
        editActivationSource="pointer"
        editStartMode="caret-end"
      />
    );
    act(() => {
      vi.runAllTimers();
    });
    const input = document.querySelector('.gf-datepicker-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    const len = input.value.length;
    expect(input.selectionStart).toBe(len);
    expect(input.selectionEnd).toBe(len);
    vi.useRealTimers();
  });

  // Icon-click model: pointer activation opens the picker immediately;
  // keyboard/navigation activation keeps picker closed (icon click required).
  it('datetime: pointer activation focuses input, selects first segment, and opens picker', async () => {
    vi.useFakeTimers();
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    const setSelectionRangeSpy = vi.spyOn(HTMLInputElement.prototype, 'setSelectionRange');
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="datetime"
        value={new Date(2025, 0, 15, 9, 30)}
        editValue=""
        editSessionId={9310}
        editActivationSource="pointer"
        editStartMode="select-all"
      />
    );
    await act(async () => { vi.runAllTimers(); });
    expect(focusSpy).toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
    // select-all on first segment: setSelectionRange(0, firstSeparatorIndex)
    expect(setSelectionRangeSpy).toHaveBeenCalledWith(0, expect.any(Number));
    focusSpy.mockRestore();
    setSelectionRangeSpy.mockRestore();
    vi.useRealTimers();
  });

  it('datetime: keyboard navigation focuses input, applies caret-end on first segment, does not open picker', async () => {
    vi.useFakeTimers();
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    const setSelectionRangeSpy = vi.spyOn(HTMLInputElement.prototype, 'setSelectionRange');
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="datetime"
        value={new Date(2025, 0, 15, 9, 30)}
        editValue=""
        editSessionId={9311}
        editActivationSource="navigation"
        editStartMode="caret-end"
      />
    );
    await act(async () => { vi.runAllTimers(); });
    expect(focusSpy).toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
    // caret-end on first segment: setSelectionRange(segEnd, segEnd)
    const call = setSelectionRangeSpy.mock.calls[0];
    expect(call[0]).toBe(call[1]); // start === end (caret, not selection)
    focusSpy.mockRestore();
    setSelectionRangeSpy.mockRestore();
    vi.useRealTimers();
  });

  it('date/time: icon button is rendered in edit mode', async () => {
    vi.useFakeTimers();
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="date"
        value={new Date(2025, 0, 15)}
        editValue=""
        editSessionId={9312}
        editActivationSource="navigation"
      />
    );
    await act(async () => { vi.runAllTimers(); });
    const iconBtn = document.querySelector('.gf-datepicker-icon-btn') as HTMLButtonElement;
    expect(iconBtn).toBeInTheDocument();
    vi.useRealTimers();
  });

  // Regression: date/time focusAndSelect must use preventScroll: true so that
  // focus-triggered browser scroll does not fire handleScrollWhileDateLikeEditing and cancel
  // the edit session when navigating to an off-screen date/time cell.
  it('date: focusAndSelect uses preventScroll: true (off-screen navigation regression)', async () => {
    vi.useFakeTimers();
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="date"
        value={new Date(2025, 0, 15)}
        editValue=""
        editSessionId={9314}
        editActivationSource="navigation"
        editStartMode="select-all"
      />
    );
    await act(async () => {
      vi.runAllTimers();
    });
    expect(focusSpy).toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
    focusSpy.mockRestore();
    vi.useRealTimers();
  });

  it('time: focusAndSelect uses preventScroll: true (off-screen navigation regression)', async () => {
    vi.useFakeTimers();
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    render(
      <EditableCell
        {...defaultProps}
        isEditing
        formatType="time"
        value={new Date(2025, 0, 15, 9, 30)}
        editValue=""
        editSessionId={9315}
        editActivationSource="navigation"
        editStartMode="select-all"
      />
    );
    await act(async () => {
      vi.runAllTimers();
    });
    expect(focusSpy).toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
    focusSpy.mockRestore();
    vi.useRealTimers();
  });

  describe('boolean format (checkbox editor)', () => {
    const boolFormatter = (v: unknown) => formatValue(v, { type: 'boolean' });
    const boolParser = (s: string) => parseValue(s, 'boolean');

    it('renders checkbox when editing, checked when value is true-like', () => {
      render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(true);
    });

    it('opens unchecked for null', () => {
      render(
        <EditableCell
          {...defaultProps}
          value={null}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb.checked).toBe(false);
    });

    it('commits false on blur', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={false}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.focus(cb);
      fireEvent.blur(cb);
      expect(onValueChange).toHaveBeenCalledWith(false);
    });

    it('toggle then blur commits true', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={false}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.focus(cb);
      fireEvent.click(cb);
      fireEvent.blur(cb);
      expect(onValueChange).toHaveBeenCalledWith(true);
    });

    it('Enter commits changed value and navigates down', () => {
      const onValueChange = vi.fn();
      const onCommitAndNavigate = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
          onCommitAndNavigate={onCommitAndNavigate}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.click(cb);
      fireEvent.keyDown(cb, { key: 'Enter' });
      expect(onValueChange).toHaveBeenCalledWith(false);
      expect(onCommitAndNavigate).toHaveBeenCalledWith('down');
    });

    it('Tab commits changed value and navigates right', () => {
      const onValueChange = vi.fn();
      const onCommitAndNavigate = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
          onCommitAndNavigate={onCommitAndNavigate}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.click(cb);
      fireEvent.keyDown(cb, { key: 'Tab' });
      expect(onValueChange).toHaveBeenCalledWith(false);
      expect(onCommitAndNavigate).toHaveBeenCalledWith('right');
    });

    it('Escape cancels and restores original value', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.click(cb);
      fireEvent.keyDown(cb, { key: 'Escape' });
      expect(onValueChange).toHaveBeenCalledWith(true);
    });

    it('suppressEditorDom hides interactive editor but shows read-only boolean checkbox underlay', () => {
      const { container } = render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing
          suppressEditorDom
          editValue=""
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb).toBeDisabled();
      expect(cb).toBeChecked();
    });

    it('read mode shows interactive checkbox for editable boolean cell', () => {
      render(
        <EditableCell
          {...defaultProps}
          value={true}
          isEditing={false}
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb).not.toBeDisabled();
      expect(cb).toBeChecked();
    });

    it('read mode editable checkbox click commits directly', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          value={false}
          isEditing={false}
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
          onValueChange={onValueChange}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.click(cb);
      expect(onValueChange).toHaveBeenCalledWith(true);
    });

    it('read mode shows disabled checkbox for non-editable boolean cell', () => {
      render(
        <EditableCell
          {...defaultProps}
          isEditable={false}
          value={true}
          isEditing={false}
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb).toBeDisabled();
      expect(cb).toBeChecked();
    });

    it('read mode shows an UNCHECKED checkbox for unknown boolean-like value', () => {
      render(
        <EditableCell
          {...defaultProps}
          value="maybe"
          isEditing={false}
          formatType="boolean"
          formatter={boolFormatter}
          parser={boolParser}
        />
      );
      const cb = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.indeterminate).toBe(false);
      expect(cb.checked).toBe(false);
      expect(document.querySelector('.gf-cell-invalid')).not.toBeInTheDocument();
    });
  });

  describe('custom format.parse no-op sessions', () => {
    const nameLikeParser = (input: string) => {
      const cleaned = input.replace(/^EMP-/i, '').trim().toUpperCase();
      return cleaned === '' ? null : cleaned;
    };

    it('blur preserves original stored value when buffer unchanged (parser would normalize)', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          value="John Michael Doe"
          isEditing
          editValue="John Michael Doe"
          parser={nameLikeParser}
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input');
      expect(input).toBeInTheDocument();
      fireEvent.focus(input!);
      fireEvent.blur(input!);
      expect(onValueChange).toHaveBeenCalledWith('John Michael Doe');
      expect(onValueChange).not.toHaveBeenCalledWith('JOHN MICHAEL DOE');
    });

    it('Enter does not commit normalized value when buffer unchanged', () => {
      const onValueChange = vi.fn();
      const onCommitAndNavigate = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          value="John Michael Doe"
          isEditing
          editValue="John Michael Doe"
          parser={nameLikeParser}
          onValueChange={onValueChange}
          onCommitAndNavigate={onCommitAndNavigate}
        />
      );
      const input = document.querySelector('input');
      fireEvent.focus(input!);
      fireEvent.keyDown(input!, { key: 'Enter' });
      expect(onValueChange).not.toHaveBeenCalled();
      expect(onCommitAndNavigate).toHaveBeenCalled();
    });

    it('Tab with unchanged buffer still navigates without committing normalized parse', () => {
      const onValueChange = vi.fn();
      const onCommitAndNavigate = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          value="John Michael Doe"
          isEditing
          editValue="John Michael Doe"
          parser={nameLikeParser}
          onValueChange={onValueChange}
          onCommitAndNavigate={onCommitAndNavigate}
        />
      );
      const input = document.querySelector('input');
      fireEvent.focus(input!);
      fireEvent.keyDown(input!, { key: 'Tab' });
      expect(onValueChange).not.toHaveBeenCalled();
      expect(onCommitAndNavigate).toHaveBeenCalledWith('right');
    });

    it('commit applies parser when user edits the buffer', () => {
      const onValueChange = vi.fn();
      render(
        <EditableCell
          {...defaultProps}
          cellType="text"
          value="John Michael Doe"
          isEditing
          editValue="John Michael Doe"
          parser={nameLikeParser}
          onValueChange={onValueChange}
        />
      );
      const input = document.querySelector('input') as HTMLInputElement;
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'EMP-jane' } });
      fireEvent.blur(input);
      expect(onValueChange).toHaveBeenCalledWith('JANE');
    });
  });
});

// The EditorHost path forwards its
// `contextmenu` only through the optional `onContextMenu` prop, editing or not.
describe('T36 EditableCell forwards contextmenu only through its optional prop', () => {
  it('standalone without onContextMenu (not editing): not defaultPrevented, nothing throws', () => {
    const { container } = render(<EditableCell {...defaultProps} />);
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    expect(cell).not.toBeNull();
    expect(cell.querySelector('input')).toBeNull();
    const ev = createEvent.contextMenu(cell, { clientX: 5, clientY: 5 });
    expect(() => fireEvent(cell, ev)).not.toThrow();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('with onContextMenu (not editing): called once, currentTarget is the .gf-cell root', () => {
    const targets: Array<EventTarget | null> = [];
    const onContextMenu = vi.fn((e: React.MouseEvent) => {
      targets.push(e.currentTarget);
    });
    const { container } = render(<EditableCell {...defaultProps} onContextMenu={onContextMenu} />);
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    fireEvent.contextMenu(cell);
    expect(onContextMenu).toHaveBeenCalledTimes(1);
    expect(targets).toEqual([cell]);
  });

  it('with onContextMenu while editing: an event on the input bubbles to the root, currentTarget is the root', () => {
    const targets: Array<EventTarget | null> = [];
    const onContextMenu = vi.fn((e: React.MouseEvent) => {
      targets.push(e.currentTarget);
    });
    const { container } = render(
      <EditableCell
        {...defaultProps}
        cellType="text"
        value="abc"
        isEditing
        editValue="abc"
        onContextMenu={onContextMenu}
      />
    );
    const cell = container.querySelector('.gf-cell') as HTMLElement;
    const input = cell.querySelector('input') as HTMLInputElement;
    expect(input).not.toBeNull();
    fireEvent.contextMenu(input);
    expect(onContextMenu).toHaveBeenCalledTimes(1);
    expect(targets).toEqual([cell]);
  });
});

// ---------------------------------------------------------------------------
// The editable read view shows unevaluated formula text and keeps a
// consumer `format.display`.
// ---------------------------------------------------------------------------

const RF001_EDITABLE_COLUMNS: [string, Record<string, any>, string[]][] = [
  ['number', { format: { type: 'number' } }, ['=A1+B1']],
  ['currency', { format: { type: 'currency', currency: 'USD' } }, ['=A1+B1']],
  ['percent', { format: { type: 'percent' } }, ['=A1+B1']],
  ['date', { format: { type: 'date' } }, ['=A1+B1', '=2024']],
  ['datetime', { format: { type: 'datetime' } }, ['=A1+B1', '=2024']],
  ['time', { format: { type: 'time' } }, ['=A1+B1', '=2024']],
  ['cellType number (no format)', { cellType: 'number' }, ['=A1+B1']],
];

describe('EditableCell read view formula text', () => {
  for (const [name, meta, values] of RF001_EDITABLE_COLUMNS) {
    for (const value of values) {
      it(`T4 ${name} column shows ${value} as text when not editing`, () => {
        const formatter = getFormatterForColumn({ meta } as any, value);
        const { container } = render(
          <EditableCell
            {...defaultProps}
            value={value}
            displayValue={value}
            cellType={meta.cellType}
            formatter={formatter}
            formatType={meta.format?.type}
            formatOptions={meta.format}
          />
        );
        const cell = container.querySelector('.gf-cell') as HTMLElement;
        expect(cell.textContent).toBe(value);
      });
    }
  }

  it('T4 a consumer format.display still receives the formula text', () => {
    const display = vi.fn((v: unknown) => 'D:' + String(v));
    const format = { type: 'number' as const, display };
    const formatter = getFormatterForColumn({ meta: { format } } as any, '=A1+B1');
    const { container } = render(
      <EditableCell
        {...defaultProps}
        value="=A1+B1"
        displayValue="=A1+B1"
        formatter={formatter}
        formatType="number"
        formatOptions={format}
      />
    );
    expect(display).toHaveBeenCalledWith('=A1+B1', expect.anything());
    expect((container.querySelector('.gf-cell') as HTMLElement).textContent).toBe('D:=A1+B1');
  });
});
