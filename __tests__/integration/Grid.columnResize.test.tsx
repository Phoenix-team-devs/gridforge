import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

/**
 * The autoSizeColumn regression test below relies on a measured natural width.
 * The autosize primitive (`measureColumnNaturalWidth`) clones body cells into
 * a detached container before reading their rects, so instance-level rect
 * mocks (`el.getBoundingClientRect = ...`) on originals do NOT survive
 * `cloneNode(true)`. The hook below installs a prototype-level override
 * keyed on `data-column-id` + `data-row-index`, which both originals and
 * clones resolve through.
 */
let rectRegistry: Record<string, number> = {};
let originalGetBoundingClientRect: typeof Element.prototype.getBoundingClientRect;

beforeEach(() => {
  rectRegistry = {};
  originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    if (this instanceof HTMLElement) {
      const cid = this.getAttribute('data-column-id');
      const rix = this.getAttribute('data-row-index');
      if (cid != null && rix != null) {
        const w = rectRegistry[`${cid}::${rix}`];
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

interface Row {
  id: number;
  name: string;
}

const columns: GridColumn<Row>[] = [
  { accessorKey: 'id', header: 'ID', size: 80 },
  { accessorKey: 'name', header: 'Name', size: 120 },
];

const rows: Row[] = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
];

const getCellValue = vi.fn((rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
});

describe('Grid column resize', () => {
  it('renders resize handles when columnResize.enabled is true', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ columnResize: { enabled: true } }}
      />
    );
    const handles = container.querySelectorAll('[data-resize-handle="true"]');
    expect(handles.length).toBe(2); // one per column
  });

  it('does not render resize handles when both enabled and autoSize are false', () => {
    // Position 2: `enabled` and `autoSize` are independent gates. The handle DOM
    // is rendered if EITHER drag-resize OR autosize is enabled. To assert no handles,
    // both must be false.
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ columnResize: { enabled: false, autoSize: false } }}
      />
    );
    const handles = container.querySelectorAll('[data-resize-handle="true"]');
    expect(handles.length).toBe(0);
  });

  it('still renders resize handles when enabled: false but autoSize: true (Position 2)', () => {
    // Position 2: dblclick autosize works without drag-resize. The handle DOM
    // must render to receive the dblclick.
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ columnResize: { enabled: false, autoSize: true } }}
      />
    );
    const handles = container.querySelectorAll('[data-resize-handle="true"]');
    expect(handles.length).toBe(2);
  });

  it('renders resize handles by default (enabled: true)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    const handles = container.querySelectorAll('[data-resize-handle="true"]');
    expect(handles.length).toBe(2);
  });

  it('layout still applies when columnResize is enabled', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          layout: { mode: 'fill-last-column' },
          columnResize: { enabled: true },
        }}
        style={{ width: 400, height: 200 }}
      />
    );
    const gridContainer = container.querySelector('.gf-container');
    expect(gridContainer).toBeInTheDocument();
    const handles = container.querySelectorAll('[data-resize-handle="true"]');
    expect(handles.length).toBe(2);
  });

  // -------------------------------------------------------------------------
  // Right-pinned column resize handle position
  // -------------------------------------------------------------------------

  it('non-pinned column resize handle is on the RIGHT edge (style.right=0)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="name"]'
    ) as HTMLElement;
    expect(handle).toBeInTheDocument();
    // Non-pinned: handle is at the right edge with conventional drag math.
    expect(handle.style.right).toBe('0px');
    expect(handle.style.left).toBe('');
  });

  it('right-pinned column resize handle flips to the LEFT edge (style.left=0)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ pinnedColumns: { right: ['name'] } }}
      />
    );
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="name"]'
    ) as HTMLElement;
    expect(handle).toBeInTheDocument();
    // Right-pinned: handle is at the left edge — the boundary where the pinned pane meets center.
    // Drag-left grows the column leftward (consumes center space); drag-right shrinks it.
    expect(handle.style.left).toBe('0px');
    expect(handle.style.right).toBe('');
  });

  it('left-pinned column resize handle stays on the RIGHT edge (only right-pinned flips)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ pinnedColumns: { left: ['id'] } }}
      />
    );
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="id"]'
    ) as HTMLElement;
    expect(handle).toBeInTheDocument();
    // Left-pinned: handle is still on the right edge (consistent with non-pinned semantics).
    expect(handle.style.right).toBe('0px');
    expect(handle.style.left).toBe('');
  });

  // -------------------------------------------------------------------------
  // Resize on a sortable column must NOT trigger sort
  // -------------------------------------------------------------------------

  it('clicking the resize handle on a sortable column does NOT toggle sort', () => {
    // Build columns with the FIRST column sortable + resizable.
    const sortableColumns: GridColumn<Row>[] = [
      { accessorKey: 'id', header: 'ID', size: 80, sortable: true },
      { accessorKey: 'name', header: 'Name', size: 120 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={sortableColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );

    const sortableHeader = container.querySelector(
      '.gf-header-cell[data-column-id="id"]'
    ) as HTMLElement;
    const resizeHandle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="id"]'
    ) as HTMLElement;
    expect(sortableHeader).toBeInTheDocument();
    expect(resizeHandle).toBeInTheDocument();
    // Initial state: not sorted (no aria-sort attribute set).
    expect(sortableHeader.getAttribute('aria-sort')).toBeNull();

    // Simulate a click on the resize handle (synthesized after pointerdown+pointerup).
    // The resize handle's onClick must stopPropagation so the click does NOT bubble
    // to the parent <th>'s sort handler.
    act(() => {
      fireEvent.click(resizeHandle);
    });

    // Sort state must remain unchanged.
    expect(sortableHeader.getAttribute('aria-sort')).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Pointer-down resize behavior is unchanged when an
  // `autoSizeColumn` ref method has been added. Specifically: a pointer-down
  // resize on a column whose width was just autosized produces a delta from
  // the new override, not the original `column.size`.
  // -------------------------------------------------------------------------

  it('pointer-down resize after autoSizeColumn deltas from the autosized override, not the original size', () => {
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );

    // Mock a measured natural width of 160px on every body cell of `name`.
    // The prototype-level rect override resolves on both the original DOM
    // and the cloned wrappers used by the measurement primitive.
    const cells = container.querySelectorAll<HTMLElement>(
      '[data-column-id="name"][data-row-index]'
    );
    cells.forEach((el) => {
      if (el.classList.contains('gf-cell')) return;
      const rix = el.getAttribute('data-row-index');
      if (rix != null) rectRegistry[`name::${rix}`] = 160;
    });

    act(() => {
      ref.current!.autoSizeColumn('name');
    });

    const headerAfterAutosize = container.querySelector(
      '[data-column-id="name"]:not([data-row-index])'
    ) as HTMLElement;
    expect(headerAfterAutosize.style.width).toBe('160px');

    // Drag-resize: pointer-down on the handle, +20px movement, pointer-up.
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="name"]'
    ) as HTMLElement;
    // jsdom lacks PointerEvent, so testing-library's fireEvent.pointerDown
    // falls back to a generic Event without clientX. Dispatch a MouseEvent
    // with the `pointerdown` type instead — useColumnResize's handler reads
    // e.clientX, type-agnostic.
    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { clientX: 0, bubbles: true, cancelable: true })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 20, bubbles: true })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointerup', { clientX: 20, bubbles: true })
      );
    });

    // The new width must be the autosized value (160) + delta (20) = 180,
    // NOT the original column.size (120) + delta = 140.
    const headerAfterDrag = container.querySelector(
      '[data-column-id="name"]:not([data-row-index])'
    ) as HTMLElement;
    expect(headerAfterDrag.style.width).toBe('180px');
  });

  it('a secondary-button pointerdown on the handle starts no resize', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="name"]'
    ) as HTMLElement;
    const headerBefore = container.querySelector(
      '[data-column-id="name"]:not([data-row-index])'
    ) as HTMLElement;
    const widthBefore = headerBefore.style.width;

    // Secondary button (button: 2 — right-click, or macOS Control+click at the OS
    // level). Same MouseEvent-as-pointerdown technique as the drag test above.
    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 2, clientX: 0, bubbles: true, cancelable: true })
      );
    });
    // The pointer then moves to dismiss the context menu — this movement used to
    // be interpreted as a drag and shifted the column width.
    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, bubbles: true }));
    });
    act(() => {
      document.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, bubbles: true }));
    });

    const headerAfter = container.querySelector(
      '[data-column-id="name"]:not([data-row-index])'
    ) as HTMLElement;
    expect(headerAfter.style.width).toBe(widthBefore);

    // And the primary button still resizes (guard must not over-block).
    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 0, bubbles: true, cancelable: true })
      );
    });
    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, bubbles: true }));
    });
    act(() => {
      document.dispatchEvent(new MouseEvent('pointerup', { clientX: 20, bubbles: true }));
    });
    expect(
      (container.querySelector('[data-column-id="name"]:not([data-row-index])') as HTMLElement)
        .style.width
    ).toBe('140px'); // 120 (column.size) + 20px drag
  });

  it('macOS Control+click (button 0 + ctrlKey, then contextmenu) resizes nothing', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    const handle = container.querySelector(
      '[data-resize-handle="true"][data-column-id="name"]'
    ) as HTMLElement;
    const width = () =>
      (container.querySelector('[data-column-id="name"]:not([data-row-index])') as HTMLElement)
        .style.width;

    // Control+click on a Mac: a PRIMARY press with ctrlKey, followed by contextmenu. The
    // `button !== 0` guard cannot see it; the drag must be cancelled by the contextmenu.
    const controlClick = (fromX: number, toX: number) => {
      act(() => {
        handle.dispatchEvent(
          new MouseEvent('pointerdown', {
            button: 0,
            ctrlKey: true,
            clientX: fromX,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      act(() => {
        handle.dispatchEvent(
          new MouseEvent('contextmenu', { button: 2, ctrlKey: true, bubbles: true, cancelable: true })
        );
      });
      // Moving the pointer to dismiss the menu used to resize the column.
      act(() => {
        document.dispatchEvent(new MouseEvent('pointermove', { clientX: toX, bubbles: true }));
      });
      act(() => {
        document.dispatchEvent(new MouseEvent('pointerup', { clientX: toX, bubbles: true }));
      });
    };

    const widthBefore = width();
    controlClick(0, 40);
    expect(width()).toBe(widthBefore);

    // A left-drag still resizes, and a later Control+click keeps that resized width.
    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 0, bubbles: true, cancelable: true })
      );
    });
    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, bubbles: true }));
    });
    act(() => {
      document.dispatchEvent(new MouseEvent('pointerup', { clientX: 20, bubbles: true }));
    });
    expect(width()).toBe('140px'); // 120 (column.size) + 20px drag

    controlClick(0, 40);
    expect(width()).toBe('140px');
  });

  it('direct click on the sortable header text still toggles sort', () => {
    // Confirm the fix doesn't break sorting via header click — only the resize-handle
    // click is suppressed.
    const sortableColumns: GridColumn<Row>[] = [
      { accessorKey: 'id', header: 'ID', size: 80, sortable: true },
      { accessorKey: 'name', header: 'Name', size: 120 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={sortableColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );

    const sortableHeader = container.querySelector(
      '.gf-header-cell[data-column-id="id"]'
    ) as HTMLElement;
    expect(sortableHeader.getAttribute('aria-sort')).toBeNull();

    act(() => {
      fireEvent.click(sortableHeader);
    });

    // Header click toggles sort to ascending.
    expect(sortableHeader.getAttribute('aria-sort')).toBe('ascending');
  });
});

// ---------------------------------------------------------------------------
// CSS-only assertions (jsdom does not process external CSS,
// so we use the established pattern of static text assertion against base.css)
// ---------------------------------------------------------------------------

describe('Column header CSS affordances', () => {
  const css = (() => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { readFileSync } = require('fs');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { resolve } = require('path');
    return readFileSync(
      resolve(__dirname, '../../packages/react/src/styles/base.css'),
      'utf8'
    ) as string;
  })();

  it('resize handle has a visible affordance (::after divider line)', () => {
    // Match the .gf-column-resize-handle::after rule and confirm it has a
    // background and width (i.e. a visible vertical divider line at rest).
    const ruleMatch = css.match(
      /\.gf-column-resize-handle::after\s*\{([^}]*)\}/
    );
    expect(ruleMatch, 'expected .gf-column-resize-handle::after rule').toBeTruthy();
    const block = ruleMatch![1];
    expect(block).toMatch(/content\s*:/);
    expect(block).toMatch(/background\s*:/);
    expect(block).toMatch(/width\s*:/);
  });

  it('resize handle hover state strengthens the affordance', () => {
    const hoverMatch = css.match(
      /\.gf-column-resize-handle:hover::after\s*\{([^}]*)\}/
    );
    expect(hoverMatch, 'expected .gf-column-resize-handle:hover::after rule').toBeTruthy();
  });

  it('sortable header gets pointer cursor via .gf-header-cell-sortable class', () => {
    // Class-based hook works for both header renderers (TableHeaderRows + DivHeaderRows) —
    // the class replaces the [role='button'] selector.
    const ruleMatch = css.match(
      /\.gf-header-cell-sortable\s*\{([^}]*)\}/
    );
    expect(ruleMatch, 'expected .gf-header-cell-sortable rule').toBeTruthy();
    expect(ruleMatch![1]).toMatch(/cursor\s*:\s*pointer/);
  });

  it('TableHeaderRows path applies gf-header-cell-sortable class on sortable columns only', () => {
    // Default render uses TableHeaderRows (no pinned columns).
    // `column.sortable` defaults to true; explicit `false` opts out.
    const sortableColumns: GridColumn<Row>[] = [
      { accessorKey: 'id', header: 'ID', size: 80, sortable: true },
      { accessorKey: 'name', header: 'Name', size: 120, sortable: false },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={sortableColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    const sortableHeader = container.querySelector(
      '.gf-header-cell[data-column-id="id"]'
    );
    const nonSortableHeader = container.querySelector(
      '.gf-header-cell[data-column-id="name"]'
    );
    expect(sortableHeader?.classList.contains('gf-header-cell-sortable')).toBe(true);
    expect(nonSortableHeader?.classList.contains('gf-header-cell-sortable')).toBe(false);
  });

  it('DivHeaderRows path (pinned non-virtualized center pane) also applies the sortable class', () => {
    // Path 4 (non-virt + pinned) renders the center pane via DivHeaderRows. Before the fix
    // this path was missing the cursor (the original CSS rule keyed off role='button' which
    // DivHeaderRows never set — it uses role='columnheader' for proper ARIA semantics).
    const sortableColumns: GridColumn<Row>[] = [
      { accessorKey: 'id', header: 'ID', size: 80 },
      { accessorKey: 'name', header: 'Name', size: 120, sortable: true },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={sortableColumns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          pinnedColumns: { left: ['id'] },
          virtualization: { enabled: false }, layout: { rowHeight: 40 },
        }}
      />
    );
    // The center pane sortable column ('name') must have the class regardless of which
    // header renderer the pinned layout chose for it.
    const sortableHeader = container.querySelector(
      '.gf-header-cell[data-column-id="name"]'
    );
    expect(sortableHeader).toBeInTheDocument();
    expect(sortableHeader?.classList.contains('gf-header-cell-sortable')).toBe(true);
  });
});
