import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Tooltip.module.css';

type Props = {
  anchor: HTMLElement;
  children: ReactNode;
  id?: string;
  placement?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
  portal?: boolean;
  clip?: boolean;
  feedback?: boolean;
  visible?: boolean;
  role?: string;
  'aria-live'?: 'polite' | 'assertive' | 'off';
};

export function getTooltipPortalTarget(anchor: HTMLElement) {
  return anchor.closest('dialog[open]') ?? anchor.ownerDocument.body;
}

export default function TooltipLayer({ anchor, children, id, placement = 'auto', portal = false, clip = false, feedback = false, visible = true, role = 'tooltip', 'aria-live': ariaLive }: Props) {
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<CSSProperties>();
  const [clipped, setClipped] = useState(false);
  const ownerDocument = anchor.ownerDocument;
  const target = portal ? getTooltipPortalTarget(anchor) : null;

  useLayoutEffect(() => {
    if (feedback && !visible) {
      setPosition(undefined);
      return;
    }
    const view = ownerDocument.defaultView;
    const tooltip = tooltipRef.current;
    if (!view || !tooltip || !anchor.isConnected) return;
    const margin = 8;
    const gap = 8;
    const measure = () => {
      const rect = anchor.getBoundingClientRect();
      const dialog = clip ? anchor.closest('dialog[open]') : null;
      const dialogRect = dialog?.getBoundingClientRect();
      const edges = {
        top: Math.max(margin, dialogRect ? dialogRect.top + margin : margin),
        right: Math.min(view.innerWidth - margin, dialogRect ? dialogRect.right - margin : view.innerWidth - margin),
        bottom: Math.min(view.innerHeight - margin, dialogRect ? dialogRect.bottom - margin : view.innerHeight - margin),
        left: Math.max(margin, dialogRect ? dialogRect.left + margin : margin)
      };
      let visible = !clip || (rect.bottom > edges.top && rect.top < edges.bottom && rect.right > edges.left && rect.left < edges.right);
      if (clip) {
        for (let node = anchor.parentElement; node && visible; node = node.parentElement) {
          const style = view.getComputedStyle(node);
          if (/(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowX}${style.overflowY}`)) {
            const box = node.getBoundingClientRect();
            visible = rect.bottom > box.top && rect.top < box.bottom && rect.right > box.left && rect.left < box.right;
          }
        }
      }
      if (!visible) {
        setClipped(true);
        return;
      }
      setClipped(false);
      tooltip.style.maxWidth = '';
      tooltip.style.maxHeight = '';
      tooltip.style.maxWidth = `min(280px, ${Math.max(0, edges.right - edges.left)}px)`;
      tooltip.style.maxHeight = `${Math.max(0, edges.bottom - edges.top)}px`;
      const bounds = tooltip.getBoundingClientRect();
      const available = {
        top: Math.max(0, rect.top - edges.top - gap),
        bottom: Math.max(0, edges.bottom - rect.bottom - gap),
        left: Math.max(0, rect.left - edges.left - gap),
        right: Math.max(0, edges.right - rect.right - gap)
      };
      const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
      const requested = placement === 'auto' ? (available.bottom >= bounds.height + gap ? 'bottom' : 'top') : placement;
      const other = opposite[requested];
      const size = (side: keyof typeof available) => side === 'top' || side === 'bottom' ? bounds.height : bounds.width;
      const side = available[requested] >= size(requested) ? requested : available[other] >= size(other) ? other : available[other] > available[requested] ? other : requested;
      tooltip.style.maxWidth = `min(280px, ${Math.max(0, Math.min(edges.right - edges.left, side === 'top' || side === 'bottom' ? edges.right - edges.left : available[side]))}px)`;
      tooltip.style.maxHeight = `${Math.max(0, Math.min(edges.bottom - edges.top, side === 'top' || side === 'bottom' ? available[side] : edges.bottom - edges.top))}px`;
      const measured = tooltip.getBoundingClientRect();
      const left = side === 'right' ? rect.right + gap : side === 'left' ? rect.left - gap - measured.width : Math.min(Math.max(edges.left, rect.left + (rect.width - measured.width) / 2), edges.right - measured.width);
      const top = side === 'bottom' ? rect.bottom + gap : side === 'top' ? rect.top - gap - measured.height : Math.min(Math.max(edges.top, rect.top + (rect.height - measured.height) / 2), edges.bottom - measured.height);
      setPosition({ left, top });
    };
    measure();
    const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(measure) : null;
    observer?.observe(anchor);
    observer?.observe(tooltip);
    ownerDocument.addEventListener('scroll', measure, true);
    view.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      ownerDocument.removeEventListener('scroll', measure, true);
      view.removeEventListener('resize', measure);
    };
  }, [anchor, ownerDocument, placement, children, clip, feedback, visible]);

  const visuallyHidden = feedback && (!visible || clipped);
  const content = <span ref={tooltipRef} id={id} role={role} aria-live={ariaLive} className={`${styles.tooltip}${visuallyHidden ? ` ${styles.feedbackHidden}` : ''}`} style={visuallyHidden ? undefined : position}>{children}</span>;
  return target ? createPortal(content, target) : content;
}
