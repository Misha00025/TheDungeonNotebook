import React from 'react';
import type { ReactNode } from 'react';
import { ProgressBar } from '../CampaignSheetUI';
import DisplayComponent from './DisplayComponent';
import styles from './Resource.module.css';

export type ResourceProps = {
  label: ReactNode;
  value: ReactNode;
  secondaryValue?: ReactNode;
  separator?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  size?: 'compact' | 'medium' | 'large';
  surface?: 'plain' | 'subtle';
  progress?: {
    value: number;
    label: string;
    variant?: 'compact' | 'default' | 'large';
    fillColor?: string;
  };
  density?: 'compact' | 'default';
  alignCompact?: boolean;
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
  surface = 'subtle',
  progress,
  density = 'default',
  alignCompact = false,
  className,
}: ResourceProps) {
  const classes = [styles.resource, styles[density], size ? styles[`size-${size}`] : '', size === 'compact' ? styles.compactResource : '', size === 'compact' && progress != null ? styles.compactWithProgress : '', size === 'compact' && alignCompact ? styles.alignCompact : '', className].filter(Boolean).join(' ');
  const progressVariant = progress?.variant ?? (size === 'compact' ? 'compact' : size === 'large' ? 'large' : 'default');
  const progressClass = progressVariant === 'compact' ? styles.progressCompact : progressVariant === 'large' ? styles.progressLarge : styles.progressDefault;

  return (
    <DisplayComponent variant={surface === 'subtle' ? 'surface' : 'plain'} geometry="indicator" className={classes}>
      <div className={styles.layout}>
        <div className={styles.header}>
          <dl className={styles.values}>
            <dt className={styles.label}>{label}</dt>
            <dd className={styles.value}>
              <div className={styles.valueRow}>
                <div className={styles.currentValue}>{value}</div>
                {secondaryValue != null && (
                  <div className={styles.secondary}>
                    <span className={styles.separator}>{separator}</span>
                    <div className={styles.secondaryValue}>{secondaryValue}</div>
                  </div>
                )}
              </div>
            </dd>
          </dl>
          {actions != null && <div className={styles.actions}>{actions}</div>}
        </div>
        {progress != null && (
          <ProgressBar
            className={`${styles.progress} ${progressClass}`}
            value={progress.value}
            label={progress.label}
            variant={progressVariant}
            fillColor={progress.fillColor ?? 'var(--tdn-accent)'}
          />
        )}
        {description != null && <div className={styles.description}>{description}</div>}
      </div>
    </DisplayComponent>
  );
}

export default Resource;
