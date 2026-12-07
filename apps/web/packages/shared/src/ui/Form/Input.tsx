import React, { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';
import styles from '../../styles/components/Input.module.css';
import { useFocusIndicator } from './FocusIndicatorContext';

export type FormControlVariant = 'embedded' | 'single-line' | 'multiline';
export type FocusIndicator = 'outline' | 'underline';
export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  variant?: FormControlVariant;
  controlSize?: 'compact' | 'default' | 'large';
  focusIndicator?: FocusIndicator;
};

const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ variant, controlSize = 'default', focusIndicator, className, type, hidden, ...props }, ref) {
  const inheritedFocusIndicator = useFocusIndicator();
  const resolvedFocusIndicator = focusIndicator ?? inheritedFocusIndicator;
  const nonTextTypes = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'];
  const isTextControl = !hidden && !nonTextTypes.includes(type ?? 'text');

  return <input
    {...props}
    ref={ref}
    type={type}
    hidden={hidden}
    className={[
      styles.input,
      isTextControl && styles.textControl,
      isTextControl && styles[`size-${controlSize}`],
       isTextControl && styles[`focus-${resolvedFocusIndicator}`],
      variant && styles[variant],
      className
    ].filter(Boolean).join(' ')}
  />;
});

export default Input;
