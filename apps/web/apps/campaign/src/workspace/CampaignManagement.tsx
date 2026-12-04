import React from 'react';
import { Outlet, Route } from 'react-router-dom';
import CampaignSettings from './CampaignSettings';
import Members from './Members';
import LegacyExportDiscovery from './LegacyExportDiscovery';

export const campaignManagementEntries = [
  { id: 'management-general', label: 'Общее', path: 'general' },
  { id: 'management-members', label: 'Участники', path: 'members' },
  { id: 'management-export', label: 'Экспорт', path: 'export' },
] as const;

export const campaignManagementRouteElements = () => <>
  <Route index element={null} />
  <Route path="general" element={<CampaignSettings />} />
  <Route path="members" element={<Members />} />
  <Route path="export" element={<LegacyExportDiscovery />} />
</>;

const CampaignManagement: React.FC = () => <Outlet />;

export default CampaignManagement;
