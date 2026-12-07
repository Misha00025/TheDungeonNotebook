import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, RefCallback } from 'react';
import TooltipLayer from '../Tooltip/TooltipLayer';

export type FieldFeedbackControlProps = {
  ref: RefCallback<HTMLElement>;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

export type FieldFeedbackProps = {
  getError?: () => string | undefined;
  getHint?: () => string | undefined;
  children: (props: FieldFeedbackControlProps) => ReactNode;
};

type FeedbackOptions = {
  error?: ReactNode;
  hint?: ReactNode;
  errorId: string;
  hintId: string;
  anchor: HTMLElement | null;
  scope: HTMLElement | null;
  initialFocus?: HTMLElement | null;
};

type ControlFeedbackProps = {
  error?: ReactNode;
  hint?: ReactNode;
  hasErrorSource?: boolean;
  hasHintSource?: boolean;
  idPrefix?: string;
  children: (props: FieldFeedbackControlProps) => ReactNode;
};

function useFieldFeedback({ error, hint, errorId, hintId, anchor, scope, initialFocus }: FeedbackOptions) {
  const hasError = error != null && error !== '' && error !== false;
  const errorMessage = hasError ? error : undefined;
  const [shown, setShown] = useState(hasError);
  const pointerInside = useRef(false);
  const previousError = useRef(errorMessage);
  const hasHint = hint != null;
  const message = hasError ? errorMessage : hint;
  const dismiss = useCallback(() => setShown(false), []);

  useEffect(() => {
    if (errorMessage != null && previousError.current !== errorMessage) setShown(true);
    previousError.current = errorMessage;
  }, [errorMessage]);

  useEffect(() => {
    if (initialFocus?.matches(':focus') || (scope && scope.contains(scope.ownerDocument.activeElement))) setShown(true);
  }, [initialFocus, scope]);

  useEffect(() => {
    if (!anchor || !scope) return;
    const outside = (event: PointerEvent) => {
      const NodeConstructor = anchor.ownerDocument.defaultView?.Node;
      if (NodeConstructor && event.target instanceof NodeConstructor && !scope.contains(event.target)) dismiss();
    };
    anchor.ownerDocument.addEventListener('pointerdown', outside, true);
    return () => anchor.ownerDocument.removeEventListener('pointerdown', outside, true);
  }, [anchor, dismiss, scope]);

  const describedBy = [hasHint && hintId, hasError && errorId].filter(Boolean).join(' ') || undefined;
  const onFocus = (event: React.FocusEvent<HTMLElement>) => {
    if ((scope?.contains(event.target as Node) || event.target === anchor) && message != null) setShown(true);
  };
  const onBlur = (event: React.FocusEvent<HTMLElement>) => {
    if (!scope?.contains(event.relatedTarget as Node | null) && !pointerInside.current) dismiss();
  };
  const onPointerEnter = () => {
    pointerInside.current = true;
    if (message != null) setShown(true);
  };
  const onPointerLeave = () => {
    pointerInside.current = false;
    if (!anchor?.matches(':focus') && !scope?.contains(scope.ownerDocument.activeElement)) dismiss();
  };

  return { shown, dismiss, setShown, hasHint, hasError, message, describedBy, onFocus, onBlur, onPointerEnter, onPointerLeave };
}

export function ControlFeedback({ error, hint, hasErrorSource = error != null, hasHintSource = hint != null, idPrefix, children }: ControlFeedbackProps) {
  const uid = useId();
  const prefix = idPrefix ?? uid;
  const errorId = `${prefix}-error`;
  const hintId = `${prefix}-hint`;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const setAnchorRef = useCallback<RefCallback<HTMLElement>>(element => setAnchor(current => current === element ? current : element), []);
  const feedback = useFieldFeedback({
    error, hint, anchor, scope: anchor, errorId, hintId
  });
  useEffect(() => {
    if (!anchor) return;
    const show = () => { if (feedbackRef.current?.message != null) feedbackRef.current.setShown(true); };
    const hide = (event: FocusEvent) => {
      if (!anchor.contains(event.relatedTarget as Node | null)) feedbackRef.current?.dismiss();
    };
    const enter = () => feedbackRef.current?.onPointerEnter();
    const leave = () => feedbackRef.current?.onPointerLeave();
    anchor.addEventListener('focusin', show);
    anchor.addEventListener('focusout', hide);
    anchor.addEventListener('pointerenter', enter);
    anchor.addEventListener('pointerleave', leave);
    return () => {
      anchor.removeEventListener('focusin', show);
      anchor.removeEventListener('focusout', hide);
      anchor.removeEventListener('pointerenter', enter);
      anchor.removeEventListener('pointerleave', leave);
    };
  }, [anchor, feedback.message]);
  const feedbackRef = useRef(feedback);
  feedbackRef.current = feedback;
  return (
    <>
      {children({
        ref: setAnchorRef,
        'aria-describedby': feedback.describedBy,
        'aria-invalid': feedback.hasError ? true : undefined
      })}
      {anchor && (feedback.hasHint || hasHintSource) && <TooltipLayer anchor={anchor} portal clip id={hintId} feedback visible={feedback.shown && !feedback.hasError} role="tooltip">{hint}</TooltipLayer>}
      {anchor && (feedback.hasError || hasErrorSource) && <TooltipLayer anchor={anchor} portal clip id={errorId} feedback visible={feedback.shown && feedback.hasError} role={feedback.hasError ? 'alert' : 'status'} aria-live="polite">{error}</TooltipLayer>}
    </>
  );
}

export default function FieldFeedback({ getError, getHint, children }: FieldFeedbackProps) {
  return <ControlFeedback
    error={getError?.()}
    hint={getHint?.()}
    hasErrorSource={Boolean(getError)}
    hasHintSource={Boolean(getHint)}
  >{children}</ControlFeedback>;
}

export { useFieldFeedback };
