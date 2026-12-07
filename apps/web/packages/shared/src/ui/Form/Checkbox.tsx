import React, { forwardRef, useCallback, useRef } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import styles from './Checkbox.module.css';
import type { FocusIndicator } from './Input';
import { useFocusIndicator } from './FocusIndicatorContext';

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  indeterminate?: boolean;
  label?: ReactNode;
  focusIndicator?: FocusIndicator;
};

const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ className, indeterminate = false, label, focusIndicator, ...props }, ref) {
  const inheritedFocusIndicator = useFocusIndicator();
  const resolvedFocusIndicator = focusIndicator ?? inheritedFocusIndicator;
  const inputRef = useRef<HTMLInputElement>(null);
  const setRef = useCallback((element: HTMLInputElement | null) => {
    inputRef.current = element;
    if (typeof ref === 'function') ref(element);
    else if (ref) ref.current = element;
  }, [ref]);

  React.useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const input = (
    <input
      {...props}
      ref={setRef}
      type="checkbox"
        className={[styles.checkbox, styles[`focus-${resolvedFocusIndicator}`], className].filter(Boolean).join(' ')}
    />
  );

  if (label === undefined) return input;

  return (
    <label className={[styles.label, props.disabled && styles.disabledLabel].filter(Boolean).join(' ')}>
      {input}
      <span>{label}</span>
    </label>
  );
});

export default Checkbox;
