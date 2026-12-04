import React from 'react';
import { Outlet, Route, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { CampaignMobileNavigatorContext, useCampaignWorkspace } from './Shell';
import CatalogBrowser, { CatalogAttributeValuesEditor } from './CatalogBrowser';
import type { CatalogKind } from './catalogTypes';
import { PageHeader } from '@tdn/shared';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import { catalogEntryPath, useCatalogDirectory } from './CatalogDirectory';

export { CatalogAttributeValuesEditor };

const CatalogBody: React.FC<{ kind: CatalogKind }> = ({ kind }) => {
  const { groupId = '' } = useParams();
  const { mode, permissions, permissionsLoading, reloadPermissions } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const canManage = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  return <CatalogBrowser key={`${campaignId}:${mode}:${kind}`} campaignId={campaignId} kind={kind} audience={mode} canManage={canManage} permissionsPending={permissionsLoading} onForbidden={reloadPermissions} />;
};

export const catalogTabs: CampaignTab[] = [
  { id: 'items', label: 'Предметы', path: 'items', element: <CatalogBody kind="Item" /> },
  { id: 'skills', label: 'Навыки', path: 'skills', element: <CatalogBody kind="Skill" /> },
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

const LegacyCatalogCategory: React.FC = () => null;
export const CatalogRoute: React.FC = () => <Outlet />;

export const catalogRouteElements = () => [
  <Route key="catalog-items-compat" path="items" element={<LegacyCatalogCategory />} />,
  <Route key="catalog-skills-compat" path="skills" element={<LegacyCatalogCategory />} />,
];

export { catalogEntryPath };

const CatalogEntryPage: React.FC<{ kind: CatalogKind; mode: 'gm' | 'player' }> = ({ kind, mode }) => {
  const { groupId = '', entryId = '' } = useParams();
  const location = useLocation();
  const { path, navigate, sessionKey } = useWorkspace();
  const { permissions, permissionsLoading, reloadPermissions } = useCampaignWorkspace();
  const hidePageBack = React.useContext(CampaignMobileNavigatorContext);
  const campaignId = Number(groupId);
  const directory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:${kind}`, campaignId, kind });
  const canAdmin = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  const listPath = path(`/${groupId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}`);
  return <CatalogDefinitionEditor
    key={`${sessionKey}:${campaignId}:${mode}:${kind}:${entryId}`}
    campaignId={campaignId}
    entryId={entryId}
    initialKind={kind}
    initialMode={new URLSearchParams(location.search).get('edit') === '1' ? 'edit' : 'view'}
    canAdmin={canAdmin}
    audience={mode}
    permissionsPending={permissionsLoading}
    presentation="page"
    hidePageBack={hidePageBack}
    onClose={() => navigate(listPath)}
    onSaved={directory.acceptMetadata}
    onForbidden={reloadPermissions}
  />;
};

export const catalogEntryRouteElements = (mode: 'gm' | 'player') => [
  <Route key={`${mode}-catalog-item-entry`} path="items/:entryId" element={<CatalogEntryPage kind="Item" mode={mode} />} />,
  <Route key={`${mode}-catalog-skill-entry`} path="skills/:entryId" element={<CatalogEntryPage kind="Skill" mode={mode} />} />,
];

const CatalogStandalone: React.FC<{ kind?: CatalogKind }> = ({ kind = 'Item' }) => {
  return <CatalogScreen content={<CatalogBody kind={kind} />} />;
};

export default CatalogStandalone;
