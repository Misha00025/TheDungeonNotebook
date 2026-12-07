import React from 'react';
import styles from './ProgressBar.module.css';

export type Props = {
  variant?: 'compact' | 'default' | 'large';
  value?: number;
  label: string;
  className?: string;
  fillColor?: string;
};

export function ProgressBar({
  variant = 'default',
  value,
  label,
  className,
  fillColor,
}: Props) {
  const isDeterminate = typeof value === 'number' && Number.isFinite(value);
  const normalizedValue = isDeterminate ? Math.min(1, Math.max(0, value)) : null;
  const classes = [
    styles.track,
    styles[variant],
    normalizedValue === null ? styles.indeterminate : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      role="progressbar"
      aria-label={label}
      aria-valuemin={isDeterminate ? 0 : undefined}
      aria-valuemax={isDeterminate ? 100 : undefined}
      aria-valuenow={normalizedValue === null ? undefined : normalizedValue * 100}
    >
      <span
        className={styles.fill}
        style={{ ...(normalizedValue === null ? {} : { width: `${normalizedValue * 100}%` }), ...(fillColor ? { backgroundColor: fillColor } : {}) }}
      />
    </div>
  );
}
