import React from 'react';
import type { ReactNode } from 'react';
import ToolbarLayout from '../Composition/Toolbar';
import styles from './PanelHeader.module.css';

export type PanelHeaderProps = {
  title: ReactNode;
  icon?: ReactNode;
  context?: ReactNode;
  actions?: ReactNode;
  id?: string;
  className?: string;
};

export default function PanelHeader({
  title,
  icon,
  context,
  actions,
  id,
  className,
}: PanelHeaderProps) {
  return (
    <ToolbarLayout id={id} className={[styles.panelHeader, className].filter(Boolean).join(' ')}>
      <div className={styles.identity}>
        {icon != null && <span className={styles.icon}>{icon}</span>}
        <span className={styles.title}>{title}</span>
        {context != null && <span className={styles.context}>{context}</span>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </ToolbarLayout>
  );
}
