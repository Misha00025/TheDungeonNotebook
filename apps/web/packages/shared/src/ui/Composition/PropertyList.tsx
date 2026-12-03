import React from 'react';
import type { ReactNode } from 'react';
import styles from './PropertyList.module.css';

export type PropertyListItem = {
  id: string;
  label: ReactNode;
  value: ReactNode;
  editor?: ReactNode;
};

export type PropertyListProps = {
  items: readonly PropertyListItem[];
  variant?: 'horizontal' | 'vertical' | 'editable';
  className?: string;
};

export function PropertyList({
  items,
  variant = 'horizontal',
  className,
}: PropertyListProps) {
  const classNames = [styles.propertyList, styles[variant], className]
    .filter(Boolean)
    .join(' ');

  return (
    <dl className={classNames}>
      {items.map(({ id, label, value, editor }) => (
        <div className={styles.item} key={id}>
          <dt className={styles.label}>{label}</dt>
          <dd className={styles.value}>
            {variant === 'editable' && editor !== undefined ? editor : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
