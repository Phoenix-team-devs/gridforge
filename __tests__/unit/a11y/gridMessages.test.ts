/**
 * Coverage for the feature-names map:
 * every violation key the codebase fires through `setFeatureViolation` resolves
 * to a friendly name in `gridMessages.featureViolation(key)` — not the raw key.
 *
 * This is the regression test for the grid-messages feature-names map drifting from the fired keys.
 */
import { describe, it, expect } from 'vitest';
import { gridMessages } from '@gridforge/react/a11y/gridMessages';

/**
 * Source of truth: every key fired through `setFeatureViolation` in the
 * codebase. This list must mirror the KEYS in
 * `packages/react/src/hooks/useLicenseViolations.ts`. If a new gate is added
 * there, this set must grow alongside.
 */
const FIRED_VIOLATION_KEYS = [
  // Existing canonical-hook gates (4; `columns.pinned` retired)
  'selection.cell.multi',
  'headerFilter',
  'contextMenu',
  'validation.row',
  // Consolidations + new gates (12, including the aggregation key)
  'format.preset',
  'theme.excel',
  'theme.finance',
  'theme.minimalPro',
  'clipboard.paste',
  'clipboard.cut',
  'export.xlsx',
  'export.pdf',
  'plugins',
  'formulas',
  'fillHandle',
  'aggregation',
  // Conditional formatting (both keys sweep at Phase B).
  'conditionalFormatting',
  'conditionalFormatting.excelParity',
] as const;

describe('gridMessages.featureNames regression', () => {
  it('every fired violation key resolves to a friendly name (not the raw key)', () => {
    expect(FIRED_VIOLATION_KEYS).toHaveLength(18);
    for (const key of FIRED_VIOLATION_KEYS) {
      const message = gridMessages.featureViolation(key);
      // Friendly form is `<Friendly Name> requires a Pro license`.
      // Raw fallback would be `<key> requires a Pro license`.
      expect(
        message,
        `featureNames missing entry for fired key '${key}'`
      ).not.toBe(`${key} requires a Pro license`);
      expect(message).toMatch(/ requires a Pro license$/);
    }
  });

  it('each fired key produces a distinct friendly-name announcement (no friendly-name aliasing)', () => {
    const messages = FIRED_VIOLATION_KEYS.map((k) => gridMessages.featureViolation(k));
    const unique = new Set(messages);
    expect(unique.size).toBe(messages.length);
  });

  it('preserves fall-through behavior for genuinely unknown keys (third-party plugin gates)', () => {
    // A consumer-defined custom key not in the map should fall through to the
    // raw key per the documented contract (so consumer-defined keys remain
    // functional).
    const customKey = 'thirdparty.custom.gate';
    expect(gridMessages.featureViolation(customKey)).toBe(
      `${customKey} requires a Pro license`
    );
  });

  it('explicit per-key friendly-name spot-checks (canonical naming verified)', () => {
    expect(gridMessages.featureViolation('selection.cell.multi')).toBe(
      'Cell range selection requires a Pro license'
    );
    expect(gridMessages.featureViolation('headerFilter')).toBe(
      'Header filter requires a Pro license'
    );
    expect(gridMessages.featureViolation('contextMenu')).toBe(
      'Right-click menu requires a Pro license'
    );
    expect(gridMessages.featureViolation('validation.row')).toBe(
      'Row validation requires a Pro license'
    );
    expect(gridMessages.featureViolation('clipboard.paste')).toBe(
      'Paste requires a Pro license'
    );
    expect(gridMessages.featureViolation('clipboard.cut')).toBe(
      'Cut requires a Pro license'
    );
    expect(gridMessages.featureViolation('format.preset')).toBe(
      'Format presets requires a Pro license'
    );
    expect(gridMessages.featureViolation('theme.excel')).toBe(
      'Excel theme requires a Pro license'
    );
    expect(gridMessages.featureViolation('theme.finance')).toBe(
      'Finance theme requires a Pro license'
    );
    expect(gridMessages.featureViolation('theme.minimalPro')).toBe(
      'Pro minimal theme requires a Pro license'
    );
    expect(gridMessages.featureViolation('export.xlsx')).toBe(
      'Excel export requires a Pro license'
    );
    expect(gridMessages.featureViolation('export.pdf')).toBe(
      'PDF export requires a Pro license'
    );
    expect(gridMessages.featureViolation('plugins')).toBe(
      'Plugin extension API requires a Pro license'
    );
    expect(gridMessages.featureViolation('formulas')).toBe(
      'Formulas requires a Pro license'
    );
    expect(gridMessages.featureViolation('fillHandle')).toBe(
      'Fill handle requires a Pro license'
    );
    expect(gridMessages.featureViolation('aggregation')).toBe(
      'Aggregation requires a Pro license'
    );
    expect(gridMessages.featureViolation('conditionalFormatting')).toBe(
      'Conditional formatting requires a Pro license'
    );
    expect(gridMessages.featureViolation('conditionalFormatting.excelParity')).toBe(
      'Conditional formatting (Excel parity) requires a Pro license'
    );
  });
});

// Fill announcement wording, shared by the drag and the keyboard fills.
describe('gridMessages.filled', () => {
  it('names the filled count, singular for one cell', () => {
    expect(gridMessages.filled(1, 0)).toBe('Filled 1 cell');
    expect(gridMessages.filled(12, 0)).toBe('Filled 12 cells');
  });

  it('appends the skipped count, singular for one skipped cell', () => {
    expect(gridMessages.filled(10, 2)).toBe('Filled 10 cells; 2 cells skipped');
    expect(gridMessages.filled(3, 1)).toBe('Filled 3 cells; 1 cell skipped');
  });

  it('says "No cells filled" when every cell was skipped', () => {
    expect(gridMessages.filled(0, 3)).toBe('No cells filled; 3 cells skipped');
  });
});
