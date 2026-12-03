import React from 'react';
import styles from './Divider.module.css';

export type DividerProps = {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
  decorative?: boolean;
};

export function Divider({
  orientation = 'horizontal',
  className,
  decorative = false,
}: DividerProps) {
  return (
    <div
      className={[
        styles.divider,
        orientation === 'vertical' ? styles.vertical : styles.horizontal,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'separator'}
      aria-orientation={decorative ? undefined : orientation}
    />
  );
}
