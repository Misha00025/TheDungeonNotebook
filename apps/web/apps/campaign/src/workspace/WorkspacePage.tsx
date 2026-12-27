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
import type { DocumentPageHost } from './DocumentPage';
import styles from './WorkspacePage.module.css';
import { CampaignPageBinding } from './CampaignPageBinding';
import type { CampaignPageInstance, CampaignPageExitReason, ResultCampaignPage, ResultlessCampaignPage } from './CampaignPage';
import { createCampaignPageInstance } from './CampaignPage';
import type { WorldMaterial, WorldMaterialBody } from './types';
import type { JournalRecord } from './types';
import type { PresentationSurface } from './presentationModel';

type MaterialCreateResult = { readonly material: WorldMaterial; readonly body?: WorldMaterialBody };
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
  instance?: CampaignPageInstance;
  requestExit?: (reason: CampaignPageExitReason) => Promise<'stayed' | 'left'>;
  isCurrent?: () => boolean;
  leaveCampaign: () => void;
  onEditIntentConsumed?: (request: WorkspaceEditIntentRequest) => void;
  disableMountAutoSelection?: boolean;
  hidePageBack?: boolean;
  renderMaterialHost?: DocumentPageHost;
  playerMainSheet?: boolean;
  onDefinitionSaved?: (operationKey?: string) => void;
};

export function WorkspacePage({
  campaignId,
  mode,
  request,
  title,
  onTitleResolved,
  openPage,
  instance: suppliedInstance,
  requestExit: suppliedRequestExit,
  isCurrent,
  leaveCampaign,
  onEditIntentConsumed,
  disableMountAutoSelection,
  hidePageBack = false,
  renderMaterialHost,
  playerMainSheet = false,
  onDefinitionSaved,
}: WorkspacePageProps) {
  const { sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { publishMaterialCreated } = useMaterialMetadataChanges();
  const canWrite = mode === 'gm' && campaign.permissions.canWrite && !campaign.permissionsLoading;
  const [fallbackInstance] = React.useState(createCampaignPageInstance);
  const instance = suppliedInstance ?? fallbackInstance;

  if (!isWorkspacePageRequestAllowed(request, mode)) return null;

  const pageState = { campaignId, mode, request, sessionKey, canWrite, permissionsLoading: Boolean(campaign.permissionsLoading), playerMainSheet, hidePageBack, disableMountAutoSelection, renderMaterialHost };
  const pageCommands = { openPage, leaveCampaign, onTitleResolved, onEditIntentConsumed, reloadPermissions: campaign.reloadPermissions, onDefinitionSaved };
  const renderPage = ({ state, commands, requestExit }: { state: typeof pageState; commands: typeof pageCommands; requestExit: NonNullable<WorkspacePageProps['requestExit']> }) => {
    const { campaignId, mode, request, sessionKey, canWrite, permissionsLoading, playerMainSheet, hidePageBack, disableMountAutoSelection, renderMaterialHost } = state;
    const { openPage, leaveCampaign, onTitleResolved, onEditIntentConsumed, reloadPermissions, onDefinitionSaved } = commands;
    const resourceLink = resourceLinkForRequest(request);
    const shareAction = resourceLink ? <CopyResourceLinkAction campaignId={campaignId} resource={resourceLink} /> : undefined;
    const consumeEditIntent = (target: WorkspacePageRequest) =>
      hasWorkspaceEditIntent(target) ? () => onEditIntentConsumed?.(target) : undefined;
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
            : permissionsLoading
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
          permissionsLoading={permissionsLoading}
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
          onDefinitionSaved={onDefinitionSaved}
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
          permissionsLoading={permissionsLoading} onForbidden={reloadPermissions} openPage={openPage} />;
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
          renderHost={renderMaterialHost}
        />;
      case 'journal-record':
        return <JournalRecordPage
          campaignId={campaignId}
          sessionKey={sessionKey}
          mode={mode}
          recordId={request.recordId}
          onClose={() => { void requestExit('back'); }}
          onTitleResolved={onTitleResolved}
          renderHost={renderMaterialHost}
        />;
      case 'journal-statuses':
        return <JournalStatusesPage />;
      case 'members':
        return <MembersPageRoute campaignId={campaignId} />;
      case 'export':
         return <LegacyExportDiscoveryPage canAnalyze={canWrite} campaignId={campaignId} openPage={openPage} />;
    }
  };

  const descriptor = { key: workspacePageKey(campaignId, request), title: title ?? workspacePageTitle(request) };
  if (request.type === 'view-create') {
    if (!suppliedRequestExit || !isCurrent) return null;
    return <section className={styles.page} aria-label={workspacePageTitle(request)}>
      <ViewCreatePage
        campaignId={campaignId}
        host={{ descriptor, instance, isCurrent, requestExit: suppliedRequestExit }}
        onCreated={(created, surface, boundExit) => {
          openPage({ type: 'view', viewId: created.id, title: created.name, initialSurface: surface, createdInWorkspace: true });
          void boundExit('close');
        }}
      />
    </section>;
  }
  let pageBinding: React.ReactElement;
  if (request.type === 'material-create') {
    const page: ResultCampaignPage<{ campaignId: number; kind: typeof request.kind; sessionKey: string; canWrite: boolean; permissionsLoading: boolean }, { publishMaterialCreated: typeof publishMaterialCreated; openPage: typeof openPage }, MaterialCreateResult> = {
      descriptor, instance, state: { campaignId, kind: request.kind, sessionKey, canWrite, permissionsLoading: Boolean(campaign.permissionsLoading) }, commands: { publishMaterialCreated, openPage }, resultless: false, requestExit: suppliedRequestExit, isCurrent,
      bindBody: ({ state, reportResult, requestExit }) => <WorldCreatePage
        campaignId={state.campaignId}
        kind={state.kind}
        sessionKey={state.sessionKey}
        canWrite={state.canWrite}
        permissionsLoading={state.permissionsLoading}
        onCancel={() => { void requestExit('cancel'); }}
        onCreated={(material, body) => reportResult({ material, body })}
      />,
      continuation: (result, boundExit) => {
        page.commands.publishMaterialCreated({ ref: { campaignId: result.material.campaignId, kind: result.material.kind, materialId: result.material.id } });
        page.commands.openPage({ type: 'material', kind: request.kind, materialId: result.material.id, title: result.material.title, seedMaterial: result.material, seedBody: result.body });
        void boundExit('close');
      },
    };
    pageBinding = <CampaignPageBinding page={page} />;
  } else if (request.type === 'journal-create') {
    const page: ResultCampaignPage<{ campaignId: number; kind: typeof request.kind }, { openPage: typeof openPage }, JournalCreateResult> = {
      descriptor, instance, state: { campaignId, kind: request.kind }, commands: { openPage }, resultless: false, requestExit: suppliedRequestExit, isCurrent,
      bindBody: ({ state, reportResult, requestExit }) => <JournalCreatePage
        campaignId={state.campaignId}
        kind={state.kind}
        onCancel={() => { void requestExit('cancel'); }}
        onCreated={reportResult}
        renderHost={renderMaterialHost}
      />,
      continuation: (result, boundExit) => {
        void boundExit('close').then(exit => {
          if (exit === 'left' && result) page.commands.openPage({ type: 'journal-record', recordId: result.id, title: result.title });
        });
      },
    };
    pageBinding = <CampaignPageBinding page={page} />;
  } else {
    const page: ResultlessCampaignPage<typeof pageState, typeof pageCommands> = {
      descriptor, instance, state: pageState, commands: pageCommands, resultless: true, requestExit: suppliedRequestExit, isCurrent,
      bindBody: inputs => renderPage(inputs),
    };
    pageBinding = <CampaignPageBinding page={page} />;
  }

  const hostedDocument = request.type === 'material'
    || request.type === 'catalog-entry'
    || request.type === 'journal' && Boolean(request.recordId)
    || request.type === 'journal-record'
    || request.type === 'journal-create';
  return (hostedDocument && Boolean(renderMaterialHost))
    ? pageBinding
    : <section className={styles.page} aria-label={request.type === 'bestiary-creature' ? 'Существо' : workspacePageTitle(request)}>{pageBinding}</section>;
}
