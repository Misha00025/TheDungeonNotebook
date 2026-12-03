import React, { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './Section.module.css';

export type SectionProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  className?: string;
};

export function Section({
  title,
  description,
  actions,
  children,
  headingLevel = 2,
  className,
}: SectionProps) {
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;

  return (
    <section aria-labelledby={headingId} className={[styles.section, className].filter(Boolean).join(' ')}>
      <header className={styles.header}>
        <div className={styles.headingContent}>
          <Heading id={headingId} className={styles.title}>{title}</Heading>
          {description != null && <div className={styles.description}>{description}</div>}
        </div>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
