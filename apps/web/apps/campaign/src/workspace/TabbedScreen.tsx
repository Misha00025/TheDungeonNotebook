import React from 'react';
import { matchRoutes, Outlet, Route, useLocation } from 'react-router-dom';
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { TabBar } from '@tdn/shared';
import type { TabItem } from '@tdn/shared';

export type CampaignRoute = {
  path?: string;
  index?: boolean;
  element: ReactElement;
  children?: CampaignRoute[];
  headerSubtitle?: ReactNode;
};

export type CampaignTab = TabItem & CampaignRoute & {
  actions?: ReactNode;
  scope?: ComponentType<PropsWithChildren>;
};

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
  ariaLabel: string;
  basePath: string;
  tabs: CampaignTab[];
  content?: ReactNode;
}> = ({ renderHeader, ariaLabel, basePath, tabs, content = <Outlet /> }) => {
  const location = useLocation();
  const normalizedBasePath = basePath.replace(/\/+$/, '') || '/';
  const routeTree = buildRouteTree(tabs);
  const matchingRoutes: RouteObject[] = [{ path: normalizedBasePath, children: routeTree.routes }];
  const matchedRoutes = matchRoutes(matchingRoutes, location);
  const activeTab = matchedRoutes
    ?.map(match => tabs.find(tab => tab.id === match.route.id))
    .find(tab => tab !== undefined);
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
  const screen = <>
    {renderHeader(activeTab?.actions, routeMeta)}
    <TabBar aria-label={ariaLabel} basePath={basePath} tabs={tabs} activeTabId={activeTab?.id} />
    {content}
  </>;
  const Scope = activeTab?.scope;
  return Scope && activeTab
    ? <Scope key={activeTab.id}>{screen}</Scope>
    : screen;
};
