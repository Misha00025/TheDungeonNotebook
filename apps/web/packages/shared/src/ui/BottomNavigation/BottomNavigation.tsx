import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import DropdownMenu from '../DropdownMenu/DropdownMenu';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import useMediaQuery from '../hooks/useMediaQuery';
import styles from './BottomNavigation.module.css';

type BottomNavigationItemBase = {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
};

export type BottomNavigationItem = BottomNavigationItemBase & (
  | {
      to: To;
      onClick?: never;
    }
  | {
      to?: never;
      onClick: () => void;
    }
);

export type BottomNavigationProps = {
  'aria-label': string;
  items: BottomNavigationItem[];
  layout?: 'overflow' | 'equal';
};

export default function BottomNavigation({ items, 'aria-label': ariaLabel, layout = 'overflow' }: BottomNavigationProps) {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const navigationRef = useRef<HTMLElement>(null);
  const measurementRef = useRef<HTMLSpanElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);

  useLayoutEffect(() => {
    if (!isMobile || layout === 'equal') return;
    const navigation = navigationRef.current;
    const measurement = measurementRef.current;
    if (!navigation || !measurement) return;

    const updateCapacity = () => {
      const navigationRect = navigation.getBoundingClientRect();
      const navigationStyle = window.getComputedStyle(navigation);
      const horizontalPadding = (parseFloat(navigationStyle.paddingLeft) || 0) + (parseFloat(navigationStyle.paddingRight) || 0);
      const availableWidth = Math.max(0, navigationRect.width - horizontalPadding);
      const slotWidth = measurement.getBoundingClientRect().width;
      if (availableWidth <= 0 || slotWidth <= 0) return;
      const capacity = Math.max(1, Math.floor(availableWidth / slotWidth));
      setVisibleCount(items.length <= capacity ? items.length : Math.max(1, capacity - 1));
    };

    updateCapacity();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateCapacity);
      observer.observe(navigation);
      window.addEventListener('resize', updateCapacity);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', updateCapacity);
      };
    }
    window.addEventListener('resize', updateCapacity);
    return () => window.removeEventListener('resize', updateCapacity);
  }, [items.length, isMobile, layout]);

  if (!isMobile) return null;

  const visibleItems = layout === 'equal' ? items : items.slice(0, visibleCount);
  const overflowItems = layout === 'equal' ? [] : items.slice(visibleCount);
  const overflowActive = overflowItems.some(item => item.active);

  return createPortal(
    <nav ref={navigationRef} className={`${styles.navigation} ${layout === 'equal' ? styles.equal : ''}`} aria-label={ariaLabel}>
      {visibleItems.map(item => (
        'to' in item && item.to !== undefined ? (
          <Link key={item.id} to={item.to} className={styles.item} aria-current={item.active ? 'page' : undefined}>
            <span className={styles.icon} aria-hidden="true">{item.icon}</span>
            <span className={styles.label}>{item.label}</span>
          </Link>
        ) : (
          <button
            key={item.id}
            type="button"
            className={styles.item}
            onClick={item.onClick}
            aria-pressed={item.active !== undefined ? item.active : undefined}
          >
            <span className={styles.icon} aria-hidden="true">{item.icon}</span>
            <span className={styles.label}>{item.label}</span>
          </button>
        )
      ))}
      {overflowItems.length > 0 && (
        <DropdownMenu
          className={styles.moreWrapper}
          buttonClassName={overflowActive ? styles.moreActive : ''}
          buttonContent={<><span className={styles.icon} aria-hidden="true"><UiIcon icon="more" /></span><span className={styles.label}>Ещё</span></>}
          buttonTitle="Ещё"
          align="right"
          position="top"
          items={overflowItems.map(item => (
            'to' in item && item.to !== undefined
              ? { label: item.label, icon: item.icon, to: item.to, active: item.active }
              : { label: item.label, icon: item.icon, onClick: item.onClick, active: item.active }
          ))}
        />
      )}
      {layout === 'overflow' && <span ref={measurementRef} className={styles.measurementSlot} aria-hidden="true" />}
    </nav>,
    document.body
  );
}
