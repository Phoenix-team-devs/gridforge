import React from 'react';

/**
 * Inline SVG funnel icon — used as the header-filter popover trigger.
 * No external icon library dependency.
 */
export function FunnelIcon(): React.ReactElement {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 3h12l-4.5 6v4l-3 1.5v-5.5L2 3z" />
    </svg>
  );
}
