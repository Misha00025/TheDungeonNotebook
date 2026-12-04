import React from 'react';
import { Outlet, Route } from 'react-router-dom';
import { CampaignMaterialRoute, WorldCreateRoute } from './World';
import Templates from './Templates';
import Formulas from './Formulas';
import { ViewAssignmentsRoute, ViewCreateRoute, ViewEditorRoute } from './Views';
import { viewAssignmentsSegment, viewCollectionSegment, viewCreateSegment } from './ViewDirectory';

type SystemRouteEntry = { id: string; label: string; path: string };

export const systemSectionEntries = (mode: 'gm' | 'player'): SystemRouteEntry[] => [
  { id: 'system-rules', label: 'Правила', path: 'rules' },
  ...(mode === 'gm' ? [
    { id: 'system-templates', label: 'Шаблон', path: 'templates' },
    { id: 'system-formulas', label: 'Формулы', path: 'formulas' },
    { id: 'system-views', label: 'Представления', path: viewCollectionSegment },
  ] : []),
];

export const systemSectionRouteElements = (mode: 'gm' | 'player') => <>
  <Route index element={null} />
  {mode === 'gm' && <>
    <Route path={viewCreateSegment} element={<ViewCreateRoute />} />
    <Route path={viewAssignmentsSegment} element={<ViewAssignmentsRoute />} />
  </>}
  {systemSectionEntries(mode).map(entry => entry.id === 'system-rules'
    ? <Route key={entry.id} path={entry.path}>
      <Route index element={null} />
      <Route path=":materialId" element={<CampaignMaterialRoute kind="rules" section="system" />} />
      {mode === 'gm' && <Route path="new" element={<WorldCreateRoute kind="rules" section="system" />} />}
    </Route>
    : entry.id === 'system-views'
      ? <Route key={entry.id} path={entry.path}>
        <Route index element={null} />
        <Route path=":viewId" element={<ViewEditorRoute />} />
      </Route>
      : <Route key={entry.id} path={entry.path} element={
        entry.id === 'system-templates' ? <Templates />
          : entry.id === 'system-formulas' ? <Formulas />
            : null
      } />)}
</>;

const SystemSections: React.FC = () => <Outlet />;

export default SystemSections;
