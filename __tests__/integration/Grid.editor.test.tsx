import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act, screen, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

/**
 * Integration coverage for the editor decoupling.
 * Read view follows editor type (not formatType);
 * unrecognized values render unchecked; cross-type editor (string column
 * with checkbox editor) works end-to-end.
 */
describe('Editor decoupling — `meta.editor`', () => {
  type Row = { id: number; flag: any; status: string };

  function getCellValue(rows: Row[]) {
    return (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId];
  }

  describe('Checkbox read view (default boolean editor)', () => {
    it('renders checkbox CHECKED for cell value matching checkedValue', () => {
      const rows: Row[] = [{ id: 1, flag: true, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' } },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="flag"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(true);
    });

    it('renders checkbox UNCHECKED for cell value matching uncheckedValue', () => {
      const rows: Row[] = [{ id: 1, flag: false, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' } },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="flag"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(false);
    });

    it('renders an UNCHECKED checkbox for value matching neither checkedValue nor uncheckedValue', () => {
      // When editor is checkbox, out-of-spec values render as an unticked checkbox
      // with no raw-text fallback and no third state.
      const rows: Row[] = [{ id: 1, flag: 1, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' } },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cell = document.querySelector(
        '.gf-non-virtual-body [data-column-id="flag"]'
      );
      const cb = cell?.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb).toHaveAttribute('aria-label', 'Unchecked');
      expect(cb.checked).toBe(false);
      expect(cb.indeterminate).toBe(false);
      // An out-of-spec value is unticked, no third state.
      expect(cell?.querySelector('.gf-cell-invalid')).not.toBeInTheDocument();
    });
  });

  describe('Editor override: boolean → text', () => {
    it('boolean format with editor: "text" renders text in read view (no checkbox)', () => {
      const rows: Row[] = [{ id: 1, flag: true, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' }, editor: 'text' },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cell = document.querySelector(
        '.gf-non-virtual-body [data-column-id="flag"]'
      );
      expect(cell?.querySelector('input[type="checkbox"]')).toBeNull();
      // Boolean format's display formatter should render "true" for true.
      expect(cell?.textContent?.toLowerCase()).toContain('true');
    });
  });

  describe('Editor override: string → checkbox with custom values', () => {
    function renderStringCheckboxGrid(
      initialStatus: string,
      caseSensitive = true,
      onCellChange?: (...args: any[]) => void
    ) {
      const rows: Row[] = [{ id: 1, flag: false, status: initialStatus }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'status',
          accessorKey: 'status',
          header: 'Status',
          size: 80,
          meta: {
            editor: {
              type: 'checkbox',
              checkedValue: 'Y',
              uncheckedValue: 'N',
              caseSensitive,
            },
          },
        },
      ];
      const handleChange = onCellChange ?? vi.fn();
      const result = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={handleChange}
          config={{
            editing: {
              enabled: true,
              mode: 'inline',
              activation: ['double-click', 'enter', 'typing'],
            },
          }}
          isCellEditable={() => true}
        />
      );
      return { ...result, onCellChange: handleChange, rows };
    }

    it('string column with checkbox editor renders checkbox CHECKED when value === checkedValue', () => {
      renderStringCheckboxGrid('Y');
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(true);
    });

    it('string column with checkbox editor renders checkbox UNCHECKED when value === uncheckedValue', () => {
      renderStringCheckboxGrid('N');
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(false);
    });

    it('string column with checkbox editor renders an UNCHECKED checkbox for unrecognized value', () => {
      renderStringCheckboxGrid('maybe');
      const cell = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"]'
      );
      const cb = cell?.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(false);
      expect(cb.indeterminate).toBe(false);
      expect(cell?.querySelector('.gf-cell-invalid')).not.toBeInTheDocument();
    });

    it('caseSensitive: false matches lowercase value to uppercase checkedValue', () => {
      renderStringCheckboxGrid('y', false);
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.checked).toBe(true);
    });

    it('toggle on emits configured checkedValue (not raw boolean true)', () => {
      const onCellChange = vi.fn();
      renderStringCheckboxGrid('N', true, onCellChange);
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      act(() => {
        fireEvent.click(cb);
      });
      // Toggle on → write 'Y' (configured checkedValue), not `true`.
      expect(onCellChange).toHaveBeenCalledWith(0, 'status', 'Y', expect.anything());
    });

    it('toggle off emits configured uncheckedValue (not raw boolean false)', () => {
      const onCellChange = vi.fn();
      renderStringCheckboxGrid('Y', true, onCellChange);
      const cb = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      act(() => {
        fireEvent.click(cb);
      });
      // Toggle off → write 'N' (configured uncheckedValue), not `false`.
      expect(onCellChange).toHaveBeenCalledWith(0, 'status', 'N', expect.anything());
    });
  });

  describe('Read-view precedence: editor wins over format preset', () => {
    it('checkbox editor wins over badge preset for matched values (renders checkbox, not badge)', () => {
      // When editor is checkbox AND value
      // matches checkedValue/uncheckedValue, render checkbox even if formatPreset is 'badge'.
      const rows: Row[] = [{ id: 1, flag: false, status: 'active' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'status',
          accessorKey: 'status',
          header: 'Status',
          size: 120,
          meta: {
            formatPreset: 'badge',
            formatOptions: { badges: { active: { label: 'Active', variant: 'success' } } },
            editor: { type: 'checkbox', checkedValue: 'active', uncheckedValue: 'inactive' },
          },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cell = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"]'
      );
      // Checkbox should render (editor wins).
      expect(cell?.querySelector('input[type="checkbox"]')).toBeInTheDocument();
      // Badge should NOT render.
      expect(cell?.querySelector('.gf-badge')).toBeNull();
    });

    it('boolean column with editor: "text" blocks invalid commit with built-in validator', async () => {
      // When format.type is boolean and the
      // editor is overridden to text, typed garbage like 'aref' is preserved by the
      // parser as a string, then the auto-attached `booleanValueValidator` blocks the
      // commit with "Value must be true or false". Editor stays open.
      const rows: Row[] = [{ id: 1, flag: false, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' }, editor: 'text' },
        },
      ];
      const onCellChange = vi.fn();
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={onCellChange}
          config={{
            editing: {
              enabled: true,
              mode: 'inline',
              activation: ['double-click', 'enter', 'typing'],
            },
          }}
          isCellEditable={() => true}
        />
      );
      const cell = container.querySelector(
        '[data-row-index="0"][data-column-id="flag"] .gf-cell'
      ) as HTMLElement;
      act(() => {
        fireEvent.doubleClick(cell);
      });
      const input = container.querySelector(
        '[data-row-index="0"][data-column-id="flag"] input'
      ) as HTMLInputElement;
      expect(input).toBeInTheDocument();
      act(() => {
        fireEvent.change(input, { target: { value: 'aref' } });
        fireEvent.keyDown(input, { key: 'Enter' });
      });
      await waitFor(() => {
        expect(screen.getByText('Value must be true or false')).toBeInTheDocument();
      });
      // Commit was blocked.
      expect(onCellChange).not.toHaveBeenCalledWith(0, 'flag', expect.anything(), expect.anything());
    });

    it('boolean column with editor: "text" allows valid recognized input', async () => {
      // Sanity check that the validator does not over-fire — typing 'yes' commits as `true`.
      const rows: Row[] = [{ id: 1, flag: false, status: '' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'flag',
          accessorKey: 'flag',
          header: 'Flag',
          size: 80,
          meta: { format: { type: 'boolean' }, editor: 'text' },
        },
      ];
      const onCellChange = vi.fn();
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={onCellChange}
          config={{
            editing: {
              enabled: true,
              mode: 'inline',
              activation: ['double-click', 'enter', 'typing'],
            },
          }}
          isCellEditable={() => true}
        />
      );
      const cell = container.querySelector(
        '[data-row-index="0"][data-column-id="flag"] .gf-cell'
      ) as HTMLElement;
      act(() => {
        fireEvent.doubleClick(cell);
      });
      const input = container.querySelector(
        '[data-row-index="0"][data-column-id="flag"] input'
      ) as HTMLInputElement;
      act(() => {
        fireEvent.change(input, { target: { value: 'yes' } });
        fireEvent.keyDown(input, { key: 'Enter' });
      });
      // The boolean parser converts 'yes' → true; validator accepts true; commit fires.
      await waitFor(() => {
        expect(onCellChange).toHaveBeenCalledWith(0, 'flag', true, expect.anything());
      });
    });

    it('clicking the unticked out-of-spec checkbox commits checkedValue (toggles invalid → valid)', () => {
      // The out-of-spec checkbox shows unticked and is interactive in
      // editable cells. First click commits checkedValue. This is the user path "how to
      // make invalid values true or false" without entering edit mode.
      const rows: Row[] = [{ id: 1, flag: false, status: 'pending' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'status',
          accessorKey: 'status',
          header: 'Status',
          size: 120,
          meta: {
            editor: { type: 'checkbox', checkedValue: 'active', uncheckedValue: 'inactive' },
          },
        },
      ];
      const onCellChange = vi.fn();
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={onCellChange}
          config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click'] } }}
          isCellEditable={() => true}
        />
      );
      const cb = container.querySelector(
        '[data-row-index="0"][data-column-id="status"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(cb.indeterminate).toBe(false);
      expect(cb.checked).toBe(false);
      act(() => {
        fireEvent.click(cb);
      });
      // The out-of-spec value shows unticked; the first click commits checkedValue.
      expect(onCellChange).toHaveBeenCalledWith(0, 'status', 'active', expect.anything());
    });

    it('checkbox editor wins over badge preset for unmatched values too (unticked state)', () => {
      // Editor wins over badge in both states. For unmatched values an unticked
      // checkbox renders; badge does NOT take the slot.
      const rows: Row[] = [{ id: 1, flag: false, status: 'pending' }];
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
        {
          id: 'status',
          accessorKey: 'status',
          header: 'Status',
          size: 120,
          meta: {
            formatPreset: 'badge',
            formatOptions: {
              badges: { pending: { label: 'Pending', variant: 'warning' } },
            },
            editor: { type: 'checkbox', checkedValue: 'active', uncheckedValue: 'inactive' },
          },
        },
      ];
      render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
        />
      );
      const cell = document.querySelector(
        '.gf-non-virtual-body [data-column-id="status"]'
      );
      const cb = cell?.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(cb).toBeInTheDocument();
      expect(cb.indeterminate).toBe(false);
      expect(cb.checked).toBe(false);
      expect(cell?.querySelector('.gf-cell-invalid')).not.toBeInTheDocument();
      // Badge does NOT render; checkbox wins in both states.
      expect(cell?.querySelector('.gf-badge')).toBeNull();
    });
  });
});
