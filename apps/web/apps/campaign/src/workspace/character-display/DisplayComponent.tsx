import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './DisplayComponent.module.css';

export type DisplayComponentProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  variant?: 'plain' | 'surface';
  geometry?: 'indicator';
};

export function DisplayComponent({
  children,
  className,
  variant = 'plain',
  geometry,
  ...props
}: DisplayComponentProps) {
  return (
    <div
      {...props}
      className={[styles.displayComponent, styles[variant], geometry ? styles[`geometry-${geometry}`] : '', className].filter(Boolean).join(' ')}
    >
      {children}
    </div>
  );
}

export default DisplayComponent;
