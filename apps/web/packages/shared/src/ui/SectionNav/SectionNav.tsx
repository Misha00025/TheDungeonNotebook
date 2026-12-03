import React from 'react';
import type { HTMLAttributes, MouseEventHandler, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import useMediaQuery from '../hooks/useMediaQuery';
import styles from './SectionNav.module.css';

type SectionNavLinkItem = {
  label: ReactNode;
  to: To;
  active?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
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
};

export type SectionNavProps = SectionNavBaseProps & ({
  variant?: 'list';
  items: SectionNavLinkItem[];
} | {
  variant: 'rail';
  items: Array<SectionNavRailLinkItem | SectionNavRailActionItem>;
});

export default function SectionNav({ items, className, hideOnMobile = false, variant = 'list', ...props }: SectionNavProps) {
  const isMobile = useMediaQuery('(max-width: 768px)');
  if (hideOnMobile && isMobile) return null;
  return (
    <nav {...props} className={[styles.navigation, variant === 'rail' && styles.rail, hideOnMobile && styles.hideOnMobile, className].filter(Boolean).join(' ')}>
      {items.map((item, index) => {
        const rail = variant === 'rail';
        const railLabel = typeof item.label === 'string' ? item.label : undefined;
        const selectedClass = rail && item.active ? styles.selected : undefined;
        const content = rail ? <><span className={styles.icon} aria-hidden="true">{'icon' in item ? item.icon : null}</span><span className={styles.tooltip}>{item.label}</span></> : item.label;
        if ('to' in item && item.to !== undefined) {
          return (
            <Link
              key={index}
              to={item.to}
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              aria-label={rail ? railLabel : undefined}
              title={rail ? railLabel : undefined}
              className={[styles.link, rail && styles.railItem, selectedClass].filter(Boolean).join(' ')}
            >
              {content}
            </Link>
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
            className={[styles.link, styles.railItem, styles.action, selectedClass].filter(Boolean).join(' ')}
          >
            {content}
          </button>
        );
      })}
    </nav>
  );
}
