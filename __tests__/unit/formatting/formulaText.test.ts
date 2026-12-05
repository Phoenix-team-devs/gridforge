import { describe, expect, it } from 'vitest';
import { isFormulaText } from '../../../packages/react/src/formatting/formulaText';

describe('isFormulaText', () => {
  it.each(['=A1', '  =A1', '=A1+B1', '=2024'])('is true for %j', (value) => {
    expect(isFormulaText(value)).toBe(true);
  });

  it.each([['A=1'], [''], [null], [undefined], [3], ['#ERROR'], ['#CIRC']])(
    'is false for %j',
    (value) => {
      expect(isFormulaText(value)).toBe(false);
    }
  );
});
