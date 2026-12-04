import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Tooltip.module.css';

export type TooltipProps = {
  text: string;
  children: (props: { 'aria-describedby'?: string; ref: React.RefCallback<HTMLElement> }) => ReactNode;
  delayMs?: number;
  className?: string;
  suppress?: boolean;
  placement?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
};

export const TooltipSuppressionContext = createContext(false);

function Tooltip({ text, children, delayMs = 400, className, suppress = false, placement = 'auto' }: TooltipProps) {
  const suppressed = useContext(TooltipSuppressionContext) || suppress;
  const id = useId();
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState<CSSProperties>();
  const [anchorElement, setAnchorElement] = useState<HTMLElement | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const setAnchorRef = useCallback((element: HTMLElement | null) => setAnchorElement(current => current === element ? current : element), []);

  const clearTimer = () => {
    if (timeout.current !== null) {
      clearTimeout(timeout.current);
      timeout.current = null;
    }
  };

  useEffect(() => clearTimer, []);
  useEffect(() => {
    if (!suppressed) return;
    clearTimer();
    setVisible(false);
    setDismissed(false);
  }, [suppressed]);

  useLayoutEffect(() => {
    if (!visible) return;
    const root = anchorElement ?? rootRef.current;
    const tooltip = tooltipRef.current;
    if (!root || !tooltip) return;

    const ownerDocument = root.ownerDocument;
    const view = ownerDocument.defaultView;
    if (!view) return;
    const margin = 8;
    const gap = 8;
    const measure = () => {
      const anchor = root.getBoundingClientRect();
      const bounds = tooltip.getBoundingClientRect();
      const available = {
        top: Math.max(0, anchor.top - margin - gap),
        bottom: Math.max(0, view.innerHeight - anchor.bottom - margin - gap),
        left: Math.max(0, anchor.left - margin - gap),
        right: Math.max(0, view.innerWidth - anchor.right - margin - gap),
      };
      const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
      const primarySize = (side: 'top' | 'bottom' | 'left' | 'right') => side === 'top' || side === 'bottom' ? bounds.height : bounds.width;
      const requested = placement === 'auto'
        ? available.bottom >= bounds.height + gap ? 'bottom' : 'top'
        : placement;
      const other = opposite[requested];
      const side = available[requested] >= primarySize(requested)
        ? requested
        : available[other] >= primarySize(other)
          ? other
          : available[other] > available[requested] ? other : requested;
      const vertical = side === 'top' || side === 'bottom';
      tooltip.style.maxWidth = `${Math.max(0, Math.min(view.innerWidth - margin * 2, vertical ? view.innerWidth - margin * 2 : available[side]))}px`;
      tooltip.style.maxHeight = `${Math.max(0, Math.min(view.innerHeight - margin * 2, vertical ? available[side] : view.innerHeight - margin * 2))}px`;
      const measured = tooltip.getBoundingClientRect();
      const left = side === 'right'
        ? anchor.right + gap
        : side === 'left'
          ? anchor.left - gap - measured.width
          : Math.min(Math.max(margin, anchor.left + (anchor.width - measured.width) / 2), view.innerWidth - margin - measured.width);
      const top = side === 'bottom'
        ? anchor.bottom + gap
        : side === 'top'
          ? anchor.top - gap - measured.height
          : Math.min(Math.max(margin, anchor.top + (anchor.height - measured.height) / 2), view.innerHeight - margin - measured.height);
      setPosition({ left, top });
    };
    measure();
    const resizeObserver = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(measure) : null;
    resizeObserver?.observe(root);
    resizeObserver?.observe(tooltip);
    ownerDocument.addEventListener('scroll', measure, true);
    view.addEventListener('resize', measure);
    return () => {
      resizeObserver?.disconnect();
      ownerDocument.removeEventListener('scroll', measure, true);
      view.removeEventListener('resize', measure);
    };
  }, [anchorElement, placement, text, visible]);

  const hideIfInactive = (nextHovering: boolean, nextFocused: boolean) => {
    if (nextHovering || nextFocused) return;
    clearTimer();
    setVisible(false);
    setDismissed(false);
  };

  const handleMouseEnter = () => {
    setHovering(true);
    if (dismissed) setDismissed(false);
    else if (focused) return;
    clearTimer();
    timeout.current = setTimeout(() => {
      timeout.current = null;
      setVisible(true);
    }, Math.max(0, delayMs));
  };

  const handleMouseLeave = () => {
    setHovering(false);
    hideIfInactive(false, focused);
  };

  const handleFocus = () => {
    setFocused(true);
    clearTimer();
    if (dismissed) setDismissed(false);
    setVisible(true);
  };

  const handleBlur = (event: React.FocusEvent<HTMLSpanElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocused(false);
    hideIfInactive(hovering, false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== 'Escape' || !visible) return;
    clearTimer();
    setVisible(false);
    setDismissed(true);
    event.preventDefault();
    event.stopPropagation();
  };

  const handleActivation = () => {
    clearTimer();
    setVisible(false);
    setDismissed(true);
  };

  if (suppressed) {
    return <span ref={rootRef} className={`${styles.root}${className ? ` ${className}` : ''}`}>{children({ ref: setAnchorRef })}</span>;
  }

  return (
    <span
      ref={rootRef}
      className={`${styles.root}${className ? ` ${className}` : ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onClickCapture={handleActivation}
    >
      {children({ 'aria-describedby': visible ? id : undefined, ref: setAnchorRef })}
      {visible && (
        <span
          ref={tooltipRef}
          id={id}
          role="tooltip"
          className={styles.tooltip}
          style={position}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export default Tooltip;
