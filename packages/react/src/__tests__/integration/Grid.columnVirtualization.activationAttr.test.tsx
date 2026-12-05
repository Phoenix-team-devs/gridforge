/**
 * `activationColumnCount` looked dead: with 10 columns every threshold produced the
 * same picture, because when all columns fit in the viewport the window covers all of them and
 * activation has no visible effect. The container now carries
 * `data-column-virtualization="active" | "inactive"` so the gate is observable.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

interface Row {
  id: number;
  [k: string]: number | string;
}

const COLS = 10;
const columns: GridColumn<Row>[] = Array.from({ length: COLS }, (_, i) => ({
  id: `c${i}`,
  accessorKey: `c${i}`,
  header: `Col ${i}`,
  size: 120,
}));
const rows: Row[] = Array.from({ length: 5 }, (_, r) => {
  const row: Row = { id: r };
  for (let c = 0; c < COLS; c++) row[`c${c}`] = `r${r}c${c}`;
  return row;
});

function attrFor(cv: GridConfig['columnVirtualization']): string | null {
  const { container } = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => (rows[r] as any)[c]}
      onCellChange={() => {}}
      config={{ columnVirtualization: cv }}
      style={{ width: 900, height: 300 }}
    />
  );
  return container.querySelector('.gf-container')!.getAttribute('data-column-virtualization');
}

describe('data-column-virtualization reflects the activation gate', () => {
  it('threshold below the column count → active', () => {
    expect(attrFor({ activationColumnCount: 4 })).toBe('active');
  });

  it('threshold above the column count → inactive', () => {
    expect(attrFor({ activationColumnCount: 20 })).toBe('inactive');
  });

  it('explicit enabled: false wins over a met threshold', () => {
    expect(attrFor({ enabled: false, activationColumnCount: 4 })).toBe('inactive');
  });

  it('explicit enabled: true is still threshold-gated (types.ts contract)', () => {
    expect(attrFor({ enabled: true, activationColumnCount: 50 })).toBe('inactive');
  });

  it('a non-positive threshold disables the gate', () => {
    expect(attrFor({ enabled: true, activationColumnCount: 0 })).toBe('active');
  });
});
