/**
 * Header-filter popover surface — operator selector + value input(s) per
 * leaf, "Add another condition" button (appends AND leaf), Apply + Clear
 * actions.
 *
 * Multi-leaf composition within one column uses AND. Cross-column OR composition is programmatic only, and needs
 * `@gridforge/react-pro`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FilterExpression,
  FilterLeaf,
  FilterLeafValue,
  FilterOperator,
  GridColumn,
  GridDomRef,
} from '@gridforge/react-core';
import { getOperatorDefinition } from '@gridforge/react-core';
import { GridPopover } from '../../overlay';
import { getGridModule } from '../../modules/gridModule';
import { HeaderFilterCell } from './HeaderFilterCell';
import {
  collectLeavesForColumn,
  makeLeaf,
  removeLeavesForColumn,
  replaceColumnLeaves,
} from './treeOps';
import {
  resolveDefaultOperator,
  resolveOperatorSetForColumn,
} from './typeInference';

export interface HeaderFilterPopoverProps {
  open: boolean;
  triggerRef: GridDomRef<HTMLElement>;
  onClose: () => void;
  column: GridColumn<any>;
  columnId: string;
  tree: FilterExpression;
  onTreeChange: (next: FilterExpression) => void;
  /** Global default for `caseSensitive` (per `HeaderFilterConfig`). */
  globalDefaultCaseSensitive: boolean;
  /**
   * Grid-wide `config.formatting.defaultLocale`. Threaded to the date-axis
   * pickers in `HeaderFilterCell` so the popover's filter inputs match the
   * cell display format.
   */
  formattingDefaultLocale?: string;
  /**
   * Grid-level `config.headerFilter.commitMode`, threaded to `HeaderFilterCell` (a column's own
   * cadence comes from the grid module there).
   */
  commitMode?: 'live' | 'blur';
  /** Optional SR announce — fired on open/close transitions. */
  onOpenForAnnounce?: (columnHeader: string) => void;
  onCloseForAnnounce?: (columnHeader: string) => void;
}

interface DraftLeaf {
  operator: FilterOperator;
  value: FilterLeafValue;
  caseSensitive?: boolean;
}

export function HeaderFilterPopover(
  props: HeaderFilterPopoverProps
): React.ReactElement {
  const {
    open,
    triggerRef,
    onClose,
    column,
    columnId,
    tree,
    onTreeChange,
    globalDefaultCaseSensitive,
    formattingDefaultLocale,
    commitMode,
    onOpenForAnnounce,
    onCloseForAnnounce,
  } = props;

  const colHeader =
    typeof (column as any)?.header === 'string'
      ? ((column as any).header as string)
      : columnId;
  const opSet = useMemo(() => resolveOperatorSetForColumn(column), [column]);
  const defaultOperator = useMemo(() => resolveDefaultOperator(column), [column]);
  const perColumnCaseSensitive = (column as any)?.filter?.defaultCaseSensitive as
    | boolean
    | undefined;

  const existingLeaves = useMemo(
    () => collectLeavesForColumn(tree, columnId),
    [tree, columnId]
  );

  const [drafts, setDrafts] = useState<DraftLeaf[]>(() =>
    existingLeaves.length > 0
      ? existingLeaves.map((leaf) => ({
          operator: leaf.operator,
          value: leaf.value,
          caseSensitive: leaf.caseSensitive,
        }))
      : [{ operator: defaultOperator, value: '', caseSensitive: undefined }]
  );

  // Reset drafts on open transition (so reopening reads the latest tree state).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDrafts(
        existingLeaves.length > 0
          ? existingLeaves.map((leaf) => ({
              operator: leaf.operator,
              value: leaf.value,
              caseSensitive: leaf.caseSensitive,
            }))
          : [{ operator: defaultOperator, value: '', caseSensitive: undefined }]
      );
      onOpenForAnnounce?.(colHeader);
    }
    if (!open && wasOpenRef.current) {
      onCloseForAnnounce?.(colHeader);
    }
    wasOpenRef.current = open;
  }, [open, existingLeaves, defaultOperator, colHeader, onOpenForAnnounce, onCloseForAnnounce]);

  const updateDraft = (idx: number, patch: Partial<DraftLeaf>): void => {
    setDrafts((prev) => {
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const removeDraft = (idx: number): void => {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const addDraft = (): void => {
    setDrafts((prev) => [
      ...prev,
      { operator: defaultOperator, value: '', caseSensitive: undefined },
    ]);
  };

  const handleApply = (): void => {
    const leaves: FilterLeaf[] = drafts
      .filter((d) => {
        const def = getOperatorDefinition(d.operator as string);
        if (!def) return false;
        if (def.ignoresValue) return true;
        return !def.isValueEmpty(d.value);
      })
      .map((d) => {
        const def = getOperatorDefinition(d.operator as string);
        // Default caseSensitive — use per-column default, then global default.
        const effectiveCs =
          typeof d.caseSensitive === 'boolean'
            ? d.caseSensitive
            : typeof perColumnCaseSensitive === 'boolean'
              ? perColumnCaseSensitive
              : globalDefaultCaseSensitive;
        // For operators without a case axis, omit caseSensitive entirely.
        const csForLeaf =
          def && def.caseSensitive && effectiveCs ? true : undefined;
        return makeLeaf(columnId, d.operator, d.value, csForLeaf);
      });
    const next =
      leaves.length === 0
        ? removeLeavesForColumn(tree, columnId)
        : replaceColumnLeaves(
            tree,
            columnId,
            leaves,
            getGridModule()?.acceptsOrAcrossColumns !== true
          );
    onTreeChange(next);
    onClose();
  };

  const handleClear = (): void => {
    const next = removeLeavesForColumn(tree, columnId);
    onTreeChange(next);
    setDrafts([
      { operator: defaultOperator, value: '', caseSensitive: undefined },
    ]);
    onClose();
  };

  return (
    <GridPopover
      open={open}
      triggerRef={triggerRef}
      onClose={onClose}
      ariaLabel={`Filter ${colHeader}`}
      placement="bottom-start"
    >
      <div className="gf-header-filter-popover">
        {drafts.map((draft, idx) => {
          const def = getOperatorDefinition(draft.operator as string);
          return (
            <div className="gf-header-filter-popover__leaf" key={idx}>
              {idx > 0 && (
                <span className="gf-header-filter-popover__conjunction">
                  and where this column is also
                </span>
              )}
              <select
                className="gf-header-filter-popover__operator"
                value={draft.operator as string}
                aria-label={`Filter operator for ${colHeader}`}
                onChange={(e) => {
                  const nextOp = e.target.value as FilterOperator;
                  // Reset the value when operator type changes meaningfully.
                  const nextDef = getOperatorDefinition(nextOp as string);
                  const resetValue: FilterLeafValue = nextDef?.ignoresValue
                    ? null
                    : nextDef?.valueInputKind === 'range-number' ||
                        nextDef?.valueInputKind === 'range-date'
                      ? ([null, null] as unknown as FilterLeafValue)
                      : nextDef?.valueInputKind === 'boolean'
                        ? null
                        : '';
                  updateDraft(idx, { operator: nextOp, value: resetValue });
                }}
              >
                {opSet.map((op) => {
                  const d = getOperatorDefinition(op as string);
                  return (
                    <option key={op as string} value={op as string}>
                      {d?.label ?? (op as string)}
                    </option>
                  );
                })}
              </select>
              {def && !def.ignoresValue && (
                <HeaderFilterCell
                  operator={draft.operator}
                  value={draft.value}
                  column={column}
                  formattingDefaultLocale={formattingDefaultLocale}
                  commitMode={commitMode}
                  onValueChange={(v) => updateDraft(idx, { value: v })}
                />
              )}
              {drafts.length > 1 && (
                <button
                  type="button"
                  className="gf-header-filter-popover__remove-leaf"
                  aria-label="Remove condition"
                  onClick={() => removeDraft(idx)}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
        <div className="gf-header-filter-popover__footer">
          <button
            type="button"
            className="gf-header-filter-popover__add-leaf"
            onClick={addDraft}
          >
            Add another condition
          </button>
          <button
            type="button"
            className="gf-header-filter-popover__clear"
            onClick={handleClear}
          >
            Clear
          </button>
          <button
            type="button"
            className="gf-header-filter-popover__apply"
            onClick={handleApply}
          >
            Apply
          </button>
        </div>
      </div>
    </GridPopover>
  );
}
