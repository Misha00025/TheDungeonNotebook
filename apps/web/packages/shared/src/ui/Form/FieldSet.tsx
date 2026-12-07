import React from 'react';
import type { FieldsetHTMLAttributes, ReactNode } from 'react';
import styles from './FieldSet.module.css';

export type FieldSetProps = FieldsetHTMLAttributes<HTMLFieldSetElement> & {
  legend?: ReactNode;
  children?: ReactNode;
};

const FieldSet = React.forwardRef<HTMLFieldSetElement, FieldSetProps>(function FieldSet({ legend, children, className, ...props }, ref) {
  return <fieldset {...props} ref={ref} className={[styles.fieldSet, className].filter(Boolean).join(' ')}>{legend != null && <legend>{legend}</legend>}{children}</fieldset>;
});

export default FieldSet;
