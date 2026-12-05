import { describe, it, expect } from 'vitest';
import { resolveEffectiveTextOverflow } from '@gridforge/react-core';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

describe('resolveEffectiveTextOverflow', () => {
  const col = (meta?: GridColumn<any>['meta']): GridColumn<any> => ({
    id: 'c',
    accessorKey: 'c',
    header: 'H',
    meta,
  });

  it('defaults to truncate when unset', () => {
    expect(resolveEffectiveTextOverflow('cell', col(), undefined)).toBe('truncate');
    expect(resolveEffectiveTextOverflow('header', col(), {})).toBe('truncate');
  });

  it('uses grid config when column omits override', () => {
    const config: GridConfig = { textOverflow: { cell: 'wrap', header: 'wrap' } };
    expect(resolveEffectiveTextOverflow('cell', col(), config)).toBe('wrap');
    expect(resolveEffectiveTextOverflow('header', col(), config)).toBe('wrap');
  });

  it('per-column meta beats grid for each axis independently', () => {
    const config: GridConfig = { textOverflow: { cell: 'wrap', header: 'wrap' } };
    expect(
      resolveEffectiveTextOverflow('cell', col({ textOverflow: { cell: 'truncate' } }), config)
    ).toBe('truncate');
    expect(
      resolveEffectiveTextOverflow('header', col({ textOverflow: { header: 'truncate' } }), config)
    ).toBe('truncate');
    expect(
      resolveEffectiveTextOverflow('cell', col({ textOverflow: { header: 'truncate' } }), config)
    ).toBe('wrap');
    expect(
      resolveEffectiveTextOverflow('header', col({ textOverflow: { cell: 'truncate' } }), config)
    ).toBe('wrap');
  });
});
