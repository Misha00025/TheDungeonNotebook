import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { RemoteAuthProvider, useAuth } from '@tdn/shared';
import type { HubRemoteProps } from '@tdn/shared';
import { DirtyProvider, useAcceptedLocation, WorkspaceProvider } from './workspace/Workspace';
import Dashboard from './pages/Dashboard';
import { CampaignPageBinding } from './workspace/CampaignPageBinding';
import { createCampaignPageInstance } from './workspace/CampaignPage';
import type { ResultlessCampaignPage } from './workspace/CampaignPage';

const DashboardRoutePage: React.FC = () => {
  const [instance] = React.useState(createCampaignPageInstance);
  const page: ResultlessCampaignPage<undefined, undefined> = {
    descriptor: { key: 'campaign-home:dashboard', title: 'Главная' },
    instance,
    resultless: true,
    state: undefined,
    commands: undefined,
    bindBody: () => <Dashboard />,
  };
  return <CampaignPageBinding<undefined, undefined> page={page} />;
};

const HomeRoutes: React.FC = () => {
  const accepted = useAcceptedLocation();
  return <Routes location={accepted}><Route index element={<DashboardRoutePage />} /><Route path="*" element={<DashboardRoutePage />} /></Routes>;
};

const HomeContent: React.FC<{ onNavigationGuardChange?: HubRemoteProps['onNavigationGuardChange'] }> = ({ onNavigationGuardChange }) => {
  const { authenticated, userId } = useAuth();
  if (!authenticated) return null;
  return <WorkspaceProvider key={String(userId)} mountPath="/groups"><DirtyProvider onNavigationGuardChange={onNavigationGuardChange}><HomeRoutes /></DirtyProvider></WorkspaceProvider>;
};
const Home: React.FC<HubRemoteProps> = ({ auth, onNavigationGuardChange }) => <RemoteAuthProvider auth={auth}><HomeContent onNavigationGuardChange={onNavigationGuardChange} /></RemoteAuthProvider>;
export default Home;
