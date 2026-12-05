/**
 * Compile-time + runtime type-surface tests for the conditional-formatting
 * public surface on `@gridforge/react-core`.
 *
 * Case covered:
 * "types — public type surface compile-time-valid (getRowClass,
 *  getCellClass, ConditionalFormattingConfig)".
 *
 * Verifies:
 *   - `GridForgeProps<TData>.getRowClass?` shape.
 *   - `GridForgeProps<TData>.getCellClass?` shape (column param is full
 *     `GridColumn<TData>`).
 *   - `GridConfig<TData>.conditionalFormatting?: ConditionalFormattingConfig`.
 *   - `GridTheme.colors.cf?: ConditionalFormattingColorTokens` sub-namespace
 *     (15 fields — 5 tokens × 3 axes).
 *   - Conditional-formatting types re-exported from `@gridforge/core` via the
 *     react-core barrel.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import type {
  ConditionalFormattingColorTokens,
  ConditionalFormattingConfig,
  ConditionalFormattingRule,
  ConditionalFormattingStyle,
  ColorScaleSpec,
  DataBarSpec,
  IconSetSpec,
  GridColumn,
  GridConfig,
  GridForgeProps,
  GridTheme,
} from '../index';

interface DemoRow {
  id: string;
  name: string;
  amount: number;
}

describe('GridForgeProps — top-level getRowClass / getCellClass', () => {
  it('admits getRowClass returning string', () => {
    const props: GridForgeProps<DemoRow> = {
      rows: [],
      columns: [],
      getCellValue: () => null,
      onCellChange: () => {},
      getRowClass: (_row, _rowIndex) => 'my-row',
    };
    expect(typeof props.getRowClass).toBe('function');
  });

  it('admits getRowClass returning string[]', () => {
    const props: GridForgeProps<DemoRow> = {
      rows: [], columns: [], getCellValue: () => null, onCellChange: () => {},
      getRowClass: () => ['a', 'b'],
    };
    expect(typeof props.getRowClass).toBe('function');
  });

  it('admits getRowClass returning null / undefined', () => {
    const props: GridForgeProps<DemoRow> = {
      rows: [], columns: [], getCellValue: () => null, onCellChange: () => {},
      getRowClass: () => null,
    };
    expect(typeof props.getRowClass).toBe('function');
  });

  it('admits getCellClass with full GridColumn<TData> as the column parameter', () => {
    const props: GridForgeProps<DemoRow> = {
      rows: [], columns: [], getCellValue: () => null, onCellChange: () => {},
      getCellClass: (row, column, value) => {
        // `column` is typed as full GridColumn<DemoRow> — these accessors
        // must compile.
        const _id: string | undefined = column.id;
        const _header: unknown = column.header;
        const _row: DemoRow = row;
        const _val: unknown = value;
        return _id ?? null;
      },
    };
    expect(typeof props.getCellClass).toBe('function');
  });

  it('compile-time: column param of getCellClass is full GridColumn<TData>', () => {
    type Cb = NonNullable<GridForgeProps<DemoRow>['getCellClass']>;
    expectTypeOf<Parameters<Cb>[1]>().toEqualTypeOf<GridColumn<DemoRow>>();
  });

  it('compile-time: getRowClass / getCellClass returns string | string[] | null | undefined', () => {
    type RowCb = NonNullable<GridForgeProps<DemoRow>['getRowClass']>;
    type CellCb = NonNullable<GridForgeProps<DemoRow>['getCellClass']>;
    expectTypeOf<ReturnType<RowCb>>().toEqualTypeOf<
      string | string[] | null | undefined
    >();
    expectTypeOf<ReturnType<CellCb>>().toEqualTypeOf<
      string | string[] | null | undefined
    >();
  });
});

describe('GridConfig — conditionalFormatting block', () => {
  it('admits a ConditionalFormattingConfig under config.conditionalFormatting', () => {
    const cf: ConditionalFormattingConfig = {
      enabled: true,
      rules: [],
      colorScales: [],
      dataBars: [],
      iconSets: [],
    };
    const config: GridConfig<DemoRow> = { conditionalFormatting: cf };
    expect(config.conditionalFormatting?.enabled).toBe(true);
  });

  it('all sub-fields independently optional', () => {
    const justEnabled: GridConfig = { conditionalFormatting: { enabled: false } };
    const justRules: GridConfig = { conditionalFormatting: { rules: [] } };
    const justColorScales: GridConfig = { conditionalFormatting: { colorScales: [] } };
    expect(justEnabled.conditionalFormatting?.enabled).toBe(false);
    expect(justRules.conditionalFormatting?.rules).toEqual([]);
    expect(justColorScales.conditionalFormatting?.colorScales).toEqual([]);
  });

  it('admits rules of shape ConditionalFormattingRule', () => {
    const rule: ConditionalFormattingRule = {
      id: 'r1', columnId: 'amount', operator: 'gt', value: 100,
      style: { background: 'warning' },
    };
    const config: GridConfig<DemoRow> = {
      conditionalFormatting: { rules: [rule] },
    };
    expect(config.conditionalFormatting?.rules).toHaveLength(1);
  });

  it('admits colorScales / dataBars / iconSets shapes', () => {
    const cs: ColorScaleSpec = {
      id: 'cs', columnId: 'amount', kind: 'two-color',
      stops: [{ position: 0, color: '#f00' }, { position: 1, color: '#0f0' }],
    };
    const db: DataBarSpec = {
      id: 'db', columnId: 'amount',
      color: 'info',
    };
    const is: IconSetSpec = {
      id: 'is', columnId: 'amount',
      steps: [{ threshold: 0, icon: 'arrow-up' }],
    };
    const config: GridConfig<DemoRow> = {
      conditionalFormatting: {
        colorScales: [cs],
        dataBars: [db],
        iconSets: [is],
      },
    };
    expect(config.conditionalFormatting?.colorScales).toHaveLength(1);
    expect(config.conditionalFormatting?.dataBars).toHaveLength(1);
    expect(config.conditionalFormatting?.iconSets).toHaveLength(1);
  });
});

describe('GridTheme.colors.cf — 15-field optional sub-namespace', () => {
  it('admits a fully-populated ConditionalFormattingColorTokens block', () => {
    const cf: ConditionalFormattingColorTokens = {
      warningBg: '#fff', warningFg: '#000', warningEmphasis: '#888',
      errorBg: '#fff', errorFg: '#000', errorEmphasis: '#888',
      successBg: '#fff', successFg: '#000', successEmphasis: '#888',
      infoBg: '#fff', infoFg: '#000', infoEmphasis: '#888',
      neutralBg: '#fff', neutralFg: '#000', neutralEmphasis: '#888',
    };
    expect(Object.keys(cf)).toHaveLength(15);
  });

  it('all 15 fields are optional individually (consumer custom themes)', () => {
    // Partial-shape themes compile; the rest synthesize defaults at apply time.
    const partial: ConditionalFormattingColorTokens = {
      warningBg: '#abc',
    };
    expect(partial.warningBg).toBe('#abc');
    expect(partial.errorBg).toBeUndefined();
  });

  it('GridTheme.colors.cf is OPTIONAL (consumer custom themes may omit it)', () => {
    type T = GridTheme['colors'];
    // Compile-time: cf is optional → undefined is assignable.
    const noCf: NonNullable<T> = {};
    expect(noCf.cf).toBeUndefined();
  });
});

describe('Conditional-formatting re-exports from @gridforge/core via react-core barrel', () => {
  it('ConditionalFormattingStyle is exported as a type', () => {
    const s: ConditionalFormattingStyle = { background: 'warning' };
    expect(s.background).toBe('warning');
  });
});
