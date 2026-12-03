import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Popover.module.css';

export type PopoverProps = {
  open: boolean;
  anchor: HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  dismissOnOutside?: boolean;
  focusOnOpen?: boolean;
  id?: string;
  className?: string;
};

type Side = NonNullable<PopoverProps['placement']>;
type Alignment = NonNullable<PopoverProps['align']>;

const viewportMargin = 8;
const anchorGap = 4;
const openPopovers: HTMLElement[] = [];

function getFocusableElements(panel: HTMLElement): HTMLElement[] {
  return Array.from(
    panel.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(element => element.getClientRects().length > 0);
}

function Popover({
  open,
  anchor,
  onOpenChange,
  children,
  placement = 'bottom',
  align = 'start',
  dismissOnOutside = true,
  focusOnOpen = true,
  id,
  className = ''
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const hasFocusedRef = useRef(false);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  onOpenChangeRef.current = onOpenChange;

  const ownerDocument = anchor?.ownerDocument;
  const portalTarget = ownerDocument
    ? anchor.closest('dialog[open]') ?? ownerDocument.body
    : null;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !anchor || !panel || !ownerDocument) {
      setPosition(null);
      return;
    }

    let frame = 0;
    const view = ownerDocument.defaultView;
    if (!view) return;

    const measure = () => {
      frame = 0;
      const anchorRect = anchor.getBoundingClientRect();
      const viewportWidth = view.innerWidth;
      const viewportHeight = view.innerHeight;
      const available = {
        top: Math.max(0, anchorRect.top - viewportMargin - anchorGap),
        bottom: Math.max(0, viewportHeight - anchorRect.bottom - viewportMargin - anchorGap),
        left: Math.max(0, anchorRect.left - viewportMargin - anchorGap),
        right: Math.max(0, viewportWidth - anchorRect.right - viewportMargin - anchorGap)
      };
      const opposite: Record<Side, Side> = {
        top: 'bottom',
        bottom: 'top',
        left: 'right',
        right: 'left'
      };
      const vertical = placement === 'top' || placement === 'bottom';
      const primarySize = vertical ? panel.scrollHeight : panel.scrollWidth;
      const candidates = [placement, opposite[placement]];
      const side = candidates.find(candidate => available[candidate] >= primarySize)
        ?? candidates.reduce((best, candidate) => available[candidate] > available[best] ? candidate : best);
      const maxWidth = Math.max(
        0,
        Math.min(viewportWidth - viewportMargin * 2, vertical ? viewportWidth : available[side])
      );
      const maxHeight = Math.max(
        0,
        Math.min(viewportHeight - viewportMargin * 2, vertical ? available[side] : viewportHeight)
      );

      panel.style.maxWidth = `${maxWidth}px`;
      panel.style.maxHeight = `${maxHeight}px`;
      const panelRect = panel.getBoundingClientRect();
      const crossAlign = (start: number, end: number, size: number, alignment: Alignment) => {
        if (alignment === 'center') return start + (end - start - size) / 2;
        if (alignment === 'end') return end - size;
        return start;
      };

      let left: number;
      let top: number;
      if (side === 'top' || side === 'bottom') {
        left = crossAlign(anchorRect.left, anchorRect.right, panelRect.width, align);
        left = Math.min(Math.max(viewportMargin, left), Math.max(viewportMargin, viewportWidth - viewportMargin - panelRect.width));
        top = side === 'bottom'
          ? anchorRect.bottom + anchorGap
          : anchorRect.top - anchorGap - panelRect.height;
      } else {
        top = crossAlign(anchorRect.top, anchorRect.bottom, panelRect.height, align);
        top = Math.min(Math.max(viewportMargin, top), Math.max(viewportMargin, viewportHeight - viewportMargin - panelRect.height));
        left = side === 'right'
          ? anchorRect.right + anchorGap
          : anchorRect.left - anchorGap - panelRect.width;
      }

      const next = {
        left: `${left}px`,
        top: `${top}px`,
        maxWidth: `${maxWidth}px`,
        maxHeight: `${maxHeight}px`,
        visibility: 'visible'
      } satisfies CSSProperties;
      setPosition(next);
    };

    const scheduleMeasure = () => {
      if (!frame) frame = view.requestAnimationFrame(measure);
    };

    setPosition(null);
    measure();
    const resizeObserver = typeof view.ResizeObserver === 'function'
      ? new view.ResizeObserver(scheduleMeasure)
      : null;
    resizeObserver?.observe(anchor);
    resizeObserver?.observe(panel);
    ownerDocument.addEventListener('scroll', scheduleMeasure, true);
    view.addEventListener('resize', scheduleMeasure);

    return () => {
      if (frame) view.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      ownerDocument.removeEventListener('scroll', scheduleMeasure, true);
      view.removeEventListener('resize', scheduleMeasure);
    };
  }, [open, anchor, ownerDocument, placement, align]);

  useLayoutEffect(() => {
    if (!open || !anchor) {
      hasFocusedRef.current = false;
      return;
    }
    const panel = panelRef.current;
    if (!focusOnOpen || !position || !panel || hasFocusedRef.current) return;
    hasFocusedRef.current = true;
    (getFocusableElements(panel)[0] ?? panel).focus();
  }, [open, anchor, focusOnOpen, position]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !anchor || !panel || !ownerDocument) return;
    openPopovers.push(panel);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || openPopovers[openPopovers.length - 1] !== panel) return;
      event.preventDefault();
      event.stopPropagation();
      onOpenChangeRef.current(false);
      if (anchor.isConnected) anchor.focus();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof ownerDocument.defaultView!.Node)) return;
      if (panel.contains(target) || anchor.contains(target)) return;
      onOpenChangeRef.current(false);
    };
    ownerDocument.addEventListener('keydown', handleKeyDown, true);
    if (dismissOnOutside) ownerDocument.addEventListener('pointerdown', handlePointerDown, true);

    return () => {
      ownerDocument.removeEventListener('keydown', handleKeyDown, true);
      ownerDocument.removeEventListener('pointerdown', handlePointerDown, true);
      const index = openPopovers.lastIndexOf(panel);
      if (index >= 0) openPopovers.splice(index, 1);
    };
  }, [open, anchor, ownerDocument, dismissOnOutside]);

  if (!open || !anchor || !portalTarget) return null;

  return createPortal(
    <div
      ref={panelRef}
      id={id}
      className={`${styles.popover} ${className}`.trim()}
      tabIndex={-1}
      style={position ?? { visibility: 'hidden' }}
    >
      {children}
    </div>,
    portalTarget
  );
}

export { Popover };
export default Popover;
