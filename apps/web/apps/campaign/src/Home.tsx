import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { RemoteAuthProvider, useAuth } from '@tdn/shared';
import type { HubRemoteProps } from '@tdn/shared';
import { DirtyProvider, useAcceptedLocation, WorkspaceProvider } from './workspace/Workspace';
import Dashboard from './pages/Dashboard';

const HomeRoutes: React.FC = () => {
  const accepted = useAcceptedLocation();
  return <Routes location={accepted}><Route index element={<Dashboard />} /><Route path="*" element={<Dashboard />} /></Routes>;
};

const HomeContent: React.FC<{ onNavigationGuardChange?: HubRemoteProps['onNavigationGuardChange'] }> = ({ onNavigationGuardChange }) => {
  const { authenticated, userId } = useAuth();
  if (!authenticated) return null;
  return <WorkspaceProvider key={String(userId)} mountPath="/groups"><DirtyProvider onNavigationGuardChange={onNavigationGuardChange}><HomeRoutes /></DirtyProvider></WorkspaceProvider>;
};
const Home: React.FC<HubRemoteProps> = ({ auth, onNavigationGuardChange }) => <RemoteAuthProvider auth={auth}><HomeContent onNavigationGuardChange={onNavigationGuardChange} /></RemoteAuthProvider>;
export default Home;
