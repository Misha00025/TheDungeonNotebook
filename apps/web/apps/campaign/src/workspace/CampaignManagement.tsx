import React from 'react';
import { useParams } from 'react-router-dom';
import { PageHeader } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import CampaignSettings from './CampaignSettings';
import Members from './Members';
import LegacyExportDiscovery from './LegacyExportDiscovery';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';

export const campaignManagementTabs: CampaignTab[] = [
  { id: 'general', label: 'Общее', path: '', element: <CampaignSettings /> },
  { id: 'members', label: 'Участники', path: 'members', element: <Members /> },
  { id: 'export', label: 'Экспорт', path: 'export', element: <LegacyExportDiscovery /> },
];

export const campaignManagementRouteElements = () => tabRoutes(campaignManagementTabs);

const CampaignManagement: React.FC = () => {
  const { groupId = '' } = useParams();
  const { path } = useWorkspace();

  return <CampaignTabbedScreen
    renderHeader={actions => <PageHeader title="Управление" actions={actions} />}
    basePath={path(`/${groupId}/gm/settings`)}
    ariaLabel="Управление кампанией"
    tabs={campaignManagementTabs}
  />;
};

export default CampaignManagement;
