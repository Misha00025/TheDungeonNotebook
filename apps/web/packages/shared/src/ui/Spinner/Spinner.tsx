import React from 'react';
import type { HTMLAttributes } from 'react';
import styles from './Spinner.module.css';

export type SpinnerProps = {
  size?: 16 | 24 | 32;
  label?: string;
  className?: string;
} & Omit<HTMLAttributes<HTMLSpanElement>, 'children' | 'aria-label' | 'role'>;

export function Spinner({
  size = 24,
  label,
  className,
  ...props
}: SpinnerProps) {
  const classes = [styles.spinner, className].filter(Boolean).join(' ');

  return (
    <span
      {...props}
      className={classes}
      style={{ ...props.style, width: size, height: size }}
      role={label ? 'status' : undefined}
      aria-live={label ? 'polite' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <svg
        className={styles.graphic}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <circle className={styles.track} cx="12" cy="12" r="9" />
        <path className={styles.arc} d="M12 3a9 9 0 0 1 9 9" />
      </svg>
    </span>
  );
}
