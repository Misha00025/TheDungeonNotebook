import React from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useAuth, RemoteAuthProvider, StatePanel } from '@tdn/shared';
import type { HubRemoteProps } from '@tdn/shared';
import { WorkspaceProvider, DirtyProvider, useAcceptedLocation, useWorkspace } from './workspace/Workspace';
import { useResource } from './workspace/hooks';
import { ApiError } from './workspace/Feedback';
import Campaigns from './workspace/Campaigns';
import Shell from './workspace/Shell';
import '@tdn/shared/styles/globals.css';

const NotFound: React.FC = () => { const { path } = useWorkspace(); return <section><h2>Страница не найдена</h2><Link to={path('/')}>К кампаниям</Link></section>; };
const ModeEntry: React.FC = () => {
  const { groupId = '' } = useParams();
  const { api, path, sessionKey } = useWorkspace();
  const id = Number(groupId);
  const valid = Boolean(groupId.trim()) && Number.isInteger(id) && id >= -2147483648 && id <= 2147483647;
  const resource = useResource(`${sessionKey}:${id}:mode-entry`, () => valid ? api.campaignPermissions(id) : Promise.reject(new Error('Invalid campaign id')));
  if (!valid) return <NotFound />;
  if (resource.loading) return <p>Загрузка прав кампании…</p>;
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  if (!resource.data?.canRead && !resource.data?.canWrite) return <StatePanel kind="empty">Нет доступа к кампании.</StatePanel>;
  return <Navigate to={path(`/${id}/${resource.data?.canWrite ? 'gm/workspace' : 'player/workspace'}`)} replace />;
};
const GuardedRoutes: React.FC<{ campaignHeaderTarget?: HubRemoteProps['campaignHeaderTarget']; mobileChromeTargets?: HubRemoteProps['mobileChromeTargets'] }> = ({ campaignHeaderTarget, mobileChromeTargets }) => {
  const accepted = useAcceptedLocation();
  const gmCampaignHeaderTarget = campaignHeaderTarget === undefined ? undefined : null;
  return <Routes location={accepted}>
    <Route index element={<Campaigns />} />
      <Route path=":groupId">
        <Route index element={<ModeEntry />} />
        <Route path="gm/workspace" element={<Shell mode="gm" campaignHeaderTarget={gmCampaignHeaderTarget} />} />
        <Route path="player/workspace" element={<Shell mode="player" campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    <Route path="*" element={<NotFound />} />
  </Routes>;
};
const AppContent: React.FC<{ onNavigationGuardChange?: HubRemoteProps['onNavigationGuardChange']; campaignHeaderTarget?: HubRemoteProps['campaignHeaderTarget']; mobileChromeTargets?: HubRemoteProps['mobileChromeTargets'] }> = ({ onNavigationGuardChange, campaignHeaderTarget, mobileChromeTargets }) => {
  const { authenticated, userId } = useAuth();
  if (!authenticated) return null;
  return <WorkspaceProvider key={String(userId)}><DirtyProvider onNavigationGuardChange={onNavigationGuardChange}><GuardedRoutes campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} /></DirtyProvider></WorkspaceProvider>;
};
const App: React.FC<HubRemoteProps> = ({ auth, onNavigationGuardChange, campaignHeaderTarget, mobileChromeTargets }) => <RemoteAuthProvider auth={auth}><AppContent onNavigationGuardChange={onNavigationGuardChange} campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} /></RemoteAuthProvider>;
export default App;
