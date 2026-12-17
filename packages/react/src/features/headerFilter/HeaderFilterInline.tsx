/**
 * Always-visible inline floating-filter row. One cell per visible column.
 * Each cell that satisfies the activation predicate
 * (`column.headerFilter === true || column.filter != null`) renders a
 * value-input for the column's current operator (default: the column's
 * resolved default operator) plus a small operator-menu icon button on the
 * right. Clicking the icon opens a popover-menu listing all operators
 * applicable to the column; selecting one updates the leaf's operator,
 * commits the change immediately,
 * and adapts the value-input to the new operator's `valueInputKind`.
 *
 * The layout is `[value-input] [⚙ icon-trigger]`. The default operator is pre-applied so
 * typing into the input is the primary affordance; the icon-trigger
 * exposes the full operator set on demand.
 *
 * Value-input commits on blur AND Enter; operator change commits immediately. Multi-leaf-per-column
 * composition stays popover-only at v1.
 *
 * Two rendering modes (TableHeaderRows uses
 * a parallel `<tr>` inside `<thead>`, DivHeaderRows uses a flex `<div>` row):
 * - `as: 'div'` (default) — renders `<div className="gf-floating-filter-row"
 *   role="row">` with `<div className="gf-floating-filter-cell">` children.
 * - `as: 'th'` — emits per-cell content only (callers wrap in their own
 *   `<tr>` of `<th>` cells so the row sits inside `<thead>` and tracks the
 *   parent column-width / pin-sticky layout). The hook `<HeaderFilterInlineCellContent>`
 *   is exposed as a sibling export for that case.
 */
import React, { useMemo, useRef, useState } from 'react';
import type {
  FilterExpression,
  FilterLeafValue,
  FilterOperator,
  GridColumn,
} from '@gridforge/react-core';
import { getOperatorDefinition } from '@gridforge/react-core';
import { GridPopover } from '../../overlay';
import { getGridModule } from '../../modules/gridModule';
import { HeaderFilterCell } from './HeaderFilterCell';
import { OperatorMenuIcon } from './OperatorMenuIcon';
import {
  findFirstLeafForColumn,
  makeLeaf,
  upsertSingleLeafForColumn,
} from './treeOps';
import {
  columnIsActivated,
  resolveDefaultOperator,
  resolveOperatorSetForColumn,
} from './typeInference';

export interface HeaderFilterInlineColumn {
  column: GridColumn<any>;
  columnId: string;
  /** Computed pixel width for this column's floating cell. */
  width: number;
}

export interface HeaderFilterInlineProps {
  columns: readonly HeaderFilterInlineColumn[];
  tree: FilterExpression;
  onTreeChange: (next: FilterExpression) => void;
  /** Global default for `caseSensitive` (per `HeaderFilterConfig`). */
  globalDefaultCaseSensitive: boolean;
  /**
   * Grid-wide `config.formatting.defaultLocale`. Threaded to the date-axis
   * pickers in `HeaderFilterCell` so the filter input format matches the
   * cell display format.
   */
  formattingDefaultLocale?: string;
  /**
   * Grid-level `config.headerFilter.commitMode`. Threaded to `HeaderFilterCell`; a column's own
   * cadence (from the grid module) overrides this inside `HeaderFilterCell`.
   */
  commitMode?: 'live' | 'blur';
}

export function HeaderFilterInline(
  props: HeaderFilterInlineProps
): React.ReactElement {
  const { columns, tree, onTreeChange, globalDefaultCaseSensitive, formattingDefaultLocale, commitMode } = props;
  return (
    <div className="gf-floating-filter-row" role="row">
      {columns.map(({ column, columnId, width }) => (
        <div
          key={columnId}
          className="gf-floating-filter-cell"
          // A `row` must own cells.
          role="gridcell"
          data-column-id={columnId}
          style={{ width, minWidth: width, maxWidth: width }}
        >
          <HeaderFilterInlineCellContent
            column={column}
            columnId={columnId}
            tree={tree}
            onTreeChange={onTreeChange}
            globalDefaultCaseSensitive={globalDefaultCaseSensitive}
            formattingDefaultLocale={formattingDefaultLocale}
            commitMode={commitMode}
          />
        </div>
      ))}
    </div>
  );
}

export interface HeaderFilterInlineCellContentProps {
  column: GridColumn<any>;
  columnId: string;
  tree: FilterExpression;
  onTreeChange: (next: FilterExpression) => void;
  globalDefaultCaseSensitive: boolean;
  /** Grid-wide `config.formatting.defaultLocale` — passed to the date-axis pickers. */
  formattingDefaultLocale?: string;
  /**
   * Grid-level `config.headerFilter.commitMode`. A column's own cadence (from the grid module)
   * overrides this inside `HeaderFilterCell`.
   */
  commitMode?: 'live' | 'blur';
}

/**
 * Returns the "empty" default value for a given operator definition's
 * `valueInputKind`. Used when the operator changes to one whose value shape
 * differs from the prior operator's (e.g., `equals` string → `between` pair).
 */
function resetValueForOperator(
  nextOpKey: string
): FilterLeafValue {
  const def = getOperatorDefinition(nextOpKey);
  if (!def) return '';
  if (def.ignoresValue) return null;
  const kind = def.valueInputKind;
  if (kind === 'range-number' || kind === 'range-date') {
    return [null, null] as unknown as FilterLeafValue;
  }
  if (kind === 'boolean') return null;
  return '';
}

/**
 * Carries a scalar filter value between `text` and `number` inputs.
 * Returns `undefined` when the kinds are not both scalar or the value does not convert.
 */
function carryScalarValue(
  value: FilterLeafValue,
  from: string | undefined,
  to: string
): FilterLeafValue | undefined {
  const scalar = (k: string | undefined) => k === 'text' || k === 'number';
  if (!scalar(from) || !scalar(to) || value == null || String(value).trim() === '')
    return undefined;
  if (to === 'text') return String(value) as FilterLeafValue;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(n) ? (n as FilterLeafValue) : undefined;
}

/**
 * Inline cell content (value input + operator-menu icon trigger).
 * Returns `null` when the column is not activated for header-filter. Used by
 * both the `<div>`-row form (`HeaderFilterInline`) and the table-row form
 * (callers inside `<thead>` wrap this in their own `<th>` cells).
 */
export function HeaderFilterInlineCellContent(
  props: HeaderFilterInlineCellContentProps
): React.ReactElement | null {
  const { column, columnId, tree, onTreeChange, globalDefaultCaseSensitive, formattingDefaultLocale, commitMode } = props;
  const activated = columnIsActivated(column);
  const colHeader =
    typeof (column as any)?.header === 'string'
      ? ((column as any).header as string)
      : columnId;
  const opSet = useMemo(
    () => (activated ? resolveOperatorSetForColumn(column) : []),
    [activated, column]
  );
  const defaultOperator = useMemo(
    () => (activated ? resolveDefaultOperator(column) : ('contains' as FilterOperator)),
    [activated, column]
  );
  const leaf = activated ? findFirstLeafForColumn(tree, columnId) : undefined;
  const perColumnCaseSensitive = (column as any)?.filter?.defaultCaseSensitive as
    | boolean
    | undefined;
  const effectiveCs =
    leaf?.caseSensitive ??
    perColumnCaseSensitive ??
    globalDefaultCaseSensitive;

  // Local "draft operator" — used when no leaf exists yet (user hasn't typed
  // a value). Once the user picks a non-default operator via the menu, we
  // remember it so the next value commit creates a leaf with that operator.
  // When a leaf exists, the leaf is the source of truth and this draft is
  // bypassed (see `operator` below).
  const [draftOperator, setDraftOperator] = useState<FilterOperator | null>(null);
  const operator: FilterOperator =
    leaf?.operator ?? draftOperator ?? defaultOperator;
  const value: FilterLeafValue = leaf?.value ?? '';
  const def = getOperatorDefinition(operator as string);

  // Operator-menu popover state + trigger ref.
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  // ─── Menu keyboard model ──────────────────────────────────────
  // The WAI-ARIA menu pattern: opening moves focus INTO the menu (onto the checked
  // item), arrows / Home / End move it, and the roving tabindex follows. The menu
  // lands focus itself on both a frame and a timeout, so it also works where rAF
  // does not run (hidden tabs); in a visible tab `GridPopover` already lands it.
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  // Set when Tab leaves the menu past its last item (1) or Shift+Tab past its first (-1):
  // once the menu has closed and GridPopover returned focus to the trigger, focus moves on
  // exactly as Tab / Shift+Tab on the trigger would.
  const exitDirectionRef = useRef<1 | -1 | null>(null);

  // Index the menu should open on: the checked operator, else the first item.
  const currentIndex = Math.max(
    0,
    opSet.findIndex((op) => op === operator)
  );
  // Resolved highlight — `activeIndex` once the user has moved, the checked
  // item until then. Also drives the roving tabindex so exactly one item is
  // tabbable at a time.
  const highlightIndex = activeIndex ?? currentIndex;

  React.useEffect(() => {
    if (!menuOpen) {
      // Reset so the next open starts from the checked item again.
      setActiveIndex(null);
      // Runs after GridPopover's unmount cleanup has focused the trigger. The exit is a Tab
      // on the trigger, resolved by the grid's single Tab rule (`captureTabIntoGrid` in
      // Grid.tsx): the next header control in grid order, or the grid's focused cell past
      // the last one. Raw document order dropped users on a pane's first cell.
      const direction = exitDirectionRef.current;
      exitDirectionRef.current = null;
      if (direction && triggerRef.current) {
        triggerRef.current.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Tab',
            shiftKey: direction === -1,
            bubbles: true,
            cancelable: true,
          })
        );
      }
      return;
    }
    // Defer past the popover's portal mount (and past `GridPopover`'s own
    // first-focusable hand-off) so the landing is deterministic. Scheduled on
    // BOTH an animation frame and a timeout: browsers never run rAF callbacks
    // in a hidden/background tab, so a timer backstop keeps the menu operable
    // there (automation contexts, backgrounded embeds). Whichever fires first
    // does the work; the other finds focus already inside and no-ops.
    const land = () => {
      const target = itemRefs.current[highlightIndex];
      if (target && document.activeElement !== target) target.focus();
    };
    const rafId =
      typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(land) : null;
    const timerId = setTimeout(land, 0);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
    // `highlightIndex` is intentionally in the dep list: moving the highlight
    // with the arrow keys re-runs the hand-off as a safety net (the keydown
    // handler already focuses synchronously).
  }, [menuOpen, highlightIndex]);

  /**
   * Menu keyboard model: contains every key; arrows / Home / End move and wrap;
   * Tab / Shift+Tab step without wrapping and leave the menu at either end.
   */
  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLUListElement>): void => {
    // The menu is portaled, so an uncontained key bubbles to the grid's
    // document-level engine listener — Enter/Space/printable keys opened an editor on
    // the last focused body cell. Every key the menu sees stays in the menu.
    e.stopPropagation();
    const count = opSet.length;
    if (count === 0) return;
    // Tab / Shift+Tab move through the items like the arrows,
    // but do not wrap. Tab on the last item or Shift+Tab on the first closes the menu
    // and focus moves on to the trigger's next / previous tab stop.
    if (e.key === 'Tab') {
      e.preventDefault();
      const atEdge = e.shiftKey ? highlightIndex === 0 : highlightIndex === count - 1;
      if (atEdge) {
        exitDirectionRef.current = e.shiftKey ? -1 : 1;
        setMenuOpen(false);
        return;
      }
    }
    let next: number | null = null;
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) next = (highlightIndex + 1) % count;
    else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) next = (highlightIndex - 1 + count) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next === null) return;
    // Consume the key so the grid/page behind the menu does not scroll.
    e.preventDefault();
    setActiveIndex(next);
    itemRefs.current[next]?.focus();
  };

  if (!activated) return null;

  /**
   * Commit a leaf for the column. Centralizes the empty-value drop, the
   * `caseSensitive` precedence chain, and the tree write. When `nextValue` is
   * effectively empty for an operator that requires a value, the column's
   * leaf is REMOVED from the tree (clearing the filter for the column).
   */
  const commitLeaf = (
    nextOp: FilterOperator,
    nextValue: FilterLeafValue
  ): void => {
    const opDef = getOperatorDefinition(nextOp as string);
    if (!opDef) return;
    const valueIsEmpty = !opDef.ignoresValue && opDef.isValueEmpty(nextValue);
    if (valueIsEmpty) {
      const next = upsertSingleLeafForColumn(tree, columnId, null);
      onTreeChange(next);
      return;
    }
    const csForLeaf = opDef.caseSensitive && effectiveCs ? true : undefined;
    const newLeaf = makeLeaf(columnId, nextOp, nextValue, csForLeaf);
    const next = upsertSingleLeafForColumn(
      tree,
      columnId,
      newLeaf,
      getGridModule()?.acceptsOrAcrossColumns !== true
    );
    onTreeChange(next);
  };

  /**
   * Operator-change handler (write-through). When the user picks a
   * new operator from the menu:
   *  - If a leaf already exists for this column, immediately commit the new
   *    operator. The value is reset to the new operator's empty/default
   *    representation when the `valueInputKind` differs (`equals` string ≠ `between` pair), except that a
   *    scalar value is carried between `text` and `number` inputs when it converts. If the
   *    commit drops the leaf, the chosen operator stays selected. For `ignoresValue` operators
   *    (`is-empty` / `is-not-empty`), a no-value leaf is created so the
   *    filter applies immediately without further user input.
   *  - If no leaf exists yet, update the local `draftOperator` so the next
   *    value commit creates a leaf with the new operator. The input adapts
   *    via the re-render.
   */
  const handleOperatorChange = (nextOp: FilterOperator): void => {
    if (nextOp === operator) {
      setMenuOpen(false);
      return;
    }
    const prevDef = def;
    const nextDef = getOperatorDefinition(nextOp as string);
    if (!nextDef) {
      setMenuOpen(false);
      return;
    }
    // Decide whether to keep the existing value or reset it. Keep the value
    // only when the operator's value-input kind matches AND neither operator
    // ignores the value — otherwise the value's shape may be incompatible.
    const keepValue =
      prevDef != null &&
      !prevDef.ignoresValue &&
      !nextDef.ignoresValue &&
      prevDef.valueInputKind === nextDef.valueInputKind;
    // `text` and `number` are both single scalars (a number column's default
    // `starts-with` is a text input), so carry the typed value across when it converts.
    const carried = keepValue
      ? value
      : carryScalarValue(value, prevDef?.valueInputKind, nextDef.valueInputKind);
    const resolvedValue: FilterLeafValue =
      carried !== undefined ? carried : resetValueForOperator(nextOp as string);

    if (leaf != null) {
      // An existing leaf — write through immediately. For `ignoresValue`
      // operators, the commit creates a no-value leaf so the filter applies
      // right away. For other operators, the commit may evaluate as empty
      // and drop the leaf (e.g., switching from `equals "foo"` to `between`
      // resets value to `[null, null]` which is empty and clears the leaf —
      // the user then enters values to re-activate the filter).
      commitLeaf(nextOp, resolvedValue);
      // If that commit dropped the leaf (empty value), keep the chosen operator
      // instead of falling back to the column default.
      setDraftOperator(nextOp);
    } else {
      // No leaf yet — for `ignoresValue` operators we can commit a no-value
      // leaf immediately (it produces a meaningful filter without input).
      if (nextDef.ignoresValue) {
        commitLeaf(nextOp, null);
      }
      setDraftOperator(nextOp);
    }
    setMenuOpen(false);
  };

  return (
    <>
      {def && (
        // Always render the value-input dispatcher, even for `ignoresValue`
        // operators — the dispatcher itself returns a DISABLED placeholder
        // input for the `kind === 'none'` case (verification-gate A2.2,
        // round-4) so the operator-menu icon stays right-anchored and the
        // layout does not shift.
        <HeaderFilterCell
          operator={operator}
          value={value}
          column={column}
          formattingDefaultLocale={formattingDefaultLocale}
          commitMode={commitMode}
          onValueChange={(v) => commitLeaf(operator, v)}
        />
      )}
      <button
        ref={triggerRef}
        type="button"
        className={
          'gf-floating-filter-cell__operator-trigger' +
          (leaf ? ' gf-floating-filter-cell__operator-trigger--active' : '')
        }
        aria-label={`Change operator for ${colHeader}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={def?.label ?? (operator as string)}
        onClick={(e) => {
          // Stop propagation so the parent header / row receives no bubbled
          // click — defensive parity with the popover-trigger in the title
          // row.
          e.stopPropagation();
          setMenuOpen((p) => !p);
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <OperatorMenuIcon />
      </button>
      {menuOpen && (
        <GridPopover
          open
          triggerRef={triggerRef as unknown as React.RefObject<HTMLElement>}
          onClose={() => setMenuOpen(false)}
          ariaLabel={`Operator menu for ${colHeader}`}
          placement="bottom-end"
        >
          <ul
            role="menu"
            className="gf-floating-filter-cell__operator-menu"
            aria-label={`Operators for ${colHeader}`}
            onKeyDown={handleMenuKeyDown}
          >
            {opSet.map((op, opIdx) => {
              const d = getOperatorDefinition(op as string);
              const isCurrent = op === operator;
              return (
                <li
                  key={op as string}
                  ref={(el) => {
                    itemRefs.current[opIdx] = el;
                  }}
                  role="menuitemradio"
                  aria-checked={isCurrent}
                  // Roving tabindex follows the keyboard highlight,
                  // not the checked state — exactly one item is tabbable.
                  tabIndex={opIdx === highlightIndex ? 0 : -1}
                  className={
                    'gf-floating-filter-cell__operator-menu-item' +
                    (isCurrent
                      ? ' gf-floating-filter-cell__operator-menu-item--current'
                      : '')
                  }
                  data-operator={op as string}
                  onClick={() => handleOperatorChange(op as FilterOperator)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOperatorChange(op as FilterOperator);
                    }
                  }}
                >
                  <span
                    className="gf-floating-filter-cell__operator-menu-check"
                    aria-hidden="true"
                  >
                    {isCurrent ? '✓' : ''}
                  </span>
                  <span className="gf-floating-filter-cell__operator-menu-label">
                    {d?.label ?? (op as string)}
                  </span>
                </li>
              );
            })}
          </ul>
        </GridPopover>
      )}
      {leaf && (
        <button
          type="button"
          className="gf-floating-filter-cell__clear"
          aria-label={`Clear filter for ${colHeader}`}
          onClick={(e) => {
            e.stopPropagation();
            const next = upsertSingleLeafForColumn(tree, columnId, null);
            onTreeChange(next);
            setDraftOperator(null);
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          ×
        </button>
      )}
    </>
  );
}
