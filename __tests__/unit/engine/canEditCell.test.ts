/**
 * canEditCell: central editability rule (Option B semantics).
 */
import { describe, it, expect } from 'vitest';
import { canEditCell } from '@gridforge/react-core';

describe('canEditCell', () => {
  it('returns false when config.editing.enabled is false', () => {
    expect(canEditCell({ editing: { enabled: false } }, undefined, 0, 'id', undefined)).toBe(false);
    expect(canEditCell({ editing: { enabled: false } }, () => true, 0, 'id', undefined)).toBe(false);
  });

  it('returns false when config.editing.enabled is undefined (not strictly true)', () => {
    expect(canEditCell({}, undefined, 0, 'id', undefined)).toBe(false);
    expect(canEditCell(undefined, undefined, 0, 'id', undefined)).toBe(false);
  });

  it('returns true when editing enabled and isCellEditable is not provided', () => {
    expect(canEditCell({ editing: { enabled: true } }, undefined, 0, 'id', undefined)).toBe(true);
    expect(canEditCell({ editing: { enabled: true } }, undefined, 1, 'name', { id: 1 })).toBe(true);
  });

  it('returns true when editing enabled and predicate returns true', () => {
    const pred = (row: number, col: string) => col === 'name';
    expect(canEditCell({ editing: { enabled: true } }, pred, 0, 'name', undefined)).toBe(true);
  });

  it('returns false when editing enabled and predicate returns false', () => {
    const pred = (row: number, col: string) => col === 'name';
    expect(canEditCell({ editing: { enabled: true } }, pred, 0, 'id', undefined)).toBe(false);
  });

  it('uses rowRef when predicate accepts it', () => {
    const pred = (_row: number, _col: string, rowRef: any) => rowRef?.editable === true;
    expect(canEditCell({ editing: { enabled: true } }, pred, 0, 'id', { editable: true })).toBe(true);
    expect(canEditCell({ editing: { enabled: true } }, pred, 0, 'id', { editable: false })).toBe(false);
  });
});
