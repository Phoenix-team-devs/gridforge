/**
 * Per-cell value-input dispatcher. Renders the matching control for the
 * operator's `valueInputKind` and the column's `meta.format.type`:
 *
 * - `text` / `number`            → native `<input type="text|number">`
 * - `boolean`                    → native `<select>`
 * - `range-number`               → paired native `<input type="number">`
 * - `date` / `datetime` / `time` → `<HeaderFilterDatePicker>` (custom)
 * - `range-date`                 → two side-by-side `<HeaderFilterDatePicker>`
 * - `none`                       → disabled placeholder (layout anchor)
 *
 * The four date-axis branches switched from native HTML inputs to the
 * shared `DatePickerPrimitive` so that the filter display matches the cell
 * display under any `config.formatting.defaultLocale`.
 */
import React from 'react';
import type { ColumnFormat } from '@gridforge/core';
import type {
  FilterLeafValue,
  FilterOperator,
  GridColumn,
  ValueInputKind,
} from '@gridforge/react-core';
import { getOperatorDefinition } from '@gridforge/react-core';
import { resolveColumnAxis } from './typeInference';
import { HeaderFilterDatePicker } from './HeaderFilterDatePicker';
import { getGridModule } from '../../modules/gridModule';

export interface HeaderFilterCellProps {
  operator: FilterOperator;
  value: FilterLeafValue;
  /** Called when the user commits a new value (blur, Enter, or onChange for selects). */
  onValueChange: (next: FilterLeafValue) => void;
  column: GridColumn<any>;
  /** ARIA label override; falls back to "Filter value for {columnHeader}". */
  ariaLabel?: string;
  /**
   * Grid-wide `config.formatting.defaultLocale`. Forwarded into the date-
   * axis pickers so the filter format matches the cell format. Optional
   * — undefined falls back to browser/platform locale defaults.
   */
  formattingDefaultLocale?: string;
  /**
   * Grid-level `config.headerFilter.commitMode`. A column's own cadence, when the grid module
   * supplies one (`GridModule.resolveFilterCommitMode`, `@gridforge/react-pro`), overrides it.
   * Unset → `'live'`.
   */
  commitMode?: 'live' | 'blur';
}

function resolveInputKindForColumn(
  declared: ValueInputKind,
  column: GridColumn<any>
): ValueInputKind {
  // Allow the column type to refine 'date' to 'datetime' / 'time' when the
  // operator declares 'date' (which is the most common axis declaration).
  if (declared === 'date' || declared === 'range-date') {
    const formatType = (column as any)?.meta?.format?.type as string | undefined;
    if (declared === 'date') {
      if (formatType === 'datetime') return 'datetime';
      if (formatType === 'time') return 'time';
      return 'date';
    }
    // range-date stays range-date — the dispatcher chooses the per-input type.
  }
  // Refine 'text' for boolean columns when the operator is shared (e.g.,
  // `equals`). The declared kind on `equals` is `'text'` per the registry; we
  // override here based on the column axis.
  if (declared === 'text') {
    const axis = resolveColumnAxis(column);
    if (axis === 'number') return 'number';
    if (axis === 'date') {
      const formatType = (column as any)?.meta?.format?.type as string | undefined;
      if (formatType === 'datetime') return 'datetime';
      if (formatType === 'time') return 'time';
      return 'date';
    }
    if (axis === 'boolean') return 'boolean';
  }
  // Refine 'range-number' for date columns.
  if (declared === 'range-number') {
    const axis = resolveColumnAxis(column);
    if (axis === 'date') return 'range-date';
  }
  return declared;
}

function readScalarString(v: FilterLeafValue): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isNaN(v) ? '' : String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? '' : v.toISOString();
  }
  return '';
}

function readPair(
  v: FilterLeafValue
): readonly [string, string] {
  if (Array.isArray(v) && v.length === 2) {
    const a = v[0] as unknown;
    const b = v[1] as unknown;
    const asStr = (x: unknown): string => {
      if (x == null) return '';
      if (x instanceof Date) return Number.isNaN(x.getTime()) ? '' : x.toISOString();
      if (typeof x === 'number') return Number.isNaN(x) ? '' : String(x);
      return String(x);
    };
    return [asStr(a), asStr(b)] as const;
  }
  return ['', ''] as const;
}

export function HeaderFilterCell(props: HeaderFilterCellProps): React.ReactElement | null {
  const { operator, value, onValueChange, column, ariaLabel, formattingDefaultLocale, commitMode } = props;
  // A range filter with only one bound is "empty", so the grid drops it and the
  // stored value never holds the half typed first. Keep the latest typed halves here and
  // commit the pair from them; reset when the stored pair or the operator changes (Clear, or
  // switching away from a range operator and back must not bring back a hidden half).
  const storedPair = readPair(value);
  const storedKey = `${String(operator)}\u0001${storedPair.join('\u0000')}`;
  // State, not a ref: a render React throws away must not reset the typed halves, and the pickers
  // render from the draft so a half the grid dropped stays visible (and is never saved unseen).
  const [pairDraftState, setPairDraftState] = React.useState<{
    key: string;
    pair: [string, string];
  }>(() => ({ key: storedKey, pair: [storedPair[0], storedPair[1]] }));
  let pairDraft = pairDraftState.pair;
  if (pairDraftState.key !== storedKey) {
    pairDraft = [storedPair[0], storedPair[1]];
    setPairDraftState({ key: storedKey, pair: pairDraft });
  }
  const setPairHalf = (i: 0 | 1, next: string): [string, string] => {
    const pair: [string, string] = [pairDraft[0], pairDraft[1]];
    pair[i] = next;
    setPairDraftState({ key: storedKey, pair });
    return pair;
  };
  const def = getOperatorDefinition(operator as string);
  if (!def) return null;
  const kind = resolveInputKindForColumn(def.valueInputKind, column);
  const colHeader =
    typeof (column as any)?.header === 'string'
      ? (column as any).header
      : (column as any)?.id ?? 'column';
  const label = ariaLabel ?? `Filter value for ${colHeader}`;
  const columnFormat = ((column as any)?.meta?.format ?? undefined) as
    | ColumnFormat
    | undefined;

  // Local state for text/number/date inputs — commit on blur and Enter.
  const stringValue = readScalarString(value);

  // Precedence: the column's own cadence (from the grid module, `@gridforge/react-pro`) →
  // grid-level `commitMode` → 'live'.
  const ownCommitMode = getGridModule()?.resolveFilterCommitMode?.(column);
  const effectiveCommitMode: 'live' | 'blur' = ownCommitMode ?? commitMode ?? 'live';
  const debounceMs = effectiveCommitMode === 'live' ? 250 : 0;

  if (kind === 'none') {
    // Per verification-gate finding A2.2 round-4: render a disabled
    // placeholder input (instead of returning null) so the operator-menu
    // icon trigger keeps its right-anchored position in the floating-cell
    // flex layout. Removing the input previously caused the icon to slide
    // left when the operator switched to `is-empty` / `is-not-empty`.
    return (
      <input
        type="text"
        className="gf-header-filter-cell__input"
        aria-label={label}
        disabled
        readOnly
        value=""
        placeholder=""
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  if (kind === 'boolean') {
    const current = readScalarString(value);
    return (
      <select
        className="gf-header-filter-cell"
        value={current}
        aria-label={label}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'true') onValueChange(true);
          else if (v === 'false') onValueChange(false);
          else onValueChange(null);
        }}
      >
        <option value="">—</option>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    );
  }

  if (kind === 'range-number') {
    // The boxes keep their own typed text; seeding them from the draft would let a debounced
    // half-commit write an older value back while the user is still typing.
    const [a, b] = storedPair;
    const toNum = (x: string) => (x === '' ? null : Number(x));
    const commitPair = (i: 0 | 1, next: string) => {
      const pair = setPairHalf(i, next);
      onValueChange([toNum(pair[0]), toNum(pair[1])] as unknown as FilterLeafValue);
    };
    return (
      <span className="gf-header-filter-cell gf-header-filter-cell--range">
        <CommitOnBlurInput
          type="number"
          ariaLabel={`${label} (start)`}
          defaultValue={a}
          debounceMs={debounceMs}
          onCommit={(next) => commitPair(0, next)}
        />
        <CommitOnBlurInput
          type="number"
          ariaLabel={`${label} (end)`}
          defaultValue={b}
          debounceMs={debounceMs}
          onCommit={(next) => commitPair(1, next)}
        />
      </span>
    );
  }

  if (kind === 'range-date') {
    // Two independent pickers, side-by-side, each `kind="date"`
    // (NOT `react-datepicker` selectsRange).
    const [a, b] = pairDraft;
    const commitDate = (i: 0 | 1, next: string | null) => {
      const pair = setPairHalf(i, next ?? '');
      onValueChange([pair[0] || null, pair[1] || null] as unknown as FilterLeafValue);
    };
    const formatContext = {
      defaultLocale: formattingDefaultLocale,
      format: columnFormat,
    };
    return (
      <span className="gf-header-filter-cell gf-header-filter-cell--range">
        <HeaderFilterDatePicker
          kind="date"
          value={a || null}
          ariaLabel={`${label} (start)`}
          formatContext={formatContext}
          debounceMs={debounceMs}
          onCommit={(next) => commitDate(0, next)}
        />
        <HeaderFilterDatePicker
          kind="date"
          value={b || null}
          ariaLabel={`${label} (end)`}
          formatContext={formatContext}
          debounceMs={debounceMs}
          onCommit={(next) => commitDate(1, next)}
        />
      </span>
    );
  }

  // Scalar date axes: custom picker so the filter format matches the cell
  // format. Wire shapes are preserved.
  // `debounceMs` is threaded through so the date-picker's typed-input path
  // honors the same `commitMode` resolution as text/number axes.
  if (kind === 'date' || kind === 'datetime' || kind === 'time') {
    return (
      <HeaderFilterDatePicker
        kind={kind}
        value={stringValue === '' ? null : stringValue}
        ariaLabel={label}
        formatContext={{
          defaultLocale: formattingDefaultLocale,
          format: columnFormat,
        }}
        debounceMs={debounceMs}
        onCommit={(next) => onValueChange(next)}
      />
    );
  }

  // Scalar inputs: text / number — native HTML controls preserved
  // (only the four date-axis branches use the custom picker).
  const htmlType: string =
    kind === 'number' ? 'number'
    : 'text';

  return (
    <CommitOnBlurInput
      type={htmlType}
      ariaLabel={label}
      defaultValue={stringValue}
      debounceMs={debounceMs}
      onCommit={(next) => {
        if (kind === 'number') {
          if (next === '') onValueChange(null);
          else {
            const n = Number(next);
            onValueChange(Number.isNaN(n) ? null : n);
          }
        } else {
          onValueChange(next === '' ? null : next);
        }
      }}
    />
  );
}

/**
 * Commit input — commits on blur and Enter always; optionally also commits
 * after `debounceMs` of no input change. The caller resolves `debounceMs`
 * from the `commitMode` precedence chain
 * (the column's own cadence → `config.headerFilter.commitMode` → `'live'`).
 *
 * Contract:
 * - `debounceMs <= 0` → commit-on-blur + Enter only (`commitMode: 'blur'`).
 * - `debounceMs > 0` → ALSO commit after `debounceMs` of no keystroke. Blur
 *   and Enter cancel any pending debounce timer and commit immediately
 *   (`commitMode: 'live'`, default — 250 ms).
 */
interface CommitOnBlurInputProps {
  type: string;
  ariaLabel: string;
  defaultValue: string;
  onCommit: (next: string) => void;
  /** Debounce-on-change delay in ms. `0` (default) = commit-on-blur+Enter only. */
  debounceMs?: number;
}

function CommitOnBlurInput(props: CommitOnBlurInputProps): React.ReactElement {
  const { type, ariaLabel, defaultValue, onCommit, debounceMs = 0 } = props;
  const [local, setLocal] = React.useState(defaultValue);
  // Track the most recently COMMITTED value so we don't fire redundant
  // commits when blur happens after a debounce already wrote through.
  const committedRef = React.useRef<string>(defaultValue);
  const debounceTimerRef = React.useRef<number | null>(null);
  // Capture the latest onCommit in a ref so the debounce closure always sees
  // the current handler (avoids stale closures when callers create new
  // `onCommit` per render).
  const onCommitRef = React.useRef(onCommit);
  React.useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  // Sync external defaultValue changes (e.g., Clear button) into local state.
  React.useEffect(() => {
    setLocal(defaultValue);
    committedRef.current = defaultValue;
    // Cancel any pending debounce — an external write supersedes user input.
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, [defaultValue]);

  // Cancel the debounce timer on unmount.
  React.useEffect(() => {
    return () => {
      if (debounceTimerRef.current != null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  const commitImmediate = (next: string) => {
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (next !== committedRef.current) {
      committedRef.current = next;
      onCommitRef.current(next);
    }
  };

  return (
    <input
      type={type}
      className="gf-header-filter-cell__input"
      aria-label={ariaLabel}
      value={local}
      onChange={(e) => {
        const next = e.target.value;
        setLocal(next);
        if (debounceMs > 0) {
          if (debounceTimerRef.current != null) {
            clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = window.setTimeout(() => {
            debounceTimerRef.current = null;
            if (next !== committedRef.current) {
              committedRef.current = next;
              onCommitRef.current(next);
            }
          }, debounceMs);
        }
      }}
      onBlur={() => commitImmediate(local)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitImmediate(local);
        }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}
