import React, { forwardRef } from 'react';
import type { CSSProperties, TextareaHTMLAttributes } from 'react';
import type { FocusIndicator, FormControlVariant } from './Input';
import styles from '../../styles/components/Input.module.css';
import { useFocusIndicator } from './FocusIndicatorContext';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  variant?: FormControlVariant;
  controlSize?: 'compact' | 'default' | 'large';
  focusIndicator?: FocusIndicator;
  maxHeight?: CSSProperties['maxBlockSize'];
  autoGrow?: boolean;
};

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { rows = 1, variant, controlSize = 'default', focusIndicator, maxHeight, autoGrow = false, className, style, ...props },
  ref
) {
  const inheritedFocusIndicator = useFocusIndicator();
  const resolvedFocusIndicator = focusIndicator ?? inheritedFocusIndicator;
  return <textarea
    {...props}
    ref={ref}
    rows={rows}
    style={maxHeight === undefined ? style : { ...style, maxBlockSize: maxHeight }}
    className={[
      styles.input,
      styles.textControl,
      styles.textarea,
      styles[`size-${controlSize}`],
       styles[`focus-${resolvedFocusIndicator}`],
      autoGrow && styles.autoGrow,
      variant && styles[variant],
      className
    ].filter(Boolean).join(' ')}
  />;
});

export default Textarea;
