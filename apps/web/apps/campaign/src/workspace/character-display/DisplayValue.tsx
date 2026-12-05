import React from 'react';
import type { ReactNode } from 'react';
import styles from './DisplayValue.module.css';

export type DisplayValueProps = {
  children: ReactNode;
  className?: string;
};

export function DisplayValue({ children, className }: DisplayValueProps) {
  return <span className={[styles.displayValue, className].filter(Boolean).join(' ')}>{children}</span>;
}

export default DisplayValue;
