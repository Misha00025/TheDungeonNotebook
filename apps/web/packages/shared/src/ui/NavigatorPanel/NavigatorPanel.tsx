import React from 'react';
import type { ReactNode } from 'react';
import IconButton from '../Buttons/IconButton/IconButton';
import { Splitter } from '../Composition/Splitter';
import styles from './NavigatorPanel.module.css';

export type NavigatorPanelProps = {
  title: string;
  actions?: ReactNode;
  filter?: ReactNode;
  children: ReactNode;
  collapsed: boolean;
  width: number;
  onCollapsedChange: (value: boolean) => void;
  onWidthChange: (width: number) => void;
  compact?: boolean;
};

const MIN_WIDTH = 180;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 240;

export default function NavigatorPanel({
  title,
  actions,
  filter,
  children,
  collapsed,
  width,
  onCollapsedChange,
  onWidthChange,
  compact = false,
}: NavigatorPanelProps) {
  const panelWidth = Number.isFinite(width) ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)) : DEFAULT_WIDTH;

  return (
    <aside
      className={[styles.panel, compact && styles.compact, collapsed && styles.collapsed].filter(Boolean).join(' ')}
      style={compact ? undefined : { width: collapsed ? undefined : panelWidth }}
      aria-label={title}
    >
      <header className={styles.header}>
        {!collapsed && <h2 className={styles.title}>{title}</h2>}
        {!collapsed && actions != null && <div className={styles.actions}>{actions}</div>}
        <IconButton
          icon="arrow-left"
          title={collapsed ? `Развернуть: ${title}` : `Свернуть: ${title}`}
          ariaLabel={collapsed ? `Развернуть: ${title}` : `Свернуть: ${title}`}
          variant="ghost"
          className={collapsed ? styles.restore : undefined}
          onClick={() => onCollapsedChange(!collapsed)}
        />
      </header>
      {!collapsed && (
        <>
          {filter != null && <div className={styles.filter}>{filter}</div>}
          <div className={styles.body}>{children}</div>
        </>
      )}
      {!compact && !collapsed && (
        <Splitter
          orientation="vertical"
          value={panelWidth}
          min={MIN_WIDTH}
          max={MAX_WIDTH}
          onValueChange={onWidthChange}
          label={`Изменить ширину: ${title}`}
          direction={1}
          className={styles.separator}
        />
      )}
    </aside>
  );
}
