import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { GridForge, useGridContext } from '@gridforge/react';

describe('useGridContext() in an app', () => {
  it('returns the grid state and actions, and nothing about the licence watermark', () => {
    let value: ReturnType<typeof useGridContext> | undefined;
    function Reader() {
      value = useGridContext();
      return null;
    }
    render(
      <GridForge
        rows={[{ a: 1 }]}
        columns={[{ id: 'a', accessorKey: 'a', header: 'A', meta: { renderCell: () => <Reader /> } }]}
        getCellValue={() => 1}
        onCellChange={() => {}}
      />
    );
    // A key added here is new public API; `featureViolation` and its setter must not come back.
    expect(Object.keys(value!).sort()).toEqual([
      'clearEditing',
      'clearSelection',
      'config',
      'density',
      'editingCell',
      'focusedCell',
      'licenseVerifyResult',
      'rangeSelection',
      'setEditingCell',
      'setFocusedCell',
      'setRangeSelection',
      'theme',
    ]);
  });
});
