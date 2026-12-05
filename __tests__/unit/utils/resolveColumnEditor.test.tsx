import { describe, it, expect } from 'vitest';
import { resolveColumnEditor } from '@gridforge/core';

/**
 * Coverage for the editor resolver.
 * The resolver returns a fully-defaulted descriptor — consumer-set `meta.editor`
 * if present, else the default editor for `meta.format.type`.
 */
describe('resolveColumnEditor', () => {
  it('returns checkbox descriptor with full defaults for boolean format', () => {
    const result = resolveColumnEditor({ format: { type: 'boolean' } } as any);
    expect(result).toEqual({
      type: 'checkbox',
      checkedValue: true,
      uncheckedValue: false,
      caseSensitive: true,
    });
  });

  it('returns matching descriptor for date / datetime / time formats', () => {
    expect(resolveColumnEditor({ format: { type: 'date' } } as any)).toEqual({ type: 'date' });
    expect(resolveColumnEditor({ format: { type: 'datetime' } } as any)).toEqual({ type: 'datetime' });
    expect(resolveColumnEditor({ format: { type: 'time' } } as any)).toEqual({ type: 'time' });
  });

  it('returns text descriptor for non-special formats', () => {
    expect(resolveColumnEditor({ format: { type: 'text' } } as any)).toEqual({ type: 'text' });
    expect(resolveColumnEditor({ format: { type: 'number' } } as any)).toEqual({ type: 'text' });
    expect(resolveColumnEditor({ format: { type: 'currency' } } as any)).toEqual({ type: 'text' });
    expect(resolveColumnEditor({ format: { type: 'percent' } } as any)).toEqual({ type: 'text' });
    expect(resolveColumnEditor(undefined)).toEqual({ type: 'text' });
    expect(resolveColumnEditor({} as any)).toEqual({ type: 'text' });
  });

  it('explicit editor overrides default', () => {
    const result = resolveColumnEditor({
      format: { type: 'boolean' },
      editor: 'text',
    } as any);
    expect(result).toEqual({ type: 'text' });
  });

  it('shorthand string `checkbox` normalizes to descriptor with defaults', () => {
    const result = resolveColumnEditor({ editor: 'checkbox' } as any);
    expect(result).toEqual({
      type: 'checkbox',
      checkedValue: true,
      uncheckedValue: false,
      caseSensitive: true,
    });
  });

  it('descriptor checkbox config preserves consumer values + applies caseSensitive default', () => {
    const result = resolveColumnEditor({
      editor: { type: 'checkbox', checkedValue: 'Y', uncheckedValue: 'N' },
    } as any);
    expect(result).toEqual({
      type: 'checkbox',
      checkedValue: 'Y',
      uncheckedValue: 'N',
      caseSensitive: true,
    });
  });

  it('descriptor checkbox config respects explicit caseSensitive: false', () => {
    const result = resolveColumnEditor({
      editor: { type: 'checkbox', checkedValue: 'Y', uncheckedValue: 'N', caseSensitive: false },
    } as any);
    expect(result).toEqual({
      type: 'checkbox',
      checkedValue: 'Y',
      uncheckedValue: 'N',
      caseSensitive: false,
    });
  });
});
