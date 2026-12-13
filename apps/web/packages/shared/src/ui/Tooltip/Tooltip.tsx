import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './Tooltip.module.css';
import TooltipLayer from './TooltipLayer';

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
  const lastPointerWasTouch = useRef(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [anchorElement, setAnchorElement] = useState<HTMLElement | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const setAnchorRef = useCallback((element: HTMLElement | null) => setAnchorElement(current => current === element ? current : element), []);

  const clearTimer = useCallback(() => {
    if (timeout.current !== null) {
      clearTimeout(timeout.current);
      timeout.current = null;
    }
  }, []);
  const dismissForTouch = useCallback(() => {
    clearTimer();
    setVisible(false);
    setHovering(false);
    setFocused(false);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);
  useEffect(() => {
    if (!suppressed) return;
    clearTimer();
    setVisible(false);
    setDismissed(false);
  }, [suppressed, clearTimer]);
  useEffect(() => {
    if (!visible) return;
    const handleDocumentPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      dismissForTouch();
    };
    document.addEventListener('pointerdown', handleDocumentPointerDown, true);
    return () => document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
  }, [visible, dismissForTouch]);

  const hideIfInactive = (nextHovering: boolean, nextFocused: boolean) => {
    if (nextHovering || nextFocused) return;
    clearTimer();
    setVisible(false);
    setDismissed(false);
  };

  const handlePointerEnter = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === 'touch') return;
    setHovering(true);
    if (dismissed) setDismissed(false);
    else if (focused) return;
    clearTimer();
    timeout.current = setTimeout(() => {
      timeout.current = null;
      setVisible(true);
    }, Math.max(0, delayMs));
  };

  const handlePointerLeave = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === 'touch') return;
    setHovering(false);
    hideIfInactive(false, focused);
  };

  const handlePointerDownCapture = (event: React.PointerEvent<HTMLSpanElement>) => {
    lastPointerWasTouch.current = event.pointerType === 'touch';
    if (!lastPointerWasTouch.current) return;
    dismissForTouch();
  };

  const handleFocus = (event: React.FocusEvent<HTMLSpanElement>) => {
    const qualifies = !lastPointerWasTouch.current
      && event.target instanceof Element
      && event.target.matches(':focus-visible');
    if (!qualifies) {
      setFocused(false);
      hideIfInactive(hovering, false);
      return;
    }
    setFocused(true);
    clearTimer();
    if (dismissed) setDismissed(false);
    setVisible(true);
  };

  const handleBlur = (event: React.FocusEvent<HTMLSpanElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocused(false);
    lastPointerWasTouch.current = false;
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
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDownCapture={handlePointerDownCapture}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onClickCapture={handleActivation}
    >
      {children({ 'aria-describedby': visible ? id : undefined, ref: setAnchorRef })}
      {visible && <TooltipLayer anchor={anchorElement ?? rootRef.current!} id={id} placement={placement}>{text}</TooltipLayer>}
    </span>
  );
}

export default Tooltip;
