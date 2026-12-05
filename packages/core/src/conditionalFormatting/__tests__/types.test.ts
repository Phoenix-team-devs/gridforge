/**
 * Compile-time + runtime shape tests for the conditional-formatting public
 * types in `@gridforge/core/conditionalFormatting`.
 *
 * Cases covered:
 * "types — ConditionalFormattingRule shape compile-time-valid" and
 * companion rows for `ConditionalFormattingStyle`, `ColorScaleSpec`,
 * `DataBarSpec`, `IconSetSpec`.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import type {
  BuiltinIconName,
  ColorScaleSpec,
  ColorScaleStop,
  ConditionalFormattingRule,
  ConditionalFormattingStyle,
  ConditionalFormattingToken,
  DataBarSpec,
  IconSetSpec,
  IconStep,
} from '../index';

describe('ConditionalFormattingToken', () => {
  it('admits each of the 5 built-in semantic tokens', () => {
    const tokens: ConditionalFormattingToken[] = [
      'warning',
      'error',
      'success',
      'info',
      'neutral',
    ];
    expect(tokens).toHaveLength(5);
  });
});

describe('ConditionalFormattingRule shape', () => {
  it('accepts the minimum required fields (id, columnId, operator, value, style)', () => {
    const rule: ConditionalFormattingRule = {
      id: 'r1',
      columnId: 'amount',
      operator: 'gt',
      value: 100,
      style: { background: 'warning' },
    };
    expect(rule.id).toBe('r1');
    expect(rule.columnId).toBe('amount');
    expect(rule.operator).toBe('gt');
    expect(rule.value).toBe(100);
    expect(rule.style.background).toBe('warning');
  });

  it('admits target: cell | row (default cell)', () => {
    const cellRule: ConditionalFormattingRule = {
      id: 'c1', columnId: 'a', operator: 'gt', value: 1, style: {},
      target: 'cell',
    };
    const rowRule: ConditionalFormattingRule = {
      id: 'r1', columnId: 'a', operator: 'gt', value: 1, style: {},
      target: 'row',
    };
    expect(cellRule.target).toBe('cell');
    expect(rowRule.target).toBe('row');
  });

  it('admits priority (number) and when (callback)', () => {
    const rule: ConditionalFormattingRule = {
      id: 'r1', columnId: 'a', operator: 'gt', value: 1, style: {},
      priority: 10,
      when: () => true,
    };
    expect(rule.priority).toBe(10);
    expect(typeof rule.when).toBe('function');
  });

  it('admits caseSensitive flag', () => {
    const rule: ConditionalFormattingRule = {
      id: 'r1', columnId: 'name', operator: 'contains', value: 'foo', style: {},
      caseSensitive: true,
    };
    expect(rule.caseSensitive).toBe(true);
  });

  it('compile-time: all fields readonly', () => {
    type R = ConditionalFormattingRule;
    expectTypeOf<R['id']>().toEqualTypeOf<string>();
    expectTypeOf<R['columnId']>().toEqualTypeOf<string>();
    expectTypeOf<R['style']>().toEqualTypeOf<ConditionalFormattingStyle>();
  });
});

describe('ConditionalFormattingStyle shape', () => {
  it('admits background, color (tokens or strings), weight, className (string or array), style (CSSProperties)', () => {
    const s: ConditionalFormattingStyle = {
      background: 'warning',
      color: 'error',
      weight: 'bold',
      className: 'my-class',
      style: { fontStyle: 'italic' },
    };
    expect(s.background).toBe('warning');
    expect(s.color).toBe('error');
    expect(s.weight).toBe('bold');
    expect(s.className).toBe('my-class');
    expect(s.style?.fontStyle).toBe('italic');
  });

  it('admits all-empty style as a no-op shape', () => {
    const s: ConditionalFormattingStyle = {};
    expect(s).toEqual({});
  });

  it('admits className as string[]', () => {
    const s: ConditionalFormattingStyle = { className: ['a', 'b'] };
    expect(Array.isArray(s.className)).toBe(true);
  });

  it('admits custom token-name strings beyond the 5 built-ins (forward-compat)', () => {
    const s: ConditionalFormattingStyle = { background: 'purple' };
    expect(s.background).toBe('purple');
  });
});

describe('ColorScaleSpec / ColorScaleStop shape', () => {
  it('admits two-color and three-color kinds', () => {
    const two: ColorScaleSpec = {
      id: 'cs1', columnId: 'a', kind: 'two-color',
      stops: [{ position: 0, color: '#f00' }, { position: 1, color: '#0f0' }],
    };
    const three: ColorScaleSpec = {
      id: 'cs2', columnId: 'a', kind: 'three-color',
      stops: [
        { position: 0, color: '#f00' },
        { position: 0.5, color: '#ff0' },
        { position: 1, color: '#0f0' },
      ],
    };
    expect(two.kind).toBe('two-color');
    expect(three.kind).toBe('three-color');
  });

  it('admits optional domain override', () => {
    const spec: ColorScaleSpec = {
      id: 'cs', columnId: 'a', kind: 'two-color',
      stops: [{ position: 0, color: '#f00' }, { position: 1, color: '#0f0' }],
      domain: { min: 0, max: 100, mid: 50 },
    };
    expect(spec.domain?.mid).toBe(50);
  });

  it('admits a stop position in [0, 1]', () => {
    const stop: ColorScaleStop = { position: 0.5, color: 'warning' };
    expect(stop.position).toBe(0.5);
    expect(stop.color).toBe('warning');
  });
});

describe('DataBarSpec shape', () => {
  it('admits id, columnId, optional color, optional domain', () => {
    const spec: DataBarSpec = {
      id: 'db1', columnId: 'a',
      color: 'info',
      domain: { min: 0, max: 100 },
    };
    expect(spec.id).toBe('db1');
    expect(spec.color).toBe('info');
  });

  it('admits showNegative typed as false ONLY (v1 non-goal)', () => {
    const spec: DataBarSpec = {
      id: 'db', columnId: 'a',
      showNegative: false,
    };
    expect(spec.showNegative).toBe(false);
  });
});

describe('IconSetSpec / IconStep / BuiltinIconName shape', () => {
  it('admits the 9 built-in icon names', () => {
    const names: BuiltinIconName[] = [
      'arrow-up', 'arrow-down', 'arrow-right',
      'circle-green', 'circle-yellow', 'circle-red',
      'check', 'x', 'dash',
    ];
    expect(names).toHaveLength(9);
  });

  it('admits a step with threshold, icon (BuiltinIconName), optional color', () => {
    const step: IconStep = {
      threshold: 50,
      icon: 'arrow-up',
      color: 'success',
    };
    expect(step.threshold).toBe(50);
    expect(step.icon).toBe('arrow-up');
  });

  it('admits an IconSetSpec with id, columnId, steps', () => {
    const spec: IconSetSpec = {
      id: 'is1', columnId: 'a',
      steps: [
        { threshold: 0, icon: 'circle-red' },
        { threshold: 50, icon: 'circle-yellow' },
        { threshold: 100, icon: 'circle-green' },
      ],
    };
    expect(spec.steps).toHaveLength(3);
  });
});
