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
import { parseResourceLink } from './ResourceLink';
import { CampaignPageBinding } from './workspace/CampaignPageBinding';
import { createCampaignPageInstance } from './workspace/CampaignPage';
import type { ResultlessCampaignPage } from './workspace/CampaignPage';

const NotFound: React.FC = () => { const { path } = useWorkspace(); return <section><h2>Страница не найдена</h2><Link to={path('/')}>К кампаниям</Link></section>; };
const CampaignDirectoryRoutePage: React.FC = () => {
  const [instance] = React.useState(createCampaignPageInstance);
  const page: ResultlessCampaignPage<undefined, undefined> = {
    descriptor: { key: 'campaign-directory', title: 'Кампании' },
    instance,
    resultless: true,
    state: undefined,
    commands: undefined,
    bindBody: () => <Campaigns />,
  };
  return <CampaignPageBinding<undefined, undefined> page={page} />;
};
const ModeEntry: React.FC<{ resourceEntry?: boolean }> = ({ resourceEntry = false }) => {
  const { groupId = '' } = useParams();
  const { api, path, sessionKey } = useWorkspace();
  const acceptedLocation = useAcceptedLocation();
  const id = Number(groupId);
  const valid = Boolean(groupId.trim()) && Number.isInteger(id) && id >= -2147483648 && id <= 2147483647;
  const resourceLink = resourceEntry ? parseResourceLink(acceptedLocation.search) : null;
  const resource = useResource(
    `${sessionKey}:${id}:mode-entry`,
    () => valid ? api.campaignPermissions(id) : Promise.reject(new Error('Invalid campaign id')),
    valid && (!resourceEntry || Boolean(resourceLink)),
  );
  if (!valid) return <NotFound />;
  if (resourceEntry && !resourceLink) return <StatePanel kind="empty">Ссылка на ресурс некорректна.</StatePanel>;
  if (resource.loading) return <p>Загрузка прав кампании…</p>;
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  if (!resource.data?.canRead && !resource.data?.canWrite) return <StatePanel kind="empty">Нет доступа к кампании.</StatePanel>;
  const mode = resource.data?.canWrite ? 'gm' : 'player';
  return <Navigate
    to={path(`/${id}/${mode}/workspace`)}
    replace
    state={resourceEntry && resourceLink
      ? { resourceLinkHandoff: { campaignId: id, sessionKey, type: resourceLink.type, id: resourceLink.id } }
      : undefined}
  />;
};
const GuardedRoutes: React.FC<{ campaignHeaderTarget?: HubRemoteProps['campaignHeaderTarget']; mobileChromeTargets?: HubRemoteProps['mobileChromeTargets'] }> = ({ campaignHeaderTarget, mobileChromeTargets }) => {
  const accepted = useAcceptedLocation();
  return <Routes location={accepted}>
    <Route index element={<CampaignDirectoryRoutePage />} />
      <Route path=":groupId">
        <Route index element={<ModeEntry />} />
        <Route path="resources" element={<ModeEntry resourceEntry />} />
        <Route path="gm/workspace" element={<Shell mode="gm" campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} />} />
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
