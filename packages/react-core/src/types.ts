/**
 * React-bound grid types.
 * Depends only on @gridforge/core. Export/license types are minimal to avoid depending on commercial package.
 */
import type React from 'react';
import type { ColumnDef, Row, Cell, SortingFn, BuiltInSortingFn } from './table/types';
import type {
  CellTypeMeta,
  EditingConfig,
  SelectionConfig,
  NavigationConfig,
  VirtualizationConfig,
  FormattingConfig,
  GridLayoutConfig,
  PinnedColumnConfig,
  RangeSelection,
  CellChangeHandler,
  GetCellValue,
  GridTextOverflowConfig,
  ClipboardConfig,
  ColumnFilterConfig,
  HeaderFilterConfig,
  FilterExpression,
  ConditionalFormattingRule,
  ColorScaleSpec,
  DataBarSpec,
  IconSetSpec,
} from '@gridforge/core';
import type { Aggregator, AggregatorBuiltinKey } from './aggregation/types';

export type {
  GridData,
  CellType,
  CellTypeMeta,
  GridTextOverflowMode,
  GridTextOverflowConfig,
  CellPosition,
  RangeSelection,
  EditingConfig,
  SelectionConfig,
  NavigationConfig,
  ScrollOptions,
  PinnedColumnConfig,
  VirtualizationConfig,
  FormattingConfig,
  FormatContext,
  GridLayoutMode,
  GridLayoutConfig,
  Validator,
  ValidationContext,
  ValidationConfig,
  RowValidator,
  GetCellValue,
  CellChangeHandler,
  EditorBuiltinId,
  EditorConfig,
  EditorDescriptor,
  CheckboxEditorConfig,
  ClipboardConfig,
  ClipboardActionConfig,
  ClipboardCopyConfig,
} from '@gridforge/core';
/**
 * A ref object as seen by a *reader*, written so it satisfies both React 18 and React 19 types.
 *
 * The two `@types/react` majors disagree on what `RefObject<T>` means — 18 has
 * `{ readonly current: T | null }` while 19 has `{ current: T }` and makes `useRef<T>(null)`
 * return `RefObject<T | null>`. No single spelling of `RefObject<…>` is assignable in both
 * directions, so ref props are declared structurally instead: this shape accepts what
 * `useRef<T>(null)` produces under either major, and is itself assignable to `React.Ref<T>`
 * under either.
 */
export type GridDomRef<T> = { readonly current: T | null };

export type EditingActivation = import('@gridforge/core').EditingActivation;
export type EditingClearBehaviorConfig = import('@gridforge/core').EditingClearBehaviorConfig;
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
} from '@gridforge/core';
// Conditional formatting (Pro: declarative rules and Excel parity).
// Re-exported from `@gridforge/core` via the engine barrel.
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
} from '@gridforge/core';
export type { GridRowRef } from '@gridforge/core';
export { DEFAULT_HEADER_HEIGHT } from '@gridforge/core';

/**
 * One row's position in the virtualized scroll window.
 *
 * Shape mirrors `@tanstack/react-virtual`'s `VirtualItem` so the swap from TanStack to
 * the GridForge-native virtualization layer is a drop-in for any
 * consumer that destructures `index`, `start`, `end`, `size`, `key`, or `lane`.
 *
 * - `index`: 0-based row index in the underlying data list.
 * - `start`: row's top offset in scroll coordinates, in pixels (header padding included).
 * - `end`: `start + size`.
 * - `size`: row height in pixels (configured `rowHeight` or measured via dynamic row height).
 * - `key`: stable identity for React keys; for row virtualization GridForge uses the row index.
 * - `lane`: column-virtualization parallel axis. GridForge does not virtualize columns; always `0`.
 */
export interface VirtualItem {
  key: string | number;
  index: number;
  start: number;
  end: number;
  size: number;
  lane: number;
}

/** Omit applied per union member, so each `ColumnDef` shape keeps its own keys. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * `ColumnDef`'s own `sortingFn` is omitted before intersecting: an intersection can only narrow a
 * property, so keeping it would drop the GridForge key `'gridforgeBoolean'`.
 */
export type GridColumn<TData = any> = DistributiveOmit<ColumnDef<TData>, 'sortingFn'> & {
  pinned?: 'left' | 'right';
  meta?: CellTypeMeta<TData> & {
    /** This column's cell renderer; wins over the grid-level `renderCell`. */
    renderCell?: CellRenderer<TData>;
    /**
     * This column's own editor; wins over the grid-level `renderEditCell`. Return `null` to keep
     * the grid's built-in editor for a cell.
     */
    renderEditCell?: CellEditRenderer<TData>;
  };
  /** Per-column commit-time validators (Basic). Run before global editing validators. */
  validators?: import('@gridforge/core').Validator[];
  /**
   * Per-column sort opt-out (Basic). Default `true` (column is sortable when
   * `config.sorting.enabled !== false`). Set `sortable: false` to exclude a
   * specific column from sort (e.g., action columns, formula-result columns,
   * checkbox columns). Matches ag-Grid / MUI X DataGrid convention: enable the
   * feature globally; opt specific columns out.
   */
  sortable?: boolean;
  /**
   * Per-column comparator override. Accepts either a `SortingFn<TData>`
   * function or one of the built-in keys (`'alphanumeric'`, `'basic'`,
   * `'datetime'`, `'text'`, `'textCaseSensitive'`, `'alphanumericCaseSensitive'`)
   * or the GridForge custom key `'gridforgeBoolean'`. When unset, the default
   * comparator is resolved from `meta.format.type` (string → `alphanumeric`,
   * number/currency/percent → `basic`, date/datetime/time → `datetime`,
   * boolean → `gridforgeBoolean`).
   */
  sortingFn?: SortingFn<TData> | BuiltInSortingFn | 'gridforgeBoolean';
  /** Enable inline header filter input. Default false. Community; OR across columns is Pro. Per-column gate for the header filter. */
  headerFilter?: boolean;
  /**
   * Per-column reorder opt-out (Basic). Default `true` per the default-true
   * convention — once `config.columnReorder.enabled` is on, all columns are
   * reorderable unless explicitly opted out. When `false`, the column cannot be
   * drag-moved, cannot be a drop target (the indicator skips it), and cannot be
   * moved by `Ctrl+Shift+Left/Right`. It IS still accepted in `setColumnOrder`
   * payloads (programmatic API is not gated by per-column flags, matching the
   * sortable / resizable precedent). The system column `__gf_row_select__` is
   * non-reorderable independent of this flag.
   */
  reorderable?: boolean;
  /**
   * Aggregation directive for the column (Pro). When set, the column's values
   * are reduced via the named built-in aggregator (`'sum' | 'avg' | 'count' |
   * 'min' | 'max'`) or a consumer-supplied `Aggregator<T, Acc, Result>` object
   * matching the streaming-reducer contract. The aggregated value is consumed
   * by the status-bar surface.
   *
   * Aggregations consume `table.getRowModel().rows` — sorting, filtering, and
   * pagination are reflected. Matches Excel / Google Sheets / ag-Grid convention.
   *
   * The Pro license gate (explicit `'aggregation'` violation key) fires when any column has this field
   * set on a Basic license. The aggregation still computes at runtime
   * (Code-of-Honor trust + report rule).
   */
  aggregation?: AggregatorBuiltinKey | Aggregator<unknown, unknown, unknown>;
  /**
   * Per-column header-filter refinement (Community; only `commitMode` is Pro and fires the
   * existing `'headerFilter'` license-violation key). Overlays on the
   * type-inferred defaults.
   *
   * The existing `column.headerFilter: boolean` continues to be the per-column
   * activation flag; `column.filter` is the refinement surface. Setting
   * `column.filter` without `column.headerFilter: true` STILL implies intent
   * to use the feature. The license gate fires only for
   * `commitMode` here or for OR across columns in the filter model. OR across columns and
   * per-column `commitMode` are implemented by `@gridforge/react-pro`.
   */
  filter?: ColumnFilterConfig;
};

/** Sort direction for one entry in the public sort model. */
export type SortDirection = 'asc' | 'desc';

/**
 * One entry in the GridForge sort model. The model is an ordered array — the
 * first entry is the highest-priority sort key, subsequent entries are tie-breakers.
 */
export interface SortModelEntry {
  columnId: string;
  direction: SortDirection;
}

/**
 * Sorting config (Basic). Multi-column sort participation is config-master:
 * `enabled === false` overrides any per-column `sortable: true`.
 */
export interface SortingConfig {
  /**
   * Master switch for sorting. When `false`, all columns become non-sortable
   * regardless of per-column `sortable`. Default `true`.
   */
  enabled?: boolean;
  /**
   * When `true` (default), shift+click on a header appends/toggles the column
   * in the sort model (multi-column sort). When `false`, shift+click behaves
   * the same as plain click — the new column replaces the model.
   *
   * Programmatic `setSortModel` is NOT gated by this flag — multi-entry models
   * always apply via the imperative API.
   */
  multiColumn?: boolean;
}

/**
 * Density level — orthogonal axis to theme. Controls spacing + typography scale only.
 * Use via `GridConfig.density`; falls back
 * to the active theme's `defaultDensity` when unset.
 */
export type DensityLevel = 'compact' | 'standard' | 'comfortable';

export interface GridSpacingTokens {
  cellPadding?: string;
  rowHeight?: string;
  headerHeight?: string;
}

export interface GridTypographyTokens {
  fontSize?: string;
  fontFamily?: string;
  fontWeight?: string;
}

export interface GridDensityScale {
  spacing: GridSpacingTokens;
  typography: GridTypographyTokens;
}

/** Required 3-level density scale on every `GridTheme`. All 3 levels must be supplied. */
export type GridDensities = Record<DensityLevel, GridDensityScale>;

export interface GridTheme {
  name: string;
  colors: {
    cellBackground?: string;
    /** Alternate body cell fill for odd rows when `appearance.showZebraRows` is true. */
    cellBackgroundZebraAlternate?: string;
    cellBackgroundHover?: string;
    cellBackgroundSelected?: string;
    cellBackgroundEditing?: string;
    cellBackgroundChanged?: string;
    cellBorder?: string;
    cellBorderFocus?: string;
    /** Range selection border; falls back to `cellBorderFocus` in CSS when unset. */
    cellBorderRange?: string;
    cellBorderEditing?: string;
    /**
     * Optional override for the header bottom/right border color. When unset,
     * falls back to `cellBorder` via CSS variable resolution. Per-theme.
     */
    headerBorder?: string;
    /** Background fill for read-only cells; differentiates them from regular cells. */
    cellReadonlyBg?: string;
    /** Row-hover band on sibling cells in a hovered row. */
    cellRowHoverBand?: string;
    /** Pointer-cell hover when cell hover is enabled. */
    cellPointerHover?: string;
    /** Fallback for row hover when band tokens unset. */
    rowBackgroundHover?: string;
    rowBackgroundSelected?: string;
    rowBackgroundSelectedHover?: string;
    selectionCheckboxAccent?: string;
    cellErrorBorder?: string;
    cellErrorText?: string;
    headerBackground?: string;
    headerText?: string;
    text?: string;
    textSecondary?: string;
    focus?: string;
    edit?: string;
    /**
     * Has no visible effect at present: the grid's own overlay scroll bars have a see-through track
     * and the native scrollers' bars are hidden. Kept for compatibility.
     */
    scrollbarTrack?: string;
    scrollbarThumb?: string;
    scrollbarThumbHover?: string;
    /**
     * Conditional-formatting semantic tokens (5 tokens × 3 axes = 15 fields).
     * OPTIONAL: when a consumer custom theme omits this block, the
     * `themeApplier` emits synthesized defaults. The tokens live under the
     * `theme.colors.cf.*` namespace.
     */
    cf?: ConditionalFormattingColorTokens;
  };
  /**
   * Per-theme density scale — 3 levels (`compact`, `standard`, `comfortable`), each carrying
   * spacing + typography tokens.
   *
   * The active level is resolved as `config.density ?? theme.defaultDensity`. The legacy
   * top-level `spacing` / `typography` fields are removed; consumers migrating from earlier
   * versions should wrap the prior values into `densities.standard` and set
   * `defaultDensity: 'standard'` (see migration note in the README).
   */
  densities: GridDensities;
  /** Density level used when `config.density` is unset. */
  defaultDensity: DensityLevel;

  /**
   * Consumer-defined custom theme tokens. OPTIONAL, open record (unlimited
   * entries). Each `[name, value]` emits a `--gf-token-<kebab-name>` CSS custom
   * property on `:root` via `applyThemeVariables`. Values are ANY CSS value
   * (color, length, shadow, font, etc.) — NOT color-restricted.
   *
   * Token-name validation: a name is emitted only when
   * it matches `^[A-Za-z][A-Za-z0-9-]*$`. camelCase is normalized to kebab via
   * the same `key.replace(/([A-Z])/g,'-$1').toLowerCase()` transform the colors
   * and density walks use, so `brandAccent` and `brand-accent` both emit
   * `--gf-token-brand-accent`. Invalid names are SKIPPED (never emitted).
   * Empty-string values are skipped. An absent or empty `tokens` emits nothing
   * (NO synthesized defaults).
   *
   * COLLISION-SAFE: the dedicated `--gf-token-*` namespace can never overwrite a
   * built-in `--gf-*` variable.
   *
   * TIER: consumer custom tokens are Community and ungated.
   * They emit on every licence state and fire no violation, watermark, warning or
   * screen-reader announcement.
   */
  tokens?: Record<string, string>;
}

/**
 * Seed for `buildTheme`. A minimal, stable input (pre-launch API-freeze) that
 * derives a complete, guard-satisfying `GridTheme`. Basic, ungated, no marker.
 */
export interface BuildThemeSeed {
  /**
   * REQUIRED. Primary accent color (any CSS color string). Drives the
   * focus / selection / editing accent family in the derived `colors` block
   * (`focus`, `cellBorderFocus`, `cellBorderRange`, `cellBackgroundSelected`,
   * `rowBackgroundSelected`, `selectionCheckboxAccent`).
   */
  primary: string;

  /**
   * OPTIONAL. Neutral/base color (any CSS color string) driving surface +
   * border + text neutrals (`cellBackground`, `cellBorder`, `text`,
   * `headerBackground`, scrollbar tokens). Default: derived from `dark`
   * (light neutral when `dark` is false, dark neutral when true).
   */
  neutral?: string;

  /**
   * OPTIONAL. Whether to derive a dark palette. Default: `false`.
   * Controls which neutral baseline + token polarity is used.
   */
  dark?: boolean;

  /**
   * OPTIONAL. Default density level for the derived theme — sets
   * `defaultDensity`. One of `'compact' | 'standard' | 'comfortable'`.
   * Default: `'standard'`. The `densities` scale itself is always the full
   * 3-level `builtInDensities`; `density` selects which is active by default.
   */
  density?: DensityLevel;

  /**
   * OPTIONAL. Theme name. Default: `'custom'`. Used as `GridTheme.name`.
   * MUST NOT collide with a Pro built-in id (`excel`/`finance`/`minimal-pro`
   * and `-dark` variants) — a colliding name would route through the Pro
   * theme gate in `resolveLicensedGridTheme`. The default `'custom'` is safe.
   */
  name?: string;

  /**
   * OPTIONAL. Additional consumer tokens merged into the derived theme's
   * `tokens` record. Pass-through verbatim; subject to the same
   * `--gf-token-*` validation as `theme.tokens` at emission (ungated, Community).
   */
  tokens?: Record<string, string>;
}

export interface GridStyles {
  cell?: React.CSSProperties;
  header?: React.CSSProperties;
  row?: React.CSSProperties;
  container?: React.CSSProperties;
}

/** Minimal license state shape so react-core does not depend on licensing package. */
export interface MinimalLicenseState {
  status: string;
  warnings: string[];
  reason?: string;
  /** When set by the commercial layer, used for plan-based feature gating (e.g. Pro themes). */
  payload?: { plan?: 'pro' };
}

/**
 * Column reordering config (Basic). Master switch for the drag gesture,
 * `Ctrl+Shift+Left/Right` keyboard binding, and the imperative
 * `setColumnOrder` / `getColumnOrder` API.
 *
 * `enabled` defaults to `false`: column reordering mutates layout, fires the
 * `columnOrderKey` selection-clear effect, and may auto-pin/unpin columns
 * as a side effect — opt-in is safer than the default-true sorting
 * precedent. Per-column `column.reorderable` continues to default `true`
 * but is moot when the master switch is off.
 */
export interface ColumnReorderConfig {
  enabled?: boolean;
}

export interface ColumnResizeConfig {
  enabled?: boolean;
  minWidth?: number;
  /**
   * When true (default), column autosize is available via double-click on the resize
   * handle and via the autoSizeColumn / autoSizeColumns ref methods. When false, both
   * triggers are no-ops; drag-resize remains independently gated by `enabled`.
   */
  autoSize?: boolean;
  /**
   * When true, autosize measurement excludes the column header — only visible body
   * cells contribute to the natural-width calculation. Default false (header is
   * included). Matches ag-Grid's `skipHeader` parameter; the autosized column
   * fits the wider of header text and visible body content unless this is true.
   */
  autoSizeSkipHeader?: boolean;
}

/**
 * Visual toggles on `.gf-container` (`data-*` + CSS), plus `styleNonce`, the one non-visual field
 * (CSP nonce for the `@gridforge/react-pro` `<style>` element; paints nothing).
 */
export interface GridAppearanceConfig {
  showRowHover?: boolean;
  showCellHover?: boolean;
  /** Alternating row backgrounds via theme tokens. Default false. */
  showZebraRows?: boolean;
  /**
   * CSP nonce put on the `<style>` element `@gridforge/react-pro` adds to the page; the first grid
   * on a page sets it.
   */
  styleNonce?: string;
}

/**
 * Canonical inventory of interaction-state CSS classes applied to body cells.
 * Covers mutual-exclusivity rules, precedence ordering, and the imperative-vs-React
 * synchronization rule.
 *
 * **Public surface:** consumers may key off these class names in custom CSS
 * overrides. The exact string values are part of the public override surface
 * and will not be renamed without a major-version migration.
 *
 * **Hover** is encoded separately via the `data-cell-pointer-hovered='true'`
 * attribute (NOT a class), for virtualization performance.
 *
 * `gf-cell-in-fill-preview` (the fill-handle drag preview) is applied by
 * `@gridforge/react-pro`; without it the class never appears.
 */
export type InteractionStateClass =
  | 'gf-cell-focused'
  | 'gf-cell-editing'
  | 'gf-cell-in-range'
  | 'gf-cell-in-fill-preview'
  | 'gf-cell-changed'
  | 'gf-cell-readonly'
  | 'gf-cell-invalid';

/**
 * Built-in context-menu item ids supported in the launch release.
 * Consumer-defined ids are planned for a future enriched context menu.
 */
export type ContextMenuBuiltinId = 'copy' | 'cut' | 'paste' | 'separator';

/**
 * Descriptor form for a context-menu item. Use this when overriding the default label
 * or hiding the keyboard-shortcut hint for a built-in action. For default presentation,
 * the shorthand string id form (`'copy'`, `'paste'`, `'separator'`) is sufficient.
 *
 * This descriptor is planned to be extended with `action?` / `subMenu?` / `isVisible?` /
 * `isEnabled?` / `icon?` for consumer-defined actions and richer menu surfaces.
 */
export interface ContextMenuItemDescriptor {
  /** Action identifier. Built-in ids only in this release. */
  id: ContextMenuBuiltinId;
  /** Override the default label text. Default: built-in label per id (e.g. `'Copy'`, `'Paste'`). */
  label?: string;
  /** Show the keyboard shortcut hint on the right side (e.g. `'Ctrl+C'` / `'Cmd+C'`). Default true. */
  showShortcut?: boolean;
}

/**
 * Shorthand string OR descriptor object for one context-menu item.
 * Shorthand form (`'copy'`) is equivalent to `{ id: 'copy' }` after normalization.
 */
export type ContextMenuItemConfig = ContextMenuBuiltinId | ContextMenuItemDescriptor;

/**
 * Right-click context-menu config. Accepted by every build; implemented by
 * `@gridforge/react-pro` (without it the right-click and Shift+F10 go to the browser).
 * The menu surface is **Pro tier** with **report-only** enforcement: on a non-Pro license
 * with default `enabled: true`, the menu still works,
 * a `contextMenu` feature violation is reported, the watermark renders, and a once-per-session
 * `console.warn` fires.
 *
 * Consumers opt out by setting `enabled: false` or passing `items: []`.
 *
 * Cut, Export submenu, custom action ids, sub-menus, action registry, icons, and conditional
 * visibility are not yet supported.
 */
export interface ContextMenuConfig {
  /**
   * Master switch for the right-click context menu. Default `true`.
   * When `false`, the menu does not open regardless of `items`.
   */
  enabled?: boolean;
  /**
   * Items to render in the menu, in order. Default `['cut', 'copy', 'paste']` (Excel/Sheets order).
   * Empty array (or array containing only `'separator'` items) suppresses the menu.
   */
  items?: ContextMenuItemConfig[];
}

/**
 * Column virtualization config (Basic).
 *
 * Activation is `enabled` × threshold: windowing is live when `enabled` is not
 * `false` AND the scrollable column count is `>= activationColumnCount`
 * (default `20`). Omitting `enabled` therefore auto-activates on wide grids,
 * exactly like row virtualization. When live, the center pane
 * renders only the horizontally-visible window of columns plus overscan and the
 * currently-edited column ("island reservation") in both the header and every
 * body row. When every column already fits in the viewport the window covers
 * all of them, so activation has no visible effect. ARIA grid invariants (`aria-colindex`,
 * `aria-colcount`, `role="grid"`/`row`/`columnheader`/`gridcell`) are preserved
 * against the full visible-column sequence.
 */
export interface ColumnVirtualizationConfig {
  /**
   * Master switch. Omitted: the threshold decides. `false`: never windows — the
   * column-window computation returns a degenerate full window (no spacers, no
   * narrowing). `true`: windows once the threshold is met; it does NOT force
   * windowing below the threshold (set `activationColumnCount: 0` for that).
   */
  enabled?: boolean;
  /**
   * Columns rendered to the left of the visible window's first column and to
   * the right of the visible window's last column. Default `2`. Mirrors the
   * row-virtualization overscan convention. Out-of-bounds values (negative,
   * non-integer) are treated as `0` by the pure helper.
   */
  overscan?: number;
  /**
   * The column window is only narrowed when the SCROLLABLE (unpinned) column
   * count is `>= activationColumnCount`. Below the threshold the window is the
   * full degenerate window. Default `20`. Non-positive values disable the
   * threshold (window is always narrowed unless `enabled: false`).
   */
  activationColumnCount?: number;
}

/**
 * Fill handle config (Pro tier).
 *
 * Adds the bottom-right drag-fill gesture to the active range selection or
 * focused cell. At v1: Path A (repeat-only) — drag → repeat source value
 * along the locked axis. Series detection (Path B) is not yet supported.
 *
 * Accepted by every build; implemented by `@gridforge/react-pro`.
 */
export interface FillHandleConfig {
  /**
   * Master switch for the fill handle gesture, the bottom-right handle UI,
   * and the `onCellsFilled` callback. Default: `true`. When `false`, the
   * handle is not rendered, the gesture cannot be initiated, and no
   * `GridMutation` `kind: 'fill'` is ever dispatched. The Pro license gate
   * (explicit `'fillHandle'` violation key) still applies independently —
   * fill is unavailable on Basic regardless of this flag; setting
   * `enabled: true` on Basic fires a license violation report (watermark +
   * screen-reader announcement + once-per-session `console.warn`).
   */
  enabled?: boolean;
}

/**
 * Status / aggregation bar config (Basic indicators + Pro aggregation panels).
 *
 * The bar renders as a sibling of `.gf-table-wrapper` inside `.gf-container`,
 * displaying default status indicators on the left (Basic, no license gate) and
 * aggregation panels on the right (one per column with `column.aggregation` set;
 * Pro — REUSES the `'aggregation'` license-violation key from the aggregation
 * engine; no new gate is registered).
 *
 * The aggregation engine provides the license gate, `runAggregation`, and the
 * `column.aggregation` field that this bar consumes.
 */
export interface StatusBarConfig {
  /**
   * Master switch for the entire status bar. Default: `true` (opt-out shape).
   * When `false`, the bar is not rendered, no indicators evaluate, no aggregation
   * panels evaluate, no `useGridStatus.announce()` emit from the bar. The
   * engine's `'aggregation'` license gate is unaffected — that
   * gate fires on `column.aggregation` presence regardless of bar visibility.
   */
  enabled?: boolean;
  /**
   * Per-indicator opt-out. Each field defaults to `true` (the indicator renders
   * when its underlying grid state is non-empty). Setting any field to `false`
   * suppresses that indicator unconditionally; the bar still renders the
   * remaining indicators and aggregation panels.
   */
  indicators?: {
    /** "Showing N of M rows" indicator. Default: `true`. */
    rowCount?: boolean;
    /** "5 cells selected" or "3 rows selected" indicator. Default: `true`. */
    selectedCount?: boolean;
    /** "Filter active" indicator (renders when `columnFilters.length > 0`). Default: `true`. */
    filterActive?: boolean;
    /** "Sort active (N columns)" indicator (renders when `sorting.length > 0`). Default: `true`. */
    sortActive?: boolean;
    /**
     * Page indicator. RESERVED at v1 — accepted by the type system for forward
     * compatibility with pagination; produces no visible element
     * at v1 regardless of value. Default: `true`.
     */
    pageIndicator?: boolean;
  };
  /**
   * Aggregation panels master switch. Default: `true`. When `false`, no panels
   * render even if `column.aggregation` is set on one or more columns. The
   * engine's Pro license gate (`'aggregation'` violation key) is
   * independent of this flag — setting `column.aggregation` on Basic still
   * fires the violation regardless of `aggregationPanels`.
   */
  aggregationPanels?: boolean;
}

/**
 * Quick-filter (single global search) config. Basic — UNGATED:
 * no license check, no feature-violation key, no watermark. Behaves identically
 * on Basic and Pro.
 *
 * Namespaced under `config.quickFilter: QuickFilterConfig`.
 */
export interface QuickFilterConfig {
  /**
   * Master switch for the quick-filter primitive. Default: `false` — the quick
   * filter is OPT-IN. Set `config.quickFilter: { enabled: true }` to activate.
   *
   * It gates whether the primitive RESPONDS:
   *  - `false` (default, including when the `quickFilter` block is omitted):
   *    no integrated filter bar renders, `setQuickFilterText` /
   *    `getQuickFilterText` are no-ops, `getQuickFilterText()` returns `''`,
   *    `<QuickFilter />` renders but its input is inert (no state writes), the
   *    quick-filter predicate is forced to pass-through (the column-filter tree
   *    alone decides visibility), and `onQuickFilterChanged` never fires.
   *  - `true`: the grid renders the integrated filter bar (unless `bar: false`);
   *    `setQuickFilterText` / `getQuickFilterText` write/read the quick-filter
   *    state; a non-empty query participates in the filter pipeline;
   *    `<QuickFilter />` is live; `onQuickFilterChanged` fires.
   *
   * Default-OFF (opt-in), mirroring `columnReorder`.
   *
   * v1 minimality: `enabled` and `bar` are the ONLY fields. `debounceMs`,
   * `excludeFromQuickFilter`, `quickFilterMatcher`, and `fuzzy` are ALL
   * not available yet (planned as Pro) and are intentionally absent here. Debounce is a fixed
   * 150 ms.
   */
  enabled?: boolean;
  /**
   * Whether the grid renders the built-in integrated filter bar when `enabled`.
   * Default `true`. Set `false` to suppress the bar while keeping the primitive
   * live (custom placement via the standalone `<QuickFilter />` / headless API).
   * No effect when `enabled` is false.
   */
  bar?: boolean;
}

/**
 * Undo/redo middleware config.
 *
 * Each mutating gesture (cell-edit commit, paste, cut) produces exactly one entry
 * on the per-grid-instance undo stack regardless of how many cells it touched —
 * one 10K-cell paste is one undo entry, not 10,000. Cmd/Ctrl+Z pops the stack;
 * Cmd/Ctrl+Shift+Z replays from the redo stack. Validation-failed commits are
 * NOT recorded.
 */
export interface UndoRedoConfig {
  /**
   * Master switch for the undo/redo middleware, keyboard bindings
   * (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z), and ref methods (undo/redo/canUndo/canRedo).
   * Default: `true` (Basic, opt-out).
   * When `false`: ref methods are no-ops returning `false`; keyboard handler is a
   * preventDefault-then-no-op (same pattern as `config.clipboard.<action>.enabled: false`).
   */
  enabled?: boolean;
  /**
   * Maximum number of mutations retained per direction (undo stack and redo
   * stack are sized independently up to this depth). One paste gesture is one
   * mutation, regardless of how many cells it touched. Default: `50`. Negative
   * or zero values are treated as `50` (the default) — disable by setting
   * `enabled: false`, not by setting `depth: 0`. Implementation clamps to a
   * soft cap of `1000` to prevent unbounded memory if a consumer mis-configures.
   */
  depth?: number;
}

/**
 * Conditional-formatting feature configuration. Nested under
 * `config.conditionalFormatting`; all
 * sub-aspects (`rules`, `colorScales`, `dataBars`, `iconSets`) nest within.
 *
 * License gates:
 * - `rules` triggers the `'conditionalFormatting'` Pro gate.
 * - `colorScales` / `dataBars` / `iconSets` (any of the three) trigger the
 *   `'conditionalFormatting.excelParity'` Pro gate. Their fields are reserved here so the
 *   `ConditionalFormattingConfig` shape stays forward-compatible.
 */
export interface ConditionalFormattingConfig {
  /**
   * Master switch. Default: `true` (opt-out shape, matching `StatusBarConfig.enabled: true` /
   * `UndoRedoConfig.enabled: true` precedent). When `false`, the rule engine
   * and Excel-parity primitives are suppressed entirely: no rule evaluation,
   * no per-cell style emission, no inner data-bar `<div>`, no icon prefix.
   * The two license gates (`'conditionalFormatting'` and
   * `'conditionalFormatting.excelParity'`) do NOT fire when
   * `enabled === false` (master switch suppresses opt-in activation;
   * Code-of-Honor predicate is `enabled !== false && (has-rules ||
   * has-excel-parity)`).
   */
  enabled?: boolean;

  /** Pro-tier declarative rules. */
  rules?: readonly ConditionalFormattingRule[];

  /** Excel-parity color scales (Pro). */
  colorScales?: readonly ColorScaleSpec[];

  /** Excel-parity data bars (Pro). */
  dataBars?: readonly DataBarSpec[];

  /** Excel-parity icon sets (Pro). */
  iconSets?: readonly IconSetSpec[];
}

/**
 * Conditional-formatting theme tokens. Five semantic tokens × three property
 * axes = 15 fields. Lives under the `theme.colors.cf.*` namespace.
 *
 * Consumer custom themes may OMIT this block entirely; `themeApplier` emits
 * synthesized defaults in that case.
 */
export interface ConditionalFormattingColorTokens {
  warningBg?: string;
  warningFg?: string;
  warningEmphasis?: string;
  errorBg?: string;
  errorFg?: string;
  errorEmphasis?: string;
  successBg?: string;
  successFg?: string;
  successEmphasis?: string;
  infoBg?: string;
  infoFg?: string;
  infoEmphasis?: string;
  neutralBg?: string;
  neutralFg?: string;
  neutralEmphasis?: string;
}

/**
 * What the PDF export does with columns that do not fit one page.
 * - `'fit'` (default): every column stays on the one page, narrowed to fit.
 * - `'paginate'`: columns keep their widths and the ones that do not fit continue on the
 *   following pages.
 */
export type PdfOverflow = 'fit' | 'paginate';

/**
 * Page order when `overflow` is `'paginate'`.
 * - `'down-then-across'` (default): every row of the first group of columns, then the next group.
 * - `'across-then-down'`: the column groups of the first page of rows, then the next rows.
 */
export type PdfPageOrder = 'down-then-across' | 'across-then-down';

/** Layout of the PDF export, set as `config.export.pdf` or per call. */
export interface PdfExportConfig extends ExportFormatConfig {
  /** How columns that do not fit one page are handled (default: `'fit'`). */
  overflow?: PdfOverflow;
  /** Page order for `overflow: 'paginate'` (default: `'down-then-across'`). Ignored otherwise. */
  pageOrder?: PdfPageOrder;
  /**
   * Ids of columns repeated at the left of every page of columns, for `overflow: 'paginate'`
   * (default: none). Ids that match no exported column are ignored, and only as many fit as take up to half the printable width. Ignored with `'fit'`.
   */
  repeatColumns?: string[];
}

export interface GridConfig<TData = any> {
  editing?: EditingConfig;
  /**
   * Validation config. Row validators (`ValidationConfig`) are implemented by `@gridforge/react-pro`;
   * without it they are ignored.
   */
  validation?: import('@gridforge/core').ValidationConfig;
  selection?: SelectionConfig;
  navigation?: NavigationConfig;
  /**
   * Accessibility settings (Basic). `label` is the grid's accessible name (`aria-label` on the
   * `role="grid"` element), announced by screen readers when focus enters the grid. WAI-ARIA 1.2
   * lists an accessible name as required for the `grid` role. Omitted or empty: the grid has no
   * name.
   */
  accessibility?: { label?: string };
  virtualization?: VirtualizationConfig;
  /**
   * Column virtualization config (Basic, automatic by threshold; all four Render Paths).
   * See `ColumnVirtualizationConfig`. Activation: on once
   * the scrollable column count reaches `activationColumnCount` (default 20); `enabled: false`
   * opts out.
   */
  columnVirtualization?: ColumnVirtualizationConfig;
  pinnedColumns?: PinnedColumnConfig;
  layout?: GridLayoutConfig;
  columnResize?: ColumnResizeConfig;
  /**
   * Column reordering config (Basic). Master switch for drag-to-reorder,
   * the `Ctrl+Shift+Left/Right` keyboard binding, and the imperative
   * `setColumnOrder` / `getColumnOrder` API. Default `enabled: false`
   * (opt-in). See `ColumnReorderConfig`.
   */
  columnReorder?: ColumnReorderConfig;
  /**
   * Sorting config (Basic). Master switch for header-click sort and gesture-multi-sort.
   * When `enabled: false`, all columns become non-sortable regardless of per-column `sortable`.
   * `multiColumn` toggles shift+click multi-sort gestures; programmatic `setSortModel` always
   * accepts multi-entry models.
   */
  sorting?: SortingConfig;
  formatting?: FormattingConfig;
  /**
   * Header/body text layout: default single-line truncation; use `wrap` to allow multi-line.
   * Applies to built-in text and to custom `renderCell`, `renderHeader` and function-header content
   * alike. Per-column override: `column.meta.textOverflow`.
   */
  textOverflow?: GridTextOverflowConfig;
  /**
   * Built-in Basic: `basic`, `basic-dark`, `spreadsheet`, `spreadsheet-dark`, `compact`, `compact-dark`.
   * Pro built-in ids (`excel`, `finance`, `minimal-pro`, and `-dark` variants) need the `@gridforge/react-pro` package
   * imported in the app, which brings the presets and their styles. With it they always resolve to those presets; without a Pro license, commercial
   * enforcement applies (same as other premium features), not a swap to `basic`. Without it they resolve to `basic`.
   * Custom `GridTheme` objects are always allowed. When omitted, `basic` is used.
   */
  theme?: string | GridTheme;
  /**
   * Density level — orthogonal axis to theme. Picks the spacing + typography scale from the
   * active theme's `densities`. When unset, the theme's `defaultDensity` is used. Tier-independent.
   */
  density?: DensityLevel;
  appearance?: GridAppearanceConfig;
  /**
   * Right-click context menu config. Pro-tier surface under report-only enforcement,
   * implemented by `@gridforge/react-pro`. See `ContextMenuConfig`.
   */
  contextMenu?: ContextMenuConfig;
  /**
   * Consumer config for clipboard actions (Copy / Paste / Cut). Each action defaults
   * to `enabled: true`; setting `enabled: false` makes the action a no-op at both the
   * keyboard handler (Ctrl+C / Ctrl+V / Ctrl+X) and the right-click menu (item filtered
   * before iteration; the menu and its filter are in `@gridforge/react-pro`, so without it
   * only the keyboard handler applies). Tier-independent: disabling via config does not change tier
   * semantics.
   */
  clipboard?: ClipboardConfig;
  /**
   * Undo/redo middleware config (Basic). Master switch for the cell-edit / paste / cut
   * gesture-level undo stack, the keyboard bindings (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z),
   * and the imperative ref methods (`undo`, `redo`, `canUndo`, `canRedo`).
   * Tier-independent. Default: `{ enabled: true, depth: 50 }`. See `UndoRedoConfig`.
   */
  undoRedo?: UndoRedoConfig;
  /**
   * Fill handle config (Pro tier — inherited via `selection.cell: 'multi'`;
   * no new license gate). Master switch for the bottom-right drag-fill gesture,
   * the portal-rendered handle UI, and the `onCellsFilled` callback. Default:
   * `{ enabled: true }`. Accepted by every build; implemented by
   * `@gridforge/react-pro`. See `FillHandleConfig`.
   */
  fillHandle?: FillHandleConfig;
  /**
   * Status / aggregation bar config (Basic indicators + Pro aggregation panels —
   * Pro panels REUSE the aggregation engine's `'aggregation'` violation key, no new gate).
   * Default: `{ enabled: true }`. See `StatusBarConfig`.
   */
  statusBar?: StatusBarConfig;
  /**
   * Conditional formatting config (Pro: declarative rules and the Excel
   * parity primitives). The Basic-tier `getRowClass` / `getCellClass`
   * callbacks are TOP-LEVEL props on `<GridForge>`, not part of this config block.
   *
   * Default: `{ enabled: true }`. When omitted, no rules / no Excel-parity
   * primitives are evaluated; the master switch is implicitly on so the
   * shape is consistent with `statusBar` and `undoRedo`.
   */
  conditionalFormatting?: ConditionalFormattingConfig;
  /**
   * Header-filter config. Community except OR across columns and per-column `commitMode`.
   * REUSES the existing `'headerFilter'` violation key. OR across columns and
   * per-column `commitMode` are implemented by `@gridforge/react-pro`.
   * Default: `{ enabled: true, layout: 'inline', defaultCaseSensitive: false }`.
   */
  headerFilter?: HeaderFilterConfig;
  /**
   * Quick-filter (single global search) config (Basic — UNGATED). Default:
   * `{ enabled: false }` — OPT-IN. Omitted ⇒ treated as `{ enabled: false }`;
   * the primitive is inert until you set `{ enabled: true }` (no UI renders on
   * its own). See `QuickFilterConfig`.
   */
  quickFilter?: QuickFilterConfig;
  /**
   * Inline style overrides (Basic, ungated) — `{ cell?, header?, row?, container? }`,
   * each a `React.CSSProperties` merged onto the matching element (container, header
   * cells, body rows, body cells). See `GridStyles`. The fuller interaction-styling
   * system is roadmapped; this is the minimal shipped subset.
   */
  styles?: GridStyles;
  className?: string;
  licenseKey?: string | null;
  /**
   * Export settings: which rows an export writes (`exportedRows`, and `csv`, `xlsx` or `pdf`
   * for one format; every tier, CSV included). `xlsx` and `pdf` are also the Pro opt-ins.
   * Excel and PDF default to disabled; consumers must opt in explicitly. Without
   * the opt-in the export factory returns an error result mentioning the missing
   * config field, regardless of license tier. With opt-in on Basic, the export
   * proceeds AND a `'export.xlsx'` / `'export.pdf'` feature violation is recorded
   * on the grid context (uniform activation rule).
   */
  export?: ExportConfig;
  /**
   * Pro-tier formulas opt-in.
   * Default: undefined (opt-out). Gates BOTH runtime evaluation AND the violation
   * predicate. Pro without opt-in: literal strings, no eval, no violation.
   * Basic + opt-in: literal strings + `'formulas'` feature violation. Basic
   * without opt-in: literal strings, no violation.
   */
  formulas?: {
    enabled?: boolean;
  };
  /**
   * Pro plugins opt-in.
   * Declarative plugin registration. Both this declarative path and the imperative
   * `pluginManager.register(plugin)` path contribute to the `'plugins'` violation
   * predicate.
   */
  plugins?: {
    list?: GridPlugin[];
  };
  pluginManager?: {
    setLicenseResult(result: MinimalLicenseState | null): void;
    /**
     * @deprecated Vestigial — `'plugins'` violations are now fired from the
     * canonical `useLicenseViolations` hook based on plugin presence (declarative
     * + imperative). Retained for one minor for backward compatibility; no longer
     * called by `PluginManager.register`.
     */
    setFeatureViolation?(featureKey: string | null): void;
    /**
     * Optional accessor exposed by `PluginManager` so the canonical violations hook
     * can detect imperatively-registered plugins. Absent → treat as empty list.
     */
    getAllPlugins?(): GridPlugin[];
  };
}

export type CellEditStartHandler<TData = any> = (
  rowIndex: number,
  columnId: string,
  row: Row<TData>
) => void;

export type CellEditEndHandler<TData = any> = (
  rowIndex: number,
  columnId: string,
  value: any,
  previousValue: any,
  row: Row<TData>
) => void;

export type CellEditCancelHandler<TData = any> = (
  rowIndex: number,
  columnId: string,
  row: Row<TData>
) => void;

/**
 * Which rows an export writes. `'filteredAndSorted'` (default): the rows the grid shows, in the
 * order it shows them. `'all'`: every row, in data order, filter and sort ignored.
 */
export type ExportedRows = 'filteredAndSorted' | 'all';

/** Export settings that apply to one format; they override the `config.export` ones. */
export interface ExportFormatConfig {
  /** Which rows this format writes. Absent: `config.export.exportedRows`. */
  exportedRows?: ExportedRows;
}

/** `config.export`. */
export interface ExportConfig {
  /**
   * Which rows every export writes (default `'filteredAndSorted'`). A format's own setting
   * overrides it, and the `exportedRows` option of one `export(...)` call overrides both.
   */
  exportedRows?: ExportedRows;
  /** CSV settings. CSV needs no opt-in. */
  csv?: ExportFormatConfig;
  /**
   * Opt-in for Excel export (Pro), `format: 'excel'` in `export(...)`. `true`, or an object that
   * opts in and sets Excel's own settings. Default false.
   */
  xlsx?: boolean | ExportFormatConfig;
  /**
   * Opt-in for PDF export (Pro): `true`, or an object that opts in and sets PDF's own settings,
   * including the page layout (`PdfExportConfig`). Options of one `export(...)` call win. Default false.
   */
  pdf?: boolean | PdfExportConfig;
}

export type SelectionChangeHandler = (selection: RangeSelection | null) => void;

export type CellFocusHandler<TData = any> = (
  rowIndex: number,
  columnId: string,
  row: Row<TData>
) => void;

export type CellRenderer<TData = any> = (props: CellRendererProps<TData>) => React.ReactNode;
export type HeaderRenderer<TData = any> = (props: HeaderRendererProps<TData>) => React.ReactNode;

export interface CellRendererProps<TData = any> {
  cell: Cell<TData, unknown>;
  row: Row<TData>;
  value: any;
  rowIndex: number;
  columnId: string;
  isEditing: boolean;
  isFocused: boolean;
  isSelected?: boolean;
  isInRange: boolean;
  onStartEdit: () => void;
  onValueChange: (value: any) => void;
  onFocus: (event?: React.MouseEvent | React.FocusEvent) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  isChanged?: boolean;
  editStartMode?: 'select-all' | 'caret-end';
  /**
   * The cell's built-in content (formatted text, badge or checkbox), with `className` added to and `style` merged
   * over its root. Calling it makes this the grid's built-in cell (formatting, read-only and
   * changed state, checkbox toggle, editing) whose content is what `renderCell` returns, so the app can wrap the
   * built-in content or style it. Call it while `renderCell` runs and use the result once: a second call in the
   * same render returns `null`, and a call made later (from a child component) renders nothing.
   */
  renderDefaultCell: (options?: {
    className?: string;
    style?: React.CSSProperties;
  }) => React.ReactNode;
}

/**
 * A developer's cell editor (MUI X names). Called while the cell is in
 * edit mode with the current edit value. Enter saves and moves down, Tab saves and moves right,
 * Escape cancels, click-away saves, as for a built-in editor; `event.stopPropagation()` in the
 * editor's `onKeyDown` keeps a key from the grid. Return `null` / `undefined` to use the built-in
 * editor for that cell.
 */
export type CellEditRenderer<TData = any> = (
  props: CellEditRendererProps<TData>
) => React.ReactNode;

export interface CellEditRendererProps<TData = any> {
  cell: Cell<TData, unknown>;
  row: Row<TData>;
  rowIndex: number;
  columnId: string;
  /** The current edit value; it starts as the cell's value, however the edit was opened. */
  value: any;
  /**
   * The key that opened the edit (a typed character, `Enter`, `Delete`, `Backspace`), or `null` for
   * a double-click or a programmatic start. The editor decides what to do with it, as AG Grid's
   * `eventKey`: e.g. start a text editor from the typed character, clear on Delete.
   */
  eventKey: string | null;
  /** Changes the edit value. A string is parsed by the column's type on commit. */
  setEditCellValue: (value: any) => void;
  /**
   * The cell's built-in editor (text and number, date, datetime, time, checkbox), with `className` added to and
   * `style` merged over its root. Calling it makes the edit the built-in editor's: its keys,
   * commit, click-away and validation message; the app wraps it or styles it.
   *
   * - `value` follows the typing: the value the editor holds now (a `Date` or `null` for date editors, a number for
   *   number columns), and `renderEditCell` runs again on each change. While the typed text is not a full date yet,
   *   or does not parse, `value` stays the start value. The very first call can still get the stored
   *   value as `renderCell` gets it (e.g. a date string). `setEditCellValue` has no effect on this path.
   * - Ok/Cancel (apply) mode: a calendar pick shows in `value` but is saved only on Ok; a click-away keeps the old value.
   * - Do not switch between your editor and the built-in one based on `value`: decide from something
   *   that does not change while the user types (the row, the stored value).
   *
   * Call it while `renderEditCell` runs, once: a second call, or a call from your own editor, returns `null`.
   * Return its result, as is or wrapped (another editor returned after calling it has no Enter, Tab, Escape or
   * save), and keep the elements around it the same for the whole edit, changing only `className` / `style`
   * (a wrapper added or removed by `value` rebuilds the editor while the user types). Prefer
   * `renderDefaultEditor({ className: isBad(value) ? 'bad' : undefined })`.
   */
  renderDefaultEditor: (options?: {
    className?: string;
    style?: React.CSSProperties;
  }) => React.ReactNode;
}

export interface HeaderRendererProps<TData = any> {
  column: ColumnDef<TData>;
  header: any;
  isFocused: boolean;
}

/**
 * A column's `meta[PLUGIN_HEADER_RENDERER]` draws its header cell while `column.header` stays the
 * column's text name (announcements, filters, editor label, tooltip, export). Set by add-ons.
 */
export const PLUGIN_HEADER_RENDERER: unique symbol = Symbol.for('gridforge.headerRenderer') as any;

export interface GridPlugin {
  name: string;
  version?: string;
  hooks?: {
    /** `grid` has the methods of the grid's `ref`. */
    onInit?: (config: GridConfig, grid: GridRef) => void;
    onDestroy?: () => void;
    onCellChange?: CellChangeHandler;
    onCellEditStart?: CellEditStartHandler;
    onCellEditEnd?: CellEditEndHandler;
  };
  components?: {
    cell?: CellRenderer;
    header?: HeaderRenderer;
  };
}

export interface GridForgeProps<TData = any, TRow = any> {
  rows: number | readonly TRow[];
  columns: GridColumn<TData>[];
  getCellValue: GetCellValue<TData>;
  onCellChange: CellChangeHandler<TData, TRow>;
  config?: GridConfig<TData>;
  licenseKey?: string | null;
  renderCell?: (props: any) => React.ReactNode;
  /**
   * Grid-wide cell editor. `column.meta.renderEditCell` wins per column; with neither,
   * or when it returns `null`, the built-in editor is used. See `CellEditRenderer`.
   */
  renderEditCell?: CellEditRenderer<TData>;
  renderHeader?: (props: any) => React.ReactNode;
  isCellEditable?: (rowIndex: number, columnId: string, rowRef?: TRow) => boolean;
  /**
   * Fires whenever the sort model changes — both user gestures (header click /
   * shift+click) and programmatic writes via `gridRef.current.setSortModel(...)`.
   * Does NOT fire on initial mount, and does NOT fire for no-op transitions
   * (the new model is structurally equal to the previous one).
   */
  onSortChanged?: (newModel: SortModelEntry[], prevModel: SortModelEntry[]) => void;
  /**
   * Fires whenever the filter model changes — both user gestures (popover /
   * inline UI edits) and programmatic writes via
   * `gridRef.current.setFilterModel(...)`. Does NOT fire on initial mount,
   * and does NOT fire for no-op transitions (the new tree is structurally
   * equal to the previous per `isFilterExpressionEqual`). Also fires once,
   * with the empty tree, when `config.headerFilter.enabled` turns off while
   * the stored model is not empty, even if its leaves have no value yet
   */
  onFilterChanged?: (newModel: FilterExpression, prevModel: FilterExpression) => void;
  /**
   * Fires whenever the quick-filter query changes — user typing via
   * `<QuickFilter />` (post-debounce commit) OR programmatic
   * `gridRef.current.setQuickFilterText(...)`. Does NOT fire on initial mount,
   * and does NOT fire for no-op transitions (new text strictly equals previous
   * text). SEPARATE from `onFilterChanged` (which stays column-filter-tree-only);
   * the two callbacks never alias. Never fires when
   * `config.quickFilter.enabled` is `false`.
   */
  onQuickFilterChanged?: (text: string, prevText: string) => void;
  /**
   * Fires whenever the column order changes — both user gestures (drag drop,
   * `Ctrl+Shift+Left/Right` keyboard binding) and programmatic writes via
   * `gridRef.current.setColumnOrder(...)`. Does NOT fire on initial mount,
   * and does NOT fire for no-op transitions (the new order is structurally
   * equal to the previous one).
   *
   * The `newOrder` array is the post-commit visible column-id sequence,
   * including `__gf_row_select__` at its leftmost natural position.
   * `prevOrder` is the immediately-prior committed sequence. When a drag
   * crosses a pinned-pane boundary, the new pane membership is reflected
   * in `newOrder` and in the engine-derived pinned partitioning — consumers
   * reading pinned membership should re-read accordingly.
   */
  onColumnOrderChanged?: (newOrder: string[], prevOrder: string[]) => void;
  /**
   * Fires once per fill commit — a fill-handle drag, or a keyboard fill
   * (`Ctrl/Cmd+D`, `Ctrl/Cmd+Enter`) — AFTER `dispatchMutation` has
   * returned and BEFORE any post-fill range update (a drag sets the range to the
   * filled rectangle; a keyboard fill leaves the user's selection unchanged and
   * makes none). Does NOT fire on ESC / pointercancel; does NOT fire when the
   * fill resolves to a no-op (`filledCount + skippedCount === 0`) or crosses a
   * pinned-pane boundary (silent no-op).
   *
   * The `cells` array
   * carries the model-row-index / column-id tuples actually written
   * (skipped cells excluded); `mode` is always `'repeat'` for now —
   * series fill will populate `'series'` here without an API change.
   */
  onCellsFilled?: (event: {
    /**
     * The model-row-index / column-id tuples actually written by the fill
     * (skipped cells excluded). Each `rowIndex` is in RAW space
     * (`[0, rows.length)`), identity-stable across filter/sort gestures —
     * the consumer's documented pattern `const row = rows[rowIndex]`
     * resolves to the correct record under any filter or sort state.
     */
    cells: { rowIndex: number; columnId: string; prevValue: unknown; nextValue: unknown }[];
    /**
     * Always `'repeat'` for now (including multi-cell fills). Series
     * detection will populate `'series'` here without an API change.
     */
    mode: 'repeat' | 'series';
    /** Count of editable cells whose value was written (== cells.length). */
    filledCount: number;
    /** Count of cells in the target rectangle skipped due to read-only or parser failure. */
    skippedCount: number;
    /**
     * The cells the values were read from, at commit. For a drag it is the
     * source range frozen at gesture start, inside `targetRange`. For
     * `Ctrl/Cmd+D` on a single cell or a single row it is the row directly
     * above, which lies OUTSIDE `targetRange`. For `Ctrl/Cmd+Enter` while
     * editing it is the edited cell, which is also written.
     */
    sourceRange: RangeSelection;
    /**
     * The rectangle that was filled: for a drag, the post-fill
     * `rangeSelection`; for a keyboard fill, the user's selection,
     * unchanged.
     */
    targetRange: RangeSelection;
  }) => void;
  className?: string;
  style?: React.CSSProperties;
  /**
   * Per-row class callback (Basic — no license gate). Returns a className
   * string (or array of strings) to apply to the `<tr>` / `<div>` row element.
   * Return `null` (or `undefined`) to apply no class.
   *
   * **Per-row identity:** the callback is invoked once per visible row per
   * render-affecting change (data, sort, filter, pagination, theme).
   * Memoized at the renderer layer keyed on `(row.id, rowIndex)`; the
   * consumer must ensure the callback's return value is stable across
   * identical inputs (use `useCallback` if the callback closes over state).
   *
   * **Top-level prop:** consumer-facing features normally expose configuration via
   * `config.<feature-namespace>: <Feature>Config`. This prop is a deliberate
   * top-level exception — the callback is structurally a render-time function
   * prop, not configuration data. Config-shaped knobs for
   * conditional formatting (Pro rules + Excel parity) live under
   * `config.conditionalFormatting`.
   */
  getRowClass?: (row: TData, rowIndex: number) => string | string[] | null | undefined;
  /**
   * Per-cell class callback (Basic — no license gate). Returns a className
   * string (or array of strings) to apply to the cell DOM element. Return
   * `null` (or `undefined`) to apply no class.
   *
   * The `column` parameter is the FULL `GridColumn<TData>` object (for
   * maximum flexibility, matching the
   * `getCellValue(rowIndex, columnId, rowRef)` precedent). `value` is the
   * cell value extracted via the column's accessor (matching what cell
   * renderers receive).
   *
   * **Memoization contract.** Same as `getRowClass`. Memoized at the renderer
   * layer keyed on `(row.id, rowIndex, column.id, value)`. The consumer's
   * callback must be stable; use `useCallback`.
   *
   * **Top-level prop:** see `getRowClass` JSDoc.
   */
  getCellClass?: (
    row: TData,
    column: GridColumn<TData>,
    value: unknown
  ) => string | string[] | null | undefined;
}

/** Export ref: imperative API plus export entry (Grid composes export in react layer). */
export type GridRef = import('./engine/imperative').GridImperativeRefApi & {
  export: (options: unknown) => Promise<unknown>;
};
