import React from 'react';
import { matchRoutes, Outlet, Route, useLocation } from 'react-router-dom';
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { TabBar } from '@tdn/shared';
import type { TabItem } from '@tdn/shared';

export type CampaignTab = TabItem & {
  element: ReactElement;
  actions?: ReactNode;
  scope?: ComponentType<PropsWithChildren>;
};

export const tabRoutes = (tabs: CampaignTab[]) => tabs.map(tab =>
  tab.path === ''
    ? <Route key={tab.id} index element={tab.element} />
    : <Route key={tab.id} path={tab.path} element={tab.element} />,
);

export const CampaignTabbedScreen: React.FC<{
  renderHeader: (actions: ReactNode) => ReactNode;
  ariaLabel: string;
  basePath: string;
  tabs: CampaignTab[];
  content?: ReactNode;
}> = ({ renderHeader, ariaLabel, basePath, tabs, content = <Outlet /> }) => {
  const location = useLocation();
  const normalizedBasePath = basePath.replace(/\/+$/, '') || '/';
  const matchingRoutes: RouteObject[] = [{
    path: normalizedBasePath,
    children: tabs.map(tab => tab.path === ''
        ? { id: tab.id, index: true }
        : { id: tab.id, path: tab.path.replace(/^\/+/, '') }),
  }];
  const matchedRoutes = matchRoutes(matchingRoutes, location);
  const activeRouteId = matchedRoutes?.[matchedRoutes.length - 1]?.route.id;
  const activeTab = tabs.find(tab => tab.id === activeRouteId);
  const screen = <>
    {renderHeader(activeTab?.actions)}
    <TabBar aria-label={ariaLabel} basePath={basePath} tabs={tabs} activeTabId={activeTab?.id} />
    {content}
  </>;
  const Scope = activeTab?.scope;
  return Scope && activeTab
    ? <Scope key={activeTab.id}>{screen}</Scope>
    : screen;
};
