import React, { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';
import styles from '../../styles/components/Button.module.css';
import type { ButtonVariant } from './Button';

export type LinkButtonProps = LinkProps & {
  variant?: ButtonVariant;
  size?: 'default' | 'small' | 'large';
};

const LinkButton = forwardRef<HTMLAnchorElement, LinkButtonProps>(function LinkButton(
  { variant = 'primary', size = 'default', className, ...props },
  ref
) {
  const classes = [
    styles.control,
    styles[variant],
    size === 'small' && styles.compact,
    size === 'large' && styles.large,
    className
  ]
    .filter(Boolean)
    .join(' ');

  return <Link {...props} ref={ref} className={classes} />;
});

export default LinkButton;
