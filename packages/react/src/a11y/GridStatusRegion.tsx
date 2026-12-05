/**
 * Grid screen-reader status region. Two visually-hidden `<div>`s that screen readers
 * announce on text change: a polite region for routine state changes (sort, filter,
 * selection, edit lifecycle, paste, cut) and an assertive region for urgent ones
 * (license-tier feature violations).
 *
 * WCAG 4.1.3 (Status Messages,
 * Level AA).
 *
 * The visually-hidden CSS class lives in `packages/react/src/styles/base.css`; the
 * pattern is the standard sr-only — `clip-path: inset(50%)` + 1px×1px + position:
 * absolute. Not `display: none`, which screen readers ignore.
 */

interface GridStatusRegionProps {
  politeMessage: string;
  assertiveMessage: string;
}

export function GridStatusRegion({
  politeMessage,
  assertiveMessage,
}: GridStatusRegionProps) {
  return (
    <>
      <div
        className="gf-sr-status"
        aria-live="polite"
        aria-atomic="true"
      >
        {politeMessage}
      </div>
      <div
        className="gf-sr-status"
        role="alert"
        aria-atomic="true"
      >
        {assertiveMessage}
      </div>
    </>
  );
}
