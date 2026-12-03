import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Field.module.css';

export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  required: boolean;
};

export type FieldProps = HTMLAttributes<HTMLDivElement> & {
  label: ReactNode;
  htmlFor: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode | ((props: FieldControlProps) => ReactNode);
};

export default function Field({ label, htmlFor, hint, error, required = false, children, ...props }: FieldProps) {
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  const describedBy = [
    hint != null && hintId,
    error != null && errorId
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
    <div {...props} className={[styles.field, props.className].filter(Boolean).join(' ')}>
      <label className={styles.label} htmlFor={htmlFor}>
        {label}
        {required && <span className={styles.required} aria-hidden="true">*</span>}
      </label>
      {control}
      {hint != null && <div className={styles.hint} id={hintId}>{hint}</div>}
      {error != null && <div className={styles.error} id={errorId} role="alert">{error}</div>}
    </div>
  );
}
