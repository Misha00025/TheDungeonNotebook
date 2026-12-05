import React from 'react';
import type { ReactNode } from 'react';
import DisplayComponent from './DisplayComponent';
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
  valueLayout?: 'numeric' | 'text' | 'boolean';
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
  valueLayout = 'text',
  className,
}: CharacteristicProps) {
  return (
    <DisplayComponent
      variant={surface === 'subtle' ? 'surface' : 'plain'}
      className={[styles.characteristic, styles[variant], className].filter(Boolean).join(' ')}
    >
      <div className={styles.content}>
        <div className={[styles.primary, styles[`valueLayout-${valueLayout}`]].join(' ')}>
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
    </DisplayComponent>
  );
}

export default Characteristic;
