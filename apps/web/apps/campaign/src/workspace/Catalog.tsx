import React from 'react';
import { useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { CampaignMobileNavigatorContext, useCampaignWorkspace } from './Shell';
import CatalogBrowser, { CatalogAttributeValuesEditor } from './CatalogBrowser';
import type { CatalogKind } from './catalogTypes';
import { PageHeader } from '@tdn/shared';
import { CampaignTabbedScreen } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import { catalogEntryPath, useCatalogDirectory } from './CatalogDirectory';
import type { WorkspaceEditIntent } from './WorkspacePageRequest';
import type { DocumentPageHost } from './DocumentPage';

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

export { catalogEntryPath };

export const CatalogEntryPage: React.FC<{
  campaignId: number;
  entryId: string;
  kind: CatalogKind;
  mode: 'gm' | 'player';
  shareAction?: React.ReactNode;
  hidePageBack?: boolean;
  renderDocumentHost?: DocumentPageHost;
  initialMode: 'view' | 'edit';
  editIntent?: WorkspaceEditIntent;
  onEditIntentConsumed?: (intent: WorkspaceEditIntent) => void;
  onClose: () => void;
  onTitleResolved?: (title: string) => void;
  onDefinitionSaved?: (operationKey?: string) => void;
}> = ({ campaignId, entryId, kind, mode, shareAction, hidePageBack = false, renderDocumentHost, initialMode, editIntent, onEditIntentConsumed, onClose, onTitleResolved, onDefinitionSaved }) => {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading, reloadPermissions } = useCampaignWorkspace();
  const mobileNavigatorHidesPageBack = React.useContext(CampaignMobileNavigatorContext);
  const pageBackHidden = hidePageBack || mobileNavigatorHidesPageBack;
  const directory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:${kind}`, campaignId, kind });
  const canAdmin = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  return <CatalogDefinitionEditor
    key={`${sessionKey}:${campaignId}:${mode}:${kind}:${entryId}`}
    campaignId={campaignId}
    entryId={entryId}
    shareAction={shareAction}
    initialKind={kind}
    initialMode={initialMode}
    editIntent={editIntent}
    onEditIntentConsumed={onEditIntentConsumed}
    canAdmin={canAdmin}
    audience={mode}
    permissionsPending={permissionsLoading}
    presentation="page"
    hidePageBack={pageBackHidden}
    renderDocumentHost={renderDocumentHost}
    onClose={onClose}
    onSaved={(metadata, content, operationKey) => {
      directory.acceptMetadata(metadata, content);
      onDefinitionSaved?.(operationKey);
    }}
    onTitleResolved={onTitleResolved}
    onForbidden={reloadPermissions}
  />;
};

const CatalogStandalone: React.FC<{ kind?: CatalogKind }> = ({ kind = 'Item' }) => {
  return <CatalogScreen content={<CatalogBody kind={kind} />} />;
};

export default CatalogStandalone;
