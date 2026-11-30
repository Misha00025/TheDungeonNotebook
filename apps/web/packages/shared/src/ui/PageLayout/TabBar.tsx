import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import useMediaQuery from '../hooks/useMediaQuery';
import styles from './PageLayout.module.css';

export interface TabItem {
  id: string;
  label: string;
  path: string;
}

export interface TabBarProps {
  tabs: TabItem[];
  basePath: string;
  activeTabId?: string | null;
  orientation?: 'top' | 'bottom';
  'aria-label'?: string;
  hideOnMobile?: boolean;
}

const TabBar: React.FC<TabBarProps> = ({ tabs, basePath, activeTabId, orientation = 'top', 'aria-label': ariaLabel = 'Разделы', hideOnMobile = false }) => {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const location = useLocation();
  const route = (tabPath: string) => {
    const base = basePath.replace(/\/+$/, '');
    const relative = tabPath.replace(/^\/+/, '');
    return relative ? `${base}/${relative}` || '/' : base || '/';
  };

  const isActive = (tab: TabItem) => {
    if (activeTabId !== undefined) return tab.id === activeTabId;
    const tabPath = tab.path;
    const fullPath = route(tabPath).replace(/\/$/, '');
    if (!tabPath) return location.pathname.replace(/\/+$/, '') === fullPath;
    return location.pathname === fullPath || location.pathname.endsWith(`/${tabPath}`);
  };

  if (hideOnMobile && isMobile) return null;

  return (
    <nav
      className={`${styles.tabBar}${orientation === 'bottom' ? ` ${styles.tabBarBottom}` : ''}${hideOnMobile ? ` ${styles.tabBarHiddenOnMobile}` : ''}`}
      aria-label={ariaLabel}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          to={route(tab.path)}
          aria-current={isActive(tab) ? 'page' : undefined}
          className={`${styles.tabItem}${isActive(tab) ? ` ${styles.tabItemActive}` : ''}${orientation === 'bottom' ? ` ${styles.tabItemBottom}` : ''}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
};

export default TabBar;
