import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Field.module.css';
import TooltipLayer from '../Tooltip/TooltipLayer';
import { useFieldFeedback } from './FieldFeedback';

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
  const feedback = Boolean(getHint || getError || hint != null || error != null);
  const labelRef = useRef<HTMLLabelElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!feedback) return;
    const update = () => {
      const next = labelRef.current?.control as HTMLElement | null ?? null;
      if (anchorRef.current !== next) {
        anchorRef.current = next;
        setAnchor(next);
      }
    };
    update();
    const observer = new MutationObserver(update);
    if (labelRef.current?.parentElement) observer.observe(labelRef.current.parentElement, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [children, feedback, htmlFor]);
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  const state = useFieldFeedback({ error, hint, anchor, scope: rootRef.current, initialFocus: anchor, hintId, errorId });
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    props.onKeyDown?.(event);
    if (event.key === 'Escape' && !event.defaultPrevented && event.target === anchor && state.shown && state.message != null) {
      event.preventDefault();
      state.dismiss();
    }
  };
  const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    props.onFocus?.(event);
    state.onFocus(event);
  };
  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    props.onBlur?.(event);
    state.onBlur(event);
  };
  const handlePointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    props.onPointerEnter?.(event);
    state.onPointerEnter();
  };
  const handlePointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    props.onPointerLeave?.(event);
    state.onPointerLeave();
  };
  const control = typeof children === 'function'
    ? children({
      id: htmlFor,
      'aria-describedby': state.describedBy,
      'aria-invalid': state.hasError ? true : undefined,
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
      {anchor && feedback && state.hasHint && <TooltipLayer anchor={anchor} portal clip feedback id={hintId} visible={state.shown && !state.hasError}>{hint}</TooltipLayer>}
      {anchor && feedback && (state.hasError || getError) && <TooltipLayer anchor={anchor} portal clip feedback id={errorId} visible={state.shown && state.hasError} role={state.hasError ? 'alert' : 'status'} aria-live="polite">{error}</TooltipLayer>}
    </div>
  );
}
