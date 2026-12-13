import React from 'react';
import type { ReactNode } from 'react';
import styles from './MaterialSearchLayout.module.css';

type Props = {
  children: ReactNode;
  className?: string;
};

export default function MaterialSearchLayout({ children, className }: Props) {
  return <div className={[styles.layout, className].filter(Boolean).join(' ')}>{children}</div>;
}
