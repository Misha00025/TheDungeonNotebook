import React, { useContext, useEffect, useState } from 'react';
import { Link, Outlet, Route, useLocation, useParams } from 'react-router-dom';
import { IconButton, List, NavigationListItem, PageHeader, SearchableCardList, SearchToolbar, StatePanel } from '@tdn/shared';
import type { CollectionCardTool } from '@tdn/shared';
import { CampaignLocationNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import { CharactersPage } from './Characters';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import type { MaterialKind, WorldKind, WorldMaterial, WorldMaterialBody } from './types';
import { materialLabels } from './materialLabels';
import { CreateWorldMaterialPage, WorldErrorPanel, WorldMaterialDetail } from './WorldManagement';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import styles from './World.module.css';
import shellStyles from './Shell.module.css';
import { materialPath } from './WorldMaterialRef';
import type { WorldMaterialRef, WorldMaterialSection } from './WorldMaterialRef';
import MaterialSearchLayout from './MaterialSearchLayout';
import { worldMaterialEntry } from './WorldMaterialCollection';
export { campaignWorkspacePath, materialPath } from './WorldMaterialRef';

type MaterialRouteState = {
  material?: WorldMaterial;
  materialBody?: WorldMaterialBody;
  materialEditRequested?: boolean;
  materialId?: string;
  materialKind?: MaterialKind;
  materialReturnSearch?: string;
};

const worldKinds: WorldKind[] = ['lore', 'locations', 'organizations'];
type MaterialSection = WorldMaterialSection;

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

const WorldContent: React.FC<{ campaignId: number; mode: 'gm' | 'player'; kind: MaterialKind; section: MaterialSection; materialId?: string; initialMaterial?: WorldMaterial; initialBody?: WorldMaterialBody; initialSearch?: string; createdMaterial?: WorldMaterial; initialEditRequested?: boolean; onEditIntentConsumed?: () => void; onBack: () => void; onCreate: (search: string) => void }> = ({ campaignId, mode, kind, section, materialId, initialMaterial, initialBody, initialSearch = '', createdMaterial, initialEditRequested = false, onEditIntentConsumed, onBack, onCreate }) => {
  const { path, sessionKey, navigate } = useWorkspace();
  const { permissions, permissionsLoading = false } = useCampaignWorkspace();
  const locationsNavigatorActive = useContext(CampaignLocationNavigatorContext);
  const campaignNavigatorActive = useContext(CampaignNavigatorContext);
  const scope = `${sessionKey}:${campaignId}:${mode}:${kind}`;
  const canWrite = mode === 'gm' && permissions.canWrite && !permissionsLoading;
  useEffect(() => { if (initialEditRequested) onEditIntentConsumed?.(); }, [initialEditRequested, onEditIntentConsumed]);

  return materialId === undefined
      ? section === 'world' && (campaignNavigatorActive || kind === 'locations' && locationsNavigatorActive)
        ? null
        : <WorldList key={`${scope}:list`} campaignId={campaignId} kind={kind} section={section} mode={mode} scope={scope} canWrite={canWrite} permissionsLoading={permissionsLoading} initialSearch={initialSearch} createdMaterial={createdMaterial} onCreate={onCreate} activeMaterialId={materialId} itemPath={id => path(materialPath(campaignId, mode, section, kind, id))} editMaterial={id => navigate(path(materialPath(campaignId, 'gm', section, kind, id)), { state: { materialEditRequested: true, materialId: id, materialKind: kind } })} />
      : <WorldMaterialDetail
          material={{ campaignId, kind, materialId }}
          mode={mode}
          scope={scope}
          canWrite={canWrite}
          permissionsLoading={permissionsLoading}
          onBack={onBack}
          initialMaterial={initialMaterial}
          initialBody={initialBody}
          initialEditRequested={initialEditRequested && canWrite}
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
  const campaignId = Number(groupId);
  const returnSearch = typeof state?.materialReturnSearch === 'string' ? state.materialReturnSearch : '';
  const returned = state?.material;
  const returnedMaterial = returned && returned.campaignId === campaignId && returned.kind === kind ? returned : undefined;
  const hasEditIntent = Boolean(materialId && mode === 'gm' && state?.materialEditRequested && state.materialId === materialId && state.materialKind === kind);
  const { path, navigate } = useWorkspace();
  const detailPath = path(materialPath(campaignId, mode, section, kind, materialId ?? ''));
  const onEditIntentConsumed = () => {
    if (!hasEditIntent || !materialId) return;
    const remainingState = { ...(state ?? {}) };
    delete remainingState.materialEditRequested; delete remainingState.materialId; delete remainingState.materialKind;
    navigate(detailPath, { replace: true, state: Object.keys(remainingState).length ? remainingState : null });
  };
  return <WorldContent key={`${sessionKey}:${groupId}:${mode}:${kind}:${materialId ?? ''}`} campaignId={campaignId} mode={mode} kind={kind} section={section} materialId={materialId} initialMaterial={initialMaterial} initialBody={initialBody} initialSearch={returnSearch} createdMaterial={returnedMaterial} initialEditRequested={hasEditIntent} onEditIntentConsumed={onEditIntentConsumed} onBack={() => navigate(path(materialPath(campaignId, mode, section, kind)))} onCreate={search => navigate(path(`${materialPath(campaignId, 'gm', section, kind)}/new`), { state: { materialReturnSearch: search } })} />;
};

export const WorldCharactersPage: React.FC = () => {
  const { groupId = '' } = useParams();
  return <WorldCharactersContent campaignId={Number(groupId)} />;
};

const WorldCharactersContent: React.FC<{ campaignId: number }> = ({ campaignId }) => <CharactersPage campaignId={campaignId} worldTab />;

export const WorldLocationNavigator: React.FC = () => {
  const { groupId = '' } = useParams();
  const location = useLocation();
  const campaignId = Number(groupId);
  const { path, sessionKey, navigate } = useWorkspace();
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
    onCreate={search => navigate(path(`${materialPath(campaignId, 'gm', 'world', 'locations')}/new`), { state: { materialReturnSearch: search } })}
    activePath={location.pathname}
    activeMaterialId={undefined}
    itemPath={id => path(materialPath(campaignId, mode, 'world', 'locations', id))}
    editMaterial={id => navigate(path(materialPath(campaignId, 'gm', 'world', 'locations', id)), { state: { materialEditRequested: true, materialId: id, materialKind: 'locations' } })}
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

export const WorldCreateRoute: React.FC<{ kind: MaterialKind; section: MaterialSection }> = ({ kind, section }) => {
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

export const getWorldTabs = (mode: 'gm' | 'player', campaignId: number): CampaignTab[] => [
  ...worldKinds.map(kind => materialTab(kind, 'world', mode)),
  { id: 'characters', label: 'Персонажи', path: 'characters', element: <WorldCharactersContent campaignId={campaignId} /> },
];

export const worldTabRouteElements = (mode: 'gm' | 'player', campaignId: number) => tabRoutes(getWorldTabs(mode, campaignId));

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
    tabs={getWorldTabs(mode, Number(groupId))}
  />;
};

const World: React.FC<{ kind: WorldKind; materialId?: string; initialMaterial?: WorldMaterial; initialBody?: WorldMaterialBody }> = props => {
  const { groupId = '' } = useParams();
  const { mode } = useCampaignWorkspace();
  const { path, navigate } = useWorkspace();
  const campaignId = Number(groupId);
  return <CampaignTabbedScreen
    renderHeader={(_actions, routeMeta) => <PageHeader title="Мир" subtitle={routeMeta?.headerSubtitle} />}
    basePath={path(`/${groupId}/${mode}/world`)}
    ariaLabel="Разделы мира"
    tabs={getWorldTabs(mode, campaignId)}
    content={<WorldContent {...props} campaignId={campaignId} mode={mode} section="world" onBack={() => navigate(path(materialPath(campaignId, mode, 'world', props.kind)))} onCreate={search => navigate(path(`${materialPath(campaignId, 'gm', 'world', props.kind)}/new`), { state: { materialReturnSearch: search } })} />}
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
  onCreate: (search: string) => void;
  activeMaterialId?: string;
  activePath?: string;
  itemPath: (id: string) => string;
  editMaterial: (id: string) => void;
  createdMaterial?: WorldMaterial;
  compact?: boolean;
  refreshKey?: string;
}> = ({ campaignId, kind, section, mode, scope, canWrite, permissionsLoading, initialSearch, createdMaterial, onCreate, activeMaterialId, activePath, itemPath, editMaterial, compact = false, refreshKey = '' }) => {
  const { api } = useWorkspace();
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
  const searchModel = {
    label: `Поиск: ${materialLabels[kind].tabLabel}`,
    placeholder: `Поиск: ${materialLabels[kind].tabLabel.toLowerCase()}…`,
    query: searchDraft,
    change: changeSearchDraft,
    submit: {
      id: 'apply-search',
      icon: 'search' as const,
      label: `Искать: ${materialLabels[kind].tabLabel}`,
      onClick: applySearch,
    },
  };
  const createTools: CollectionCardTool[] = mode === 'gm' ? [{
    id: 'create',
    icon: 'add',
    label: `Создать: ${materialLabels[kind].createLabel}`,
    variant: 'primary',
    disabled: !canWrite,
    onClick: () => onCreate(search),
  }] : [];
  const collectionState = resource.error && !resource.data
    ? { kind: 'failed' as const, failure: {
        id: 'material-list-failure',
        tone: 'error' as const,
        message: 'Не удалось загрузить список материалов.',
        retry: { id: 'retry-material-list', icon: 'undo' as const, label: 'Повторить загрузку', onClick: resource.reload },
      } }
    : resource.loading && !resource.data
      ? { kind: 'loading' as const, message: `Загрузка ${materialLabels[kind].listLabel}…` }
      : resource.data
        ? entries.length === 0
          ? { kind: search ? 'noMatches' as const : 'empty' as const, message: search ? `${materialLabels[kind].tabLabel} не найдены` : materialLabels[kind].emptyLabel, refreshing: resource.loading }
          : { kind: 'ready' as const, refreshing: resource.loading }
        : { kind: 'loading' as const, message: `Загрузка ${materialLabels[kind].listLabel}…` };
  const feedback = resource.error && resource.data ? [{
    id: 'material-list-refresh-failure',
    tone: 'error' as const,
    message: 'Не удалось обновить список. Показаны ранее загруженные данные.',
    retry: { id: 'retry-material-list', icon: 'undo' as const, label: 'Повторить загрузку', onClick: resource.reload },
  }] : [];
  const listEntries = compact ? [] : entries.map(item => worldMaterialEntry(item, kind, {
    kind: 'link',
    to: itemPath(item.id),
  }, {
    selected: activePath ? activePath === itemPath(item.id) : activeMaterialId === item.id,
    published: mode === 'gm' && item.isPublished,
    tools: mode === 'gm' && canWrite ? [{
      id: 'edit',
      icon: 'edit',
      label: `Редактировать: ${item.title}`,
      onClick: () => editMaterial(item.id),
    }] : [],
  }));

  return <>
    {mode === 'gm' && permissionsLoading && <StatePanel kind="info">Проверяются права записи. Команды управления временно заблокированы.</StatePanel>}
    {mode === 'gm' && !permissionsLoading && !canWrite && <StatePanel kind="info">Право записи недоступно. Команды управления заблокированы.</StatePanel>}
    <MaterialSearchLayout>
    {createdFilterMismatch && <StatePanel kind="info">
      {kind === 'rules' ? 'Правило создано' : 'Материал создан'}, но не соответствует поисковому запросу «{createdFilterMismatch}».
    </StatePanel>}
    {compact
      ? <>
          <SearchToolbar search={searchModel} tools={createTools} />
          {resource.loading && !resource.data && <StatePanel kind="loading">Загрузка {materialLabels[kind].listLabel}…</StatePanel>}
          {resource.loading && resource.data && <StatePanel kind="loading">Обновление списка {materialLabels[kind].listLabel}…</StatePanel>}
          {Boolean(resource.error) && <WorldErrorPanel error={resource.error} onRetry={resource.reload} />}
          {resource.data && entries.length === 0 && <StatePanel kind="empty">{search ? `${materialLabels[kind].tabLabel} не найдены` : materialLabels[kind].emptyLabel}</StatePanel>}
          {entries.length > 0 && <List aria-label={materialLabels[kind].tabLabel} layout="vertical" gap="small" stretch>
            {entries.map(item => <WorldListItem key={item.id} item={item} mode={mode} canWrite={canWrite} active={activePath ? activePath === itemPath(item.id) : activeMaterialId === item.id} to={itemPath(item.id)} onEdit={() => editMaterial(item.id)} />)}
          </List>}
        </>
      : <SearchableCardList collection={{
          id: `${kind}:${scope}`,
          title: materialLabels[kind].tabLabel,
          search: searchModel,
          tools: createTools,
          state: collectionState,
          feedback,
          entries: listEntries,
          groups: [],
        }} />}
    </MaterialSearchLayout>
  </>;
};

const WorldListItem: React.FC<{
  item: WorldMaterial;
  mode: 'gm' | 'player';
  canWrite: boolean;
  active: boolean;
  to: string;
  onEdit: () => void;
}> = ({ item, mode, canWrite, active, to, onEdit }) => {
  const actions = mode === 'gm' && canWrite
    ? <IconButton icon="edit" title="Редактировать" ariaLabel={`Редактировать: ${item.title}`} size="small" variant="ghost" onClick={onEdit} />
    : undefined;
  return <NavigationListItem
    accented={mode === 'gm' && item.isPublished}
    title={item.title}
    to={to}
    active={active}
    compact
    className={shellStyles.navigatorItem}
    actions={actions}
  />;
};

export default World;
