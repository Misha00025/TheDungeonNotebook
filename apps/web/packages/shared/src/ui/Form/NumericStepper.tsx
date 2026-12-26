import React, { useCallback, useRef } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import Button from '../Buttons/Button';
import FieldFeedback from './FieldFeedback';
import Input from './Input';
import styles from './NumericStepper.module.css';

export type NumericStepperProps = {
  label: string;
  decrementLabel?: string;
  incrementLabel?: string;
  text: string;
  editing: boolean;
  disabled?: boolean;
  busy?: boolean;
  validation?: string;
  invalid?: boolean;
  statusId?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  decrementDisabled?: boolean;
  incrementDisabled?: boolean;
  begin: () => void;
  change: (rawText: string) => void;
  commit: () => void;
  cancel: () => void;
  decrement: () => void;
  increment: () => void;
};

type StepperInputProps = Pick<NumericStepperProps, 'label' | 'text' | 'disabled' | 'busy' | 'invalid' | 'statusId' | 'inputRef' | 'change' | 'begin'> & {
  feedbackRef: React.RefCallback<HTMLElement>;
  describedBy?: string;
  invalidByFeedback?: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
};

function StepperInput({
  label, text, disabled, busy, invalid, statusId, inputRef, change, begin,
  feedbackRef, describedBy, invalidByFeedback, onKeyDown,
}: StepperInputProps) {
  const setRefs = useCallback((element: HTMLInputElement | null) => {
    if (typeof inputRef === 'function') inputRef(element);
    else if (inputRef) (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = element;
    feedbackRef(element);
  }, [feedbackRef, inputRef]);
  return <Input
    ref={setRefs}
    className={styles.input}
    variant="single-line"
    aria-label={label}
    aria-describedby={[describedBy, statusId].filter(Boolean).join(' ') || undefined}
    aria-invalid={invalidByFeedback || invalid || undefined}
    inputMode="decimal"
    value={text}
    disabled={disabled || busy}
    onFocus={begin}
    onChange={event => change(event.target.value)}
    onKeyDown={onKeyDown}
  />;
}

export default function NumericStepper({
  label, decrementLabel = `Уменьшить ${label}`, incrementLabel = `Увеличить ${label}`,
  text, disabled = false, busy = false, validation, invalid = false, statusId, inputRef,
  decrementDisabled = false, incrementDisabled = false,
  begin, change, commit, cancel, decrement, increment,
}: NumericStepperProps) {
  const suppressBlurCommit = useRef(false);
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) suppressBlurCommit.current = false;
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if ((event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) || suppressBlurCommit.current) return;
    suppressBlurCommit.current = true;
    commit();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      suppressBlurCommit.current = true;
      commit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      suppressBlurCommit.current = true;
      cancel();
    }
  };

  return <div className={styles.stepper} onFocus={onFocus} onBlur={onBlur}>
    <Button type="button" size="small" variant="ghost" aria-label={decrementLabel}
      disabled={disabled || busy || decrementDisabled} onClick={() => { suppressBlurCommit.current = true; decrement(); }}>−</Button>
    <FieldFeedback getError={() => validation}>{feedback => <StepperInput
      label={label}
      text={text}
      disabled={disabled}
      busy={busy}
      invalid={invalid}
      statusId={statusId}
      inputRef={inputRef}
      change={rawText => { suppressBlurCommit.current = false; change(rawText); }}
      begin={begin}
      feedbackRef={feedback.ref}
      describedBy={feedback['aria-describedby']}
      invalidByFeedback={feedback['aria-invalid']}
      onKeyDown={onKeyDown}
    />}</FieldFeedback>
    <Button type="button" size="small" variant="ghost" aria-label={incrementLabel}
      disabled={disabled || busy || incrementDisabled} onClick={() => { suppressBlurCommit.current = true; increment(); }}>+</Button>
  </div>;
}
