import React, { useRef } from 'react';
import type { PointerEvent, ReactNode, KeyboardEvent } from 'react';
import IconButton from '../Buttons/IconButton/IconButton';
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
  const dragStart = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const panelWidth = Number.isFinite(width) ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)) : DEFAULT_WIDTH;

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (compact || event.button !== 0) return;
    dragStart.current = { pointerId: event.pointerId, x: event.clientX, width: panelWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const resize = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    onWidthChange(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, start.width + event.clientX - start.x)));
  };

  const finishResize = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current?.pointerId === event.pointerId) dragStart.current = null;
  };

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      onWidthChange(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, panelWidth + (event.key === 'ArrowRight' ? 10 : -10))));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onWidthChange(MIN_WIDTH);
    } else if (event.key === 'End') {
      event.preventDefault();
      onWidthChange(MAX_WIDTH);
    }
  };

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
        <div
          className={styles.separator}
          role="separator"
          aria-label={`Изменить ширину: ${title}`}
          aria-orientation="vertical"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          aria-valuenow={panelWidth}
          tabIndex={0}
          onPointerDown={startResize}
          onPointerMove={resize}
          onPointerUp={finishResize}
          onPointerCancel={finishResize}
          onKeyDown={handleResizeKeyDown}
        />
      )}
    </aside>
  );
}
