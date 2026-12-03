import React from 'react';
import type { ReactNode } from 'react';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import styles from './Resource.module.css';

export type ResourceProps = {
  label: ReactNode;
  value: ReactNode;
  secondaryValue?: ReactNode;
  separator?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  size?: 'compact' | 'medium' | 'large';
  progress?: {
    value: number;
    label: string;
    variant?: 'compact' | 'default' | 'large';
  };
  density?: 'compact' | 'default';
  className?: string;
};

export function Resource({
  label,
  value,
  secondaryValue,
  separator = '/',
  description,
  actions,
  size,
  progress,
  density = 'default',
  className,
}: ResourceProps) {
  const classes = [styles.resource, styles[density], size ? styles[`size-${size}`] : '', className].filter(Boolean).join(' ');
  const progressVariant = progress?.variant ?? (size === 'compact' ? 'compact' : size === 'large' ? 'large' : 'default');

  return (
    <article className={classes}>
      <div className={styles.header}>
        <dl className={styles.values}>
          <dt className={styles.label}>{label}</dt>
          <dd className={styles.value}>
            {value}
            {secondaryValue != null && (
              <span className={styles.secondary}>
                <span className={styles.separator}>{separator}</span>
                {secondaryValue}
              </span>
            )}
          </dd>
        </dl>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      {progress != null && (
        <ProgressBar
          className={styles.progress}
          value={progress.value}
          label={progress.label}
          variant={progressVariant}
        />
      )}
      {description != null && <div className={styles.description}>{description}</div>}
    </article>
  );
}
