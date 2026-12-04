import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Tooltip.module.css';

export type TooltipProps = {
  text: string;
  children: (props: { 'aria-describedby'?: string }) => ReactNode;
  delayMs?: number;
  className?: string;
  suppress?: boolean;
};

export const TooltipSuppressionContext = createContext(false);

function Tooltip({ text, children, delayMs = 400, className, suppress = false }: TooltipProps) {
  const suppressed = useContext(TooltipSuppressionContext) || suppress;
  const id = useId();
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState<CSSProperties>();
  const rootRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);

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

  useEffect(() => {
    if (!visible) return;
    const root = rootRef.current;
    const tooltip = tooltipRef.current;
    if (!root || !tooltip) return;

    const anchor = root.getBoundingClientRect();
    const bounds = tooltip.getBoundingClientRect();
    const margin = 8;
    const center = anchor.left + anchor.width / 2;
    const left = Math.min(
      Math.max(center, margin + bounds.width / 2),
      window.innerWidth - margin - bounds.width / 2,
    );
    const top = anchor.bottom + bounds.height + margin <= window.innerHeight
      ? anchor.bottom + margin
      : Math.max(margin, anchor.top - bounds.height - margin);
    setPosition({ left, top });
  }, [visible, text]);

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
    return <span ref={rootRef} className={`${styles.root}${className ? ` ${className}` : ''}`}>{children({})}</span>;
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
      {children(visible ? { 'aria-describedby': id } : {})}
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
