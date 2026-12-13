import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import Panel from '../Panel/Panel';
import type { PanelProps } from '../Panel/Panel';
import { Spinner } from '../Spinner/Spinner';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import styles from './StatePanel.module.css';

export type StatePanelProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  details?: ReactNode;
  kind?: 'info' | 'loading' | 'empty' | 'error';
} & Omit<PanelProps, 'title' | 'children' | 'actions'>;

export default function StatePanel({
  title,
  children,
  actions,
  icon,
  details,
  kind = 'info',
  density,
  className,
  ...props
}: StatePanelProps) {
  const stateProps = kind === 'loading'
    ? { role: 'status' as const, 'aria-live': 'polite' as const }
    : kind === 'error'
      ? { role: 'alert' as const }
      : {};
  const stateIcon = icon === undefined && kind === 'error'
    ? <UiIcon icon="status-error" />
    : icon;
  const iconContent = (stateIcon != null || kind === 'loading') && (
    <span className={styles.iconSlot}>
      {kind === 'loading' ? <Spinner size={24} /> : stateIcon}
    </span>
  );
  const messageContent = children != null && <div className={styles.message}>{children}</div>;
  const detailsContent = details != null && <div className={styles.details}>{details}</div>;

  return (
    <Panel
      {...props}
      {...stateProps}
      className={[styles.statePanel, kind === 'empty' ? styles.empty : '', className].filter(Boolean).join(' ')}
      density={density ?? (kind === 'empty' ? 'compact' : 'default')}
      title={title}
      headingLevel={3}
      actions={kind === 'empty' ? undefined : actions}
    >
      {kind === 'empty'
        ? <div className={styles.emptyStack}>
            {iconContent}
            {messageContent}
            {detailsContent}
            {actions != null && <div className={styles.emptyActions}>{actions}</div>}
          </div>
        : <>{iconContent}{messageContent}{detailsContent}</>}
    </Panel>
  );
}
