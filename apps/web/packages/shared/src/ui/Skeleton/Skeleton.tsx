import React from 'react';
import type { CSSProperties } from 'react';
import styles from './Skeleton.module.css';

export type SkeletonProps = {
  variant?: 'line' | 'block' | 'circle';
  width?: CSSProperties['inlineSize'];
  height?: CSSProperties['blockSize'];
  className?: string;
};

export function Skeleton({
  variant = 'line',
  width,
  height,
  className,
}: SkeletonProps) {
  const classes = [styles.skeleton, styles[variant], className]
    .filter(Boolean)
    .join(' ');
  const style: CSSProperties = {
    ...(width !== undefined ? { inlineSize: width } : {}),
    ...(height !== undefined ? { blockSize: height } : {}),
    ...(variant === 'block' && height !== undefined ? { minBlockSize: 0 } : {}),
    ...(variant === 'circle' && width === undefined && height === undefined
      ? { inlineSize: '32px' }
      : {}),
  };

  return <span aria-hidden="true" className={classes} style={style} />;
}
