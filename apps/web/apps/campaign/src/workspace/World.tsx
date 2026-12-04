import React, { useContext, useEffect, useState } from 'react';
import { Link, Outlet, Route, useLocation, useParams } from 'react-router-dom';
import { IconButton, List, NavigationListItem, PageHeader, StatePanel } from '@tdn/shared';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CampaignLocationNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import Characters from './Characters';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import type { MaterialKind, WorldKind, WorldMaterial, WorldMaterialBody } from './types';
import { materialLabels } from './materialLabels';
import { CreateWorldMaterialPage, WorldErrorPanel, WorldMaterialDetail } from './WorldManagement';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import styles from './World.module.css';
import shellStyles from './Shell.module.css';

type MaterialRouteState = {
  material?: WorldMaterial;
  materialBody?: WorldMaterialBody;
  materialEditRequested?: boolean;
  materialId?: string;
  materialKind?: MaterialKind;
  materialReturnSearch?: string;
};

const worldKinds: WorldKind[] = ['lore', 'locations', 'organizations'];
type MaterialSection = 'world' | 'system';
export const materialPath = (campaignId: number, mode: 'gm' | 'player', section: MaterialSection, kind: MaterialKind, materialId?: string) =>
  `/${campaignId}/${mode}/${section}/${kind}${materialId === undefined ? '' : `/${encodeURIComponent(materialId)}`}`;

export const useWorldMaterialList = ({
  campaignId,
  kind,
  mode,
  scope,
  search,
  refreshKey = '',
  enabled = true,
}: {
  campaignId: number;
  kind: MaterialKind;
  mode: 'gm' | 'player';
  scope: string;
  search: string;
  refreshKey?: string;
  enabled?: boolean;
}) => {
  const { api } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const resource = useResource(`${scope}:list:${search}:${refreshKey}`, () => api.listMaterials(campaignId, kind, search || undefined), enabled);
  const entries = (resource.data ?? []).filter(item => mode !== 'player' || item.isPublished);
  useEffect(() => {
    if (resource.error instanceof CampaignApiError && resource.error.status === 403) reloadPermissions();
  }, [resource.error, reloadPermissions]);
  return { ...resource, entries };
};

const WorldNotFound: React.FC = () => {
  const { path } = useWorkspace();
  return <section><h2>Страница не найдена</h2><Link to={path('/')}>К кампаниям</Link></section>;
};

const WorldContent: React.FC<{ kind: MaterialKind; section: MaterialSection; materialId?: string; initialMaterial?: WorldMaterial; initialBody?: WorldMaterialBody }> = ({ kind, section, materialId, initialMaterial, initialBody }) => {
  const { groupId = '' } = useParams();
  const location = useLocation();
  const campaignId = Number(groupId);
  const { path, sessionKey, navigate } = useWorkspace();
  const { mode, permissions, permissionsLoading = false } = useCampaignWorkspace();
  const locationsNavigatorActive = useContext(CampaignLocationNavigatorContext);
  const campaignNavigatorActive = useContext(CampaignNavigatorContext);
  const scope = `${sessionKey}:${campaignId}:${mode}:${kind}`;
  const canWrite = mode === 'gm' && permissions.canWrite && !permissionsLoading;
  const routeState = location.state as MaterialRouteState | null;
  const hasEditIntent = Boolean(
    materialId
    && mode === 'gm'
    && routeState?.materialEditRequested
    && routeState.materialId === materialId
    && routeState.materialKind === kind,
  );
  const initialEditRequested = hasEditIntent && canWrite;
  const returnedMaterial = routeState?.material;

  useEffect(() => {
    if (!hasEditIntent || !materialId) return;
    const remainingState = { ...routeState };
    delete remainingState.materialEditRequested;
    delete remainingState.materialId;
    delete remainingState.materialKind;
    navigate(path(materialPath(campaignId, mode, section, kind, materialId)), {
      replace: true,
      state: Object.keys(remainingState).length > 0 ? remainingState : null,
    });
  }, [campaignId, hasEditIntent, kind, materialId, mode, navigate, path, routeState]);

  return materialId === undefined
      ? section === 'world' && (campaignNavigatorActive || kind === 'locations' && locationsNavigatorActive)
        ? null
        : <WorldList key={`${scope}:list`} campaignId={campaignId} kind={kind} section={section} mode={mode} scope={scope} canWrite={canWrite} permissionsLoading={permissionsLoading} initialSearch={routeState?.materialReturnSearch ?? ''} createdMaterial={returnedMaterial && returnedMaterial.campaignId === campaignId && returnedMaterial.kind === kind ? returnedMaterial : undefined} />
      : <WorldMaterialDetail
          campaignId={campaignId}
          kind={kind}
          mode={mode}
          materialId={materialId}
          scope={scope}
          canWrite={canWrite}
          permissionsLoading={permissionsLoading}
          onBack={() => navigate(path(materialPath(campaignId, mode, section, kind)))}
          initialMaterial={initialMaterial}
          initialBody={initialBody}
          initialEditRequested={initialEditRequested}
        />;
};

export const CampaignMaterialRoute: React.FC<{ kind: MaterialKind; section: MaterialSection }> = ({ kind, section }) => {
  const { groupId = '', materialId } = useParams();
  const { sessionKey } = useWorkspace();
  const { mode } = useCampaignWorkspace();
  const location = useLocation();
  if ((section === 'world' && !worldKinds.includes(kind as WorldKind)) || (section === 'system' && kind !== 'rules') || materialId === 'new') return <WorldNotFound />;
  const state = location.state as MaterialRouteState | null;
  const candidate = state?.material;
  const initialMaterial = mode === 'gm'
    && materialId
    && candidate?.id === materialId
    && candidate.campaignId === Number(groupId)
    && candidate.kind === kind
    ? candidate
    : undefined;
  const initialBody = initialMaterial && state?.materialBody ? state.materialBody : undefined;
  return <WorldContent key={`${sessionKey}:${groupId}:${mode}:${kind}:${materialId ?? ''}`} kind={kind} section={section} materialId={materialId} initialMaterial={initialMaterial} initialBody={initialBody} />;
};

export const WorldCharactersPage: React.FC = () => <Characters worldTab />;

export const WorldLocationNavigator: React.FC = () => {
  const { groupId = '' } = useParams();
  const location = useLocation();
  const campaignId = Number(groupId);
  const { path, sessionKey } = useWorkspace();
  const { mode, permissions, permissionsLoading = false } = useCampaignWorkspace();
  const scope = `${sessionKey}:${campaignId}:${mode}:locations`;
  const routeState = location.state as MaterialRouteState | null;
  const returnedMaterial = routeState?.material;
  const [createdMaterialId, setCreatedMaterialId] = useState('');
  useEffect(() => {
    if (returnedMaterial?.campaignId === campaignId && returnedMaterial.kind === 'locations') setCreatedMaterialId(returnedMaterial.id);
  }, [campaignId, returnedMaterial]);

  return <WorldList
    key={`${scope}:navigator`}
    campaignId={campaignId}
    kind="locations"
    section="world"
    mode={mode}
    scope={scope}
    canWrite={mode === 'gm' && permissions.canWrite && !permissionsLoading}
    permissionsLoading={permissionsLoading}
    initialSearch={routeState?.materialReturnSearch ?? ''}
    createdMaterial={returnedMaterial && returnedMaterial.campaignId === campaignId && returnedMaterial.kind === 'locations' ? returnedMaterial : undefined}
    compact
    refreshKey={createdMaterialId}
  />;
};

export const WorldCreatePage: React.FC<{
  campaignId: number;
  kind: MaterialKind;
  sessionKey: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  onCancel: () => void;
  onCreated: (material: WorldMaterial, body?: WorldMaterialBody) => void;
}> = ({ campaignId, kind, sessionKey, canWrite, permissionsLoading, onCancel, onCreated }) => {
  const { mode } = useCampaignWorkspace();
  const scope = `${sessionKey}:${campaignId}:${mode}:${kind}`;
  return <CreateWorldMaterialPage
      key={`${scope}:create`}
      campaignId={campaignId}
      kind={kind}
      scope={scope}
      canWrite={canWrite}
      permissionsLoading={permissionsLoading}
      onCancel={onCancel}
      onCreated={onCreated}
    />;
};

const WorldCreateRoute: React.FC<{ kind: MaterialKind; section: MaterialSection }> = ({ kind, section }) => {
  const { groupId = '' } = useParams();
  const { path, navigate, sessionKey } = useWorkspace();
  const { mode, permissions, permissionsLoading = false } = useCampaignWorkspace();
  const location = useLocation();
  if ((section === 'world' && !worldKinds.includes(kind as WorldKind)) || (section === 'system' && kind !== 'rules') || mode !== 'gm') return <WorldNotFound />;
  const campaignId = Number(groupId);
  const returnState = location.state as MaterialRouteState | null;
  const returnSearch = typeof returnState?.materialReturnSearch === 'string' ? returnState.materialReturnSearch : '';
  const listPath = path(materialPath(campaignId, 'gm', section, kind));
  const canWrite = permissions.canWrite && !permissionsLoading;
  return <WorldCreatePage
    campaignId={campaignId}
    kind={kind}
    sessionKey={sessionKey}
    canWrite={canWrite}
    permissionsLoading={permissionsLoading}
    onCancel={() => navigate(listPath, { replace: true, state: { materialReturnSearch: returnSearch } })}
    onCreated={(material, body) => navigate(listPath, { replace: true, state: { materialReturnSearch: returnSearch, material, materialBody: body } })}
  />;
};

export const materialTab = (kind: MaterialKind, section: MaterialSection, mode: 'gm' | 'player'): CampaignTab => ({
    id: kind,
    label: materialLabels[kind].tabLabel,
    path: kind,
    element: <Outlet />,
    children: [
      { path: '', element: <CampaignMaterialRoute kind={kind} section={section} /> },
      { path: ':materialId', element: <CampaignMaterialRoute kind={kind} section={section} /> },
      ...(mode === 'gm'
        ? [{ path: 'new', element: <WorldCreateRoute kind={kind} section={section} />, headerSubtitle: materialLabels[kind].createSubtitle }]
        : []),
    ],
});

export const getWorldTabs = (mode: 'gm' | 'player'): CampaignTab[] => [
  ...worldKinds.map(kind => materialTab(kind, 'world', mode)),
  { id: 'characters', label: 'Персонажи', path: 'characters', element: <WorldCharactersPage /> },
];

export const worldTabRouteElements = (mode: 'gm' | 'player') => tabRoutes(getWorldTabs(mode));

export const worldMaterialRouteElements = (mode: 'gm' | 'player') => worldKinds.map(kind => <Route key={kind} path={kind}>
  <Route index element={<CampaignMaterialRoute kind={kind} section="world" />} />
  <Route path=":materialId" element={<CampaignMaterialRoute kind={kind} section="world" />} />
  {mode === 'gm' && <Route path="new" element={<WorldCreateRoute kind={kind} section="world" />} />}
</Route>);

export const WorldTabbedScreen: React.FC = () => {
  const { groupId = '' } = useParams();
  const { mode } = useCampaignWorkspace();
  const { path } = useWorkspace();
  return <CampaignTabbedScreen
    renderHeader={(_actions, routeMeta) => <PageHeader title="Мир" subtitle={routeMeta?.headerSubtitle} />}
    basePath={path(`/${groupId}/${mode}/world`)}
    ariaLabel="Разделы мира"
    tabs={getWorldTabs(mode)}
  />;
};

const World: React.FC<{ kind: WorldKind; materialId?: string; initialMaterial?: WorldMaterial; initialBody?: WorldMaterialBody }> = props => {
  const { groupId = '' } = useParams();
  const { mode } = useCampaignWorkspace();
  const { path } = useWorkspace();
  return <CampaignTabbedScreen
    renderHeader={(_actions, routeMeta) => <PageHeader title="Мир" subtitle={routeMeta?.headerSubtitle} />}
    basePath={path(`/${groupId}/${mode}/world`)}
    ariaLabel="Разделы мира"
    tabs={getWorldTabs(mode)}
    content={<WorldContent {...props} section="world" />}
  />;
};

const WorldList: React.FC<{
  campaignId: number;
  kind: MaterialKind;
  section: MaterialSection;
  mode: 'gm' | 'player';
  scope: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  initialSearch: string;
  createdMaterial?: WorldMaterial;
  compact?: boolean;
  refreshKey?: string;
}> = ({ campaignId, kind, section, mode, scope, canWrite, permissionsLoading, initialSearch, createdMaterial, compact = false, refreshKey = '' }) => {
  const { api, path, navigate } = useWorkspace();
  const [searchDraft, setSearchDraft] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch.trim());
  const resource = useWorldMaterialList({ campaignId, kind, mode, scope, search, refreshKey });
  const { entries } = resource;
  const createdFilterMismatch = createdMaterial
    && initialSearch.trim()
    && search === initialSearch.trim()
    && resource.data
    && !resource.loading
    && !resource.error
    && !resource.data.some(item => item.id === createdMaterial.id)
    ? search
    : '';

  const changeSearchDraft = (value: string) => {
    setSearchDraft(value);
    if (value === '') setSearch('');
  };
  const applySearch = () => setSearch(searchDraft.trim());

  return <>
    {mode === 'gm' && permissionsLoading && <StatePanel kind="info">Проверяются права записи. Команды управления временно заблокированы.</StatePanel>}
    {mode === 'gm' && !permissionsLoading && !canWrite && <StatePanel kind="info">Право записи недоступно. Команды управления заблокированы.</StatePanel>}
    <form onSubmit={event => { event.preventDefault(); applySearch(); }}>
      <CampaignSearchToolbar
        search={{ searchTerm: searchDraft, onSearchChange: changeSearchDraft, 'aria-label': `Поиск: ${materialLabels[kind].tabLabel}`, placeholder: `Поиск: ${materialLabels[kind].tabLabel.toLowerCase()}…` }}
        actions={<>
          <IconButton icon="search" title={`Искать: ${materialLabels[kind].tabLabel}`} ariaLabel={`Искать: ${materialLabels[kind].tabLabel}`} size="small" variant="secondary" onClick={applySearch} />
          {mode === 'gm' && <IconButton icon="add" title={`Создать: ${materialLabels[kind].createLabel}`} ariaLabel={`Создать: ${materialLabels[kind].createLabel}`} size="small" variant="primary" disabled={!canWrite} onClick={() => navigate(path(`${materialPath(campaignId, 'gm', section, kind)}/new`), { state: { materialReturnSearch: search } })} />}
        </>}
      />
    </form>
    {createdFilterMismatch && <StatePanel kind="info">
      {kind === 'rules' ? 'Правило создано' : 'Материал создан'}, но не соответствует поисковому запросу «{createdFilterMismatch}».
    </StatePanel>}
    {resource.loading && !resource.data && <StatePanel kind="loading">Загрузка {materialLabels[kind].listLabel}…</StatePanel>}
    {resource.loading && resource.data && <StatePanel kind="loading">Обновление списка {materialLabels[kind].listLabel}…</StatePanel>}
    {resource.error && <WorldErrorPanel error={resource.error} onRetry={resource.reload} />}
    {resource.data && entries.length === 0 && <StatePanel kind="empty">{search ? `${materialLabels[kind].tabLabel} не найдены` : materialLabels[kind].emptyLabel}</StatePanel>}
    {resource.data && entries.length > 0 && <List aria-label={materialLabels[kind].tabLabel} layout="vertical" gap="small" stretch>
      {entries.map(item => <WorldListItem key={item.id} item={item} campaignId={campaignId} kind={kind} section={section} mode={mode} canWrite={canWrite} compact={compact} />)}
    </List>}
  </>;
};

const WorldListItem: React.FC<{
  item: WorldMaterial;
  campaignId: number;
  kind: MaterialKind;
  section: MaterialSection;
  mode: 'gm' | 'player';
  canWrite: boolean;
  compact?: boolean;
}> = ({ item, campaignId, kind, section, mode, canWrite, compact = false }) => {
  const { path, navigate } = useWorkspace();
  const location = useLocation();

  const openEditor = () => navigate(path(materialPath(campaignId, 'gm', section, kind, item.id)), {
    state: { materialEditRequested: true, materialId: item.id, materialKind: kind },
  });
  const actions = mode === 'gm' && canWrite
    ? <IconButton icon="edit" title="Редактировать" ariaLabel={`Редактировать: ${item.title}`} size="small" variant="ghost" onClick={openEditor} />
    : undefined;
  const detailPath = path(materialPath(campaignId, mode, section, kind, item.id));
  const active = compact && location.pathname === detailPath;
  const tags = item.tags.map((label, index) => ({ key: `${index}:${label}`, label }));

  return <NavigationListItem
    accented={mode === 'gm' && item.isPublished}
    title={item.title}
    description={compact ? undefined : item.description}
    tags={compact ? undefined : tags}
    to={detailPath}
    active={active}
    className={compact ? shellStyles.navigatorItem : undefined}
    actions={actions}
  />;
};

export default World;
