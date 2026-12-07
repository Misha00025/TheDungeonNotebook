import React, { forwardRef } from 'react';
import type { CSSProperties, TextareaHTMLAttributes } from 'react';
import type { FormControlVariant } from './Input';
import styles from '../../styles/components/Input.module.css';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  variant?: FormControlVariant;
  controlSize?: 'compact' | 'default' | 'large';
  maxHeight?: CSSProperties['maxBlockSize'];
  autoGrow?: boolean;
};

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { rows = 1, variant, controlSize = 'default', maxHeight, autoGrow = false, className, style, ...props },
  ref
) {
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
      autoGrow && styles.autoGrow,
      variant && styles[variant],
      className
    ].filter(Boolean).join(' ')}
  />;
});

export default Textarea;
