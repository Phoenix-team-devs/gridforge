export type {
  GridData,
  CellType,
  CellTypeMeta,
  EditorBuiltinId,
  EditorConfig,
  EditorDescriptor,
  CheckboxEditorConfig,
  ClipboardConfig,
  ClipboardActionConfig,
  ClipboardCopyConfig,
  GridTextOverflowMode,
  GridTextOverflowConfig,
  CellPosition,
  RangeSelection,
  EditingActivation,
  EditingClearBehaviorConfig,
  EditingConfig,
  SelectionConfig,
  NavigationConfig,
  ScrollOptions,
  PinnedColumnConfig,
  VirtualizationConfig,
  FormattingConfig,
  GridLayoutMode,
  GridLayoutConfig,
  Validator,
  ValidationContext,
  ValidationConfig,
  RowValidator,
  GetCellValue,
  GridRowRef,
  CellChangeHandler,
} from './contracts';
export { DEFAULT_HEADER_HEIGHT } from './contracts';
export { computeFillWidths, type ColumnWidthMap, type ComputeFillWidthsInput, type ComputeFillWidthsResult } from './columnFill';
export {
  numberValidator,
  requiredValidator,
  booleanValueValidator,
  minValueValidator,
  maxValueValidator,
  rangeValidator,
  regexValidator,
  validateValue,
} from './validation';
export type {
  FormatType,
  ColumnFormat,
  FormatContext,
  FormatValueOptions,
  DateStyle,
  TimeStyle,
  HourCycle,
} from './formatting';
export {
  formatValue,
  parseValue,
  resolveIntlHourFormatOptions,
  resolveEffectiveHour12ForPicker,
  getCachedNumberFormat,
  getCachedDateTimeFormat,
  getCachedCanonicalLocale,
  resolveCurrencyFractionDigits,
  classifyBooleanCellValue,
  formatBooleanDisplayValue,
  isBooleanTrueLikeForCheckbox,
  resolveDisplayDateFormat,
  resolvePickerLocaleKey,
  dateToWireString,
  wireStringToDate,
} from './formatting';
export type { BooleanCellClassification, BooleanCellKind } from './formatting';
export type {
  DateAxisKind,
  ResolveDisplayDateFormatInput,
  ResolveDisplayDateFormatOutput,
} from './formatting';
export {
  getNumericValue,
  safeNumber,
  formatNumberWithCommas,
  parseNumber,
} from './utils/number';
export { resolveColumnEditor, isChecked, isUnchecked } from './editor';

// Advanced filtering surface. The operator registry is a public
// `@gridforge/core` surface.
export type {
  FilterExpression,
  FilterGroup,
  FilterLeaf,
  FilterOperator,
  FilterLeafValue,
  ColumnFilterConfig,
  HeaderFilterConfig,
  OperatorDefinition,
  OperatorTypeAxis,
  ValueInputKind,
  ColumnFilterContext,
  EvaluateFilterExpressionOptions,
} from './filtering';
export {
  defineOperator,
  getOperatorDefinition,
  listOperators,
  operatorRegistry,
  evaluateFilterExpression,
  isFilterActive,
  isFilterExpressionEqual,
  typedDisplayStringToLocalDate,
} from './filtering';

// Conditional formatting (Pro: declarative rules and Excel parity). The
// evaluators (`runRules`, `interpolateColorScale`, `computeDataBarWidth`,
// `pickIconStep`, `scanColumnDomain`) live in `@gridforge/react-pro`; only
// the types are exported here.
export type {
  ConditionalFormattingRule,
  ConditionalFormattingStyle,
  ConditionalFormattingToken,
  ColorScaleSpec,
  ColorScaleStop,
  DataBarSpec,
  IconSetSpec,
  IconStep,
  BuiltinIconName,
} from './conditionalFormatting';
