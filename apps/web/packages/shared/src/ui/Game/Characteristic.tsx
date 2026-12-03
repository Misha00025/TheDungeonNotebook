import React from 'react';
import type { ReactNode } from 'react';
import styles from './Characteristic.module.css';

export type CharacteristicProps = {
  label: ReactNode;
  value: ReactNode;
  secondaryValue?: ReactNode;
  unit?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  variant?: 'compact' | 'standard' | 'composite';
  surface?: 'plain' | 'subtle';
  className?: string;
};

export function Characteristic({
  label,
  value,
  secondaryValue,
  unit,
  description,
  actions,
  variant = 'standard',
  surface = 'plain',
  className,
}: CharacteristicProps) {
  const rootClassName = [
    styles.characteristic,
    styles[variant],
    surface === 'subtle' ? styles.subtle : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClassName}>
      <div className={styles.content}>
        <div className={styles.primary}>
          <span className={styles.label}>{label}</span>
          <span className={styles.value}>
            {value}
            {unit != null && <span className={styles.unit}>{unit}</span>}
          </span>
        </div>
        {secondaryValue != null && (
          <span className={styles.secondaryValue}>{secondaryValue}</span>
        )}
        {description != null && <div className={styles.description}>{description}</div>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}

export default Characteristic;
