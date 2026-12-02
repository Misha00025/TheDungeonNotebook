import React from 'react';
import { useParams } from 'react-router-dom';
import { PageHeader } from '@tdn/shared';
import { useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';
import { materialTab } from './World';
import Templates from './Templates';
import Formulas from './Formulas';
import Views from './Views';

export const systemSectionTabs = (mode: 'gm' | 'player'): CampaignTab[] => [
  materialTab('rules', 'system', mode),
  ...(mode === 'gm' ? [
    { id: 'templates', label: 'Шаблон', path: 'templates', element: <Templates /> },
    { id: 'formulas', label: 'Формулы', path: 'formulas', element: <Formulas /> },
    { id: 'views', label: 'Представления', path: 'views', element: <Views /> },
  ] : []),
];

export const systemSectionRouteElements = (mode: 'gm' | 'player') => tabRoutes(systemSectionTabs(mode));

const SystemSections: React.FC = () => {
  const { groupId = '' } = useParams();
  const { mode } = useCampaignWorkspace();
  const { path } = useWorkspace();
  return <CampaignTabbedScreen
    renderHeader={actions => <PageHeader title="Система" actions={actions} />}
    basePath={path(`/${groupId}/${mode}/system`)}
    ariaLabel="Разделы системы"
    tabs={systemSectionTabs(mode)}
  />;
};

export default SystemSections;
