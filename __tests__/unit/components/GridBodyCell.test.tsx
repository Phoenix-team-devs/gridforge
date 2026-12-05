import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { GridBodyCell } from '../../../packages/react/src/components/GridBodyCell';

// Minimal engine state/commands stubs
const engineState = {
  editingCell: null,
  isEditing: false,
  validationError: null,
  rangeSelection: null,
  isSelecting: false,
  getFocusedCell: () => null,
  getEditValue: () => '',
  getEditInitialBuffer: () => '',
  isCellChanged: () => false,
  getSelectedCells: () => [],
};

let nextInteractionId = 0;
const getNextInteractionId = () => ++nextInteractionId;

const engineCommands = {
  startEdit: vi.fn(),
  cancelEdit: vi.fn(),
  commitEdit: vi.fn(),
  updateEditValue: vi.fn(),
  syncEditValueRef: vi.fn(),
  focusCell: vi.fn(),
  clearSelection: vi.fn(),
    startRangeSelection: vi.fn(),
    updateRangeSelection: vi.fn(),
    setCellRangeRectangle: vi.fn(),
  endRangeSelection: vi.fn(),
  addChangedCell: vi.fn(),
  clearChangedCells: vi.fn(),
  removeChangedCell: vi.fn(),
  navigate: vi.fn(),
  navigateByEnter: vi.fn(),
  navigateByTab: vi.fn(),
  isCellInRange: () => false,
};

const cell: any = {
  id: 'row-0-col-a',
  column: { id: 'a', getSize: () => 100, columnDef: { cell: () => 'A' } },
  getContext: () => ({}),
};

describe('GridBodyCell activation', () => {
  it('double-click does not start edit when activation is not provided', () => {
    const onStartEdit = vi.fn();
    const { getByText } = render(
      <table>
        <tbody>
          <tr>
            <GridBodyCell
              as="td"
              cell={cell}
              rowIndex={0}
              columnId="a"
              globalColIdx={0}
              size={100}
              engineState={engineState as any}
              engineCommands={engineCommands as any}
              config={{ editing: { enabled: true } } as any}
              isCellEditable={() => true}
              rowOriginal={{}}
              onCellMouseDown={vi.fn()}
              onFocusCell={vi.fn()}
              onStartEdit={onStartEdit}
              getNextInteractionId={getNextInteractionId}
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(getByText('A'));
    expect(onStartEdit).not.toHaveBeenCalled();
  });

  it('double-click starts edit when activation includes double-click', () => {
    const onStartEdit = vi.fn();
    const { getByText } = render(
      <table>
        <tbody>
          <tr>
            <GridBodyCell
              as="td"
              cell={cell}
              rowIndex={0}
              columnId="a"
              globalColIdx={0}
              size={100}
              engineState={engineState as any}
              engineCommands={engineCommands as any}
              config={{ editing: { enabled: true } } as any}
              isCellEditable={() => true}
              rowOriginal={{}}
              onCellMouseDown={vi.fn()}
              onFocusCell={vi.fn()}
              onStartEdit={onStartEdit}
              getNextInteractionId={getNextInteractionId}
              editingActivation={['double-click']}
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(getByText('A'));
    expect(onStartEdit).toHaveBeenCalledWith(0, 'a');
  });

  it('single-click does not start edit when activation excludes single-click', () => {
    const onStartEdit = vi.fn();
    const { getByText } = render(
      <table>
        <tbody>
          <tr>
            <GridBodyCell
              as="td"
              cell={cell}
              rowIndex={0}
              columnId="a"
              globalColIdx={0}
              size={100}
              engineState={engineState as any}
              engineCommands={engineCommands as any}
              config={{ editing: { enabled: true } } as any}
              isCellEditable={() => true}
              rowOriginal={{}}
              onCellMouseDown={vi.fn()}
              onFocusCell={vi.fn()}
              onStartEdit={onStartEdit}
              getNextInteractionId={getNextInteractionId}
              editingActivation={['double-click']}
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.click(getByText('A'));
    expect(onStartEdit).not.toHaveBeenCalled();
  });

  it('single-click starts edit when activation includes single-click', () => {
    const onStartEdit = vi.fn();
    const { getByText } = render(
      <table>
        <tbody>
          <tr>
            <GridBodyCell
              as="td"
              cell={cell}
              rowIndex={0}
              columnId="a"
              globalColIdx={0}
              size={100}
              engineState={engineState as any}
              engineCommands={engineCommands as any}
              config={{ editing: { enabled: true } } as any}
              isCellEditable={() => true}
              rowOriginal={{}}
              onCellMouseDown={vi.fn()}
              onFocusCell={vi.fn()}
              onStartEdit={onStartEdit}
              getNextInteractionId={getNextInteractionId}
              editingActivation={['single-click']}
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.mouseDown(getByText('A'), { button: 0, detail: 1 });
    expect(onStartEdit).toHaveBeenCalledWith(0, 'a', expect.any(Number));
  });

  it('single-click edit path calls onClearSelectionBeforeEdit then onCellMouseDown then onStartEdit', () => {
    const onClearSelectionBeforeEdit = vi.fn();
    const onCellMouseDown = vi.fn();
    const onStartEdit = vi.fn();
    const { getByText } = render(
      <table>
        <tbody>
          <tr>
            <GridBodyCell
              as="td"
              cell={cell}
              rowIndex={0}
              columnId="a"
              globalColIdx={0}
              size={100}
              engineState={engineState as any}
              engineCommands={engineCommands as any}
              config={{ editing: { enabled: true } } as any}
              isCellEditable={() => true}
              rowOriginal={{}}
              onCellMouseDown={onCellMouseDown}
              onFocusCell={vi.fn()}
              onClearSelectionBeforeEdit={onClearSelectionBeforeEdit}
              onStartEdit={onStartEdit}
              getNextInteractionId={getNextInteractionId}
              editingActivation={['single-click']}
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.mouseDown(getByText('A'), { button: 0, detail: 1 });

    expect(onClearSelectionBeforeEdit).toHaveBeenCalledTimes(1);
    expect(onCellMouseDown).toHaveBeenCalledTimes(1);
    expect(onStartEdit).toHaveBeenCalledTimes(1);
    const clearOrder = onClearSelectionBeforeEdit.mock.invocationCallOrder[0];
    const mousedownOrder = onCellMouseDown.mock.invocationCallOrder[0];
    const startEditOrder = onStartEdit.mock.invocationCallOrder[0];
    expect(clearOrder).toBeLessThan(mousedownOrder);
    expect(mousedownOrder).toBeLessThan(startEditOrder);
  });
});


