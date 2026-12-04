import React from 'react';
import type { HTMLAttributes, MouseEventHandler, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import useMediaQuery from '../hooks/useMediaQuery';
import Tooltip from '../Tooltip/Tooltip';
import styles from './SectionNav.module.css';

type SectionNavLinkItem = {
  label: ReactNode;
  to: To;
  icon?: ReactNode;
  active?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  count?: ReactNode;
  depth?: number;
};

type SectionNavRailLinkItem = {
  label: string;
  icon: ReactNode;
  to: To;
  active?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

type SectionNavRailActionItem = {
  label: string;
  icon: ReactNode;
  onClick: MouseEventHandler<HTMLButtonElement>;
  active?: boolean;
  to?: never;
};

export type SectionNavItem = SectionNavLinkItem | SectionNavRailLinkItem | SectionNavRailActionItem;

type SectionNavBaseProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
  'aria-label': string;
  hideOnMobile?: boolean;
  rowOnMobile?: boolean;
  density?: 'default' | 'compact';
};

export type SectionNavProps = SectionNavBaseProps & ({
  variant?: 'list';
  items: SectionNavLinkItem[];
} | {
  variant: 'rail';
  items: Array<SectionNavRailLinkItem | SectionNavRailActionItem>;
});

export default function SectionNav({ items, className, hideOnMobile = false, rowOnMobile = false, density = 'default', variant = 'list', ...props }: SectionNavProps) {
  const isMobile = useMediaQuery('(max-width: 768px)');
  if (hideOnMobile && isMobile) return null;
  return (
      <nav {...props} className={[styles.navigation, variant === 'rail' && styles.rail, variant === 'list' && density === 'compact' && styles.compact, hideOnMobile && styles.hideOnMobile, rowOnMobile && styles.rowOnMobile, className].filter(Boolean).join(' ')}>
      {items.map((item, index) => {
        const rail = variant === 'rail';
        const railLabel = typeof item.label === 'string' ? item.label : undefined;
        const selectedClass = rail && item.active ? styles.selected : undefined;
        const content = rail ? <span className={styles.icon} aria-hidden="true">{'icon' in item ? item.icon : null}</span> : (
          <>
            {'icon' in item && item.icon != null && <span className={styles.listIcon} aria-hidden="true">{item.icon}</span>}
            <span className={styles.label}>{item.label}</span>
            {'count' in item && item.count != null && <span className={styles.count}>{item.count}</span>}
          </>
        );
        const itemStyle = !rail && 'depth' in item && item.depth != null
          ? { paddingInlineStart: `calc(0.5rem + ${Math.max(0, Number.isFinite(item.depth) ? item.depth : 0)}rem)` }
          : undefined;
        if ('to' in item && item.to !== undefined) {
          if (rail) {
            return (
              <Tooltip key={index} text={railLabel ?? ''} placement={rowOnMobile && isMobile ? 'bottom' : 'right'}>
                {tooltipProps => (
                  <Link
                    ref={tooltipProps.ref}
                    to={item.to}
                    onClick={item.onClick}
                    aria-current={item.active ? 'page' : undefined}
                    aria-label={railLabel}
                    aria-describedby={tooltipProps['aria-describedby']}
                    className={[styles.link, styles.railItem, selectedClass].filter(Boolean).join(' ')}
                  >
                    {content}
                  </Link>
                )}
              </Tooltip>
            );
          }
          return (
            <Link
              key={index}
              to={item.to}
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              aria-label={rail ? railLabel : undefined}
              title={rail ? railLabel : undefined}
              style={itemStyle}
              className={[styles.link, selectedClass].filter(Boolean).join(' ')}
            >
              {content}
            </Link>
          );
        }
        if (rail) {
          return (
            <Tooltip key={index} text={item.label} placement={rowOnMobile && isMobile ? 'bottom' : 'right'}>
              {tooltipProps => (
                <button
                  ref={tooltipProps.ref}
                  type="button"
                  onClick={item.onClick}
                  aria-label={item.label}
                  aria-describedby={tooltipProps['aria-describedby']}
                  aria-pressed={item.active || undefined}
                  className={[styles.link, styles.railItem, styles.action, selectedClass].filter(Boolean).join(' ')}
                >
                  {content}
                </button>
              )}
            </Tooltip>
          );
        }
        return (
          <button
            key={index}
            type="button"
            onClick={item.onClick}
            aria-label={item.label}
            aria-pressed={item.active || undefined}
            title={item.label}
            style={itemStyle}
            className={[styles.link, styles.action, selectedClass].filter(Boolean).join(' ')}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
