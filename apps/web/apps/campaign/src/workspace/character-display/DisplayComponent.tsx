import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './DisplayComponent.module.css';

export type DisplayComponentProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  variant?: 'plain' | 'surface';
};

export function DisplayComponent({
  children,
  className,
  variant = 'plain',
  ...props
}: DisplayComponentProps) {
  return (
    <div
      {...props}
      className={[styles.displayComponent, styles[variant], className].filter(Boolean).join(' ')}
    >
      {children}
    </div>
  );
}

export default DisplayComponent;
