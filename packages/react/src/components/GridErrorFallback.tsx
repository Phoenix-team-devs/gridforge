import React from 'react';
import { gridMessages } from '../a11y/gridMessages';

/**
 * Grid-level fallback used when `<GridErrorBoundary scope="grid">` trips.
 * Fills the grid root container so layout neighbors do not reflow.
 */
export function GridErrorFallback(): React.ReactElement {
  return (
    <div
      className="gf-grid-error-fallback"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        boxSizing: 'border-box',
      }}
    >
      {gridMessages.gridRenderError()}
    </div>
  );
}
