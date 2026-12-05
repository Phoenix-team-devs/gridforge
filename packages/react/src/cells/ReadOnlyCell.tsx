import React, { memo, useCallback } from 'react';
import type { GridTextOverflowMode, EditorDescriptor } from '@gridforge/react-core';
import type { ColumnFormat, FormatType } from '@gridforge/core';
import { resolveColumnEditor } from '@gridforge/core';
import { DefaultCellContentContext } from '@gridforge/react-core';
import { BaseCell } from './BaseCell';
import { CheckboxReadView } from './CheckboxReadView';
import { resolveBadgeFromValue } from '../formatting/badge';
import { isFormulaText } from '../formatting/formulaText';

interface ReadOnlyCellProps {
  value: any;
  isFocused: boolean;
  isInRange: boolean;
  /** Sheets-style perimeter ring: edge classes this cell contributes. */
  rangeEdgeClassName?: string;
  isChanged?: boolean;
  formatter?: (value: any) => string;
  /** Built-in `meta.format.type` when set (e.g. `boolean` for read-mode checkbox). */
  formatType?: FormatType;
  /** Column `meta.format`; a consumer `display` still receives formula text. */
  formatOptions?: ColumnFormat;
  formatPreset?: string;
  formatPresetOptions?: Record<string, unknown>;
  textAlign?: 'left' | 'right' | 'center';
  /** Built-in display layout; default truncation. */
  displayTextOverflow?: GridTextOverflowMode;
  onFocus: (event?: React.MouseEvent | React.FocusEvent) => void;
  onMouseEnter?: (e: React.MouseEvent) => void;
  /** A `contextmenu` on this cell; inside the grid `useGridColumns` supplies it. */
  onContextMenu?: (event: React.MouseEvent) => void;
  rowIndex: number;
  columnId: string;
  cellStyleOverride?: React.CSSProperties;
  /**
   * Resolved editor descriptor for this column. Drives the read-view checkbox-or-not
   * decision: when `editor.type === 'checkbox'`, render checkbox; otherwise render
   * formatted text.
   */
  editor?: EditorDescriptor;
  /**
   * What a `renderCell` that called `renderDefaultCell` returned; it replaces the built-in content,
   * which it draws through `DefaultCellContentContext`.
   * @internal Wired by the grid; not a prop to set directly.
   */
  appContent?: React.ReactNode;
}

export const ReadOnlyCell = memo<ReadOnlyCellProps>(
  ({
    value,
    formatter,
    formatType,
    formatOptions,
    formatPreset,
    formatPresetOptions,
    textAlign = 'left',
    displayTextOverflow = 'truncate',
    isFocused,
    isInRange,
    rangeEdgeClassName,
    isChanged,
    onFocus,
    onMouseEnter,
    onContextMenu,
    rowIndex,
    columnId,
    cellStyleOverride,
    editor,
    appContent,
  }) => {
    const handleFocus = useCallback(
      (e: React.FocusEvent<HTMLDivElement>) => {
        onFocus(e);
      },
      [onFocus]
    );

    const isErrorLike = typeof value === 'string' && (value === '#ERROR' || value === '#CIRC');
    // Unevaluated formula text skips the built-in formatter.
    const isLiteralFormula = isFormulaText(value) && !formatOptions?.display;
    const displayValue =
      !isErrorLike && !isLiteralFormula && formatter ? formatter(value) : value?.toString() || '';
    // The read-view checkbox is driven by the
    // resolved editor type, not the format type. When the editor is checkbox, the read
    // view ALWAYS renders the checkbox (checked / unchecked; an out-of-spec value is
    // unchecked), no fallback to text. Standalone
    // fallback when `editor` prop is absent (tests, custom render paths): resolve from
    // formatType via the same resolver `useGridColumns` uses.
    const resolvedEditor =
      editor ?? resolveColumnEditor({ format: formatType ? { type: formatType } : undefined } as any);
    const checkboxConfig = resolvedEditor.type === 'checkbox' ? resolvedEditor : null;
    // When editor is checkbox, the read view always renders a checkbox (checked /
    // unchecked; an out-of-spec value is unchecked), never text.
    const renderCheckboxReadView = checkboxConfig != null && !isErrorLike;
    const badge =
      formatPreset === 'badge'
        ? resolveBadgeFromValue(value, {
            badges: (formatPresetOptions as any)?.badges,
            normalizeCase: (formatPresetOptions as any)?.normalizeCase,
          })
        : null;

    // The `.gf-cell` is `display: flex` (base.css), so `text-align` alone only
    // positions text within block-sized children. Intrinsic-width children (badges, the
    // checkbox boolean view, etc.) are flex items positioned by `justify-content`. Map
    // the resolved `textAlign` to the matching flex `justify-content` so both content
    // shapes align consistently.
    const justifyContent =
      textAlign === 'center' ? 'center' : textAlign === 'right' ? 'flex-end' : 'flex-start';
    const cellStyle: React.CSSProperties = {
      ...cellStyleOverride,
      textAlign,
      justifyContent,
      cursor: 'default',
    };

    // `gf-cell-changed` and `gf-cell-readonly` are mutually exclusive
    // by construction: a non-editable cell renders exactly one of them (Mutual-Exclusivity
    // Rule: Readonly XOR Changed). Editable cells receive neither — they are
    // rendered by `EditableCell`, not `ReadOnlyCell`. CSS precedence
    // places `Changed` ahead of `Readonly` so `gf-cell-changed` wins when
    // both flags would otherwise apply; this ternary makes that exclusion explicit
    // at the assignment site.
    const bodyStateClassName = isChanged ? 'gf-cell-changed' : 'gf-cell-readonly';
    const textClass =
      displayTextOverflow === 'wrap'
        ? 'gf-cell-text gf-cell-text--wrap'
        : 'gf-cell-text gf-cell-text--truncate';
    const titleForTruncate =
      badge != null
        ? undefined
        : renderCheckboxReadView
          ? undefined
          : displayTextOverflow === 'truncate' && String(displayValue ?? '').length > 0
            ? String(displayValue)
            : undefined;

    // The built-in content; `extra` comes from `renderDefaultCell(options)`.
    const renderContent = (extra?: { className?: string; style?: React.CSSProperties }) =>
      renderCheckboxReadView && checkboxConfig != null ? (
          // When editor is checkbox, ALWAYS render the checkbox (checked / unchecked).
          // An out-of-spec value shows unchecked. Editor wins over
          // formatPreset (e.g. 'badge') in both states.
          <CheckboxReadView
            value={value}
            checkboxConfig={checkboxConfig}
            className={extra?.className}
            style={extra?.style}
            textClassName={textClass}
            textStyle={
              value === null || value === 0
                ? { color: 'var(--gf-text-secondary, #9ca3af)' }
                : undefined
            }
          />
        ) : badge ? (
          <span
            className={`gf-badge gf-badge--${badge.variant}${extra?.className ? ` ${extra.className}` : ''}`}
            style={extra?.style}
          >{badge.label}</span>
        ) : (
          <span
            className={extra?.className ? `${textClass} ${extra.className}` : textClass}
            style={
              value === null || value === 0
                ? { color: 'var(--gf-text-secondary, #9ca3af)', ...extra?.style }
                : extra?.style
            }
          >
            {displayValue}
          </span>
        );

    return (
      <BaseCell
        // `gf-cell-app-content`: a control the app put next to the built-in content keeps its focus.
        className={appContent !== undefined ? `${bodyStateClassName} gf-cell-app-content` : bodyStateClassName}
        isFocused={isFocused}
        isInRange={isInRange}
        rangeEdgeClassName={rangeEdgeClassName}
        onFocus={handleFocus}
        onMouseEnter={onMouseEnter}
        onContextMenu={onContextMenu}
        style={cellStyle}
        dataRowIndex={rowIndex}
        dataColumnId={columnId}
        title={titleForTruncate}
      >
        {appContent !== undefined ? (
          <DefaultCellContentContext.Provider value={renderContent}>{appContent}</DefaultCellContentContext.Provider>
        ) : (
          renderContent()
        )}
      </BaseCell>
    );
  }
);

ReadOnlyCell.displayName = 'ReadOnlyCell';
