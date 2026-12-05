import type {
  CellTypeMeta,
  CheckboxEditorConfig,
  EditorBuiltinId,
  EditorDescriptor,
} from './contracts';

const DEFAULT_CHECKBOX_DESCRIPTOR: CheckboxEditorConfig = {
  type: 'checkbox',
  checkedValue: true,
  uncheckedValue: false,
  caseSensitive: true,
};

/**
 * Resolves the editor for a column. Returns a fully-defaulted descriptor:
 *
 * 1. If `meta.editor` is set, normalize it (shorthand → descriptor) and fill defaults.
 * 2. Otherwise, derive the default from `meta.format.type`:
 *    - `'boolean'` → `'checkbox'` with default `checkedValue: true, uncheckedValue: false`.
 *    - `'date' | 'datetime' | 'time'` → matches.
 *    - anything else (or undefined) → `'text'`.
 */
export function resolveColumnEditor(meta: CellTypeMeta | undefined): EditorDescriptor {
  const explicit = meta?.editor;
  if (explicit !== undefined) {
    return normalizeEditor(explicit);
  }
  const formatType = meta?.format?.type;
  if (formatType === 'boolean') return { ...DEFAULT_CHECKBOX_DESCRIPTOR };
  if (formatType === 'date' || formatType === 'datetime' || formatType === 'time') {
    return { type: formatType };
  }
  return { type: 'text' };
}

function normalizeEditor(config: EditorBuiltinId | EditorDescriptor): EditorDescriptor {
  if (typeof config === 'string') {
    if (config === 'checkbox') return { ...DEFAULT_CHECKBOX_DESCRIPTOR };
    return { type: config };
  }
  if (config.type === 'checkbox') {
    return {
      type: 'checkbox',
      checkedValue: config.checkedValue !== undefined ? config.checkedValue : true,
      uncheckedValue: config.uncheckedValue !== undefined ? config.uncheckedValue : false,
      caseSensitive: config.caseSensitive !== false,
    };
  }
  return config;
}

/**
 * Returns true when the cell value matches the configured `checkedValue` per the
 * editor config's matching rule. `caseSensitive: false` only affects string-string
 * comparisons; non-string values are always strict-equality.
 */
export function isChecked(cellValue: unknown, config: CheckboxEditorConfig): boolean {
  return matches(cellValue, config.checkedValue, config.caseSensitive !== false);
}

/**
 * Returns true when the cell value matches the configured `uncheckedValue` per the
 * editor config's matching rule. Symmetric to `isChecked`.
 */
export function isUnchecked(cellValue: unknown, config: CheckboxEditorConfig): boolean {
  return matches(cellValue, config.uncheckedValue, config.caseSensitive !== false);
}

function matches(cellValue: unknown, configuredValue: unknown, caseSensitive: boolean): boolean {
  if (!caseSensitive && typeof cellValue === 'string' && typeof configuredValue === 'string') {
    return cellValue.toLowerCase() === configuredValue.toLowerCase();
  }
  return cellValue === configuredValue;
}
