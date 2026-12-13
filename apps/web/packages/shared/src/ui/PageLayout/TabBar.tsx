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
  showDivider?: boolean;
}

export interface ControlledTabItem {
  id: string;
  label: string;
}

export interface ControlledTabBarProps {
  tabs: ControlledTabItem[];
  activeTabId: string | null;
  onSelect: (id: string) => void;
  renderItem?: (item: ControlledTabItem, state: { active: boolean; onSelect: () => void }) => React.ReactNode;
  orientation?: 'top' | 'bottom';
  'aria-label'?: string;
  hideOnMobile?: boolean;
  showDivider?: boolean;
}

const TabBarShell: React.FC<{
  orientation: 'top' | 'bottom';
  ariaLabel: string;
  hideOnMobile: boolean;
  showDivider: boolean;
  children: React.ReactNode;
}> = ({ orientation, ariaLabel, hideOnMobile, showDivider, children }) => {
  const isMobile = useMediaQuery('(max-width: 768px)');
  if (hideOnMobile && isMobile) return null;
  return (
    <nav
      className={`${styles.tabBar}${orientation === 'bottom' ? ` ${styles.tabBarBottom}` : !showDivider ? ` ${styles.tabBarNoDivider}` : ''}${hideOnMobile ? ` ${styles.tabBarHiddenOnMobile}` : ''}`}
      aria-label={ariaLabel}
    >
      {children}
    </nav>
  );
};

const RouteTabBar: React.FC<TabBarProps> = ({ tabs, basePath, activeTabId, orientation = 'top', 'aria-label': ariaLabel = 'Разделы', hideOnMobile = false, showDivider = true }) => {
  const location = useLocation();
  const route = (tabPath: string) => {
    const base = basePath.replace(/\/+$/, '');
    const relative = tabPath.replace(/^\/+/, '');
    return relative ? `${base}/${relative}` || '/' : base || '/';
  };
  const isActive = (tab: TabItem) => {
    if (activeTabId !== undefined) return tab.id === activeTabId;
    const fullPath = route(tab.path).replace(/\/$/, '');
    if (!tab.path) return location.pathname.replace(/\/+$/, '') === fullPath;
    return location.pathname === fullPath || location.pathname.endsWith(`/${tab.path}`);
  };
  return <TabBarShell orientation={orientation} ariaLabel={ariaLabel} hideOnMobile={hideOnMobile} showDivider={showDivider}>
    {tabs.map(tab => {
      const active = isActive(tab);
      return <Link key={tab.id} to={route(tab.path)} aria-current={active ? 'page' : undefined} className={`${styles.tabItem}${active ? ` ${styles.tabItemActive}` : ''}${orientation === 'bottom' ? ` ${styles.tabItemBottom}` : ''}`}>{tab.label}</Link>;
    })}
  </TabBarShell>;
};

const ControlledTabBar: React.FC<ControlledTabBarProps> = ({ tabs, activeTabId, onSelect, renderItem, orientation = 'top', 'aria-label': ariaLabel = 'Разделы', hideOnMobile = false, showDivider = true }) => (
  <TabBarShell orientation={orientation} ariaLabel={ariaLabel} hideOnMobile={hideOnMobile} showDivider={showDivider}>
    {tabs.map(tab => {
      const active = tab.id === activeTabId;
      if (renderItem) {
        return <React.Fragment key={tab.id}>{renderItem(tab, { active, onSelect: () => onSelect(tab.id) })}</React.Fragment>;
      }
      return <button key={tab.id} type="button" aria-current={active ? 'page' : undefined} className={`${styles.tabItem} ${styles.tabItemButton}${active ? ` ${styles.tabItemActive}` : ''}${orientation === 'bottom' ? ` ${styles.tabItemBottom}` : ''}`} onClick={() => onSelect(tab.id)}>{tab.label}</button>;
    })}
  </TabBarShell>
);

const TabBar: React.FC<TabBarProps | ControlledTabBarProps> = props => 'onSelect' in props ? <ControlledTabBar {...props} /> : <RouteTabBar {...props} />;

export default TabBar;
