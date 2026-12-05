/**
 * Renders one grid region: optional wrapper div, table (colgroup + header), and body
 * (virtualized div or tbody). Used by tests and optional composition; main Grid uses
 * unified scroll layout inline.
 */
import React from 'react';

export interface GridSectionProps {
  /** Optional wrapper div class (e.g. theme scoping). */
  wrapperClassName?: string;
  /** Optional wrapper div style (width, overflow). */
  wrapperStyle?: React.CSSProperties;
  /** Table width in px. */
  tableWidth: number;
  /** Table element class (e.g. gf-table gf-virtualized-header). */
  tableClassName?: string;
  /** If true, body is a div with position:relative; else tbody. */
  isVirtualized: boolean;
  /** Virtualized body height in px. */
  totalRowSize?: number;
  /** Virtualized body width in px. */
  bodyWidth?: number;
  /** Colgroup content. */
  renderColgroup: () => React.ReactNode;
  /** Thead content. */
  renderHeader: () => React.ReactNode;
  /** Body content (rows). */
  renderBody: () => React.ReactNode;
  /** Optional overlay content rendered inside virtualized body context. */
  renderOverlay?: () => React.ReactNode;
  /** Optional ref to virtualized body container. */
  virtualizedBodyRef?: React.Ref<HTMLDivElement>;
}

export function GridSection({
  wrapperClassName,
  wrapperStyle,
  tableWidth,
  tableClassName = 'gf-table',
  isVirtualized,
  totalRowSize = 0,
  bodyWidth,
  renderColgroup,
  renderHeader,
  renderBody,
  renderOverlay,
  virtualizedBodyRef,
}: GridSectionProps): React.ReactElement {
  const headerTable = (
    <table
      className={`${tableClassName} gf-virtualized-header`.trim()}
      style={{ width: `${tableWidth}px` }}
    >
      {renderColgroup()}
      <thead>{renderHeader()}</thead>
    </table>
  );

  const virtualizedBody = (
    <div
      className="gf-virtualized-body"
      ref={virtualizedBodyRef}
      role="rowgroup"
      style={{
        height: `${totalRowSize}px`,
        position: 'relative',
        ...(bodyWidth != null && { width: `${bodyWidth}px` }),
      }}
    >
      {renderBody()}
      {renderOverlay?.()}
    </div>
  );

  const content: React.ReactNode = isVirtualized ? (
    <>
      {headerTable}
      {virtualizedBody}
    </>
  ) : (
    <table className={tableClassName} style={{ width: `${tableWidth}px` }}>
      {renderColgroup()}
      <thead>{renderHeader()}</thead>
      <tbody>{renderBody()}</tbody>
    </table>
  );

  if (wrapperClassName != null || wrapperStyle != null) {
    return (
      <div className={wrapperClassName ?? undefined} style={wrapperStyle}>
        {content}
      </div>
    );
  }

  return <>{content}</>;
}
