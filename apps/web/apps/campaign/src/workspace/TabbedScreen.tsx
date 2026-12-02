import React from 'react';
import { matchRoutes, Outlet, Route, useLocation } from 'react-router-dom';
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { TabBar } from '@tdn/shared';
import styles from './TabbedScreen.module.css';

export type CampaignTabItem = {
  id: string;
  label: string;
  path: string;
  actions?: ReactNode;
  scope?: ComponentType<PropsWithChildren>;
};

export type CampaignTabGroup = {
  ariaLabel: string;
  tabs: CampaignTabItem[];
  wrapperClassName?: string;
  showLabel?: boolean;
};

export type CampaignRoute = {
  path?: string;
  index?: boolean;
  element: ReactElement;
  children?: CampaignRoute[];
  headerSubtitle?: ReactNode;
};

export type CampaignTab = CampaignTabItem & CampaignRoute;

type CampaignRouteTree = { routes: RouteObject[]; metadata: Map<string, { headerSubtitle?: ReactNode }> };

const toRouteObject = (route: CampaignRoute, id: string, metadata: Map<string, { headerSubtitle?: ReactNode }>): RouteObject => {
  if (route.headerSubtitle !== undefined) metadata.set(id, { headerSubtitle: route.headerSubtitle });
  const children = route.children?.map((child, index) => toRouteObject(child, `${id}:${index}`, metadata));
  if (route.index || route.path === '') return { id, index: true, element: route.element };
  return {
    id,
    path: route.path,
    element: route.element,
    ...(children ? { children } : {}),
  };
};

const buildRouteTree = (tabs: CampaignTab[]): CampaignRouteTree => {
  const metadata = new Map<string, { headerSubtitle?: ReactNode }>();
  const routes = tabs.map(tab => {
    if (tab.headerSubtitle !== undefined) metadata.set(tab.id, { headerSubtitle: tab.headerSubtitle });
    const children = tab.children?.map((child, index) => toRouteObject(child, `${tab.id}:${index}`, metadata));
    if (tab.path === '') return { id: tab.id, index: true, element: tab.element } satisfies RouteObject;
    return {
      id: tab.id,
      path: tab.path,
      element: tab.element,
      ...(children ? { children } : {}),
    } satisfies RouteObject;
  });
  return { routes, metadata };
};

const renderNestedRoutes = (routes: CampaignRoute[], parentId: string): React.ReactNode => routes.map((route, index) => {
  const id = `${parentId}:${index}`;
  const children = route.children ? renderNestedRoutes(route.children, id) : undefined;
  return route.index || route.path === ''
    ? <Route key={id} id={id} index element={route.element} />
    : <Route key={id} id={id} path={route.path} element={route.element}>{children}</Route>;
});

export const tabRoutes = (tabs: CampaignTab[]) => tabs.map(tab => {
  const children = tab.children ? renderNestedRoutes(tab.children, tab.id) : undefined;
  return tab.path === ''
    ? <Route key={tab.id} id={tab.id} index element={tab.element} />
    : <Route key={tab.id} id={tab.id} path={tab.path} element={tab.element}>{children}</Route>;
});

export const CampaignTabbedScreen: React.FC<{
  renderHeader: (actions: ReactNode, routeMeta?: { headerSubtitle?: ReactNode }) => ReactNode;
  ariaLabel?: string;
  basePath: string;
  tabs?: CampaignTab[];
  tabGroups?: CampaignTabGroup[];
  content?: ReactNode;
  containerClassName?: string;
}> = ({ renderHeader, ariaLabel = 'Разделы', basePath, tabs = [], tabGroups, content = <Outlet />, containerClassName }) => {
  const location = useLocation();
  const normalizedBasePath = basePath.replace(/\/+$/, '') || '/';
  const groups = tabGroups ?? [{ ariaLabel, tabs }];
  const routeTree = buildRouteTree(tabs);
  const matchingRoutes: RouteObject[] = [{ path: normalizedBasePath, children: routeTree.routes }];
  const matchedRoutes = matchRoutes(matchingRoutes, location);
  const routeActiveTab = matchedRoutes
    ?.map(match => tabs.find(tab => tab.id === match.route.id))
    .find(tab => tab !== undefined);
  const activeGroupTabs = tabGroups
    ? groups.map((group, groupIndex) => {
      const children: RouteObject[] = group.tabs.map(tab => tab.path === ''
        ? { id: `${groupIndex}:${tab.id}`, index: true }
        : { id: `${groupIndex}:${tab.id}`, path: tab.path.replace(/^\/+/, '') });
      const groupMatchRoutes: RouteObject[] = [{ path: normalizedBasePath, children }];
      const groupMatches = matchRoutes(groupMatchRoutes, location);
      const activeId = groupMatches?.[groupMatches.length - 1]?.route.id;
      return group.tabs.find(tab => tab.id === activeId?.slice(`${groupIndex}:`.length));
    })
    : [routeActiveTab];
  const activeTab = tabGroups ? activeGroupTabs.find(tab => tab !== undefined) : routeActiveTab;
  let routeMeta: { headerSubtitle?: ReactNode } | undefined;
  if (matchedRoutes) {
    for (let index = matchedRoutes.length - 1; index >= 0; index -= 1) {
      const id = matchedRoutes[index].route.id;
      if (id) {
        routeMeta = routeTree.metadata.get(id);
        if (routeMeta) break;
      }
    }
  }
  const tabBars = groups.map((group, index) => {
    const activeGroupTab = activeGroupTabs[index];
    const bar = <TabBar key={group.ariaLabel} aria-label={group.ariaLabel} basePath={basePath} tabs={group.tabs} activeTabId={activeGroupTab?.id ?? null} />;
    if (group.showLabel && group.tabs.length > 0) {
      return <div key={`group:${group.ariaLabel}`} className={[styles.tabGroup, group.wrapperClassName].filter(Boolean).join(' ')}>
        <div className={styles.tabGroupLabel}>{group.ariaLabel}</div>
        {bar}
      </div>;
    }
    return group.wrapperClassName
      ? <div key={`wrapper:${group.ariaLabel}`} className={group.wrapperClassName}>{bar}</div>
      : bar;
  });
  const groupedTabBars = containerClassName
    ? <div className={containerClassName}>{tabBars}</div>
    : <>{tabBars}</>;
  const screen = <>
    {renderHeader(activeTab?.actions, routeMeta)}
    {groupedTabBars}
    {content}
  </>;
  const Scope = activeTab?.scope;
  return Scope && activeTab
    ? <Scope key={activeTab.id}>{screen}</Scope>
    : screen;
};
