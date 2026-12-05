import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { measureColumnNaturalWidth } from '@gridforge/react/features/columnResize';

/**
 * Wiring / selector / restore semantics for the DOM-based natural-width
 * measurement primitive.
 *
 * Coverage split:
 *   - This file (.test.ts):           wiring tests — selectors, dedupe of
 *                                     wrapper-vs-`.gf-cell` matches, editing-cell
 *                                     skip, null-safety, and that the original
 *                                     DOM is not mutated by the measurement
 *                                     (the implementation clones into a detached
 *                                     container; originals must be untouched).
 *   - `measureColumnNaturalWidth.layout.test.ts`:
 *                                     real layout-engine tests — render in a
 *                                     flex parent that mirrors `.gf-non-virtual-row`,
 *                                     measure with no rect mocks, assert the
 *                                     relax produces natural-content width.
 *
 * The implementation deep-clones each body-cell wrapper into a detached,
 * `display: block` container appended to `document.body` before reading
 * `getBoundingClientRect()`. To keep the wiring tests deterministic in jsdom
 * (which returns zero-width rects by default and would otherwise produce
 * `null` results), this file installs a prototype-level
 * `Element.prototype.getBoundingClientRect` mock keyed on the
 * `data-column-id` + `data-row-index` attributes of the element. Both the
 * original DOM and its clones inherit the override through the prototype
 * chain — `cloneNode(true)` copies attributes, so the lookup resolves on
 * both sides.
 */

interface RectRegistry {
  // key: `${columnId}::${rowIndex}` → width
  [key: string]: number;
}

let rectRegistry: RectRegistry = {};
let originalGetBoundingClientRect: typeof Element.prototype.getBoundingClientRect;

beforeEach(() => {
  rectRegistry = {};
  originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    if (this instanceof HTMLElement) {
      const cid = this.getAttribute('data-column-id');
      const rix = this.getAttribute('data-row-index');
      // Headers have data-column-id but no data-row-index; keyed as `${cid}::header`.
      const key = cid != null && rix == null && cid !== null
        ? (this.tagName === 'TH' || this.classList.contains('gf-header-cell')
            ? `${cid}::header`
            : null)
        : cid != null && rix != null
          ? `${cid}::${rix}`
          : null;
      if (key != null) {
        const w = rectRegistry[key];
        if (typeof w === 'number') {
          return {
            top: 0,
            left: 0,
            right: w,
            bottom: 0,
            width: w,
            height: 0,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect;
        }
      }
    }
    return originalGetBoundingClientRect.call(this);
  };
});

afterEach(() => {
  Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
});

function setRect(columnId: string, rowIndex: number, width: number): void {
  rectRegistry[`${columnId}::${rowIndex}`] = width;
}

function makeCell(
  paneRoot: HTMLElement,
  columnId: string,
  rowIndex: number
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-column-id', columnId);
  wrapper.setAttribute('data-row-index', String(rowIndex));
  paneRoot.appendChild(wrapper);
  return wrapper;
}

function makeHeader(paneRoot: HTMLElement, columnId: string): HTMLElement {
  // Mirrors the production header DOM: <th data-column-id> rendered inside the pane root.
  const th = document.createElement('th');
  th.setAttribute('data-column-id', columnId);
  th.classList.add('gf-header-cell');
  paneRoot.appendChild(th);
  return th;
}

function setHeaderRect(columnId: string, width: number): void {
  rectRegistry[`${columnId}::header`] = width;
}

describe('measureColumnNaturalWidth', () => {
  it('returns null for empty pane root', () => {
    expect(measureColumnNaturalWidth(null, 'name', null)).toBeNull();
  });

  it('returns null when no cells match', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    // Cell exists but with a different columnId — selector should not match.
    makeCell(paneRoot, 'other', 0);
    expect(measureColumnNaturalWidth(paneRoot, 'name', null)).toBeNull();
    document.body.removeChild(paneRoot);
  });

  it('returns max cell width across visible rows (Math.ceil of max bounding-rect width)', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeCell(paneRoot, 'name', 0);
    makeCell(paneRoot, 'name', 1);
    makeCell(paneRoot, 'name', 2);
    setRect('name', 0, 80);
    setRect('name', 1, 117.4);
    setRect('name', 2, 60);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    // Math.ceil(117.4) = 118.
    expect(result).toBe(118);
    document.body.removeChild(paneRoot);
  });

  it('does not mutate inline styles on the original DOM (clones are isolated)', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    const cell = makeCell(paneRoot, 'name', 0);
    cell.style.width = '90px';
    cell.style.minWidth = '40px';
    cell.style.maxWidth = '300px';
    cell.style.whiteSpace = 'normal';
    cell.style.overflow = 'hidden';
    setRect('name', 0, 100);

    measureColumnNaturalWidth(paneRoot, 'name', null);

    // Original element styles must be untouched — the measurement happens on a clone
    // appended to a detached container, so the source row's flex layout is preserved.
    expect(cell.style.width).toBe('90px');
    expect(cell.style.minWidth).toBe('40px');
    expect(cell.style.maxWidth).toBe('300px');
    expect(cell.style.whiteSpace).toBe('normal');
    expect(cell.style.overflow).toBe('hidden');
    document.body.removeChild(paneRoot);
  });

  it('skips editing cell', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeCell(paneRoot, 'name', 0);
    makeCell(paneRoot, 'name', 1);
    // The wider cell is the one in edit mode — it must be excluded from the max.
    setRect('name', 0, 100);
    setRect('name', 1, 250);

    const result = measureColumnNaturalWidth(paneRoot, 'name', {
      rowIndex: 1,
      columnId: 'name',
    });

    expect(result).toBe(100);
    document.body.removeChild(paneRoot);
  });

  it('deduplicates wrapper-vs-`.gf-cell` matches (only outer wrapper is measured)', () => {
    // Both the outer wrapper and the inner `.gf-cell` carry `data-column-id`
    // (per BaseCell). The selector matches both; the implementation must
    // skip the inner `.gf-cell` and only measure the outer wrapper.
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    const wrapper = makeCell(paneRoot, 'name', 0);
    const inner = document.createElement('div');
    inner.classList.add('gf-cell');
    inner.setAttribute('data-column-id', 'name');
    inner.setAttribute('data-row-index', '0');
    wrapper.appendChild(inner);
    setRect('name', 0, 140);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    expect(result).toBe(140);
    document.body.removeChild(paneRoot);
  });

  it('removes its detached measurement container after reading rects (no DOM leak)', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeCell(paneRoot, 'name', 0);
    setRect('name', 0, 60);
    const beforeChildren = document.body.children.length;

    measureColumnNaturalWidth(paneRoot, 'name', null);

    // Container is appended to body during measurement and removed in `finally`.
    expect(document.body.children.length).toBe(beforeChildren);
    document.body.removeChild(paneRoot);
  });

  it('includes the header by default — returns header width when wider than body cells', () => {
    // Header is wider than any body cell. The autosize result must fit the header
    // (so the header text doesn't truncate after autosize).
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeHeader(paneRoot, 'name');
    makeCell(paneRoot, 'name', 0);
    makeCell(paneRoot, 'name', 1);
    setHeaderRect('name', 200);
    setRect('name', 0, 80);
    setRect('name', 1, 100);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    expect(result).toBe(200);
    document.body.removeChild(paneRoot);
  });

  it('includes the header by default — returns body width when wider than header', () => {
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeHeader(paneRoot, 'name');
    makeCell(paneRoot, 'name', 0);
    makeCell(paneRoot, 'name', 1);
    setHeaderRect('name', 50);
    setRect('name', 0, 180);
    setRect('name', 1, 100);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    expect(result).toBe(180);
    document.body.removeChild(paneRoot);
  });

  it('skipHeader: true excludes the header from measurement', () => {
    // Header is wider than body cells, but `skipHeader: true` excludes it.
    // Result should be the max body-cell width only.
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeHeader(paneRoot, 'name');
    makeCell(paneRoot, 'name', 0);
    makeCell(paneRoot, 'name', 1);
    setHeaderRect('name', 300);
    setRect('name', 0, 80);
    setRect('name', 1, 100);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null, true);
    expect(result).toBe(100);
    document.body.removeChild(paneRoot);
  });

  it('skipHeader defaults to false (header is included)', () => {
    // Same DOM as above but no skipHeader argument — header should be included.
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeHeader(paneRoot, 'name');
    makeCell(paneRoot, 'name', 0);
    setHeaderRect('name', 250);
    setRect('name', 0, 100);

    const resultDefault = measureColumnNaturalWidth(paneRoot, 'name', null);
    const resultExplicitFalse = measureColumnNaturalWidth(paneRoot, 'name', null, false);
    expect(resultDefault).toBe(250);
    expect(resultExplicitFalse).toBe(250);
    document.body.removeChild(paneRoot);
  });

  it('excludes the resize handle from measurement (resize handle has data-column-id too)', () => {
    // The resize handle div has data-column-id but data-resize-handle="true";
    // it must not contribute to the natural-width measurement.
    const paneRoot = document.createElement('div');
    document.body.appendChild(paneRoot);
    makeHeader(paneRoot, 'name');
    makeCell(paneRoot, 'name', 0);

    const handle = document.createElement('div');
    handle.setAttribute('data-column-id', 'name');
    handle.setAttribute('data-resize-handle', 'true');
    paneRoot.appendChild(handle);
    rectRegistry['name::handle-should-not-be-read'] = 9999;

    setHeaderRect('name', 100);
    setRect('name', 0, 120);

    const result = measureColumnNaturalWidth(paneRoot, 'name', null);
    // Handle is excluded; max(header, body) = max(100, 120) = 120.
    expect(result).toBe(120);
    document.body.removeChild(paneRoot);
  });
});
