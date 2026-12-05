import React from 'react';
import type { CheckboxEditorConfig } from '@gridforge/core';
import { isChecked } from '@gridforge/core';

/**
 * Read-mode display for cells whose resolved editor is `'checkbox'`. Two render states:
 *
 * - `value` matches `checkedValue` → CHECKED checkbox.
 * - Anything else (`uncheckedValue`, or a value out of spec such as formula text `=A1`)
 *   → UNCHECKED checkbox. A checkbox is either ticked or not; there is no third state.
 *
 * Clicking an unticked checkbox commits `checkedValue`; a subsequent click commits
 * `uncheckedValue`.
 */
export function CheckboxReadView({
  value,
  checkboxConfig,
  textClassName: _textClassName,
  textStyle: _textStyle,
  isInteractive = false,
  onToggle,
  onKeyDown,
  className,
  style,
}: {
  value: unknown;
  checkboxConfig: CheckboxEditorConfig;
  textClassName: string;
  textStyle?: React.CSSProperties;
  isInteractive?: boolean;
  onToggle?: (next: boolean) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  /** Added to the root (`renderDefaultCell`). */
  className?: string;
  style?: React.CSSProperties;
}): React.ReactElement {
  const checked = isChecked(value, checkboxConfig);
  const ariaLabel = checked ? 'Checked' : 'Unchecked';
  const wrapperClass = [
    'gf-cell-boolean-readonly',
    isInteractive ? 'gf-cell-boolean-readonly--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={wrapperClass} style={style} title={ariaLabel}>
      <input
        type="checkbox"
        className={`gf-cell-boolean-checkbox ${isInteractive ? 'gf-cell-boolean-checkbox--interactive' : 'gf-cell-boolean-checkbox--readonly'}`}
        checked={checked}
        disabled={!isInteractive}
        tabIndex={isInteractive ? 0 : -1}
        aria-label={ariaLabel}
        onChange={(e) => {
          if (!isInteractive) return;
          // From checked → unchecked; from unchecked → checked. The handler receives the
          // new boolean state; downstream commits the configured checked/unchecked value.
          onToggle?.(e.target.checked);
        }}
        onKeyDown={onKeyDown}
        onClick={(e) => {
          if (isInteractive) {
            // Keep grid cell selection/focus semantics while allowing direct toggle.
            e.stopPropagation();
          }
        }}
        onMouseDown={(e) => {
          if (isInteractive) {
            // Avoid mousedown interaction path from swallowing this direct-toggle click.
            e.stopPropagation();
          }
        }}
      />
    </div>
  );
}
