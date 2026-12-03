import React from 'react';
import type { ReactNode } from 'react';
import styles from './ListItem.module.css';

export interface ListItemProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  clickable?: boolean;
  meta?: ReactNode;
  actions?: ReactNode;
  density?: 'default' | 'compact';
  leading?: ReactNode;
  secondary?: ReactNode;
  selected?: boolean;
}

const ListItem: React.FC<ListItemProps> = ({
  children,
  className = '',
  onClick,
  clickable = false,
  meta,
  actions,
  density = 'default',
  leading,
  secondary,
  selected = false
}) => {
  const clickableClass = clickable ? styles.clickable : '';
  const hasDetails = meta != null || actions != null;
  const hasSlots = leading != null || secondary != null;
  const hasSecondary = secondary != null;
  const hasContentWrapper = hasDetails || hasSlots;
  const isNestedInteractiveTarget = (target: EventTarget | null, root: HTMLDivElement) => {
    if (!(target instanceof Element)) return false;
    const interactive = target.closest('button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [role="tab"], [contenteditable="true"], [tabindex]:not([tabindex="-1"])');
    return Boolean(interactive && interactive !== root || target.closest(`.${styles.actions}`));
  };
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (onClick && !isNestedInteractiveTarget(event.target, event.currentTarget)) onClick();
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!clickable || !onClick || event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onClick();
  };
  
  return (
    <div 
      className={`${styles.listItem} ${density === 'compact' ? styles.compact : ''} ${clickableClass} ${selected ? styles.selected : ''} ${hasDetails ? styles.withDetails : ''} ${hasSlots ? styles.withSlots : ''} ${hasSecondary ? styles.twoLine : ''} ${className}`}
      onClick={onClick ? handleClick : undefined}
      onKeyDown={clickable ? handleKeyDown : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
    >
      {leading != null && <div className={styles.leading}>{leading}</div>}
      {hasContentWrapper ? <>
        <div className={styles.content}>{children}{secondary != null && <div className={styles.secondary}>{secondary}</div>}</div>
        {meta != null && <div className={styles.meta}>{meta}</div>}
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </> : children}
    </div>
  );
};

export default ListItem;
