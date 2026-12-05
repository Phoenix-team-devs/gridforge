/**
 * Unit tests: the header-filter operator menu must be operable
 * from the keyboard.
 *
 * Measured root cause (2026-08-17, live): the menu rendered correctly —
 * `role="menu"`, `role="menuitemradio"` items, roving tabindex already correct —
 * but focus never entered it on open. `document.activeElement` stayed on the
 * trigger button, so ArrowUp/ArrowDown fell through to the grid (the reported
 * "arrows scroll the page") and Enter had no focused item to activate.
 *
 * The contract asserted here is the WAI-ARIA menu pattern:
 *   - opening moves focus to the CHECKED item (or the first, when none is set);
 *   - ArrowDown / ArrowUp move focus and wrap;
 *   - Home / End jump to the ends;
 *   - the roving tabindex follows focus (exactly one item is tabbable);
 *   - Enter / Space activate the focused item;
 *   - the navigation keys are `preventDefault`ed so the grid behind does not scroll.
 *
 * The menu portals through `<GridPopover>`, so it is queried from
 * `baseElement`, not from the cell container.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import type { GridColumn } from '@gridforge/react-core';
import { HeaderFilterInline } from '../HeaderFilterInline';
import { EMPTY_TREE } from '../treeOps';
import '@gridforge/core/filtering';

afterEach(() => {
  cleanup();
});

function nameColumn(): GridColumn<{ name?: string }> {
  return {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    headerFilter: true,
  } as unknown as GridColumn<{ name?: string }>;
}

/** Flush one animation frame inside act so deferred focus hand-offs settle. */
async function flushFrame(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) =>
      typeof requestAnimationFrame !== 'undefined'
        ? requestAnimationFrame(() => resolve())
        : setTimeout(resolve, 0)
    );
  });
}

/** Renders the inline row and opens the operator menu, returning the live nodes. */
async function openMenu(onTreeChange = vi.fn()) {
  const utils = render(
    <HeaderFilterInline
      columns={[{ column: nameColumn(), columnId: 'name', width: 120 }]}
      tree={EMPTY_TREE}
      onTreeChange={onTreeChange}
      globalDefaultCaseSensitive={false}
    />
  );
  const trigger = utils.container.querySelector<HTMLButtonElement>(
    'button.gf-floating-filter-cell__operator-trigger'
  )!;
  expect(trigger).not.toBeNull();
  // Both `GridPopover` and the menu's own landing focus defer one animation
  // frame, so the open must flush a frame for focus to settle.
  act(() => {
    fireEvent.click(trigger);
  });
  await flushFrame();
  const menu = utils.baseElement.querySelector<HTMLUListElement>(
    'ul.gf-floating-filter-cell__operator-menu'
  )!;
  expect(menu, 'operator menu did not open').not.toBeNull();
  const items = Array.from(
    menu.querySelectorAll<HTMLLIElement>('li[role="menuitemradio"]')
  );
  expect(items.length).toBeGreaterThan(2);
  return { ...utils, trigger, menu, items, onTreeChange };
}

/** The operator id of whichever item currently holds DOM focus. */
function focusedOperator(items: HTMLLIElement[]): string | null {
  const el = items.find((i) => i === document.activeElement);
  return el ? el.dataset.operator ?? null : null;
}

/** Exactly one item may be tabbable at a time (roving tabindex). */
function tabbableOperators(items: HTMLLIElement[]): string[] {
  return items.filter((i) => i.tabIndex === 0).map((i) => i.dataset.operator!);
}

describe('Header-filter operator menu — keyboard navigation', () => {
  it('moves focus into the menu when it opens, landing on the checked item', async () => {
    const { items } = await openMenu();
    // The default operator for a text column is `contains`, and it is the
    // checked item — so it, not merely "the first node", must take focus.
    expect(items[0].dataset.operator).toBe('contains');
    expect(items[0].getAttribute('aria-checked')).toBe('true');
    expect(focusedOperator(items)).toBe('contains');
  });

  it('ArrowDown / ArrowUp move focus and the roving tabindex follows', async () => {
    const { menu, items } = await openMenu();
    const ids = items.map((i) => i.dataset.operator!);

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(focusedOperator(items)).toBe(ids[1]);
    expect(tabbableOperators(items)).toEqual([ids[1]]);

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(focusedOperator(items)).toBe(ids[2]);

    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(focusedOperator(items)).toBe(ids[1]);
    expect(tabbableOperators(items)).toEqual([ids[1]]);
  });

  it('wraps at both ends, and Home / End jump to the ends', async () => {
    const { menu, items } = await openMenu();
    const ids = items.map((i) => i.dataset.operator!);
    const last = ids[ids.length - 1];

    // At the first item already — ArrowUp wraps to the last.
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(focusedOperator(items)).toBe(last);
    // ArrowDown from the last wraps back to the first.
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(focusedOperator(items)).toBe(ids[0]);

    fireEvent.keyDown(menu, { key: 'End' });
    expect(focusedOperator(items)).toBe(last);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(focusedOperator(items)).toBe(ids[0]);
  });

  it('preventDefaults the navigation keys so the grid behind does not scroll', async () => {
    const { menu } = await openMenu();
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab']) {
      // fireEvent returns false when preventDefault was called.
      expect(fireEvent.keyDown(menu, { key }), `${key} was not prevented`).toBe(false);
    }
  });

  it('Enter on the focused item selects that operator and closes the menu', async () => {
    const onTreeChange = vi.fn();
    const { menu, items, trigger, baseElement } = await openMenu(onTreeChange);
    const second = items[1].dataset.operator!;

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(focusedOperator(items)).toBe(second);

    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    });

    // Operator switched — the trigger's title reflects the new operator and the
    // menu is gone. (An operator change with no value does not commit a leaf,
    // so `onTreeChange` is not asserted here.)
    expect(
      baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu'),
      'menu should close after selecting'
    ).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.title.toLowerCase()).not.toBe('contains');
  });

  it('Space activates the focused item as well', async () => {
    const { menu, items, baseElement } = await openMenu();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    const target = document.activeElement as HTMLLIElement;
    expect(target.dataset.operator).toBe(items[1].dataset.operator);

    act(() => {
      fireEvent.keyDown(target, { key: ' ' });
    });

    expect(
      baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')
    ).toBeNull();
  });

  it('Escape closes the menu and returns focus to the trigger', async () => {
    const { menu, trigger, baseElement } = await openMenu();

    act(() => {
      fireEvent.keyDown(menu, { key: 'Escape' });
    });

    expect(
      baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')
    ).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('Tab / Shift+Tab move through the items and keep the menu open', async () => {
    const { menu, items, baseElement, onTreeChange } = await openMenu();
    const ids = items.map((i) => i.dataset.operator!);

    expect(fireEvent.keyDown(menu, { key: 'Tab' }), 'Tab was not prevented').toBe(false);
    expect(focusedOperator(items)).toBe(ids[1]);
    expect(tabbableOperators(items)).toEqual([ids[1]]);
    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(focusedOperator(items)).toBe(ids[2]);
    expect(fireEvent.keyDown(menu, { key: 'Tab', shiftKey: true }), 'Shift+Tab was not prevented').toBe(false);
    expect(focusedOperator(items)).toBe(ids[1]);

    expect(baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')).not.toBeNull();
    expect(onTreeChange).not.toHaveBeenCalled();
  });

  it.each([
    ['Tab on the last item', 'End', false],
    ['Shift+Tab on the first item', 'Home', true],
  ] as const)('%s closes the menu without wrapping', async (_label, edgeKey, shiftKey) => {
    const { menu, items, baseElement, onTreeChange } = await openMenu();

    fireEvent.keyDown(menu, { key: edgeKey });
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
    });

    expect(baseElement.querySelector('ul.gf-floating-filter-cell__operator-menu')).toBeNull();
    expect(items.some((i) => i === document.activeElement)).toBe(false);
    expect(onTreeChange).not.toHaveBeenCalled();
  });
});
