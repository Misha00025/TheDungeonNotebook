import React from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useAuth, RemoteAuthProvider, StatePanel } from '@tdn/shared';
import type { HubRemoteProps } from '@tdn/shared';
import { WorkspaceProvider, DirtyProvider, useAcceptedLocation, useWorkspace } from './workspace/Workspace';
import { useResource } from './workspace/hooks';
import { ApiError } from './workspace/Feedback';
import Campaigns from './workspace/Campaigns';
import Shell, { useCampaignWorkspace } from './workspace/Shell';
import { PlayerCharactersEntry } from './workspace/Characters';
import CampaignOverview from './workspace/CampaignOverview';
import CampaignManagement, { campaignManagementRouteElements } from './workspace/CampaignManagement';
import SystemSections, { systemSectionRouteElements } from './workspace/SystemSections';
import { CatalogRoute, catalogEntryRouteElements, catalogRouteElements } from './workspace/Catalog';
import { WorldCharactersPage, worldMaterialRouteElements } from './workspace/World';
import CharacterSheet from './workspace/CharacterSheet';
import { playerSelectionKey, useConfirmedPlayerCharacterSelection } from './workspace/PlayerCharacterChooser';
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
  return <Navigate to={path(`/${id}/${resource.data?.canWrite ? 'gm/overview' : 'player/characters'}`)} replace />;
};
const LegacyCharactersEntry: React.FC = () => {
  const { groupId = '' } = useParams();
  const { api, path, sessionKey } = useWorkspace();
  const id = Number(groupId);
  const resource = useResource(`${sessionKey}:${id}:legacy-character-mode`, () => api.campaignPermissions(id));
  if (resource.loading) return <p>Загрузка прав кампании…</p>;
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  return <Navigate to={path(`/${id}/${resource.data?.canWrite ? 'gm' : 'player'}/characters`)} replace />;
};
const LegacyGmCharactersEntry: React.FC = () => {
  const { groupId = '' } = useParams();
  const location = useLocation();
  const { path } = useWorkspace();
  return <Navigate to={{ pathname: path(`/${groupId}/gm/world/characters`), search: location.search, hash: location.hash }} replace />;
};
const LegacySectionEntry: React.FC<{ target: 'members' | 'settings' | 'templates' }> = ({ target }) => {
  const { groupId = '' } = useParams();
  const { api, path, sessionKey } = useWorkspace();
  const id = Number(groupId);
  const resource = useResource(`${sessionKey}:${id}:legacy-section`, () => api.campaignPermissions(id));
  if (resource.loading) return <p>Загрузка прав кампании…</p>;
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  return <Navigate to={path(`/${id}/${resource.data?.canWrite ? target === 'templates' ? 'gm/system/templates' : target === 'members' ? 'gm/settings/members' : 'gm/settings' : 'player/characters'}`)} replace />;
};
const LegacyMembersEntry: React.FC = () => {
  const { groupId = '' } = useParams();
  const { path } = useWorkspace();
  return <Navigate to={path(`/${groupId}/gm/settings/members`)} replace />;
};
const EmptyCampaignWorkspace: React.FC = () => <Outlet />;
const GuardedRoutes: React.FC<{ campaignHeaderTarget?: HubRemoteProps['campaignHeaderTarget'] }> = ({ campaignHeaderTarget }) => {
  const accepted = useAcceptedLocation();
  return <Routes location={accepted}>
    <Route index element={<Campaigns />} />
      <Route path=":groupId" element={<Shell campaignHeaderTarget={campaignHeaderTarget} />}>
        <Route index element={<ModeEntry />} />
        <Route path="gm/workspace" element={<EmptyCampaignWorkspace />} />
        <Route path="player/workspace" element={<EmptyCampaignWorkspace />} />
        <Route path="gm/overview" element={<CampaignOverview />} />
      <Route path="gm/system" element={<SystemSections />}>
        {systemSectionRouteElements('gm')}
      </Route>
      <Route path="player/system" element={<SystemSections />}>
        {systemSectionRouteElements('player')}
      </Route>
      <Route path="gm/catalog">
        <Route index element={<Navigate to="items" replace />} />
        <Route element={<CatalogRoute />} >{catalogRouteElements()}</Route>
        {catalogEntryRouteElements('gm')}
      </Route>
      <Route path="gm/world">
        <Route index element={<Navigate to="locations" replace />} />
        {worldMaterialRouteElements('gm')}
        <Route path="characters" element={<WorldCharactersPage />} />
      </Route>
      <Route path="player/catalog">
        <Route index element={<Navigate to="items" replace />} />
        <Route element={<CatalogRoute />} >{catalogRouteElements()}</Route>
        {catalogEntryRouteElements('player')}
      </Route>
      <Route path="player/world">
        <Route index element={<Navigate to="locations" replace />} />
        {worldMaterialRouteElements('player')}
        <Route path="characters" element={<WorldCharactersPage />} />
      </Route>
      <Route path="templates" element={<LegacySectionEntry target="templates" />} />
      <Route path="gm/characters" element={<LegacyGmCharactersEntry />} />
      <Route path="gm/characters/:characterId" element={<CharacterSheetRoute />} />
      <Route path="gm/characters/:characterId/:pageKey" element={<CharacterSheetRoute />} />
      <Route path="gm/members" element={<LegacyMembersEntry />} />
      <Route path="gm/settings" element={<CampaignManagement />}>
        {campaignManagementRouteElements()}
      </Route>
      <Route path="users" element={<LegacySectionEntry target="members" />} />
      <Route path="settings" element={<LegacySectionEntry target="settings" />} />
      <Route path="player/characters" element={<PlayerCharactersEntry />} />
      <Route path="player/characters/:characterId" element={<CharacterSheetRoute />} />
      <Route path="player/characters/:characterId/:pageKey" element={<CharacterSheetRoute />} />
      <Route path="character/:characterId" element={<LegacyCharacterRoute />} />
      <Route path="character/:characterId/:legacyTab" element={<LegacyCharacterRoute />} />
      <Route path="characters" element={<LegacyCharactersEntry />} />
      <Route path="*" element={<NotFound />} />
    </Route>
    <Route path="*" element={<NotFound />} />
  </Routes>;
};
const CharacterSheetRoute: React.FC = () => {
  const { groupId = '', characterId = '', pageKey } = useParams();
  const { sessionKey, path, navigate } = useWorkspace();
  const { pathname, search, hash, state } = useLocation();
  const mode = pathname.includes('/gm/') ? 'gm' : 'player';
  const campaignId = Number(groupId);
  const onChoosePlayerCharacter = useConfirmedPlayerCharacterSelection(
    campaignId,
    playerSelectionKey(sessionKey, campaignId),
    React.useCallback(id => navigate(path(`/${campaignId}/player/characters/${encodeURIComponent(id)}`)), [campaignId, navigate, path]),
  );
  const routeState = state && typeof state === 'object' && !Array.isArray(state)
    ? state as Record<string, unknown>
    : {};
  const rawIntent = routeState.characterEditIntent;
  const editIntent = rawIntent && typeof rawIntent === 'object'
    ? rawIntent as { campaignId?: unknown; characterId?: unknown; token?: unknown }
    : undefined;
  const validEditIntent = editIntent
    && editIntent.campaignId === Number(groupId)
    && editIntent.characterId === characterId
    && typeof editIntent.token === 'string'
    ? { token: editIntent.token }
    : undefined;
  const consumeEditIntent = () => {
    if (!validEditIntent || routeState.characterEditIntent !== rawIntent) return;
    const { characterEditIntent: _intent, ...nextState } = routeState;
    navigate({ pathname, search, hash }, {
      replace: true,
      state: Object.keys(nextState).length ? nextState : null,
    });
  };
  const renderSheet = (resolvedPageKey = pageKey) => <CharacterSheet
    key={`${sessionKey}:${groupId}:${characterId}`}
    campaignId={Number(groupId)}
    characterId={characterId}
    mode={mode}
    pageKey={resolvedPageKey}
    onChoosePlayerCharacter={onChoosePlayerCharacter}
    initialEditIntent={validEditIntent}
    onEditIntentConsumed={validEditIntent ? consumeEditIntent : undefined}
  />;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(characterId)) return <NotFound />;
  if (pageKey === 'all-stats' && mode !== 'gm') return <NotFound />;
  if (pageKey === 'all-stats') return renderSheet(pageKey);
  if (pageKey === 'content') return renderSheet(pageKey);
  if (['inventory', 'skills'].includes(pageKey ?? '')) {
    if (mode !== 'gm') return <NotFound />;
    return renderSheet(pageKey);
  }
  if (pageKey && ['overview', 'stats'].includes(pageKey)) return <Navigate to={path(`/${groupId}/${mode}/characters/${encodeURIComponent(characterId)}`)} replace />;
  if (pageKey && !/^page_[1-9]\d*$/.test(pageKey)) return <NotFound />;
  return renderSheet(pageKey);
};
const LegacyCharacterRoute: React.FC = () => {
  const { groupId = '', characterId = '', legacyTab } = useParams();
  const { path } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(characterId)) return <NotFound />;
  if (legacyTab !== undefined && !['base', 'resources', 'stats'].includes(legacyTab)) return <NotFound />;
  if (permissionsLoading) return <StatePanel kind="loading">Проверка прав кампании…</StatePanel>;
  const mode = permissions.canWrite ? 'gm' : 'player';
  return <Navigate to={path(`/${groupId}/${mode}/characters/${encodeURIComponent(characterId)}`)} replace />;
};
const AppContent: React.FC<{ onNavigationGuardChange?: HubRemoteProps['onNavigationGuardChange']; campaignHeaderTarget?: HubRemoteProps['campaignHeaderTarget'] }> = ({ onNavigationGuardChange, campaignHeaderTarget }) => {
  const { authenticated, userId } = useAuth();
  if (!authenticated) return null;
  return <WorkspaceProvider key={String(userId)}><DirtyProvider onNavigationGuardChange={onNavigationGuardChange}><GuardedRoutes campaignHeaderTarget={campaignHeaderTarget} /></DirtyProvider></WorkspaceProvider>;
};
const App: React.FC<HubRemoteProps> = ({ auth, onNavigationGuardChange, campaignHeaderTarget }) => <RemoteAuthProvider auth={auth}><AppContent onNavigationGuardChange={onNavigationGuardChange} campaignHeaderTarget={campaignHeaderTarget} /></RemoteAuthProvider>;
export default App;
