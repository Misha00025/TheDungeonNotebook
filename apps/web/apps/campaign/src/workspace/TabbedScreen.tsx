import React from 'react';
import { matchRoutes, Outlet, Route, useLocation } from 'react-router-dom';
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from 'react';
import { TabBar } from '@tdn/shared';
import type { TabItem } from '@tdn/shared';

export type CampaignTab = TabItem & {
  element: ReactElement;
  actions?: ReactNode;
  scope?: ComponentType<PropsWithChildren>;
};

export const tabRoutes = (tabs: CampaignTab[]) => tabs.map(tab =>
  <Route key={tab.id} path={tab.path} element={tab.element} />,
);

export const CampaignTabbedScreen: React.FC<{
  renderHeader: (actions: ReactNode) => ReactNode;
  ariaLabel: string;
  basePath: string;
  tabs: CampaignTab[];
  content?: ReactNode;
}> = ({ renderHeader, ariaLabel, basePath, tabs, content = <Outlet /> }) => {
  const location = useLocation();
  const activeRoutePath = matchRoutes(
    tabs.map(tab => ({ path: `${basePath.replace(/\/+$/, '')}/${tab.path.replace(/^\/+/, '')}` })),
    location,
  )?.[0]?.route.path;
  const activeTab = tabs.find(tab => activeRoutePath === `${basePath.replace(/\/+$/, '')}/${tab.path.replace(/^\/+/, '')}`);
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
