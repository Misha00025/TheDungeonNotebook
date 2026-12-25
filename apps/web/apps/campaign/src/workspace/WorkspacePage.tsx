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
import { CampaignPageBinding } from './CampaignPageBinding';
import type { CampaignPageInstance, CampaignPageExitReason, ResultCampaignPage, ResultlessCampaignPage } from './CampaignPage';
import { createCampaignPageInstance } from './CampaignPage';
import type { WorldMaterial, WorldMaterialBody } from './types';
import type { DefinitionCreate } from './types';
import type { JournalRecord } from './types';
import type { PresentationSurface } from './presentationModel';

type MaterialCreateResult = { readonly material: WorldMaterial; readonly body?: WorldMaterialBody };
type ViewCreateResult = { readonly created: DefinitionCreate; readonly surface: PresentationSurface };
type JournalCreateResult = JournalRecord | undefined;

export type { WorkspacePageRequest } from './WorkspacePageRequest';
export { workspacePageKey, workspacePageTitle };

export type WorkspacePageProps = {
  campaignId: number;
  mode: WorkspaceMode;
  request: WorkspacePageRequest;
  title?: string;
  onTitleResolved?: (title: string) => void;
  openPage: WorkspacePageOpen;
  closePage: () => void;
  instance?: CampaignPageInstance;
  requestExit?: (reason: CampaignPageExitReason) => Promise<'stayed' | 'left'>;
  isCurrent?: () => boolean;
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
  title,
  onTitleResolved,
  openPage,
  closePage,
  instance: suppliedInstance,
  requestExit: suppliedRequestExit,
  isCurrent,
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
  const [fallbackInstance] = React.useState(createCampaignPageInstance);
  const instance = suppliedInstance ?? fallbackInstance;
  const requestExit: (reason: CampaignPageExitReason) => Promise<'stayed' | 'left'> = suppliedRequestExit ?? (async () => {
    closePage();
    return 'left';
  });

  if (!isWorkspacePageRequestAllowed(request, mode)) return null;

  const renderPage = () => (() => {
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
          onClosePage={() => { void requestExit('back'); }}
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
          onBack={() => { void requestExit('back'); }}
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
      case 'view-create':
      case 'journal-create':
        return null;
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
          onClose={() => { void requestExit('back'); }}
          onTitleResolved={onTitleResolved}
        />;
      case 'templates':
        return <TemplatesPage campaignId={campaignId} />;
      case 'formulas':
        return <FormulasPage campaignId={campaignId} />;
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
          closePage={() => { void requestExit('back'); }}
          onTitleResolved={onTitleResolved}
        />;
      case 'journal-record':
        return <JournalRecordPage
          campaignId={campaignId}
          sessionKey={sessionKey}
          mode={mode}
          recordId={request.recordId}
          onClose={() => { void requestExit('back'); }}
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

  const descriptor = { key: workspacePageKey(campaignId, request), title: title ?? workspacePageTitle(request) };
  let pageBinding: React.ReactElement;
  if (request.type === 'material-create') {
    const page: ResultCampaignPage<{}, {}, MaterialCreateResult> = {
      descriptor, instance, state: {}, commands: {}, resultless: false, requestExit, isCurrent,
      body: reportResult => <WorldCreatePage
        campaignId={campaignId}
        kind={request.kind}
        sessionKey={sessionKey}
        canWrite={canWrite}
        permissionsLoading={Boolean(campaign.permissionsLoading)}
        onCancel={() => { void requestExit('cancel'); }}
        onCreated={(material, body) => reportResult({ material, body })}
      />,
      continuation: result => {
        publishMaterialCreated({ ref: { campaignId: result.material.campaignId, kind: result.material.kind, materialId: result.material.id } });
        openPage({ type: 'material', kind: request.kind, materialId: result.material.id, title: result.material.title, seedMaterial: result.material, seedBody: result.body });
        void requestExit('close');
      },
    };
    pageBinding = <CampaignPageBinding page={page} />;
  } else if (request.type === 'view-create') {
    const page: ResultCampaignPage<{}, {}, ViewCreateResult> = {
      descriptor, instance, state: {}, commands: {}, resultless: false, requestExit, isCurrent,
      body: reportResult => <ViewCreatePage
        campaignId={campaignId}
        onCancel={() => { void requestExit('cancel'); }}
        onCreated={(created, surface) => reportResult({ created, surface })}
      />,
      continuation: result => {
        openPage({ type: 'view', viewId: result.created.id, title: result.created.name, initialSurface: result.surface, createdInWorkspace: true });
        void requestExit('close');
      },
    };
    pageBinding = <CampaignPageBinding page={page} />;
  } else if (request.type === 'journal-create') {
    const page: ResultCampaignPage<{}, {}, JournalCreateResult> = {
      descriptor, instance, state: {}, commands: {}, resultless: false, requestExit, isCurrent,
      body: reportResult => <JournalCreatePage
        campaignId={campaignId}
        kind={request.kind}
        onCancel={() => { void requestExit('cancel'); }}
        onCreated={reportResult}
      />,
      continuation: result => {
        void requestExit('close').then(exit => {
          if (exit === 'left' && result) openPage({ type: 'journal-record', recordId: result.id, title: result.title });
        });
      },
    };
    pageBinding = <CampaignPageBinding page={page} />;
  } else {
    const page: ResultlessCampaignPage<{}, {}> = {
      descriptor, instance, state: {}, commands: {}, resultless: true, requestExit, isCurrent, body: renderPage(),
    };
    pageBinding = <CampaignPageBinding page={page} />;
  }

  return ((request.type === 'material' || request.type === 'catalog-entry') && Boolean(renderMaterialHost))
    ? pageBinding
    : <section className={styles.page} aria-label={request.type === 'bestiary-creature' ? 'Существо' : workspacePageTitle(request)}>{pageBinding}</section>;
}
