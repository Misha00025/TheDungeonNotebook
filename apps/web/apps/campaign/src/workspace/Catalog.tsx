import React from 'react';
import { useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import CatalogBrowser, { CatalogAttributeValuesEditor } from './CatalogBrowser';
import type { CatalogKind } from './catalogTypes';
import { PageHeader } from '@tdn/shared';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import { CatalogCreateAction, CatalogCreateProvider } from './CatalogCreate';

export { CatalogAttributeValuesEditor };

const CatalogBody: React.FC<{ kind: CatalogKind }> = ({ kind }) => {
  const { groupId = '' } = useParams();
  const { mode, permissions, permissionsLoading, reloadPermissions } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const canManage = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  return <CatalogBrowser key={`${campaignId}:${mode}:${kind}`} campaignId={campaignId} kind={kind} audience={mode} canManage={canManage} permissionsPending={permissionsLoading} onForbidden={reloadPermissions} />;
};

export const catalogTabs: CampaignTab[] = [
  { id: 'items', label: 'Предметы', path: 'items', scope: CatalogCreateProvider, element: <CatalogBody kind="Item" />, actions: <CatalogCreateAction label="Создать предмет" kind="Item" /> },
  { id: 'skills', label: 'Навыки', path: 'skills', scope: CatalogCreateProvider, element: <CatalogBody kind="Skill" />, actions: <CatalogCreateAction label="Создать навык" kind="Skill" /> },
];

const CatalogScreen: React.FC<{ content?: React.ReactNode }> = ({ content }) => {
  const { groupId = '' } = useParams();
  const { path } = useWorkspace();
  const { mode } = useCampaignWorkspace();
  const basePath = path(`/${groupId}/${mode}/catalog`);
  return <CampaignTabbedScreen
    renderHeader={actions => <PageHeader title="Каталог" subtitle="Предметы и навыки кампании" actions={actions} />}
    ariaLabel="Разделы каталога"
    basePath={basePath}
    tabs={catalogTabs}
    content={content}
  />;
};

export const CatalogRoute: React.FC = () => <CatalogScreen />;

export const catalogRouteElements = () => tabRoutes(catalogTabs);

const CatalogStandalone: React.FC<{ kind?: CatalogKind }> = ({ kind = 'Item' }) => {
  return <CatalogScreen content={<CatalogBody kind={kind} />} />;
};

export default CatalogStandalone;
