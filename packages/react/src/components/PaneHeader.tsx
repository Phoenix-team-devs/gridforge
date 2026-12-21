import React from 'react';
import type { GridColumn } from '@gridforge/react-core';
import type { ColumnWidthMap } from '@gridforge/core';
import { TableColgroup } from './TableColgroup';

interface PaneHeaderProps {
  headerRef: React.Ref<HTMLDivElement>;
  columns: GridColumn<any>[];
  widths: ColumnWidthMap;
  totalWidth: number;
  /** Pre-rendered header row content (TableHeaderRows or DivHeaderRows). */
  headerContent: React.ReactNode;
  /** 'flex' renders a div-based header row (required for column virtualization and Path 4).
   *  'table' (default) renders the existing <table>/<thead> structure. */
  variant?: 'table' | 'flex';
  /**
   * Measured title-row height for wrapped headers. Applied to the pane's header
   * box so all three panes agree: the centre pane's div header receives the height through
   * `DivHeaderRows`, but the pinned panes render `<table>` headers whose `<th>` heights come
   * from CSS and would otherwise stay short, leaving the header rows misaligned across panes.
   */
  titleRowHeight?: number;
}

export function PaneHeader({
  headerRef,
  columns,
  widths,
  totalWidth,
  headerContent,
  variant = 'table',
  titleRowHeight,
}: PaneHeaderProps): React.ReactElement {
  const headerBoxStyle = titleRowHeight != null ? { minHeight: `${titleRowHeight}px` } : undefined;
  if (variant === 'flex') {
    return (
      <div ref={headerRef} className="gf-pane-header" style={headerBoxStyle}>
        {headerContent}
      </div>
    );
  }
  return (
    <div ref={headerRef} className="gf-pane-header" style={headerBoxStyle}>
      {/* The pane can be the `role="grid"` element, which may own only rows. `presentation`
          drops the table semantics so the `<tr>` header rows belong to the grid directly. */}
      <table
        className="gf-table gf-virtualized-header"
        role="presentation"
        style={{
          width: `${totalWidth}px`,
          tableLayout: 'fixed',
          borderCollapse: 'separate',
          borderSpacing: 0,
        }}
      >
        <TableColgroup columnGroup={columns} computedWidths={widths} />
        <thead>{headerContent}</thead>
      </table>
    </div>
  );
}
