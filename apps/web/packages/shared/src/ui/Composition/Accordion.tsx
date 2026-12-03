import React, { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import styles from './Accordion.module.css';

export type AccordionProps = {
  title: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (value: boolean) => void;
  className?: string;
};

export default function Accordion({
  title,
  children,
  actions,
  open,
  defaultOpen = false,
  onOpenChange,
  className,
}: AccordionProps) {
  const id = useId();
  const contentId = `${id}-content`;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = open ?? uncontrolledOpen;

  const toggle = () => {
    const nextOpen = !isOpen;
    if (open === undefined) setUncontrolledOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  return (
    <section className={[styles.accordion, className].filter(Boolean).join(' ')}>
      <div className={styles.header}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={toggle}
        >
          <span className={styles.title}>{title}</span>
          <span className={[styles.indicator, isOpen && styles.indicatorOpen].filter(Boolean).join(' ')} aria-hidden="true">
            <UiIcon icon="arrow-down" />
          </span>
        </button>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      <div id={contentId} className={styles.content} hidden={!isOpen}>
        {children}
      </div>
    </section>
  );
}
