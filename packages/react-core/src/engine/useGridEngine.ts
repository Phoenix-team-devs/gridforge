/**
 * Unified grid engine facade. Composes editing, selection, navigation, pinned columns,
 * feature modules, and derived view into a single API. Feature modules contribute
 * state/commands/view slices; base + features are composed in a predictable order.
 */
import { useEffect, useMemo, useCallback } from 'react';
import type { DensityLevel, GridConfig, GridTheme } from '../types';
import { useGridContext } from '../GridContext';
import { parseThemeSpacingPx } from '../utils/parseThemeSpacingPx';
import { useGridEditing } from '../hooks/useGridEditing';
import { booleanValueValidator } from '@gridforge/core';
import type { Validator } from '@gridforge/core';
import { useGridSelection } from '../hooks/useGridSelection';
import { useGridNavigation } from '../hooks/useGridNavigation';
import { usePinnedColumns } from '../hooks/usePinnedColumns';
import { getColumnId, getSectionColumnIds } from './descriptors';
import { normalizeSelectionConfig } from './selectionConfig';
import { composeState, composeCommands } from './features/compose';
import { useChangedCellsFeature } from './features/changedCells';
import { useMutationDispatcher } from './mutationDispatcher';
import type {
  GridEngine,
  GridEngineState,
  GridEngineCommands,
  GridEngineView,
  EffectiveVirtualizationConfig,
  UseGridEngineOptions,
} from './types';

const DEFAULT_ROW_HEADER_PX = 40;

/** Config wins when user passes a finite numeric height (including 0, matching previous `??` behavior for 0). */
function resolveVirtualHeightPx(
  explicit: number | undefined,
  themeSpacing: string | undefined
): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    return explicit;
  }
  return parseThemeSpacingPx(themeSpacing) ?? DEFAULT_ROW_HEADER_PX;
}

function computeEffectiveVirtualizationConfig(
  config: GridConfig | undefined,
  rowCount: number,
  theme: GridTheme,
  density: DensityLevel
): EffectiveVirtualizationConfig {
  const rowThreshold = config?.virtualization?.rowVirtualizationThreshold ?? 50;
  const shouldEnableRow = rowCount > rowThreshold;
  const v = config?.virtualization;
  // Active density level provides the spacing tokens used for virtualization sizing.
  const activeSpacing = theme.densities?.[density]?.spacing;
  // Row and header heights are layout settings (`config.layout`), used on every render path.
  const layout = config?.layout;
  const rowHeight = resolveVirtualHeightPx(layout?.rowHeight, activeSpacing?.rowHeight);
  const headerHeight = resolveVirtualHeightPx(layout?.headerHeight, activeSpacing?.headerHeight);
  return {
    ...v,
    enabled: v?.enabled ?? shouldEnableRow,
    rowHeight,
    headerHeight,
    overscan: v?.overscan ?? 10,
    rowCount: v?.rowCount ?? rowCount,
  };
}

export function useGridEngine<TData = any>(
  options: UseGridEngineOptions<TData>
): GridEngine<TData> {
  const {
    columns,
    rowCount,
    config,
    onCellChange,
    isCellEditable,
    isEnterStop,
    getCellValue,
    getDisplayRowCount,
    displayRowIndexToRawStrict,
    getRawToDisplay,
    cellRange,
    validateRow,
  } = options;
  const { theme, density } = useGridContext<TData>();

  const effectiveSelectionConfig = useMemo(
    () => normalizeSelectionConfig(config?.selection),
    [config?.selection]
  );

  const getColumn = useCallback(
    (columnId: string) => {
      const idx = columns.findIndex((c, i) => getColumnId(c, i) === columnId);
      if (idx < 0) return null;
      const column = columns[idx] as any;
      // Auto-prepend the built-in boolean
      // validator on `format.type: 'boolean'` columns so commits are validated even when
      // the editor is overridden to text. The augmentation happens here (not in
      // useGridColumns) because the validation pipeline reads from the raw `columns`
      // array, not the enhanced render-side ones.
      if (column?.meta?.format?.type === 'boolean') {
        const userValidators: Validator[] = column.validators ?? [];
        if (!userValidators.includes(booleanValueValidator)) {
          return { ...column, validators: [booleanValueValidator, ...userValidators] };
        }
      }
      return column;
    },
    [columns]
  );

  // Undo/redo middleware dispatcher. Created
  // BEFORE the editing hook so the `commitEdit` success path can route through
  // it. Engine-side `addChangedCell` / `removeChangedCell` and the consumer's
  // `onCellChange` are attached via the effect at the bottom of this hook — by
  // first commit time the effect has run (React flushes effects before any user
  // gesture can fire).
  const mutationDispatcher = useMutationDispatcher({
    depth: config?.undoRedo?.depth,
  });

  // Stable reference for `isCellChanged` consumed by the editing hook to capture
  // `prevDirty` for the `cell-edit` `GridMutation` envelope. The actual
  // changed-cells state lives on `changedCellsContribution` below; we wrap with
  // a stable closure that reads through the contribution's latest state via
  // its `isCellChanged` callback (changedCells holds the Set in a ref and bumps
  // a version counter, so the callback identity refreshes as the Set changes
  // while the read itself always sees the live Set — and we only read at commit
  // time regardless).
  const featureContext = useMemo(() => ({ options }), [options]);
  const changedCellsContribution = useChangedCellsFeature(featureContext);
  const isCellChangedForEditing = useCallback(
    (rowIndex: number, columnId: string) =>
      changedCellsContribution.state?.isCellChanged?.(rowIndex, columnId) === true,
    [changedCellsContribution]
  );

  const editing = useGridEditing({
    config: config?.editing,
    onCellChange,
    validators: config?.editing?.validators,
    validateRow,
    getColumn,
    dispatcher: mutationDispatcher,
    getCellValue,
    isCellChanged: isCellChangedForEditing,
  });

  const selection = useGridSelection({
    config: effectiveSelectionConfig,
    // Row selection stores RAW keys and translates at its own boundaries. Same
    // injection shape as `getDisplayRowCount` above: stable getters, so the
    // selection callbacks are not recreated on every filter/sort gesture.
    displayRowIndexToRawStrict,
    getRawToDisplay,
    range: cellRange,
  });

  const pinnedColumns = usePinnedColumns({
    columns,
    pinnedColumns: config?.pinnedColumns,
  });

  // Navigation must operate in the same visual column order the user sees: left-pinned →
  // center → right-pinned. Without this, `currentCol ± 1` arithmetic inside
  // useGridNavigation produces the next column in original definition order, which diverges
  // from the rendered order whenever pinned columns reorder the visual layout.
  const navigationColumns = useMemo(() => {
    if (!pinnedColumns.hasPinnedColumns) return columns;
    return [
      ...pinnedColumns.pinnedLeft.columns,
      ...pinnedColumns.scrollable.columns,
      ...pinnedColumns.pinnedRight.columns,
    ];
  }, [columns, pinnedColumns]);

  // Navigation arithmetic operates in DISPLAY space
  // (`[0, displayRowCount)`) so `+1`/`-1` traversal under filter/sort lands
  // on the visually-adjacent row, closing Symptom A. The DISPLAY count is
  // supplied as a getter so the maps are read at call time (per-keystroke)
  // and the navigation callbacks remain referentially stable across
  // filter/sort gestures — avoiding cascade re-creates through the engine's
  // `useMemo` graph and respecting the three-pane render-loop constraint.
  // Test fixtures that don't supply `getDisplayRowCount` fall back to RAW
  // `rowCount`, which is correct under no-filter/no-sort.
  const navigation = useGridNavigation({
    config: config?.navigation,
    columns: navigationColumns,
    rowCount: getDisplayRowCount ?? rowCount,
    isCellEditable,
    isEnterStop,
  });

  // Attach the mutation dispatcher's late-bound callbacks (onCellChange,
  // addChangedCell, removeChangedCell). Effects run after commit; by first
  // user-driven mutation the attach has happened. The closures captured here
  // refresh whenever the underlying identity refreshes — the dispatcher reads
  // through a ref so it always sees the latest values.
  const addChangedCellForDispatcher = changedCellsContribution.commands?.addChangedCell as
    | ((rowIndex: number, columnId: string) => void)
    | undefined;
  const removeChangedCellForDispatcher = changedCellsContribution.commands?.removeChangedCell as
    | ((rowIndex: number, columnId: string) => void)
    | undefined;
  useEffect(() => {
    mutationDispatcher.attach({
      onCellChange: (rowIndex, columnId, value, rowRef) => {
        onCellChange?.(rowIndex, columnId, value as any, rowRef);
      },
      addChangedCell: (rowIndex, columnId) => {
        addChangedCellForDispatcher?.(rowIndex, columnId);
      },
      removeChangedCell: (rowIndex, columnId) => {
        removeChangedCellForDispatcher?.(rowIndex, columnId);
      },
    });
  }, [
    mutationDispatcher,
    onCellChange,
    addChangedCellForDispatcher,
    removeChangedCellForDispatcher,
  ]);

  const baseState: GridEngineState<TData> = useMemo(
    () => ({
      editingCell: editing.editingCell,
      isEditing: editing.isEditing,
      validationError: editing.validationError,
      rangeSelection: selection.rangeSelection,
      selectedRowKeys: selection.selectedRowKeys,
      isSelecting: selection.isSelecting,
      getFocusedCell: selection.getFocusedCell,
      getEditValue: editing.getEditValue,
      getEditInitialBuffer: editing.getEditInitialBuffer,
      getEditFromClear: editing.getEditFromClear,
      getEditFromTyping: editing.getEditFromTyping,
      getRowSelectionAnchor: selection.getRowSelectionAnchor,
      getSelectedCells: selection.getSelectedCells,
      isCellChanged: () => false,
    }),
    [
      editing.editingCell,
      editing.isEditing,
      editing.validationError,
      editing.getEditValue,
      editing.getEditInitialBuffer,
      editing.getEditFromClear,
      editing.getEditFromTyping,
      selection.rangeSelection,
      selection.selectedRowKeys,
      selection.isSelecting,
      selection.getFocusedCell,
      selection.getSelectedCells,
      selection.getRowSelectionAnchor,
    ]
  );

  const baseCommands: GridEngineCommands<TData> = useMemo(
    () => ({
      startEdit: editing.startEdit,
      cancelEdit: editing.cancelEdit,
      commitEdit: editing.commitEdit,
      validateLiveEdit: editing.validateLiveEdit,
      updateEditValue: editing.updateEditValue,
      syncEditValueRef: editing.syncEditValueRef,
      focusCell: selection.focusCell,
      clearFocusedCell: selection.clearFocusedCell,
      clearSelection: selection.clearSelection,
      selectRow: selection.selectRow,
      toggleRow: selection.toggleRow,
      setRowRangeSelection: selection.setRowRangeSelection,
      clearRowSelection: selection.clearRowSelection,
      endRangeSelection: selection.endRangeSelection,
      navigate: navigation.navigate,
      navigateByEnter: navigation.navigateByEnter,
      navigateByTab: navigation.navigateByTab,
      isCellInRange: selection.isCellInRange,
      isRowSelected: selection.isRowSelected,
      addChangedCell: () => {},
      clearChangedCells: () => {},
      removeChangedCell: () => {},
    }),
    [
      editing.startEdit,
      editing.cancelEdit,
      editing.commitEdit,
      editing.updateEditValue,
      editing.syncEditValueRef,
      selection.focusCell,
      selection.clearFocusedCell,
      selection.clearSelection,
      selection.selectRow,
      selection.toggleRow,
      selection.setRowRangeSelection,
      selection.clearRowSelection,
      selection.endRangeSelection,
      navigation.navigate,
      navigation.navigateByEnter,
      navigation.navigateByTab,
      selection.isCellInRange,
      selection.isRowSelected,
    ]
  );

  const state = useMemo(
    () => composeState(baseState, changedCellsContribution),
    [baseState, changedCellsContribution]
  );

  const commands = useMemo(
    () => composeCommands(baseCommands, changedCellsContribution),
    [baseCommands, changedCellsContribution]
  );

  const virtualizationConfig = useMemo(
    () => computeEffectiveVirtualizationConfig(config, rowCount, theme, density),
    [config, rowCount, theme, density]
  );

  const sectionColumnIds = useMemo(() => getSectionColumnIds(pinnedColumns), [pinnedColumns]);

  const view: GridEngineView<TData> = useMemo(
    () => ({
      pinnedColumns,
      virtualizationConfig,
      sectionColumnIds,
    }),
    [pinnedColumns, virtualizationConfig, sectionColumnIds]
  );

  return useMemo(
    () => ({
      state,
      commands,
      view,
      mutationDispatcher,
    }),
    [state, commands, view, mutationDispatcher]
  );
}
