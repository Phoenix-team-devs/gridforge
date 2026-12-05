import React from 'react';

/**
 * Inline SVG operator-menu trigger icon — used by the inline floating-filter
 * cell to open a popover menu of applicable operators for the column. A small
 * "tunable controls" glyph (three horizontal lines with a slider knob on each)
 * visually distinguishes the operator-picker affordance from the funnel icon
 * used for the full popover-filter trigger.
 *
 * No external icon library dependency.
 */
export function OperatorMenuIcon(): React.ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* Top slider line + knob on the left */}
      <line x1="2" y1="4" x2="14" y2="4" />
      <circle cx="5" cy="4" r="1.5" fill="currentColor" stroke="none" />
      {/* Middle slider line + knob in the center */}
      <line x1="2" y1="8" x2="14" y2="8" />
      <circle cx="10" cy="8" r="1.5" fill="currentColor" stroke="none" />
      {/* Bottom slider line + knob on the right */}
      <line x1="2" y1="12" x2="14" y2="12" />
      <circle cx="7" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}
