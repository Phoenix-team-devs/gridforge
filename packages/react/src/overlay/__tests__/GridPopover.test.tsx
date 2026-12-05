/**
 * Unit tests for the minimal `<GridPopover>` primitive.
 *
 * Contract: one popover at a time, ESC + click-outside dismissal, first-focus on open, focus-
 * return to trigger on close, NO focus-trap / nested stacking / collision
 * detection at v1.
 */
import React, { useRef, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridPopover } from '../GridPopover';

afterEach(() => {
  cleanup();
});

function Harness(props: {
  initialOpen?: boolean;
  onClose?: () => void;
  ariaLabel?: string;
  children?: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(props.initialOpen ?? true);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((c) => !c)}
        data-testid="trigger"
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
        ariaLabel={props.ariaLabel ?? 'Filter Name'}
      >
        {props.children ?? (
          <div>
            <input type="text" aria-label="popover-input" />
            <button type="button">action</button>
          </div>
        )}
      </GridPopover>
    </div>
  );
}

describe('GridPopover — portal mount + role + aria-label', () => {
  it('renders inside a portal at document.body with role="dialog"', () => {
    const { baseElement } = render(<Harness />);
    const dialog = baseElement.querySelector('[data-gf-popover="true"]')!;
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-label')).toBe('Filter Name');
  });

  it('renders nothing when open=false', () => {
    const { baseElement } = render(<Harness initialOpen={false} />);
    expect(baseElement.querySelector('[data-gf-popover="true"]')).toBeNull();
  });

  it('propagates a custom aria-label', () => {
    const { baseElement } = render(<Harness ariaLabel="custom dialog label" />);
    expect(
      baseElement.querySelector('[data-gf-popover="true"]')!.getAttribute('aria-label')
    ).toBe('custom dialog label');
  });
});

describe('GridPopover — ESC and click-outside dismissal', () => {
  it('ESC calls onClose', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('mousedown outside the popover content + outside the trigger calls onClose', () => {
    const onClose = vi.fn();
    const { baseElement } = render(<Harness onClose={onClose} />);
    fireEvent.mouseDown(baseElement);
    expect(onClose).toHaveBeenCalled();
  });

  it('mousedown INSIDE the popover content does NOT call onClose', () => {
    const onClose = vi.fn();
    const { baseElement } = render(<Harness onClose={onClose} />);
    const inside = baseElement.querySelector('[data-gf-popover="true"] input')!;
    fireEvent.mouseDown(inside);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('mousedown ON the trigger does NOT call onClose (trigger toggles its own state)', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Harness onClose={onClose} />);
    const trigger = getByTestId('trigger');
    fireEvent.mouseDown(trigger);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('GridPopover — focus management', () => {
  it('focuses the first focusable element inside the popover on open', async () => {
    const { baseElement } = render(<Harness />);
    // Defer a frame for the rAF-scheduled focus.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const input = baseElement.querySelector(
      '[data-gf-popover="true"] input'
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
  });

  it('returns focus to the trigger on close', async () => {
    const { getByTestId, rerender } = render(<Harness initialOpen={true} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const trigger = getByTestId('trigger');
    // Trigger a close transition by rerendering with open=false; we cannot
    // mount-then-update the inner state from outside, so we close by clicking
    // outside (which fires onClose → setOpen(false)).
    act(() => {
      fireEvent.mouseDown(document.body);
    });
    // After close, focus returns to the trigger button.
    expect(document.activeElement).toBe(trigger);
    void rerender;
  });
});

describe('GridPopover — singleton (one popover at a time)', () => {
  it('opening a second popover closes the first', () => {
    const onCloseA = vi.fn();
    const onCloseB = vi.fn();
    const { rerender } = render(
      <div>
        <Harness initialOpen={true} onClose={onCloseA} ariaLabel="A" />
      </div>
    );
    expect(onCloseA).not.toHaveBeenCalled();
    // Mount a second harness with a fresh popover open.
    rerender(
      <div>
        <Harness initialOpen={true} onClose={onCloseA} ariaLabel="A" />
        <Harness initialOpen={true} onClose={onCloseB} ariaLabel="B" />
      </div>
    );
    // The singleton dispatch closes the first popover.
    expect(onCloseA).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* Additive click-outside exclusion for date-picker portal            */
/* ------------------------------------------------------------------ */

describe('GridPopover — additive click-outside exclusion for date-picker portal', () => {
  it("click inside [data-gf-datepicker-portal='true'] does NOT call onClose", () => {
    // Simulate the nested-overlay topology: an outer popover with a child
    // node that has data-gf-datepicker-portal="true" (representing the
    // date-picker's portaled calendar). Clicking anything inside the data-
    // tagged subtree must NOT dismiss the outer popover.
    const onClose = vi.fn();
    // The exclusion clause walks UP from the click target via
    // `target.closest('[data-gf-datepicker-portal="true"]')`. The tagged
    // node must therefore be an ancestor of the click target.
    const { baseElement } = render(
      <Harness onClose={onClose}>
        <div data-gf-datepicker-portal="true">
          <span data-testid="day-cell">25</span>
        </div>
      </Harness>
    );
    // Find the day cell — it lives inside the popover (which is the React
    // parent), so `contains(target)` would already block dismissal in the
    // pre-existing logic. To genuinely test the additive exclusion clause
    // we need a portal-mounted subtree. Append a tagged node to
    // `document.body` and dispatch mousedown there.
    const portalDay = baseElement.ownerDocument.createElement('div');
    portalDay.setAttribute('data-gf-datepicker-portal', 'true');
    const innerSpan = baseElement.ownerDocument.createElement('span');
    innerSpan.textContent = '25';
    portalDay.appendChild(innerSpan);
    baseElement.ownerDocument.body.appendChild(portalDay);
    try {
      fireEvent.mouseDown(innerSpan);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      portalDay.remove();
    }
  });

  it('click outside all guarded surfaces (no data tag) still dismisses popover', () => {
    // Regression: the additive exclusion must NOT over-broaden — clicking
    // an untagged node outside the popover still triggers onClose.
    const onClose = vi.fn();
    const { baseElement } = render(<Harness onClose={onClose} />);
    const naked = baseElement.ownerDocument.createElement('div');
    baseElement.ownerDocument.body.appendChild(naked);
    try {
      fireEvent.mouseDown(naked);
      expect(onClose).toHaveBeenCalled();
    } finally {
      naked.remove();
    }
  });

  it('exclusion clause matches deeply nested targets inside the tagged subtree', () => {
    // Walking `target.closest('[data-gf-datepicker-portal="true"]')` must
    // hit ANY ancestor with the tag, not only the immediate parent. The
    // calendar popper renders deep DOM trees.
    const onClose = vi.fn();
    const { baseElement } = render(<Harness onClose={onClose} />);
    const root = baseElement.ownerDocument.createElement('div');
    root.setAttribute('data-gf-datepicker-portal', 'true');
    root.innerHTML = '<div><div><div><span class="leaf">leaf</span></div></div></div>';
    baseElement.ownerDocument.body.appendChild(root);
    try {
      const leaf = root.querySelector('.leaf') as HTMLElement;
      fireEvent.mouseDown(leaf);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      root.remove();
    }
  });
});
