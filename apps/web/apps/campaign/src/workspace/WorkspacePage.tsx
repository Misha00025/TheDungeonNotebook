import React from 'react';
import { CharactersPage, PlayerCharactersPage } from './Characters';
import CampaignOverview from './CampaignOverview';
import CharacterSheet from './CharacterSheet';
import { CatalogEntryPage } from './Catalog';
import { CampaignSettingsPage } from './CampaignSettings';
import { LegacyExportDiscoveryPage } from './LegacyExportDiscovery';
import { MembersPageRoute } from './Members';
import { FormulasPage } from './Formulas';
import { TemplatesPage } from './Templates';
import { ViewAssignmentsPage, ViewCreatePage, ViewEditorPage } from './Views';
import { WorldCreatePage } from './World';
import { WorldMaterialDetail } from './WorldManagement';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { hasWorkspaceEditIntent, workspacePageKey, workspacePageTitle } from './WorkspacePageRequest';
import { isWorkspacePageRequestAllowed } from './WorkspacePageRequest';
import type { WorkspaceMode, WorkspacePageOpen, WorkspacePageRequest } from './WorkspacePageRequest';
import type { WorldMaterialRef } from './WorldMaterialRef';
import { playerSelectionKey } from './PlayerCharacterChooser';
import CopyResourceLinkAction from './CopyResourceLinkAction';
import { resourceLinkForRequest } from '../ResourceLink';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { StatePanel } from './CampaignSheetUI';
import BestiaryCreatureSheet from './BestiaryCreatureSheet';
import { JournalCalendarPage } from './JournalCalendar';
import { JournalCreatePage, JournalPage, JournalRecordPage } from './Journal';
import { JournalStatusesPage } from './JournalStatuses';
import type { WorkspaceEditIntentRequest } from './WorkspacePageRequest';
import type { MaterialDetailHost } from './MaterialDetailPage';
import styles from './WorkspacePage.module.css';

export type { WorkspacePageRequest } from './WorkspacePageRequest';
export { workspacePageKey, workspacePageTitle };

export type WorkspacePageProps = {
  campaignId: number;
  mode: WorkspaceMode;
  request: WorkspacePageRequest;
  onTitleResolved?: (title: string) => void;
  openPage: WorkspacePageOpen;
  closePage: () => void;
  leaveCampaign: () => void;
  onEditIntentConsumed?: (request: WorkspaceEditIntentRequest) => void;
  disableMountAutoSelection?: boolean;
  hidePageBack?: boolean;
  renderMaterialHost?: MaterialDetailHost;
  playerMainSheet?: boolean;
};

export function WorkspacePage({
  campaignId,
  mode,
  request,
  onTitleResolved,
  openPage,
  closePage,
  leaveCampaign,
  onEditIntentConsumed,
  disableMountAutoSelection,
  hidePageBack = false,
  renderMaterialHost,
  playerMainSheet = false,
}: WorkspacePageProps) {
  const { sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { publishMaterialCreated } = useMaterialMetadataChanges();
  const canWrite = mode === 'gm' && campaign.permissions.canWrite && !campaign.permissionsLoading;
  const resourceLink = resourceLinkForRequest(request);
  const shareAction = resourceLink ? <CopyResourceLinkAction campaignId={campaignId} resource={resourceLink} /> : undefined;
  const consumeEditIntent = (target: WorkspacePageRequest) =>
    hasWorkspaceEditIntent(target) ? () => onEditIntentConsumed?.(target) : undefined;

  if (!isWorkspacePageRequestAllowed(request, mode)) return null;

  const page = (() => {
    switch (request.type) {
      case 'overview':
        return <CampaignOverview openPage={openPage} />;
      case 'characters':
        return <CharactersPage
          campaignId={campaignId}
          compact={request.compact}
          worldTab={request.list === 'world'}
          onOpenCharacter={(characterId, title) => openPage({ type: 'character', characterId, title })}
        />;
      case 'player-character-entry':
        return <PlayerCharactersPage campaignId={campaignId} disableMountAutoSelection={disableMountAutoSelection} onSelectCharacter={(characterId, title) => {
          window.localStorage.setItem(playerSelectionKey(sessionKey, campaignId), characterId);
          openPage({ type: 'character', characterId, title });
        }} />;
      case 'character':
        return <CharacterSheet
          campaignId={campaignId}
          mode={mode}
          characterId={request.characterId}
          shareAction={shareAction}
          playerMainSheet={mode === 'player' && playerMainSheet}
          hidePageBack={hidePageBack}
          onChoosePlayerCharacter={(characterId, title) => {
            window.localStorage.setItem(playerSelectionKey(sessionKey, campaignId), characterId);
            openPage({ type: 'character', characterId, title });
          }}
          openPage={openPage}
          onClosePage={closePage}
          initialEditIntent={request.editIntent}
          onEditIntentConsumed={consumeEditIntent(request)}
          onTitleResolved={onTitleResolved}
        />;
      case 'bestiary-creature':
        return canWrite
          ? <BestiaryCreatureSheet
              key={`${sessionKey}:${campaignId}:${request.creatureId}`}
              campaignId={campaignId}
              creatureId={request.creatureId}
              onTitleResolved={onTitleResolved}
              closePage={closePage}
            />
          : campaign.permissionsLoading
            ? <StatePanel kind="loading">Проверка доступа к Бестиарию…</StatePanel>
            : <StatePanel kind="error" title="Доступ к Бестиарию недоступен." />;
      case 'material': {
        const material: WorldMaterialRef = { campaignId, kind: request.kind, materialId: request.materialId };
        const seedCandidate = request.seedMaterial;
        const seedMaterial = mode === 'gm'
          && seedCandidate
          && seedCandidate.campaignId === campaignId
          && seedCandidate.kind === request.kind
          && seedCandidate.id === request.materialId
          ? seedCandidate
          : undefined;
        return <WorldMaterialDetail
          material={material}
          shareAction={shareAction}
          mode={mode}
          scope={`${sessionKey}:${campaignId}:${mode}:${request.kind}`}
          canWrite={canWrite}
          permissionsLoading={Boolean(campaign.permissionsLoading)}
          onBack={closePage}
          hidePageBack={hidePageBack}
          renderMaterialHost={renderMaterialHost}
          initialMaterial={seedMaterial}
          initialBody={seedMaterial ? request.seedBody : undefined}
          editIntent={mode === 'gm' && hasWorkspaceEditIntent(request) ? request.editIntent : undefined}
          onEditIntentConsumed={consumeEditIntent(request)}
          onTitleResolved={onTitleResolved}
        />;
      }
      case 'material-create':
        return <WorldCreatePage
          campaignId={campaignId}
          kind={request.kind}
          sessionKey={sessionKey}
          canWrite={canWrite}
          permissionsLoading={Boolean(campaign.permissionsLoading)}
          onCancel={closePage}
          onCreated={(material, body) => {
            publishMaterialCreated({ ref: { campaignId: material.campaignId, kind: material.kind, materialId: material.id } });
            openPage({ type: 'material', kind: request.kind, materialId: material.id, title: material.title, seedMaterial: material, seedBody: body });
            closePage();
          }}
        />;
      case 'catalog-entry':
        return <CatalogEntryPage
          campaignId={campaignId}
          entryId={request.entryId}
          shareAction={shareAction}
          kind={request.kind}
          mode={mode}
          hidePageBack={hidePageBack}
          renderMaterialHost={renderMaterialHost}
          initialMode="view"
          editIntent={hasWorkspaceEditIntent(request) ? request.editIntent : undefined}
          onEditIntentConsumed={consumeEditIntent(request)}
          onClose={closePage}
          onTitleResolved={onTitleResolved}
        />;
      case 'templates':
        return <TemplatesPage campaignId={campaignId} />;
      case 'formulas':
        return <FormulasPage campaignId={campaignId} />;
      case 'view-create':
        return <ViewCreatePage
          campaignId={campaignId}
          onCancel={closePage}
          onCreated={(created, surface) => {
            openPage({ type: 'view', viewId: created.id, title: created.name, initialSurface: surface, createdInWorkspace: true });
            closePage();
          }}
        />;
      case 'view':
        return <ViewEditorPage campaignId={campaignId} viewId={request.viewId} initialSurface={request.initialSurface} focusSurface={request.focusSurface} onTitleResolved={onTitleResolved} onAssignSavedView={request.createdInWorkspace ? viewKey => openPage({ type: 'view-assignments', editIntent: { token: crypto.randomUUID(), viewKey } }) : undefined} />;
      case 'view-assignments':
        return <ViewAssignmentsPage
          campaignId={campaignId}
          onEditView={(viewId, surface) => openPage({ type: 'view', viewId, focusSurface: surface })}
          editIntent={hasWorkspaceEditIntent(request) ? request.editIntent : undefined}
          onEditIntentConsumed={consumeEditIntent(request)}
        />;
      case 'settings':
        return <CampaignSettingsPage campaignId={campaignId} onDeleted={leaveCampaign} />;
      case 'calendar':
        return <JournalCalendarPage campaignId={campaignId} mode={mode} canWrite={canWrite}
          permissionsLoading={Boolean(campaign.permissionsLoading)} onForbidden={campaign.reloadPermissions} openPage={openPage} />;
      case 'journal':
        return <JournalPage
          campaignId={campaignId}
          mode={mode}
          characterId={request.characterId}
          characterName={request.characterName}
          recordId={request.recordId}
          openPage={openPage}
          closePage={closePage}
          onTitleResolved={onTitleResolved}
        />;
      case 'journal-create':
        return <JournalCreatePage campaignId={campaignId} kind={request.kind} openPage={openPage} closePage={closePage} />;
      case 'journal-record':
        return <JournalRecordPage
          campaignId={campaignId}
          sessionKey={sessionKey}
          mode={mode}
          recordId={request.recordId}
          onClose={closePage}
          onTitleResolved={onTitleResolved}
        />;
      case 'journal-statuses':
        return <JournalStatusesPage />;
      case 'members':
        return <MembersPageRoute campaignId={campaignId} />;
      case 'export':
         return <LegacyExportDiscoveryPage canAnalyze={canWrite} campaignId={campaignId} openPage={openPage} />;
    }
  })();

  return ((request.type === 'material' || request.type === 'catalog-entry') && Boolean(renderMaterialHost))
    ? page
    : <section className={styles.page} aria-label={request.type === 'bestiary-creature' ? 'Существо' : workspacePageTitle(request)}>{page}</section>;
}
