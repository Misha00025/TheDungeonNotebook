import React from 'react';
import type { ReactNode, RefObject } from 'react';
import IconButton from '../Buttons/IconButton/IconButton';
import { Splitter } from '../Composition/Splitter';
import { TooltipSuppressionContext } from '../Tooltip/Tooltip';
import styles from './NavigatorPanel.module.css';

export type NavigatorPanelProps = {
  title: string;
  actions?: ReactNode;
  filter?: ReactNode;
  bodyClassName?: string;
  suppressTooltips?: boolean;
  children: ReactNode;
  collapsed: boolean;
  width: number;
  onCollapsedChange: (value: boolean) => void;
  onWidthChange: (width: number) => void;
  compact?: boolean;
  collapsibleCompact?: boolean;
  bodyRef?: RefObject<HTMLDivElement | null>;
};

const MIN_WIDTH = 180;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 240;

export default function NavigatorPanel({
  title,
  actions,
  filter,
  bodyClassName,
  suppressTooltips = false,
  children,
  collapsed,
  width,
  onCollapsedChange,
  onWidthChange,
  compact = false,
  collapsibleCompact = true,
  bodyRef,
}: NavigatorPanelProps) {
  const panelWidth = Number.isFinite(width) ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)) : DEFAULT_WIDTH;

  const panel = (
    <aside
      className={[styles.panel, compact && styles.compact, collapsed && styles.collapsed].filter(Boolean).join(' ')}
      style={compact ? undefined : { width: collapsed ? undefined : panelWidth }}
      aria-label={title}
    >
      <header className={styles.header}>
        {!collapsed && <h2 className={styles.title}>{title}</h2>}
        {!collapsed && actions != null && <div className={styles.actions}>{actions}</div>}
        {(!compact || collapsibleCompact) && <IconButton
          icon={collapsed ? 'chevron-right' : 'chevron-left'}
          title={collapsed ? `Развернуть: ${title}` : `Свернуть: ${title}`}
          ariaLabel={collapsed ? `Развернуть: ${title}` : `Свернуть: ${title}`}
          variant="ghost"
          hideTooltip={suppressTooltips}
          onClick={() => onCollapsedChange(!collapsed)}
        />}
      </header>
      {!collapsed && (
        <>
          {filter != null && <div className={styles.filter}>{filter}</div>}
          <div ref={bodyRef} className={[styles.body, bodyClassName].filter(Boolean).join(' ')}>{children}</div>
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
  return suppressTooltips
    ? <TooltipSuppressionContext.Provider value>{panel}</TooltipSuppressionContext.Provider>
    : panel;
}
