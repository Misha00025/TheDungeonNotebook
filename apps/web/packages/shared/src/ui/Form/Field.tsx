import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Field.module.css';
import TooltipLayer from '../Tooltip/TooltipLayer';
import { getTooltipPortalTarget } from '../Tooltip/TooltipLayer';

export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  required: boolean;
};

export type FieldProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  label: ReactNode;
  htmlFor: string;
  hint?: ReactNode;
  error?: ReactNode;
  getHint?: () => string | undefined;
  getError?: () => string | undefined;
  required?: boolean;
  children: ReactNode | ((props: FieldControlProps) => ReactNode);
};

export default function Field({ label, htmlFor, hint: oldHint, error: oldError, getHint, getError, required = false, children, ...props }: FieldProps) {
  const hint = getHint ? getHint() : oldHint;
  const error = getError ? getError() : oldError;
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  const fieldId = useId();
  const feedback = Boolean(getHint || getError || hint != null || error != null);
  const labelRef = useRef<HTMLLabelElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(error != null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const pointerInside = useRef(false);
  const previousError = useRef<ReactNode>(error);
  useLayoutEffect(() => {
    if (!feedback) return;
    const update = () => {
      const next = labelRef.current?.control as HTMLElement | null ?? null;
      if (anchorRef.current !== next) {
        anchorRef.current = next;
        setAnchor(next);
        if (next?.matches(':focus')) setShown(true);
      }
    };
    update();
    const observer = new MutationObserver(update);
    if (labelRef.current?.parentElement) observer.observe(labelRef.current.parentElement, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [children, feedback, htmlFor]);
  useEffect(() => {
    if (error != null && previousError.current !== error) setShown(true);
    previousError.current = error;
  }, [error]);
  useEffect(() => {
    if (!feedback || !anchor) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof anchor.ownerDocument.defaultView!.Node && !rootRef.current?.contains(event.target)) setShown(false);
    };
    anchor.ownerDocument.addEventListener('pointerdown', outside, true);
    return () => {
      anchor.ownerDocument.removeEventListener('pointerdown', outside, true);
    };
  }, [anchor, feedback]);
  const hasHint = hint != null;
  const hasError = error != null;
  const message = hasError ? error : hint;
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    props.onKeyDown?.(event);
    if (event.key === 'Escape' && !event.defaultPrevented && event.target === anchor && shown && message != null) {
      event.preventDefault();
      setShown(false);
    }
  };
  const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    props.onFocus?.(event);
    if (event.target === anchor && message != null) setShown(true);
  };
  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    props.onBlur?.(event);
    if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !pointerInside.current) setShown(false);
  };
  const handlePointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    props.onPointerEnter?.(event);
    pointerInside.current = true;
    if (message != null) setShown(true);
  };
  const handlePointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    props.onPointerLeave?.(event);
    pointerInside.current = false;
    if (!anchor?.matches(':focus')) setShown(false);
  };
  const describedBy = [
    hasHint && hintId,
    hasError && errorId
  ].filter(Boolean).join(' ') || undefined;
  const control = typeof children === 'function'
    ? children({
      id: htmlFor,
      'aria-describedby': describedBy,
      'aria-invalid': error != null ? true : undefined,
      required
    })
    : children;

  return (
    <div {...props} ref={rootRef} onKeyDown={handleKeyDown} onFocus={handleFocus} onBlur={handleBlur} onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave} className={[styles.field, props.className].filter(Boolean).join(' ')}>
      <label ref={labelRef} className={styles.label} htmlFor={htmlFor}>
        {label}
        {required && <span className={styles.required} aria-hidden="true">*</span>}
      </label>
      {control}
      {anchor && feedback && createPortal(
        <>
          {hasHint && <span className={styles.visuallyHidden} id={hintId}>{hint}</span>}
          {(hasError || getError) && <span className={styles.visuallyHidden} id={hasError ? errorId : undefined} role="alert">{error}</span>}
        </>,
        getTooltipPortalTarget(anchor),
        fieldId
      )}
      {anchor && shown && message != null && <TooltipLayer anchor={anchor} portal clip><span aria-hidden="true">{message}</span></TooltipLayer>}
    </div>
  );
}
