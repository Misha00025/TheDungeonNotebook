import React from 'react';
import type { ReactNode } from 'react';
import Panel from './Panel';
import type { PanelProps } from './Panel';
import styles from './Panel.module.css';

const variantClasses = {
  plain: styles.cardVariantPlain,
  outlined: styles.cardVariantOutlined,
  interactive: styles.cardVariantInteractive,
  media: styles.cardVariantMedia,
} as const;

export type CardProps = Omit<PanelProps, 'surfaceVariant' | 'media'> & {
  variant?: 'plain' | 'outlined' | 'interactive' | 'media';
  media?: ReactNode;
};

export default function Card({
  variant = 'plain',
  media,
  className,
  ...props
}: CardProps) {
  return (
    <Panel
      {...props}
      surfaceVariant="card"
      media={media}
      className={[variantClasses[variant], className].filter(Boolean).join(' ')}
    />
  );
}
