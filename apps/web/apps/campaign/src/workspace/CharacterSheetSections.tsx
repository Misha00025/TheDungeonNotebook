import React from 'react';
import { useParams } from 'react-router-dom';
import { PageHeader } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import Templates from './Templates';
import Formulas from './Formulas';
import Views from './Views';
import { CampaignTabbedScreen, tabRoutes } from './TabbedScreen';
import type { CampaignTab } from './TabbedScreen';

export const characterSheetSectionTabs: CampaignTab[] = [
  { id: 'templates', label: 'Шаблон', path: 'templates', element: <Templates /> },
  { id: 'formulas', label: 'Формулы', path: 'formulas', element: <Formulas /> },
  { id: 'views', label: 'Представления', path: 'views', element: <Views /> },
];

export const characterSheetSectionRouteElements = () => tabRoutes(characterSheetSectionTabs);

const CharacterSheetSections: React.FC = () => {
  const { groupId = '' } = useParams();
  const { path } = useWorkspace();

  return <CampaignTabbedScreen
    renderHeader={actions => <PageHeader title="Лист персонажа" actions={actions} />}
    basePath={path(`/${groupId}/gm/character-sheet`)}
    ariaLabel="Разделы листа персонажа"
    tabs={characterSheetSectionTabs}
  />;
};

export default CharacterSheetSections;
