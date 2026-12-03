import React from 'react';
import type { ReactNode } from 'react';
import Accordion from '../Composition/Accordion';
import { Section } from '../Composition/Section';
import Panel from '../Panel/Panel';
import styles from './ViewGroup.module.css';

export type ViewGroupProps = {
  children: ReactNode;
  title?: ReactNode;
  actions?: ReactNode;
  appearance?: 'plain' | 'panel' | 'invisible';
  direction?: 'vertical' | 'horizontal' | 'grid';
  collapsible?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  minItemWidth?: string;
  columns?: number;
  gap?: 'small' | 'medium' | 'large';
  density?: 'default' | 'compact';
  className?: string;
};

export function ViewGroup({
  children,
  title,
  actions,
  appearance = 'plain',
  direction = 'vertical',
  collapsible = false,
  open,
  onOpenChange,
  minItemWidth = '12rem',
  columns,
  gap,
  density = 'default',
  className,
}: ViewGroupProps) {
  const safeColumns = columns === undefined || !Number.isFinite(columns) ? 999 : Math.max(1, Math.floor(columns));
  const content = <div
    className={[styles.content, styles[direction], columns !== undefined ? styles.boundedColumns : '', gap ? styles[`gap-${density}-${gap}`] : ''].filter(Boolean).join(' ')}
    style={{
      '--view-group-min-item-width': minItemWidth,
      '--view-group-columns': safeColumns,
    } as React.CSSProperties}
  >
    {children}
  </div>;
  const rootClassName = [styles.viewGroup, className].filter(Boolean).join(' ');

  if (collapsible && title != null) {
    return (
      <Accordion
        title={title}
        actions={actions}
        open={open}
        onOpenChange={onOpenChange}
        className={rootClassName}
      >
        {content}
      </Accordion>
    );
  }

  if (appearance === 'panel') {
    return (
      <Panel
        title={title}
        actions={actions}
        density="compact"
        surfaceVariant="card"
        className={rootClassName}
      >
        {content}
      </Panel>
    );
  }

  if (title != null || actions != null) {
    return (
      <Section title={title ?? ''} actions={actions} className={rootClassName}>
        {content}
      </Section>
    );
  }

  return <div className={rootClassName}>{content}</div>;
}

export default ViewGroup;
