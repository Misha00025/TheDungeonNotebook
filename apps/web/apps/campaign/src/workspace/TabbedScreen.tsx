import React from 'react';
import { matchRoutes, Outlet, Route, useLocation } from 'react-router-dom';
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { TabBar } from './CampaignSheetUI';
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

export type LocalCampaignTabItem = Pick<CampaignTabItem, 'id' | 'label' | 'actions'>;
export type LocalCampaignTabGroup = {
  ariaLabel: string;
  tabs: LocalCampaignTabItem[];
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

type TabGroupPresentation = Pick<CampaignTabGroup, 'ariaLabel' | 'wrapperClassName' | 'showLabel'>;

const CampaignScreenComposition: React.FC<{
  renderHeader: (actions: ReactNode, routeMeta?: { headerSubtitle?: ReactNode }) => ReactNode;
  actions?: ReactNode;
  routeMeta?: { headerSubtitle?: ReactNode };
  groups: TabGroupPresentation[];
  tabBars: ReactNode[];
  content: ReactNode;
  containerClassName?: string;
  scope?: ComponentType<PropsWithChildren>;
  scopeKey?: string;
}> = ({ renderHeader, actions, routeMeta, groups, tabBars, content, containerClassName, scope: Scope, scopeKey }) => {
  const groupedBars = groups.map((group, index) => {
    const bar = tabBars[index];
    if (group.showLabel && bar) {
      return <div key={`group:${group.ariaLabel}`} className={[styles.tabGroup, group.wrapperClassName].filter(Boolean).join(' ')}>
        <div className={styles.tabGroupLabel}>{group.ariaLabel}</div>
        {bar}
      </div>;
    }
    return group.wrapperClassName
      ? <div key={`wrapper:${group.ariaLabel}`} className={group.wrapperClassName}>{bar}</div>
      : bar;
  });
  const navigation = containerClassName ? <div className={containerClassName}>{groupedBars}</div> : <>{groupedBars}</>;
  const screen = <>{renderHeader(actions, routeMeta)}{navigation}{content}</>;
  return Scope && scopeKey ? <Scope key={scopeKey}>{screen}</Scope> : screen;
};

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
    return <TabBar key={group.ariaLabel} aria-label={group.ariaLabel} basePath={basePath} tabs={group.tabs} activeTabId={activeGroupTab?.id ?? null} />;
  });
  const Scope = activeTab?.scope;
  return <CampaignScreenComposition renderHeader={renderHeader} actions={activeTab?.actions} routeMeta={routeMeta} groups={groups} tabBars={tabBars} content={content} containerClassName={containerClassName} scope={Scope} scopeKey={activeTab?.id} />;
};

export const LocalCampaignTabbedScreen: React.FC<{
  renderHeader: (actions: ReactNode) => ReactNode;
  tabGroups: LocalCampaignTabGroup[];
  activeTabId: string | null;
  onSelect: (id: string) => void;
  content: ReactNode;
  containerClassName?: string;
}> = ({ renderHeader, tabGroups, activeTabId, onSelect, content, containerClassName }) => {
  const activeTab = tabGroups.flatMap(group => group.tabs).find(tab => tab.id === activeTabId);
  const tabBars = tabGroups.map(group => <TabBar
    key={group.ariaLabel}
    aria-label={group.ariaLabel}
    tabs={group.tabs}
    activeTabId={group.tabs.some(tab => tab.id === activeTabId) ? activeTabId : null}
    onSelect={onSelect}
    showDivider={!containerClassName}
  />);
  return <CampaignScreenComposition
    renderHeader={renderHeader}
    actions={activeTab?.actions}
    groups={tabGroups}
    tabBars={tabBars}
    content={content}
    containerClassName={containerClassName}
  />;
};
