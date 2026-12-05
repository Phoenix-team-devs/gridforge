/**
 * Per-operator phrasing of `gridMessages.filterApplied` + the new popover
 * open/close templates introduced by the advanced-filtering spec.
 *
 * Operator-aware language; 17-operator table verbatim.
 */
import { describe, it, expect } from 'vitest';
import { gridMessages, describeFeature } from '../gridMessages';
// Side-effect import — registers the v1 built-ins so the custom-operator
// fall-through path resolves an OperatorDefinition.label.
import '@gridforge/core/filtering';
import { defineOperator } from '@gridforge/core/filtering';

describe('gridMessages.filterApplied — operator-aware per-operator phrasing', () => {
  it('contains → quoted value', () => {
    expect(gridMessages.filterApplied('Name', 'contains', 'foo', 12)).toBe(
      "Filtered Name contains 'foo', 12 rows"
    );
  });

  it('not-contains → quoted value, "does not contain"', () => {
    expect(gridMessages.filterApplied('Name', 'not-contains', 'foo', 88)).toBe(
      "Filtered Name does not contain 'foo', 88 rows"
    );
  });

  it('equals (text) → quoted', () => {
    expect(gridMessages.filterApplied('Name', 'equals', 'foo', 3)).toBe(
      "Filtered Name equals 'foo', 3 rows"
    );
  });

  it('not-equals (text) → quoted, "does not equal"', () => {
    expect(gridMessages.filterApplied('Name', 'not-equals', 'foo', 97)).toBe(
      "Filtered Name does not equal 'foo', 97 rows"
    );
  });

  it('starts-with → quoted', () => {
    expect(gridMessages.filterApplied('Name', 'starts-with', 'fo', 15)).toBe(
      "Filtered Name starts with 'fo', 15 rows"
    );
  });

  it('ends-with → quoted', () => {
    expect(gridMessages.filterApplied('Name', 'ends-with', 'oo', 10)).toBe(
      "Filtered Name ends with 'oo', 10 rows"
    );
  });

  it('equals (number) → unquoted', () => {
    expect(gridMessages.filterApplied('Amount', 'equals', 100, 5)).toBe(
      'Filtered Amount equals 100, 5 rows'
    );
  });

  it('not-equals (number) → unquoted', () => {
    expect(gridMessages.filterApplied('Amount', 'not-equals', 100, 95)).toBe(
      'Filtered Amount does not equal 100, 95 rows'
    );
  });

  it('gt → unquoted "greater than"', () => {
    expect(gridMessages.filterApplied('Amount', 'gt', 100, 30)).toBe(
      'Filtered Amount greater than 100, 30 rows'
    );
  });

  it('gte → "greater than or equal to"', () => {
    expect(gridMessages.filterApplied('Amount', 'gte', 100, 31)).toBe(
      'Filtered Amount greater than or equal to 100, 31 rows'
    );
  });

  it('lt → "less than"', () => {
    expect(gridMessages.filterApplied('Amount', 'lt', 100, 70)).toBe(
      'Filtered Amount less than 100, 70 rows'
    );
  });

  it('lte → "less than or equal to"', () => {
    expect(gridMessages.filterApplied('Amount', 'lte', 100, 71)).toBe(
      'Filtered Amount less than or equal to 100, 71 rows'
    );
  });

  it('before → "before [value]"', () => {
    expect(gridMessages.filterApplied('Date', 'before', '2026-01-01', 30)).toBe(
      'Filtered Date before 2026-01-01, 30 rows'
    );
  });

  it('after → "after [value]"', () => {
    expect(gridMessages.filterApplied('Date', 'after', '2026-01-01', 71)).toBe(
      'Filtered Date after 2026-01-01, 71 rows'
    );
  });

  it('between → two-value tuple, no quotes', () => {
    expect(
      gridMessages.filterApplied('Amount', 'between', [10, 100], 50)
    ).toBe('Filtered Amount between 10 and 100, 50 rows');
  });

  it('is-empty → "is empty" (no value token)', () => {
    expect(gridMessages.filterApplied('Description', 'is-empty', null, 8)).toBe(
      'Filtered Description is empty, 8 rows'
    );
  });

  it('is-not-empty → "is not empty" (no value token)', () => {
    expect(
      gridMessages.filterApplied('Description', 'is-not-empty', null, 92)
    ).toBe('Filtered Description is not empty, 92 rows');
  });

  it('singular row form when rowCount === 1', () => {
    expect(gridMessages.filterApplied('Name', 'contains', 'foo', 1)).toBe(
      "Filtered Name contains 'foo', 1 row"
    );
  });

  it('custom operator falls back to OperatorDefinition.label', () => {
    const key = `customLabel-${Math.random().toString(36).slice(2)}`;
    defineOperator({
      key,
      label: 'Fuzzy-matches',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: () => true,
    });
    expect(gridMessages.filterApplied('Name', key, 'foo', 7)).toBe(
      "Filtered Name Fuzzy-matches 'foo', 7 rows"
    );
  });
});

describe('gridMessages.filterPopoverOpened / Closed', () => {
  it('filterPopoverOpened returns "Filter for [column] opened"', () => {
    expect(gridMessages.filterPopoverOpened('Name')).toBe('Filter for Name opened');
  });

  it('filterPopoverClosed returns "Filter for [column] closed"', () => {
    expect(gridMessages.filterPopoverClosed('Name')).toBe('Filter for Name closed');
  });
});

/**
 * Custom theme tokens are Community and ungated. The `theme.customTokens`
 * key is retired with its friendly name and the TEAM_VIOLATION_KEYS phrasing: every key now
 * announces `<friendly name> requires a Pro license`, and none says "Team".
 */
describe('featureViolation never uses Team phrasing; theme.customTokens has no friendly name', () => {
  const KEYS = [
    'columns.pinned',
    'selection.cell.multi',
    'headerFilter',
    'contextMenu',
    'validation.row',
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
    'conditionalFormatting',
    'conditionalFormatting.excelParity',
    'theme.customTokens',
  ];

  it.each(KEYS)("featureViolation('%s') ends with ' requires a Pro license' and does not contain Team", (key) => {
    const msg = gridMessages.featureViolation(key);
    expect(msg.endsWith(' requires a Pro license')).toBe(true);
    expect(msg).not.toContain('Team');
  });

  it("describeFeature('theme.customTokens') falls through to the raw key", () => {
    expect(describeFeature('theme.customTokens')).toBe('theme.customTokens');
  });

  it('keeps the Pro phrasing for other (Pro-tier) violation keys', () => {
    expect(gridMessages.featureViolation('headerFilter')).toBe(
      'Header filter requires a Pro license'
    );
    expect(gridMessages.featureViolation('conditionalFormatting')).toBe(
      'Conditional formatting requires a Pro license'
    );
  });
});
