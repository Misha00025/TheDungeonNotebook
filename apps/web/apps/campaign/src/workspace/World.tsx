import React, { useEffect, useId, useState } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { ActionRow, Button, IconButton, Input, List, NavigationListItem, PageHeader, StatePanel, Toolbar } from '@tdn/shared';
import { useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import Characters from './Characters';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import type { WorldKind, WorldMaterial, WorldMaterialBody } from './types';
import { CreateWorldMaterialPage, WorldErrorPanel, WorldMaterialDetail } from './WorldManagement';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import styles from './World.module.css';

type WorldRouteState = {
  worldMaterial?: WorldMaterial;
  worldBody?: WorldMaterialBody;
  worldEditRequested?: boolean;
  worldMaterialId?: string;
  worldKind?: WorldKind;
  worldReturnTag?: string;
};

const worldKinds: WorldKind[] = ['lore', 'locations', 'organizations'];

const WorldNotFound: React.FC = () => {
  const { path } = useWorkspace();
  return <section><h2>Страница не найдена</h2><Link to={path('/')}>К кампаниям</Link></section>;
};

const WorldContent: React.FC<{ kind: WorldKind; materialId?: string; initialMaterial?: WorldMaterial; initialBody?: WorldMaterialBody }> = ({ kind, materialId, initialMaterial, initialBody }) => {
  const { groupId = '' } = useParams();
  const location = useLocation();
  const campaignId = Number(groupId);
  const { path, sessionKey, navigate } = useWorkspace();
  const { mode, permissions, permissionsLoading = false } = useCampaignWorkspace();
  const scope = `${sessionKey}:${campaignId}:${mode}:${kind}`;
  const canWrite = mode === 'gm' && permissions.canWrite && !permissionsLoading;
  const routeState = location.state as WorldRouteState | null;
  const hasEditIntent = Boolean(
    materialId
    && mode === 'gm'
    && routeState?.worldEditRequested
    && routeState.worldMaterialId === materialId
    && routeState.worldKind === kind,
  );
  const initialEditRequested = hasEditIntent && canWrite;

  useEffect(() => {
    if (!hasEditIntent || !materialId) return;
    const remainingState = { ...routeState };
    delete remainingState.worldEditRequested;
    delete remainingState.worldMaterialId;
    delete remainingState.worldKind;
    navigate(path(`/${campaignId}/${mode}/world/${kind}/${encodeURIComponent(materialId)}`), {
      replace: true,
      state: Object.keys(remainingState).length > 0 ? remainingState : null,
    });
  }, [campaignId, hasEditIntent, kind, materialId, mode, navigate, path, routeState]);

  return materialId === undefined
      ? <WorldList key={`${scope}:list`} campaignId={campaignId} kind={kind} mode={mode} scope={scope} canWrite={canWrite} permissionsLoading={permissionsLoading} initialTag={routeState?.worldReturnTag ?? ''} createdMaterial={routeState?.worldMaterial} />
      : <WorldMaterialDetail
          campaignId={campaignId}
          kind={kind}
          mode={mode}
          materialId={materialId}
          scope={scope}
          canWrite={canWrite}
          permissionsLoading={permissionsLoading}
          onBack={() => navigate(path(`/${campaignId}/${mode}/world/${kind}`))}
          initialMaterial={initialMaterial}
          initialBody={initialBody}
          initialEditRequested={initialEditRequested}
        />;
};

const WorldMaterialRoute: React.FC<{ kind: WorldKind }> = ({ kind }) => {
  const { groupId = '', materialId } = useParams();
  const { sessionKey } = useWorkspace();
  const { mode } = useCampaignWorkspace();
  const location = useLocation();
  if (!worldKinds.includes(kind) || materialId === 'new') return <WorldNotFound />;
  const state = location.state as WorldRouteState | null;
  const candidate = state?.worldMaterial;
  const initialMaterial = mode === 'gm'
    && materialId
    && candidate?.id === materialId
    && candidate.campaignId === Number(groupId)
    && candidate.kind === kind
    ? candidate
    : undefined;
  const initialBody = initialMaterial && state?.worldBody ? state.worldBody : undefined;
  return <WorldContent key={`${sessionKey}:${groupId}:${mode}:${kind}:${materialId ?? ''}`} kind={kind} materialId={materialId} initialMaterial={initialMaterial} initialBody={initialBody} />;
};

export const WorldCharactersPage: React.FC = () => <Characters worldTab />;

export const WorldCreatePage: React.FC<{
  campaignId: number;
  kind: WorldKind;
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

const WorldCreateRoute: React.FC<{ kind: WorldKind }> = ({ kind }) => {
  const { groupId = '' } = useParams();
  const { path, navigate, sessionKey } = useWorkspace();
  const { mode, permissions, permissionsLoading = false } = useCampaignWorkspace();
  const location = useLocation();
  if (!worldKinds.includes(kind) || mode !== 'gm') return <WorldNotFound />;
  const campaignId = Number(groupId);
  const returnState = location.state as WorldRouteState | null;
  const returnTag = typeof returnState?.worldReturnTag === 'string' ? returnState.worldReturnTag : '';
  const listPath = path(`/${campaignId}/gm/world/${kind}`);
  const canWrite = permissions.canWrite && !permissionsLoading;
  return <WorldCreatePage
    campaignId={campaignId}
    kind={kind}
    sessionKey={sessionKey}
    canWrite={canWrite}
    permissionsLoading={permissionsLoading}
    onCancel={() => navigate(listPath, { replace: true, state: { worldReturnTag: returnTag } })}
    onCreated={material => navigate(listPath, { replace: true, state: { worldReturnTag: returnTag, worldMaterial: material } })}
  />;
};

export const getWorldTabs = (mode: 'gm' | 'player'): CampaignTab[] => [
  ...worldKinds.map(kind => ({
    id: kind,
    label: kind === 'lore' ? 'Лор' : kind === 'locations' ? 'Локации' : 'Организации',
    path: kind,
    element: <Outlet />,
    children: [
      { path: '', element: <WorldMaterialRoute kind={kind} /> },
      { path: ':materialId', element: <WorldMaterialRoute kind={kind} /> },
      ...(mode === 'gm'
        ? [{ path: 'new', element: <WorldCreateRoute kind={kind} />, headerSubtitle: 'Создание материала' }]
        : []),
    ],
  })),
  { id: 'characters', label: 'Персонажи', path: 'characters', element: <WorldCharactersPage /> },
];

export const worldTabRouteElements = (mode: 'gm' | 'player') => tabRoutes(getWorldTabs(mode));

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
    content={<WorldContent {...props} />}
  />;
};

const WorldList: React.FC<{
  campaignId: number;
  kind: WorldKind;
  mode: 'gm' | 'player';
  scope: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  initialTag: string;
  createdMaterial?: WorldMaterial;
}> = ({ campaignId, kind, mode, scope, canWrite, permissionsLoading, initialTag, createdMaterial }) => {
  const { api, path, navigate } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const tagInputId = useId();
  const [tagDraft, setTagDraft] = useState(initialTag);
  const [tag, setTag] = useState(initialTag);
  const [createdFilterMismatch, setCreatedFilterMismatch] = useState(() =>
    createdMaterial && initialTag && !createdMaterial.tags.includes(initialTag) ? initialTag : '');
  const resource = useResource(`${scope}:list:${tag}`, () => api.listWorldMaterials(campaignId, kind, tag === '' ? undefined : tag));
  const entries = (resource.data ?? []).filter(item => mode !== 'player' || item.isPublished);

  useEffect(() => {
    if (resource.error instanceof CampaignApiError && resource.error.status === 403) reloadPermissions();
  }, [resource.error, reloadPermissions]);

  const clearTagFilter = () => {
    setTagDraft('');
    setTag('');
    setCreatedFilterMismatch('');
  };

  return <>
    {mode === 'gm' && permissionsLoading && <StatePanel kind="info">Проверяются права записи. Команды управления временно заблокированы.</StatePanel>}
    {mode === 'gm' && !permissionsLoading && !canWrite && <StatePanel kind="info">Право записи недоступно. Команды управления заблокированы.</StatePanel>}
    <Toolbar>
      <Input variant="single-line" id={tagInputId} value={tagDraft} onChange={event => setTagDraft(event.target.value)} aria-label="Поиск материалов" placeholder="Поиск…" />
      <ActionRow>
          <Button type="button" size="small" onClick={() => { setTag(tagDraft); setCreatedFilterMismatch(''); }}>Применить</Button>
          <Button type="button" size="small" variant="secondary" onClick={clearTagFilter}>Сбросить</Button>
          {mode === 'gm' && <Button type="button" size="small" disabled={!canWrite} onClick={() => navigate(path(`/${campaignId}/gm/world/${kind}/new`), { state: { worldReturnTag: tag } })}>Создать</Button>}
      </ActionRow>
    </Toolbar>
    {createdFilterMismatch && <StatePanel kind="info" actions={<ActionRow><Button type="button" size="small" onClick={clearTagFilter}>Сбросить фильтр</Button></ActionRow>}>
      Материал создан, но не соответствует активному точному тегу «{createdFilterMismatch}» и поэтому не показан.
    </StatePanel>}
    {resource.loading && !resource.data && <StatePanel kind="loading">Загрузка материалов мира…</StatePanel>}
    {resource.loading && resource.data && <StatePanel kind="loading">Обновление списка материалов мира…</StatePanel>}
    {resource.error && <WorldErrorPanel error={resource.error} onRetry={resource.reload} />}
    {resource.data && entries.length === 0 && <StatePanel kind="empty">Материалы не найдены.</StatePanel>}
    {resource.data && entries.length > 0 && <List aria-label="Материалы мира" layout="vertical" gap="small" stretch>
      {entries.map(item => <WorldListItem key={item.id} item={item} campaignId={campaignId} kind={kind} mode={mode} canWrite={canWrite} />)}
    </List>}
  </>;
};

const WorldListItem: React.FC<{
  item: WorldMaterial;
  campaignId: number;
  kind: WorldKind;
  mode: 'gm' | 'player';
  canWrite: boolean;
}> = ({ item, campaignId, kind, mode, canWrite }) => {
  const { path, navigate } = useWorkspace();

  const openEditor = () => navigate(path(`/${campaignId}/gm/world/${kind}/${encodeURIComponent(item.id)}`), {
    state: { worldEditRequested: true, worldMaterialId: item.id, worldKind: kind },
  });
  const actions = mode === 'gm' && canWrite
    ? <IconButton icon="edit" title="Редактировать" ariaLabel={`Редактировать: ${item.title}`} size="small" variant="ghost" onClick={openEditor} />
    : undefined;
  const detailPath = path(`/${campaignId}/${mode}/world/${kind}/${encodeURIComponent(item.id)}`);
  const tags = item.tags.map((label, index) => ({ key: `${index}:${label}`, label }));

  return <NavigationListItem
    accented={mode === 'gm' && item.isPublished}
    title={item.title}
    description={item.description}
    tags={tags}
    to={detailPath}
    actions={actions}
  />;
};

export default World;
