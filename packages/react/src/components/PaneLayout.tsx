import React from 'react';

export interface PaneLayoutProps {
  /** Controls left pane conditional rendering and its inline width style. */
  leftTotalWidth: number;
  /** Controls right pane conditional rendering and its inline width style. */
  rightTotalWidth: number;

  // Left pane — rendered only when leftTotalWidth > 0
  leftPaneRef: React.Ref<HTMLDivElement>;
  leftHeader: React.ReactNode;
  leftBodyRef: React.Ref<HTMLDivElement>;
  leftBodyClassName: string;
  leftBodyStyle: React.CSSProperties;
  leftBody: React.ReactNode;

  // Center pane — always rendered
  centerPaneRef: React.RefCallback<HTMLDivElement>;
  centerHeader: React.ReactNode;
  centerBodyClassName: string;
  centerBodyStyle: React.CSSProperties;
  centerBody: React.ReactNode;

  // Right pane — rendered only when rightTotalWidth > 0
  rightPaneRef: React.Ref<HTMLDivElement>;
  rightHeader: React.ReactNode;
  rightBodyRef: React.Ref<HTMLDivElement>;
  rightBodyClassName: string;
  rightBodyStyle: React.CSSProperties;
  rightBody: React.ReactNode;

  // Synthetic full-height vertical scrollbar
  syntheticVScrollRef: React.Ref<HTMLDivElement>;
  /** Height of the synthetic scrollbar's inner spacer div (header height + total body height). */
  scrollbarInnerHeight: number;

  /** Path 4 only (non-virtual + pinned): explicit pane-row height = header + rows content height.
   *  Bounds the pane-row (and thus pane borders) to actual content so they do not extend into
   *  empty container space. Omit for Path 1 (virtual + pinned) where panes must fill the viewport. */
  paneRowHeight?: number;

  /** Ref for the synthetic horizontal scrollbar element rendered below the pane-row.
   *  Synced bidirectionally with center pane scrollLeft by usePaneScrollSync. */
  syntheticHScrollRef?: React.Ref<HTMLDivElement>;
  /** Total width of center pane content columns — sets the inner spacer width so the
   *  h-scrollbar scroll range matches the center pane's horizontal overflow. */
  scrollbarInnerWidth?: number;
}

export function PaneLayout({
  leftTotalWidth,
  rightTotalWidth,
  leftPaneRef,
  leftHeader,
  leftBodyRef,
  leftBodyClassName,
  leftBodyStyle,
  leftBody,
  centerPaneRef,
  centerHeader,
  centerBodyClassName,
  centerBodyStyle,
  centerBody,
  rightPaneRef,
  rightHeader,
  rightBodyRef,
  rightBodyClassName,
  rightBodyStyle,
  rightBody,
  syntheticVScrollRef,
  scrollbarInnerHeight,
  paneRowHeight,
  syntheticHScrollRef,
  scrollbarInnerWidth,
}: PaneLayoutProps): React.ReactElement {
  // Both synthetic scrollbars are absolutely positioned overlays (no reserved flex space).
  // The h-scrollbar left/right position it over the center pane only, skipping pinned panes.
  return (
    <>
    <div
      className="gf-pane-row"
      style={paneRowHeight != null ? { height: paneRowHeight } : undefined}
    >
      {leftTotalWidth > 0 && (
        <div
          ref={leftPaneRef}
          className="gf-pane gf-pane-left"
          style={{ width: leftTotalWidth }}
        >
          {leftHeader}
          <div
            ref={leftBodyRef}
            className={`gf-pane-body ${leftBodyClassName}`.trim()}
            role="rowgroup"
            style={leftBodyStyle}
          >
            {leftBody}
          </div>
        </div>
      )}

      <div ref={centerPaneRef} className="gf-pane gf-pane-center">
        {centerHeader}
        <div
          className={`gf-pane-body ${centerBodyClassName}`.trim()}
          role="rowgroup"
          style={centerBodyStyle}
        >
          {centerBody}
        </div>
      </div>

      {rightTotalWidth > 0 && (
        <div
          ref={rightPaneRef}
          className="gf-pane gf-pane-right"
          style={{ width: rightTotalWidth }}
        >
          {rightHeader}
          <div
            ref={rightBodyRef}
            className={`gf-pane-body ${rightBodyClassName}`.trim()}
            role="rowgroup"
            style={rightBodyStyle}
          >
            {rightBody}
          </div>
        </div>
      )}

      {/* Synthetic full-height vertical scrollbar — sits at the table's right edge so the
          scroll track spans the full table height. Inner div height sets the scroll range. */}
      {/* Scrollable, so Chrome makes it a Tab stop; Tab belongs to the cells. */}
      <div ref={syntheticVScrollRef} className="gf-pane-vscrollbar" tabIndex={-1}>
        <div style={{ height: scrollbarInnerHeight, width: 1 }} />
      </div>
    </div>
    {/* Synthetic horizontal scrollbar — absolutely positioned over the bottom of the
        center pane. left skips the left pinned pane; right skips the right pinned pane.
        Inner div width sets the scroll range. */}
    <div
      ref={syntheticHScrollRef}
      className="gf-pane-hscrollbar"
      tabIndex={-1}
      style={{
        left: leftTotalWidth,
        right: rightTotalWidth,
      }}
    >
      <div style={{ width: scrollbarInnerWidth ?? 0, height: 1 }} />
    </div>
    </>
  );
}
