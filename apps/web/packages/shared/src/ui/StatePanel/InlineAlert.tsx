import React from 'react';
import type { ReactNode } from 'react';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import styles from './InlineAlert.module.css';

export type InlineAlertProps = {
  variant?: 'info' | 'success' | 'warning' | 'danger';
  title?: ReactNode;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
};

const variantLabels: Record<NonNullable<InlineAlertProps['variant']>, string> = {
  info: 'Информация',
  success: 'Успех',
  warning: 'Предупреждение',
  danger: 'Ошибка',
};

const variantIcons = {
  info: <UiIcon icon="status-info" />,
  success: <UiIcon icon="check" />,
  warning: <UiIcon icon="status-warning" />,
  danger: <UiIcon icon="status-error" />,
};

export function InlineAlert({
  variant = 'info',
  title,
  children,
  icon,
  className,
}: InlineAlertProps) {
  const alertIcon = icon === undefined ? variantIcons[variant] : icon;
  const classes = [
    styles.alert,
    styles[variant],
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} role={variant === 'danger' ? 'alert' : undefined}>
      {alertIcon != null && <span className={styles.iconSlot} aria-hidden="true">{alertIcon}</span>}
      <div className={styles.content}>
        {title != null ? (
          <div className={styles.title}>
            <span className={styles.visuallyHidden}>{variantLabels[variant]}</span>
            {title}
          </div>
        ) : (
          <div className={styles.title}>{variantLabels[variant]}</div>
        )}
        <div className={styles.message}>{children}</div>
      </div>
    </div>
  );
}
