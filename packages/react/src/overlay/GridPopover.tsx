import type { GridDomRef } from '@gridforge/react-core';
/**
 * Minimal popover primitive. Portal-rendered, ESC + click-outside dismissal,
 * first-focusable-on-open, focus-return-to-trigger on close.
 *
 * Intentionally NO focus-trap, NO collision detection, NO nested-popover
 * stack, NO animation, NO third-party library.
 *
 * Designed for forward-extension to a column header actions menu, a column
 * context menu, an enriched context menu and a column filter menu.
 */
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getGridForgePortalRoot } from './getPortalRoot';

/**
 * Public popover singleton — opening a new popover closes the prior one.
 * One popover at a time at v1.
 */
let activeClosePopover: (() => void) | null = null;
function setActivePopover(close: () => void): void {
  if (activeClosePopover && activeClosePopover !== close) {
    const prev = activeClosePopover;
    activeClosePopover = null;
    prev();
  }
  activeClosePopover = close;
}
function clearActivePopover(close: () => void): void {
  if (activeClosePopover === close) activeClosePopover = null;
}

export interface GridPopoverProps {
  /** Whether the popover is open. */
  open: boolean;
  /**
   * Ref to the trigger element (e.g. the funnel-icon button). Used for
   * (a) positioning the popover relative to the trigger, (b) returning focus
   * to the trigger on close, and (c) excluding the trigger from
   * click-outside dismissal.
   */
  triggerRef: GridDomRef<HTMLElement>;
  /**
   * Called when ESC is pressed or a click occurs outside the popover content
   * (and outside the trigger). The parent owns the open state.
   */
  onClose: () => void;
  /** `aria-label` propagated to the dialog wrapper. */
  ariaLabel: string;
  /**
   * Basic placement relative to the trigger. Default `'bottom-start'`. No
   * collision detection at v1 — popover may overflow the viewport.
   */
  placement?: 'bottom-start' | 'bottom-end';
  /** Popover body content. */
  children: React.ReactNode;
}

function findFirstFocusable(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  const selector =
    'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const el = root.querySelector<HTMLElement>(selector);
  return el ?? null;
}

export function GridPopover(props: GridPopoverProps): React.ReactElement | null {
  const { open, triggerRef, onClose, ariaLabel, placement = 'bottom-start', children } = props;
  const contentRef = useRef<HTMLDivElement | null>(null);
  const portalRoot =
    typeof document !== 'undefined' ? getGridForgePortalRoot(document) : null;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Singleton: opening this popover closes the previous one.
  useEffect(() => {
    if (!open) return;
    const closeThis = () => closeRef.current();
    setActivePopover(closeThis);
    return () => clearActivePopover(closeThis);
  }, [open]);

  // Position the popover relative to the trigger. Re-runs on open
  // transition; no scroll-tracking at v1.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const content = contentRef.current;
    if (!trigger || !content) return;
    const rect = trigger.getBoundingClientRect();
    const left = placement === 'bottom-end'
      ? Math.max(0, rect.right + window.scrollX - content.offsetWidth)
      : rect.left + window.scrollX;
    const top = rect.bottom + window.scrollY;
    content.style.position = 'absolute';
    content.style.left = `${left}px`;
    content.style.top = `${top}px`;
  }, [open, placement, triggerRef]);

  // First-focusable on open + focus return on close.
  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const target = findFirstFocusable(contentRef.current);
    if (target) {
      // Defer one frame so the portal's mount has completed.
      const id =
        typeof requestAnimationFrame !== 'undefined'
          ? requestAnimationFrame(() => target.focus())
          : (setTimeout(() => target.focus(), 0) as unknown as number);
      return () => {
        if (typeof cancelAnimationFrame !== 'undefined') {
          cancelAnimationFrame(id);
        } else {
          clearTimeout(id);
        }
        // Return focus on close.
        if (trigger && typeof trigger.focus === 'function') {
          trigger.focus();
        }
      };
    }
    return () => {
      if (trigger && typeof trigger.focus === 'function') {
        trigger.focus();
      }
    };
  }, [open, triggerRef]);

  // ESC + click-outside dismissal.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    }
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      const content = contentRef.current;
      const trigger = triggerRef.current;
      if (content && content.contains(target)) return;
      if (trigger && trigger.contains(target)) return;
      // Additive nested-portal exclusion: ignore clicks that originate inside any
      // date-picker portal so that clicking a calendar day inside an
      // outer popover (e.g. HeaderFilterPopover) does NOT dismiss the
      // outer popover. Generic attribute hook reusable by future nested
      // portal surfaces.
      if (
        target instanceof Element &&
        target.closest('[data-gf-datepicker-portal="true"]') !== null
      ) {
        return;
      }
      closeRef.current();
    }
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onMouseDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onMouseDown, true);
    };
  }, [open, triggerRef]);

  if (!open) return null;
  if (!portalRoot) return null;

  // Stop event propagation at the popover root so clicks inside the popover
  // do not bubble through the React tree to the underlying `<th>`'s sort
  // handler (verification-gate finding A3 / Issue 3). React's synthetic events
  // propagate through the React virtual DOM, not the DOM tree — even though
  // the popover is portaled, its React parent is the column header `<th>`,
  // so unguarded events still trigger sort `onClick` handlers. Both `onClick`
  // and `onMouseDown` are guarded because sort logic on some paths listens on
  // either gesture phase; ESC dismissal still works because the keydown
  // listener attached by `useEffect` above sits on `document` (capture phase).
  const stopBubble = (e: React.SyntheticEvent): void => {
    e.stopPropagation();
  };
  const node = (
    <div
      ref={contentRef}
      className="gf-popover"
      role="dialog"
      aria-label={ariaLabel}
      data-gf-popover="true"
      onClick={stopBubble}
      onMouseDown={stopBubble}
    >
      {children}
    </div>
  );
  return createPortal(node, portalRoot);
}
