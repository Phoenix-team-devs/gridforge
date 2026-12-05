/**
 * Integration tests for the nested-overlay topology — `HeaderFilterDatePicker`
 * inside `HeaderFilterPopover`'s `GridPopover`.
 *
 * The critical guarantee: clicking a calendar day INSIDE the picker's
 * portal must NOT dismiss the outer `HeaderFilterPopover` (the additive
 * exclusion clause on GridPopover's click-outside listener).
 *
 * Also: the picker mounts inside an inline (non-popover) row.
 */
import React, { useRef, useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { GridPopover } from '../overlay/GridPopover';
import { HeaderFilterDatePicker } from '../features/headerFilter/HeaderFilterDatePicker';

afterEach(() => {
  cleanup();
});

interface PopoverHarnessProps {
  initialValue?: string | null;
  onClose?: () => void;
}

function PopoverHarness(props: PopoverHarnessProps): React.ReactElement {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState<string | null>(props.initialValue ?? '2026-05-01');
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <button
        type="button"
        ref={triggerRef}
        data-testid="popover-trigger"
        onClick={() => setOpen((c) => !c)}
      >
        trigger
      </button>
      <GridPopover
        open={open}
        triggerRef={triggerRef as unknown as React.RefObject<HTMLElement>}
        onClose={() => {
          props.onClose?.();
          setOpen(false);
        }}
        ariaLabel="filter popover"
      >
        <div>
          <HeaderFilterDatePicker
            kind="date"
            value={value}
            ariaLabel="filter date"
            formatContext={{ defaultLocale: 'en-US', format: undefined }}
            onCommit={(next) => setValue(next)}
          />
        </div>
      </GridPopover>
    </div>
  );
}

describe("HeaderFilterDatePicker inside HeaderFilterPopover — nested overlay guard", () => {
  it("calendar day click does NOT dismiss the outer GridPopover", () => {
    let closeCount = 0;
    const { baseElement } = render(
      <PopoverHarness
        onClose={() => {
          closeCount += 1;
        }}
      />,
    );
    // Outer popover is open.
    expect(baseElement.querySelector('[data-gf-popover="true"]')).toBeTruthy();
    // Open the picker.
    const trigger = baseElement.querySelector(
      'button.gf-datepicker-icon-btn',
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    // Verify the calendar popper opened.
    const calendar = baseElement.querySelector('.react-datepicker__month');
    expect(calendar).toBeTruthy();
    // Click a day INSIDE the picker portal (which is data-tagged).
    const days = Array.from(
      baseElement.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    expect(days.length).toBeGreaterThan(0);
    fireEvent.mouseDown(days[days.length - 1]);
    fireEvent.click(days[days.length - 1]);
    // The outer popover must remain open: the additive exclusion clause
    // exempts data-gf-datepicker-portal subtrees from triggering onClose.
    expect(closeCount).toBe(0);
    expect(baseElement.querySelector('[data-gf-popover="true"]')).toBeTruthy();
  });

  it('click on a completely-outside node still dismisses the popover (no regression)', () => {
    let closeCount = 0;
    const { baseElement } = render(
      <PopoverHarness
        onClose={() => {
          closeCount += 1;
        }}
      />,
    );
    // Click a naked node outside any guarded surface.
    const naked = baseElement.ownerDocument.createElement('div');
    baseElement.ownerDocument.body.appendChild(naked);
    try {
      fireEvent.mouseDown(naked);
      expect(closeCount).toBeGreaterThan(0);
    } finally {
      naked.remove();
    }
  });
});

describe('HeaderFilterDatePicker inside an inline floating row (no outer popover)', () => {
  it('mounts and renders correctly without an enclosing popover', () => {
    const { baseElement } = render(
      <div className="gf-inline-filter-row">
        <HeaderFilterDatePicker
          kind="date"
          value="2026-05-01"
          ariaLabel="inline filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          onCommit={() => {}}
        />
      </div>,
    );
    const input = baseElement.querySelector('input.gf-datepicker-input');
    expect(input).toBeTruthy();
    const trigger = baseElement.querySelector(
      'button.gf-datepicker-icon-btn',
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    // Calendar popper opens via the shared portal.
    const calendar = baseElement.querySelector('.react-datepicker__month');
    expect(calendar).toBeTruthy();
  });
});
