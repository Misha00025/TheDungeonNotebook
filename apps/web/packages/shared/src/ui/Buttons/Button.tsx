import React, { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from '../../styles/components/Button.module.css';
import { Spinner } from '../Spinner/Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-ghost' | 'link';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  busy?: boolean;
  size?: 'default' | 'small' | 'large';
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    type = 'button',
    variant = 'primary',
    busy = false,
    size = 'default',
    leadingIcon,
    trailingIcon,
    children,
    disabled,
    className,
    ...props
  },
  ref
) {
  const classes = [
    styles.control,
    size === 'small' && styles.compact,
    size === 'large' && styles.large,
    styles[variant],
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      <span className={styles.content} data-busy={busy || undefined}>
        {leadingIcon != null && <span className={styles.icon} aria-hidden="true">{leadingIcon}</span>}
        <span className={styles.label}>{children}</span>
        {trailingIcon != null && <span className={styles.icon} aria-hidden="true">{trailingIcon}</span>}
      </span>
      {busy && <Spinner size={16} className={styles.busySpinner} />}
    </button>
  );
});

export default Button;
