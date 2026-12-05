import React from 'react';
import type { ReactNode } from 'react';
import DisplayComponent from './DisplayComponent';
import styles from './CompositeIndicator.module.css';

export type CompositeIndicatorPart = {
  id: string;
  value: ReactNode;
  caption?: ReactNode;
  separatorBefore?: ReactNode;
  emphasis?: 'primary' | 'secondary';
};

export type CompositeIndicatorProps = {
  label: ReactNode;
  parts: readonly CompositeIndicatorPart[];
  size?: 'compact' | 'medium' | 'large';
  layout?: 'grouped' | 'inline';
  surface?: 'plain' | 'subtle';
  actions?: ReactNode;
  className?: string;
};

export function CompositeIndicator({
  label,
  parts,
  size = 'large',
  layout = 'grouped',
  surface = 'subtle',
  actions,
  className,
}: CompositeIndicatorProps) {
  return (
    <DisplayComponent
      variant={surface === 'subtle' ? 'surface' : 'plain'}
      geometry="indicator"
      className={[styles.indicator, styles[`size-${size}`], className].filter(Boolean).join(' ')}
    >
      <div className={styles.header}>
        <div className={styles.label}>{label}</div>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      <div className={`${styles.parts} ${layout === 'inline' ? styles.inlineParts : ''}`}>
        {parts.map((part, index) => {
          const emphasis = part.emphasis ?? (index === 0 ? 'primary' : 'secondary');

          if (layout === 'inline') {
            return (
              <React.Fragment key={part.id}>
                {part.separatorBefore != null && <span className={styles.separator}>{part.separatorBefore}</span>}
                {part.value}
              </React.Fragment>
            );
          }

          return (
            <div className={styles.part} key={part.id}>
              {part.separatorBefore != null && (
                <span className={styles.separator}>{part.separatorBefore}</span>
              )}
              <div className={styles.content}>
                <span className={emphasis === 'primary' ? styles.primaryValue : styles.secondaryValue}>
                  {part.value}
                </span>
                {part.caption != null && <span className={styles.caption}>{part.caption}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </DisplayComponent>
  );
}
