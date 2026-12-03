import React from 'react';
import styles from './Switch.module.css';

export type SwitchProps = {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

export const Switch: React.FC<SwitchProps> = ({ label, checked, onCheckedChange, disabled, className }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    className={[styles.switch, className].filter(Boolean).join(' ')}
    onClick={() => onCheckedChange(!checked)}
  >
    <span className={styles.label}>{label}</span>
    <span className={styles.track} aria-hidden="true">
      <span className={styles.thumb} />
    </span>
  </button>
);
