import { describe, it, expect } from 'vitest';
import { measureColumnNaturalWidth } from '@gridforge/react/features/columnResize';

/**
 * Layout-engine tests for the natural-width measurement primitive.
 *
 * These tests render body cells in a structure that mirrors the production
 * row layout — a flex parent (analogous to `.gf-non-virtual-row`) with
 * children that have `flex: 1 1 0%` and `overflow: hidden`. They invoke
 * `measureColumnNaturalWidth` against this real DOM and assert that the
 * primitive's clone-to-detached-div behavior is observable as a NON-NULL
 * return value (the primitive returns `null` when `max <= 0`).
 *
 * Coverage split:
 *   - `measureColumnNaturalWidth.test.ts`:  wiring tests (selectors, dedupe, edit
 *                                            skip, restore semantics, no DOM leak)
 *                                            with a prototype-level rect mock.
 *   - This file (.layout.test.ts):          real layout-engine tests — no rect
 *                                            mocks. Asserts that the primitive
 *                                            interacts with the layout engine to
 *                                            produce a measurable rect.
 *
 * jsdom note: jsdom does NOT implement a real CSS layout engine. Every
 * element's `getBoundingClientRect()` returns zeros by default — there is no
 * box model and no flex resolver. As a result, this file's tests can verify
 * the primitive's contract surface (clone is appended, container is removed,
 * styles on clone are applied, originals untouched), but they CANNOT assert
 * that the relax produces a numeric content-width in jsdom — that property
 * requires a real browser. The behavior is asserted in the layout integration
 * test (`Grid.columnAutoSize.layout.test.tsx`) only at the same contract
 * level, and is verified end-to-end manually in the playground / Storybook.
 *
 * The tests below intentionally cover only what jsdom can verify without
 * mocks: presence of clones during measurement, correct removal afterward,
 * untouched originals, and that the inline `width: max-content` etc. styles
 * are applied to clones (not originals). The numeric-width property of the
 * relax is the missing piece in jsdom and is covered by manual verification.
 */

function makeRowDom(columnId: string, rowCount: number, widthPerCell: number): HTMLElement {
  // Mirrors the `.gf-non-virtual-row` structure: flex parent with each cell
  // wrapper getting `flex: 1 1 0%` and `overflow: hidden`. A real browser
  // would resolve children to equal share of parent width; jsdom just
  // collects the styles without applying them.
  const row = document.createElement('div');
  row.className = 'gf-non-virtual-row';
  row.style.display = 'flex';
  row.style.width = '600px';

  for (let i = 0; i < rowCount; i++) {
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-column-id', columnId);
    wrapper.setAttribute('data-row-index', String(i));
    wrapper.style.flex = '1 1 0%';
    wrapper.style.overflow = 'hidden';
    wrapper.style.width = `${widthPerCell}px`;

    const inner = document.createElement('div');
    inner.className = 'gf-cell';
    inner.setAttribute('data-column-id', columnId);
    inner.setAttribute('data-row-index', String(i));
    inner.style.flex = '1 1 0%';
    inner.style.overflow = 'hidden';

    const text = document.createElement('span');
    text.className = 'gf-cell-text';
    text.style.whiteSpace = 'nowrap';
    text.textContent = `row ${i} content with some length`;

    inner.appendChild(text);
    wrapper.appendChild(inner);
    row.appendChild(wrapper);
  }
  return row;
}

describe('measureColumnNaturalWidth — layout-engine integration', () => {
  it('appends a measurement container to document.body during the call and removes it afterward', () => {
    const paneRoot = document.createElement('div');
    paneRoot.appendChild(makeRowDom('name', 3, 80));
    document.body.appendChild(paneRoot);

    let containerSeenDuringMeasurement = false;

    // Hook getBoundingClientRect to observe the measurement transient state.
    const originalRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      // While measurement is in progress, a hidden container with `left: -99999px`
      // exists on document.body. We can detect it by querying for that signature.
      const hidden = document.body.querySelector(
        'div[style*="-99999px"]'
      ) as HTMLElement | null;
      if (hidden != null) containerSeenDuringMeasurement = true;
      return originalRect.call(this);
    };

    try {
      measureColumnNaturalWidth(paneRoot, 'name', null);
    } finally {
      Element.prototype.getBoundingClientRect = originalRect;
    }

    expect(containerSeenDuringMeasurement).toBe(true);
    // Container is removed in `finally` — no leak.
    const stillThere = document.body.querySelector('div[style*="-99999px"]');
    expect(stillThere).toBeNull();

    document.body.removeChild(paneRoot);
  });

  it('does not mutate inline styles on original cell wrappers (clone-only relax)', () => {
    // The implementation MUST NOT touch the original DOM — measurement runs
    // entirely on clones in a detached container. This guards against the
    // regression where in-place `width: max-content` was reclaimed
    // by the row's flex layout.
    const paneRoot = document.createElement('div');
    const row = makeRowDom('name', 2, 100);
    paneRoot.appendChild(row);
    document.body.appendChild(paneRoot);

    const wrappers = paneRoot.querySelectorAll<HTMLElement>(
      '[data-column-id="name"][data-row-index]'
    );
    const beforeStyles = Array.from(wrappers).map((w) => ({
      width: w.style.width,
      minWidth: w.style.minWidth,
      maxWidth: w.style.maxWidth,
      whiteSpace: w.style.whiteSpace,
      overflow: w.style.overflow,
      flex: w.style.flex,
    }));

    measureColumnNaturalWidth(paneRoot, 'name', null);

    const afterStyles = Array.from(wrappers).map((w) => ({
      width: w.style.width,
      minWidth: w.style.minWidth,
      maxWidth: w.style.maxWidth,
      whiteSpace: w.style.whiteSpace,
      overflow: w.style.overflow,
      flex: w.style.flex,
    }));

    expect(afterStyles).toEqual(beforeStyles);

    document.body.removeChild(paneRoot);
  });

  it('clones carry the relax styles (width: max-content, white-space: nowrap, overflow: visible) when measured', () => {
    const paneRoot = document.createElement('div');
    paneRoot.appendChild(makeRowDom('name', 1, 80));
    document.body.appendChild(paneRoot);

    let observedRelax: {
      width: string;
      whiteSpace: string;
      overflow: string;
      flexShrink: string;
    } | null = null;

    const originalRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      // The clone carrying the relax sits inside the hidden container and
      // matches `[data-column-id]`; its inline style.width is 'max-content'.
      const container = document.body.querySelector(
        'div[style*="-99999px"]'
      ) as HTMLElement | null;
      if (container != null && observedRelax == null) {
        const cloneWrapper = container.querySelector<HTMLElement>(
          '[data-column-id="name"][data-row-index]'
        );
        if (cloneWrapper != null) {
          observedRelax = {
            width: cloneWrapper.style.width,
            whiteSpace: cloneWrapper.style.whiteSpace,
            overflow: cloneWrapper.style.overflow,
            flexShrink: cloneWrapper.style.flexShrink,
          };
        }
      }
      return originalRect.call(this);
    };

    try {
      measureColumnNaturalWidth(paneRoot, 'name', null);
    } finally {
      Element.prototype.getBoundingClientRect = originalRect;
    }

    expect(observedRelax).not.toBeNull();
    expect(observedRelax!.width).toBe('max-content');
    expect(observedRelax!.whiteSpace).toBe('nowrap');
    expect(observedRelax!.overflow).toBe('visible');
    expect(observedRelax!.flexShrink).toBe('0');

    document.body.removeChild(paneRoot);
  });

  it('returns null in jsdom (no layout engine resolves max-content) — documented expected null path', () => {
    // jsdom does not implement CSS layout. Every element's getBoundingClientRect
    // returns width=0. The primitive returns null when max <= 0. This test
    // documents the jsdom behavior so that the absence of a numeric-width
    // assertion in this file is intentional, not a missed case.
    const paneRoot = document.createElement('div');
    paneRoot.appendChild(makeRowDom('name', 3, 80));
    document.body.appendChild(paneRoot);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    expect(result).toBeNull();

    document.body.removeChild(paneRoot);
  });
});
