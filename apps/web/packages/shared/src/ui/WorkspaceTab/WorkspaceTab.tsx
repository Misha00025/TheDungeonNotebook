import React from 'react';
import type { DragEventHandler, ReactNode } from 'react';
import Button from '../Buttons/Button';
import IconButton from '../Buttons/IconButton/IconButton';
import DropdownMenu from '../DropdownMenu/DropdownMenu';
import type { MenuItem } from '../DropdownMenu/DropdownMenu';
import styles from './WorkspaceTab.module.css';

export type WorkspaceTabProps = {
  title: string;
  icon: ReactNode;
  active: boolean;
  dirty?: boolean;
  pinned?: boolean;
  onActivate: () => void;
  onRequestClose: () => void;
  contextActions?: readonly MenuItem[];
  onDragStart?: DragEventHandler<HTMLButtonElement>;
  onDragEnd?: DragEventHandler<HTMLButtonElement>;
  className?: string;
};

export function WorkspaceTab({
  title,
  icon,
  active,
  dirty = false,
  pinned = false,
  onActivate,
  onRequestClose,
  contextActions,
  onDragStart,
  onDragEnd,
  className
}: WorkspaceTabProps) {
  return (
    <div className={[styles.tab, active && styles.active, className].filter(Boolean).join(' ')}>
      <Button
        variant="ghost"
        size="small"
        className={styles.primary}
        aria-label={`${title}${dirty ? ', есть несохранённые изменения' : ''}${pinned ? ', закреплено' : ''}`}
        aria-current={active ? 'page' : undefined}
        draggable={onDragStart !== undefined}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={onActivate}
      >
        <span className={styles.icon} aria-hidden="true">{icon}</span>
        <span className={styles.title} title={title}>{title}</span>
        {dirty && <span className={styles.dirty} aria-label="Есть несохранённые изменения" title="Есть несохранённые изменения">●</span>}
        {pinned && <span className={styles.pinned} aria-label="Закреплено" title="Закреплено">Закреплено</span>}
      </Button>
      {contextActions && contextActions.length > 0 && (
        <DropdownMenu
          items={[...contextActions]}
          buttonTitle={`Действия: ${title}`}
          buttonClassName={styles.menuButton}
          className={styles.menu}
        />
      )}
      <IconButton
        icon="close"
        title={`Закрыть: ${title}`}
        ariaLabel={`Закрыть: ${title}`}
        size="small"
        onClick={onRequestClose}
        className={styles.closeButton}
      />
    </div>
  );
}
