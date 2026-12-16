/**
 * Framework-agnostic grid contracts and types.
 * No React, TanStack, or DOM.
 */
import type { ColumnFormat } from './formatting/types';

export type GridData<TData = any> = TData[];
export type CellType = 'text' | 'number' | 'currency';

/**
 * Built-in editor identifiers in this release. Widened additively later
 * (editor library expansion) to include `'number'`, `'largeText'`, `'select'`, etc.
 */
export type EditorBuiltinId = 'text' | 'date' | 'datetime' | 'time' | 'checkbox';

/**
 * Editor descriptor for the `'checkbox'` arm. Drives both the read-mode checkbox view
 * and the edit-mode checkbox editor.
 */
export interface CheckboxEditorConfig {
  type: 'checkbox';
  /** Value written to the cell when toggled on. Default: `true`. */
  checkedValue?: any;
  /** Value written to the cell when toggled off. Default: `false`. */
  uncheckedValue?: any;
  /**
   * When both `checkedValue` and the cell value are strings, controls whether matching
   * is case-sensitive. Default: `true`. Has no effect on non-string comparisons.
   */
  caseSensitive?: boolean;
}

/**
 * Discriminated union of editor descriptors. New editor types extend this union
 * additively.
 */
export type EditorDescriptor =
  | { type: 'text' }
  | { type: 'date' | 'datetime' | 'time' }
  | CheckboxEditorConfig;

/**
 * Editor configuration on a column's `meta.editor` field. Accepts shorthand string ids
 * (`'text'` | `'date'` | ...) or descriptor objects with editor-specific config (e.g.
 * `{ type: 'checkbox', checkedValue: 'Y', uncheckedValue: 'N' }`).
 *
 * When omitted, the default editor is derived from `meta.format.type` per the
 * built-in default-editor table.
 */
export type EditorConfig = EditorBuiltinId | EditorDescriptor;

/** Single-line ellipsis vs multi-line wrap for built-in header/cell text (custom renderers unaffected). */
export type GridTextOverflowMode = 'truncate' | 'wrap';

export interface GridTextOverflowConfig {
  header?: GridTextOverflowMode;
  cell?: GridTextOverflowMode;
}

export interface CellTypeMeta<TData = any> {
  cellType?: CellType;
  format?: ColumnFormat;
  /**
   * Optional format preset id (Pro). When present, the preset is authoritative:
   * preset-derived display/parse override built-in `format` behavior.
   */
  formatPreset?: string;
  /**
   * Preset-specific options. Only meaningful when `formatPreset` is set.
   * Kept intentionally extensible for future presets.
   */
  formatOptions?: {
    locale?: string;
    currency?: string;
    precision?: number;
    [key: string]: unknown;
  };
  /** Per-column override for `config.textOverflow` (header/cell). */
  textOverflow?: GridTextOverflowConfig;
  /**
   * Per-column text alignment override. When set, displaces the format-type-driven
   * auto-derivation (number/currency/percent/date-like → right; text → left; else right).
   *
   * Physical values (`'left'` / `'right'`) are LTR-anchored — they mean visually-left
   * and visually-right regardless of `dir`. Logical aliases (`'start'` / `'end'`) are
   * deferred to RTL support.
   */
  align?: 'left' | 'right' | 'center';
  /**
   * Editor override. When set, this editor is used instead of the default editor for
   * `format.type`. Read view also follows the editor for the checkbox-or-not decision
   * (checkbox editor → checkbox read view; otherwise → formatted-text read view).
   * Accepts shorthand id or descriptor.
   */
  editor?: EditorConfig;
}

export interface CellPosition {
  rowIndex: number;
  columnId: string;
  colIdx?: number;
}

export interface RangeSelection {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

/** Triggers that can start cell editing. No implicit default: empty or undefined means no trigger starts edit. */
export type EditingActivation = 'double-click' | 'single-click' | 'enter' | 'typing';

export interface EditingClearBehaviorConfig {
  /**
   * Backspace behavior on a focused non-editing editable cell.
   * Gated by `editing.activation` containing `'typing'` — without that, Backspace is a no-op.
   * - 'clear' (default): enter edit mode and clear the value
   * - 'none': enter edit mode and keep the current value
   */
  backspace?: 'none' | 'clear';
  /**
   * Delete behavior on a focused non-editing editable cell.
   * Gated by `editing.activation` containing `'typing'` — without that, Delete is a no-op.
   * - 'clear' (default): enter edit mode and clear the value
   * - 'none': enter edit mode and keep the current value
   */
  delete?: 'none' | 'clear';
}

export interface EditingConfig {
  enabled: boolean;
  /** Inline is the only supported editing mode for launch. */
  mode?: 'inline';
  /**
   * Which triggers start editing. No implicit default: if undefined or empty,
   * no user trigger starts editing. single-click starts edit immediately.
   * When single-click is enabled, a double-click may still open edit (first click is a valid single-click);
   * only explicit 'double-click' in the array is the dedicated dblclick entry path.
   */
  activation?: EditingActivation[];
  /**
   * Where to place the caret when edit opens (non-typing activation only). Defaults to select-all.
   * Typing activation is unaffected.
   */
  editStartMode?: 'select-all' | 'caret-end';
  validators?: Validator[];
  /**
   * Whether Escape cancels editing. Defaults to true.
   */
  cancelOnEscape?: boolean;
  /**
   * Explicit clear-key behavior on a focused non-editing cell.
   * Both Backspace and Delete are gated by `'typing'` being in `activation` —
   * without it, both keys are no-ops regardless of clearBehavior.
   * - backspace: 'clear' (default — enter edit + clear) | 'none' (enter edit + keep value)
   * - delete:    'clear' (default — enter edit + clear) | 'none' (enter edit + keep value)
   */
  clearBehavior?: EditingClearBehaviorConfig;
  /**
   * Date-like editor semantics.
   * - datetime always shows Apply/Cancel buttons (hardcoded; no prop to disable).
   * - dateCommitMode: 'immediate' (default) | 'apply' — opt-in Apply/Cancel for date picker.
   * - timeCommitMode: 'immediate' (default) | 'apply' — opt-in Apply/Cancel for time picker.
   */
  dateLike?: {
    dateCommitMode?: 'immediate' | 'apply';
    timeCommitMode?: 'immediate' | 'apply';
  };
  /**
   * Changed ("dirty") cells: a cell whose committed value differs from its previous one.
   */
  changedCells?: {
    /**
     * Paint the changed-cell background (`gf-cell-changed`, theme token `cellBackgroundChanged`).
     * `false` hides the background by not setting `gf-cell-changed` on any cell (consumer CSS on
     * that class stops applying too); the changed set is still tracked, so `clearChangedCells`,
     * `removeChangedCell` and undo / redo of the marker keep working, and a `renderCell` still
     * receives `isChanged`.
     * Default: `true`.
     */
    highlight?: boolean;
  };
}

export interface SelectionConfig {
  /**
   * Cell selection behavior:
   * - 'none': no selection visuals; range selection disabled; focus/navigation/editing still work
   * - 'single': single focused cell only; no drag/shift range
   * - 'multi': rectangular range selection enabled (drag, shift+click, shift+arrow); implemented by
   *   `@gridforge/react-pro`; without it the grid treats `'multi'` as `'single'` (with one console
   *   warning in development builds)
   *
   * Default: 'single'
   */
  cell?: 'none' | 'single' | 'multi';
  /**
   * Row selection behavior (checkbox-only; clicking cells never selects rows):
   * - 'none': no checkbox column
   * - 'single': checkbox column visible; one row selectable
   * - 'multi': checkbox column visible; multiple rows selectable
   *
   * Default: 'none'
   */
  row?: 'none' | 'single' | 'multi';
}

export interface NavigationConfig {
  /**
   * When `false`, arrow keys, Tab, and Enter do not move cell focus (editing shortcuts still apply).
   * Default: true.
   */
  enabled?: boolean;
  /**
   * When true, Tab, Enter, and arrow traversal skip non-editable cells when resolving next/prev targets.
   * Default: true.
   */
  skipNonEditable?: boolean;
  /**
   * Arrow-key behavior at the first/last row or first/last column: stay on the current cell or wrap to the opposite edge.
   * Default: `'stay'`.
   */
  arrowKeyBehavior?: 'stay' | 'wrap';
  /**
   * Enter always moves focus vertically within the current column (down, or up with Shift+Enter).
   * This option only controls what happens at the **top/bottom of the column**:
   * `'stay'` keeps focus at the boundary; `'wrap-next-column'` continues at the first/last row of the adjacent column.
   * Default: `'stay'`.
   */
  enterEdgeBehavior?: 'stay' | 'wrap-next-column';
  /**
   * Tab / Shift+Tab always moves focus horizontally within the current row.
   * This option only controls what happens at the **first/last column of the row**:
   * `'stay'` keeps focus at the boundary; `'wrap-next-row'` continues at the first/last column of the next/previous row.
   * Default: `'wrap-next-row'`.
   */
  tabEdgeBehavior?: 'stay' | 'wrap-next-row';
  /**
   * Tab / Shift+Tab always move between cells in visual column order, pinned columns
   * included. This flag only decides where there is no next cell (per `tabEdgeBehavior`):
   * `true` (default) lets focus leave the grid there, so the grid is no keyboard trap
   * (WCAG 2.1.2); `false` keeps it on the current cell (Excel / Google Sheets convention).
   * Default: `true`.
   */
  tabExitsGrid?: boolean;
}

export interface ScrollOptions {
  align?: 'start' | 'center' | 'end' | 'auto';
  behavior?: 'auto' | 'smooth';
}

export interface PinnedColumnConfig {
  left?: string[];
  right?: string[];
}

export const DEFAULT_HEADER_HEIGHT = 40;

export interface VirtualizationConfig {
  enabled?: boolean;
  rowVirtualizationThreshold?: number;
  initialRect?: { width?: number; height?: number };
  rowCount?: number;
  /** Rows rendered above and below the visible rows (default 10). More rows keep very fast
   *  scrolling free of not-yet-updated rows; fewer rows render less. Negative or
   *  fractional values read as the floor, minimum 0; on the pooled virtual renderer non-finite
   *  values read as 0. A value
   *  at or above the row count renders every row. */
  overscan?: number;
  estimateSize?: (index: number) => number;
  enableDynamicRowHeight?: boolean;
}

export interface FormattingConfig {
  defaultLocale?: string;
}

/**
 * Per-action shape used by `ClipboardConfig`. Each action has its own object so future
 * enrichment (e.g. paste-validation hooks, custom transforms) can land additively
 * without breaking the API.
 */
export interface ClipboardActionConfig {
  /** When `false`, the action is a no-op at both keyboard handler and right-click menu. Default `true`. */
  enabled?: boolean;
}

/**
 * Copy-specific clipboard config. Extends the shared action config with the flavors a copy
 * publishes; `paste` and `cut` have no equivalent knob, which is why this is a distinct type
 * rather than a field on `ClipboardActionConfig`.
 */
export interface ClipboardCopyConfig extends ClipboardActionConfig {
  /**
   * Publish a `text/html` `<table>` alongside the plain-text TSV. Default `true`.
   *
   * The HTML flavor is what Excel, Google Sheets and rich-text targets (Word, Pages, Notes,
   * Gmail) read for table structure; without it a paste is laid out against the target's own
   * tab stops, and a cell value holding a tab or a line break cannot survive the paste at all.
   * `text/plain` is written either way, so turning this off narrows what a copy can express
   * rather than changing what plain-text targets receive.
   */
  html?: boolean;
}

/**
 * Consumer config for clipboard actions. Disabling an action makes it a no-op at the
 * keyboard handler (Ctrl+C / Ctrl+V / Ctrl+X) AND filters its item out of
 * `contextMenu.items` (the item filter is applied by `@gridforge/react-pro`'s menu).
 * Tier-independent — disabling via config does not change tier semantics; the
 * `clipboard.paste` / `clipboard.cut` license-violation reporters fire while the action is
 * enabled.
 *
 * `cut` is in the type now so a Cut clipboard operation can land additively
 * without changing the public API shape.
 */
export interface ClipboardConfig {
  copy?: ClipboardCopyConfig;
  paste?: ClipboardActionConfig;
  cut?: ClipboardActionConfig;
}

export type GridLayoutMode =
  | 'fit-content'
  | 'fill-last-column'
  | 'fill-all-columns'
  | 'fill-specific-column';

export interface GridLayoutConfig {
  mode?: GridLayoutMode;
  fillColumnId?: string;
  /** Row height in px, on every render path (virtualized or not). Omit it to use the theme and
   * density row height. */
  rowHeight?: number;
  /** Exact header height in px, on every render path. Omit it to use the theme height, which a
   * wrapped header (`textOverflow.header: 'wrap'`) grows past to fit its text; an explicit value
   * does not grow. */
  headerHeight?: number;
}

/**
 * Minimal validation context passed to validators.
 *
 * Note: `column` is intentionally typed as `any` in core to keep this package framework-agnostic.
 * React-facing packages provide a stronger `GridColumn` type and pass the actual column definition at runtime.
 */
export interface ValidationContext {
  rowIndex: number;
  columnId: string;
  row: any;
  column: any;
}

/** Cell/column value validator (sync, commit-time). */
export type Validator = (value: unknown, context: ValidationContext) => boolean | string;

/**
 * Row-level validator (sync; live and commit). Implemented by `@gridforge/react-pro`; without it row
 * validators are ignored.
 */
export type RowValidator = (row: any, context: ValidationContext) => boolean | string;

export interface ValidationConfig {
  /**
   * When true (default), the active editing cell uses the validation message as its native `title` tooltip.
   * Inline error message rendering is unaffected.
   */
  showTooltips?: boolean;
  /**
   * Pro: row relationship validators, run after the column and editing validators on every live check
   * and commit. Implemented by `@gridforge/react-pro`; without it they are ignored (accepted, no error).
   */
  rowValidators?: RowValidator[];
}
/**
 * Reads a cell value from the consumer's data store.
 *
 * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable across
 *   filter/sort gestures. Corresponds to the consumer's `rows[rowIndex]` array
 *   position. This is NOT the post-filter/sort display position; the engine
 *   translates DISPLAY → RAW at the consumer boundary before invoking this
 *   callback. The row index is always this canonical (raw) position.
 * @param columnId - The column's stable string identifier.
 * @returns The cell's value, or `undefined` if not present.
 */
export type GetCellValue<TData = any> = (rowIndex: number, columnId: string) => unknown;
export type GridRowRef<TRow = any> = TRow;

/**
 * Invoked when a cell mutation commits (fill, edit, paste).
 *
 * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable across
 *   filter/sort gestures. The consumer's documented pattern
 *   `const row = rows[rowIndex]` resolves to the correct record under any
 *   filter or sort state.
 * @param columnId - The column's stable string identifier.
 * @param value - The new cell value.
 * @param rowRef - The row reference (TanStack `Row<TData>`-shaped); a stable
 *   pointer to the mutated record. Recommended as the authoritative read in
 *   future code; `rowIndex` + `rows[rowIndex]` is preserved for backward
 *   compatibility with v1 documented patterns.
 */
export type CellChangeHandler<TData = any, TRow = any> = (
  rowIndex: number,
  columnId: string,
  value: any,
  rowRef?: TRow
) => void;
