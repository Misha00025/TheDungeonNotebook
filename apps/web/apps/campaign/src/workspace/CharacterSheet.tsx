import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Badge, Button, Field, FieldFeedback, FieldSet, IconButton, List, ModalPortal, Notification, PageHeader, StatePanel } from './CampaignSheetUI';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import type { NotificationKind } from '@tdn/shared';
import { useWorkspace, useDirtyDraft, DirtyScopeProvider, useDirtyScope } from './Workspace';
import { CampaignNavigatorContext, useOptionalCampaignWorkspace } from './Shell';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useOptionalCharacterDeletion } from './CharacterDeletion';
import type { CharacterDeletionRef } from './CharacterDeletion';
import { useVisitHistory } from './VisitHistory';
import { useMutation, useResource } from './hooks';
import { CampaignApiError } from './api';
import type { CharacterContentEnvelope, CharacterMetadata, ChoiceOption, ComputedSheet, FieldReference, JsonValue, Permissions, PlayerCharacterScreen, PresentationEnvelope, ResolvedPresentation, Revision, ValueType } from './types';
import { ValueInput, validateFieldValue } from './ValueInput';
import { stringifyJson } from './json';
import { ApiError } from './Feedback';
import CharacterPresentation from './CharacterPresentation';
import PresentationRenderer from './PresentationRenderer';
import PresentationSurfaceFrame from './PresentationSurfaceFrame';
import characterStyles from './CharacterSheet.module.css';
import { normalizeRoots, readPages, surfaceContextKeys, type PresentationTextMode } from './presentationModel';
import { editableBaseFields } from './CharacterPresentation';
import InlineValueEditor from './InlineValueEditor';
import CharacterStatsTable from './CharacterStatsTable';
import CharacterContent from './CharacterContent';
import { CharacterCatalogScope } from './CharacterCatalogContext';
import CharacterCatalogPanel from './CharacterCatalogPanel';
import { PresentationCatalogProvider } from './PresentationCatalog';
import { PlayerCharacterChooser } from './PlayerCharacterChooser';
import { LocalCampaignTabbedScreen } from './TabbedScreen';
import type { LocalCampaignTabItem, LocalCampaignTabGroup } from './TabbedScreen';
import type { WorkspacePageOpen } from './WorkspacePageRequest';
import { SheetCheckbox, SheetInput, SheetSelect, SheetTextarea, sheetFocusClassName } from './CharacterSheetControls';

const importanceLabel: Record<string, string> = { Background: 'Фоновый', Secondary: 'Второстепенный', Key: 'Ключевой' };
type MetadataDraft = { name: string; importance: CharacterMetadata['importance'] };
type FieldFingerprint = { valueType: ValueType; typeRevision: Revision; options: ChoiceOption[]; baselineValue: JsonValue };
type PendingFieldWrite = { value: JsonValue; raw?: string; fingerprint: FieldFingerprint };
type ContentWriter = <T extends { contentRevision: Revision }>(operation: (revision: Revision) => Promise<T>, confirmed: (result: T) => void, refreshComputed?: boolean) => Promise<boolean>;
type PendingCharacterDelete =
  | { kind: 'delete-description'; scope: string; id: string; revision: Revision; warning: string };
const sheetSchemaFingerprint = (value: ComputedSheet) => stringifyJson({ templateContentRevision: value.templateContentRevision, baseFields: value.baseFields.map(field => ({ id: field.id, key: field.key, title: field.title, description: field.description, valueType: field.valueType, typeRevision: field.typeRevision, options: field.options })) });
const fieldFingerprint = (field: ComputedSheet['baseFields'][number]): FieldFingerprint => ({ valueType: field.valueType, typeRevision: field.typeRevision, options: field.options.map(option => ({ optionKey: option.optionKey, title: option.title })), baselineValue: field.effectiveValue });
const sameFingerprint = (left: FieldFingerprint, right: FieldFingerprint) => left.valueType === right.valueType && stringifyJson(left.typeRevision) === stringifyJson(right.typeRevision) && stringifyJson(left.options) === stringifyJson(right.options);

type CharacterSheetProps = {
  campaignId: number;
  characterId: string;
  shareAction?: React.ReactNode;
  mode?: 'gm' | 'player';
  pageKey?: string;
  onChoosePlayerCharacter?: (id: string, title?: string) => void;
  openPage?: WorkspacePageOpen;
  onClosePage?: () => void;
  onOpenCharacter?: (id: string, title: string) => void;
  stats?: boolean;
  variant?: 'sheet' | 'card';
  cardPresentation?: ResolvedPresentation;
  presentationConfig?: PresentationEnvelope;
  initialMetadata?: CharacterMetadata;
  onCardStateChange?: (characterId: string, state: { dirty: boolean; busy: boolean }) => void;
  initialEditIntent?: { token: string };
  onEditIntentConsumed?: () => void;
  onTitleResolved?: (title: string) => void;
  playerMainSheet?: boolean;
  hidePageBack?: boolean;
};

const CharacterSheet: React.FC<CharacterSheetProps> = ({ campaignId, characterId, shareAction, mode = 'player', pageKey, onChoosePlayerCharacter, openPage, onClosePage, onOpenCharacter, variant = 'sheet', cardPresentation, presentationConfig, initialMetadata, onCardStateChange, initialEditIntent, onEditIntentConsumed, onTitleResolved, playerMainSheet = false, hidePageBack = false }) => {
  const campaignNavigatorActive = React.useContext(CampaignNavigatorContext);
  const confirmation = useConfirmation();
  const { publishMetadataChanged } = useMaterialMetadataChanges();
  const characterDeletion = useOptionalCharacterDeletion();
  const { api, sessionKey } = useWorkspace();
  const [selectedTabId, setSelectedTabId] = useState(pageKey);
  const campaignWorkspace = useOptionalCampaignWorkspace();
  const { visitCharacter } = useVisitHistory();
  const gmStatsPage = variant === 'sheet' && mode === 'gm' && selectedTabId === 'all-stats';
  const gmCatalogPage = variant === 'sheet' && mode === 'gm' && (selectedTabId === 'inventory' || selectedTabId === 'skills');
  const contentPage = variant === 'sheet' && selectedTabId === 'content';
  const gmServicePage = gmStatsPage || gmCatalogPage;
  const scope = `${sessionKey}:${campaignId}:${characterId}`;
  const internalContentScope = `${scope}:local-tabs`;
  const isInternalContentDirty = useDirtyScope(internalContentScope);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  useEffect(() => { confirmation.cancel(); }, [scope]);
  const playerScreenMode = variant === 'sheet' && mode === 'player' && !contentPage;
  const isPlayerMainSheet = playerMainSheet && mode === 'player' && variant === 'sheet';
  const playerScreenResource = useResource<PlayerCharacterScreen>(`${scope}:player-screen`, () => api.getPlayerCharacterScreen(campaignId, characterId), playerScreenMode);
  const metadataResource = useResource<CharacterMetadata>(`${scope}:metadata`, () => api.getCharacter(campaignId, characterId), variant === 'sheet' && (mode === 'gm' || contentPage || Boolean(playerScreenResource.error)) || variant === 'card' && !initialMetadata);
  const permissionResource = useResource<Permissions>(`${scope}:character-permissions`, () => api.characterPermissions(campaignId, characterId), !playerScreenMode || Boolean(playerScreenResource.error));
  const sheetResource = useResource<ComputedSheet>(`${scope}:computed-sheet`, () => api.getComputedSheet(campaignId, characterId), !playerScreenMode || Boolean(playerScreenResource.error));
  const playerScreenPermissions = playerScreenResource.data?.permissions;
  const contentAccess = permissionResource.data ?? playerScreenPermissions;
  const characterContentResource = useResource<CharacterContentEnvelope>(`${scope}:character-content`, () => api.getCharacterContent(campaignId, characterId), variant === 'sheet' && Boolean(contentAccess && (contentAccess.canRead || contentAccess.canWrite)));
  const presentationResource = useResource<PresentationEnvelope>(`${scope}:presentation`, () => api.getPresentation(campaignId), variant === 'sheet' && mode === 'gm');
  const [metadata, setMetadata] = useState<CharacterMetadata | undefined>(initialMetadata);
  const [metadataDraft, setMetadataDraft] = useState<MetadataDraft>();
  const [sheet, setSheet] = useState<ComputedSheet>();
  const sheetRef = useRef(sheet);
  const [presentationRefreshKey, setPresentationRefreshKey] = useState(0);
  const [descriptionDraft, setDescriptionDraft] = useState<string>();
  const [characterEditorOpen, setCharacterEditorOpen] = useState(false);
  const [characterEditorStatus, setCharacterEditorStatus] = useState('');
  const [characterEditorBusy, setCharacterEditorBusy] = useState(false);
  const [contentEditing, setContentEditing] = useState(false);
  const [contentDraft, setContentDraft] = useState<string>();
  const [contentServerSnapshot, setContentServerSnapshot] = useState<CharacterContentEnvelope>();
  const [contentCheckError, setContentCheckError] = useState<unknown>();
  const [contentChecking, setContentChecking] = useState(false);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, JsonValue>>({});
  const [rawDrafts, setRawDrafts] = useState<Record<string, string>>({});
  const [fieldFingerprints, setFieldFingerprints] = useState<Record<string, FieldFingerprint>>({});
  const [validity, setValidity] = useState<Record<string, string | undefined>>({});
  const [serverSheetSnapshot, setServerSheetSnapshot] = useState<ComputedSheet>();
  const [pageRefreshConflict, setPageRefreshConflict] = useState(false);
  const [pageVisibleFieldIds, setPageVisibleFieldIds] = useState<string[]>([]);
  const [headerVisibleFieldIds, setHeaderVisibleFieldIds] = useState<string[]>([]);
  const [permissionSnapshot, setPermissionSnapshot] = useState<Pick<Permissions, 'canRead' | 'canWrite'>>();
  const [permissionCheckError, setPermissionCheckError] = useState<unknown>();
  const [permissionDirectVerified, setPermissionDirectVerified] = useState(false);
  const [serverMetadataSnapshot, setServerMetadataSnapshot] = useState<CharacterMetadata>();
  const contentServerSnapshotRef = useRef(contentServerSnapshot);
  const serverSheetSnapshotRef = useRef(serverSheetSnapshot);
  const serverMetadataSnapshotRef = useRef(serverMetadataSnapshot);
  contentServerSnapshotRef.current = contentServerSnapshot;
  serverSheetSnapshotRef.current = serverSheetSnapshot;
  serverMetadataSnapshotRef.current = serverMetadataSnapshot;
  const [presentation, setPresentation] = useState<PresentationEnvelope>();
  const [playerScreen, setPlayerScreen] = useState<PlayerCharacterScreen>();
  const [presentationError, setPresentationError] = useState<unknown>();
  const [resetCounters, setResetCounters] = useState<Record<string, number>>({});
  const descriptionDraftRef = useRef(descriptionDraft);
  descriptionDraftRef.current = descriptionDraft;
  const metadataRef = useRef(metadata);
  metadataRef.current = metadata;
  const metadataDraftRef = useRef(metadataDraft);
  metadataDraftRef.current = metadataDraft;
  const [writeError, setWriteError] = useState<unknown>();
  const [metadataError, setMetadataError] = useState<unknown>();
  const [sheetBlocked, setSheetBlocked] = useState(false);
  const [metadataBlocked, setMetadataBlocked] = useState(false);
  const [snapshotError, setSnapshotError] = useState<unknown>();
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [computedReadError, setComputedReadError] = useState<unknown>();
  const [sheetReadBlocked, setSheetReadBlocked] = useState(false);
  const [computedReadBusy, setComputedReadBusy] = useState(false);
  const [writeStatus, setWriteStatus] = useState('');
  const [writeStatusKind, setWriteStatusKind] = useState<NotificationKind>('success');
  const [writeStatusEvent, setWriteStatusEvent] = useState(0);
  const [pendingDeletion, setPendingDeletion] = useState<PendingCharacterDelete>();
  const consumedEditIntent = useRef('');
  const [contentBusy, setContentBusy] = useState(false);
  const fieldDraftsRef = useRef(fieldDrafts);
  const rawDraftsRef = useRef(rawDrafts);
  const fieldFingerprintsRef = useRef(fieldFingerprints);
  const validityRef = useRef(validity);
  const canWriteRef = useRef(false);
  const blockedRef = useRef(sheetBlocked);
  const processorBusyRef = useRef(false);
  const pendingFieldWritesRef = useRef(new Map<string, PendingFieldWrite>());
  const failedFieldWritesRef = useRef(new Set<string>());
  const runContentRef = useRef<ContentWriter | undefined>(undefined);
  const contentBusyRef = useRef(false);
  const contentRevisionRef = useRef<Revision | undefined>(undefined);
  const contentCheckBusyRef = useRef(false);
  const metadataBusyRef = useRef(false);
  const characterEditorBusyRef = useRef(false);
  const snapshotGenerationRef = useRef(0);
  const snapshotBusyRef = useRef(false);
  const computedReadBusyRef = useRef(false);
  const computedReadGenerationRef = useRef(0);
  const lastPermissionRef = useRef<Pick<Permissions, 'canRead' | 'canWrite'> | undefined>(undefined);
  const initializedRef = useRef(false);
  const hydratedPlayerScreenRef = useRef<PlayerCharacterScreen | undefined>(undefined);
  const recordedCharacter = useRef<string | null>(null);
  const activeRef = useRef(true);
  const refreshBusyRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const refreshAllRef = useRef<(() => void) | undefined>(undefined);
  const updateSheet = (update: (current: ComputedSheet | undefined) => ComputedSheet | undefined) => {
    const next = update(sheetRef.current);
    sheetRef.current = next;
    setSheet(next);
  };
  const syncContentRevision = (revision: Revision) => {
    contentRevisionRef.current = revision;
    updateSheet(current => current ? { ...current, contentRevision: revision } : current);
    if (sheetResource.data) sheetResource.setData({ ...sheetResource.data, contentRevision: revision });
  };
  const stopPendingFields = () => {
    for (const fieldId of pendingFieldWritesRef.current.keys()) failedFieldWritesRef.current.add(fieldId);
    pendingFieldWritesRef.current.clear();
  };
  const hasUnconfirmedDrafts = () => (descriptionDraftRef.current !== undefined && descriptionDraftRef.current !== sheetRef.current?.description) || Object.keys(fieldDraftsRef.current).length > 0 || Object.keys(rawDraftsRef.current).length > 0 || Object.values(validityRef.current).some(Boolean);
  const showWriteStatus = (message: string, kind: NotificationKind = 'success') => { setWriteStatus(message); setWriteStatusKind(kind); setWriteStatusEvent(value => value + 1); };
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  useEffect(() => { setPendingDeletion(undefined); }, [scope]);
  useEffect(() => {
    const screen = playerScreenResource.data;
    if (!screen || screen === hydratedPlayerScreenRef.current) return;
    hydratedPlayerScreenRef.current = screen;
    setPlayerScreen(screen);
    setMetadata(screen.character);
    setServerMetadataSnapshot(undefined);
    setPermissionSnapshot(screen.permissions);
    lastPermissionRef.current = screen.permissions;
    setPermissionCheckError(undefined);
    setPermissionDirectVerified(true);
    setPresentation(screen.presentation);
    setPresentationError(undefined);
    updateSheet(() => screen.computedSheet);
    contentRevisionRef.current = screen.computedSheet.contentRevision;
    initializedRef.current = true;
    setSheetReadBlocked(false);
  }, [playerScreenResource.data]);
  useEffect(() => {
    if (variant === 'card' && initialMetadata) { setMetadata(initialMetadata); return; }
    if (metadataResource.data && !metadataResource.loading && !metadataResource.error) setMetadata(metadataResource.data);
  }, [variant, initialMetadata, metadataResource.data, metadataResource.loading, metadataResource.error]);
  useEffect(() => {
    if (!sheetResource.data || sheetResource.loading || sheetResource.error || initializedRef.current) return;
    initializedRef.current = true;
    updateSheet(() => sheetResource.data);
    contentRevisionRef.current = sheetResource.data.contentRevision;
  }, [sheetResource.data, sheetResource.loading, sheetResource.error]);
  useEffect(() => {
    if (characterContentResource.data && contentRevisionRef.current === undefined) syncContentRevision(characterContentResource.data.contentRevision);
  }, [characterContentResource.data]);
  useEffect(() => {
    const status = sheetResource.error && typeof sheetResource.error === 'object' && 'status' in sheetResource.error ? Number(sheetResource.error.status) : undefined;
    if (status === 403 || status === 404) setSheetReadBlocked(true);
    else if (sheetResource.data && !sheetResource.loading && !sheetResource.error) setSheetReadBlocked(false);
  }, [sheetResource.data, sheetResource.loading, sheetResource.error]);
  useEffect(() => {
    if (permissionResource.loading) { setPermissionDirectVerified(false); return; }
    if (permissionResource.error) {
      setPermissionDirectVerified(false); setPermissionCheckError(permissionResource.error); return;
    }
    if (permissionResource.data) {
      setPermissionSnapshot(permissionResource.data); lastPermissionRef.current = permissionResource.data; setPermissionCheckError(undefined);
      setPermissionDirectVerified(false);
    }
  }, [permissionResource.data, permissionResource.loading, permissionResource.error]);
  useEffect(() => {
    if (variant === 'card') return;
    if (!presentationResource.loading && presentationResource.error) setPresentationError(presentationResource.error);
    if (presentationResource.data && !presentationResource.loading && !presentationResource.error) {
      setPresentation(presentationResource.data); setPresentationError(undefined); setPresentationRefreshKey(value => value + 1);
    }
  }, [variant, presentationResource.data, presentationResource.loading, presentationResource.error]);
  useEffect(() => {
    const identity = `${sessionKey}:${campaignId}:${characterId.toLowerCase()}`;
    const permission = permissionSnapshot ?? permissionResource.data;
    const confirmedMetadata = playerScreenMode ? metadata : metadataResource.data;
    if (variant === 'card' || !confirmedMetadata || (!playerScreenMode && (metadataResource.loading || metadataResource.error)) || !permission || permissionResource.loading || permissionCheckError || (!permission.canRead && !permission.canWrite) || recordedCharacter.current === identity) return;
    recordedCharacter.current = identity;
    visitCharacter(campaignId, characterId);
  }, [variant, playerScreenMode, metadata, sessionKey, campaignId, characterId, metadataResource.data, metadataResource.loading, metadataResource.error, permissionSnapshot, permissionResource.data, permissionResource.loading, permissionCheckError, visitCharacter]);

  const fieldDirty = Object.keys(fieldDrafts).length > 0 || Object.keys(rawDrafts).length > 0;
  const contentBody = characterContentResource.data?.body ?? null;
  const characterPageDirty = Boolean(contentEditing && contentDraft !== undefined && contentDraft !== (contentBody ?? ''));
  const contentDirty = Boolean(
    (descriptionDraft !== undefined && descriptionDraft !== sheet?.description) || fieldDirty ||
    Object.values(validity).some(Boolean)
  );
  const metadataDirty = Boolean(metadata && metadataDraft && (
    metadata.name !== metadataDraft.name || metadata.importance !== metadataDraft.importance
  ));
  const currentPermissions = permissionSnapshot ?? permissionResource.data;
  const permissionError = permissionCheckError ?? (permissionDirectVerified ? undefined : permissionResource.error);
  const contentCanWrite = Boolean(currentPermissions?.canWrite && !permissionError && !permissionResource.loading && !permissionResource.error);
  const contentReadAllowed = Boolean(currentPermissions && !permissionError && (currentPermissions.canRead || currentPermissions.canWrite));
  const contentTabVisible = contentCanWrite || Boolean(characterContentResource.data?.body?.trim());
  const contentStartupReadPending = !contentCanWrite && contentReadAllowed && (characterContentResource.loading || !characterContentResource.data && !characterContentResource.error);
  const contentStartupReadError = !contentCanWrite && contentReadAllowed && Boolean(characterContentResource.error);
  const metadataStatus = metadataResource.error && typeof metadataResource.error === 'object' && 'status' in metadataResource.error ? Number(metadataResource.error.status) : undefined;
  const metadataConfirmed = Boolean(metadata && metadataStatus !== 403 && metadataStatus !== 404);
  const catalogAccessPending = !currentPermissions || permissionResource.loading || Boolean(permissionError) || !metadataConfirmed;
  const catalogCanRead = Boolean(metadataConfirmed && currentPermissions && !permissionError && (currentPermissions.canRead || currentPermissions.canWrite));
  const catalogCanWrite = Boolean(metadataConfirmed && currentPermissions?.canWrite && !catalogAccessPending);
  const sheetStatus = [sheetResource.error, computedReadError, snapshotError].map(error => error && typeof error === 'object' && 'status' in error ? Number(error.status) : undefined);
  const sheetInaccessible = sheetReadBlocked || sheetStatus.some(status => status === 403 || status === 404);
  const editorSheetReady = Boolean(sheet && sheetResource.data && !sheetResource.loading && !sheetResource.error && !sheetInaccessible);
  useEffect(() => {
    if (variant !== 'sheet' || !characterEditorOpen || descriptionDraft !== undefined || !editorSheetReady || !sheet) return;
    setDescriptionDraft(sheet.description);
  }, [variant, characterEditorOpen, descriptionDraft, editorSheetReady, sheet]);
  const permissionPending = !currentPermissions || permissionResource.loading || snapshotBusy || Boolean(permissionError) || Boolean(snapshotError);
  const canWrite = Boolean(currentPermissions?.canWrite && !permissionPending);
  const readAllowed = Boolean(currentPermissions && !permissionError && !snapshotError && !sheetInaccessible && (currentPermissions.canRead || currentPermissions.canWrite));
  const metadataReadAllowed = contentPage ? contentReadAllowed : gmCatalogPage ? catalogCanRead : readAllowed;
  useEffect(() => {
    const sourceLoading = playerScreenMode ? playerScreenResource.loading : metadataResource.loading;
    const sourceError = playerScreenMode ? playerScreenResource.error : metadataResource.error;
    if (variant === 'sheet' && metadata && !sourceLoading && !sourceError && metadataConfirmed && metadataReadAllowed) {
      onTitleResolved?.(metadata.name);
    }
  }, [metadata, metadataConfirmed, metadataReadAllowed, metadataResource.error, metadataResource.loading, onTitleResolved, playerScreenMode, playerScreenResource.error, playerScreenResource.loading, variant]);
  const editorCanWrite = contentPage ? contentCanWrite : canWrite;
  const editorAllowed = Boolean(lastPermissionRef.current?.canWrite && !permissionError && !snapshotError && !sheetInaccessible);
  const pages = useMemo(() => variant === 'sheet' && presentation && !presentationError ? readPages(presentation) : [], [variant, presentation, presentationError]);
  const headerViewKey = variant === 'sheet' && presentation && !presentationError ? presentation.defaults.character_header : undefined;
  const presentationSheet = useMemo(() => sheet ? {
    ...sheet,
    baseFields: sheet.baseFields.map(field => {
      const fingerprint = fieldFingerprints[field.id];
      return Object.prototype.hasOwnProperty.call(fieldDrafts, field.id) && fingerprint && sameFingerprint(fingerprint, fieldFingerprint(field)) ? { ...field, effectiveValue: fieldDrafts[field.id]! } : field;
    }),
  } : undefined, [sheet, fieldDrafts, fieldFingerprints]);
  const cardRoots = useMemo(() => cardPresentation ? normalizeRoots(cardPresentation.viewContent.data.roots) : [], [cardPresentation]);
  const cardViewMatches = Boolean(presentationConfig?.defaults.character_card && cardPresentation?.viewMetadata.key === presentationConfig.defaults.character_card);
  const cardVisibleFieldIds = useMemo(() => sheet && cardViewMatches ? editableBaseFields(cardRoots, sheet) : [], [sheet, cardViewMatches, cardRoots]);
  const cardBusy = contentBusy || computedReadBusy || snapshotBusy;
  useLayoutEffect(() => {
    if (variant !== 'card' || !onCardStateChange) return;
    onCardStateChange(characterId, { dirty: contentDirty, busy: cardBusy });
  }, [variant, characterId, contentDirty, cardBusy, onCardStateChange]);
  useLayoutEffect(() => {
    if (variant !== 'card' || !onCardStateChange) return;
    const notify = onCardStateChange;
    return () => notify(characterId, { dirty: false, busy: false });
  }, [variant, characterId, onCardStateChange]);
  const pageTabs: LocalCampaignTabItem[] = [
    ...(variant === 'sheet' && contentReadAllowed && contentTabVisible ? [{ id: 'content', label: 'О персонаже' }] : []),
    ...pages.map(page => ({ id: page.key, label: page.title })),
  ];
  const toolTabs: LocalCampaignTabItem[] = [
    { id: 'all-stats', label: 'Все характеристики' },
    { id: 'inventory', label: 'Инвентарь' },
    { id: 'skills', label: 'Навыки' },
  ];
  const characterTabGroups: LocalCampaignTabGroup[] = [
    { ariaLabel: 'Страницы персонажа', tabs: pageTabs, showLabel: mode === 'gm' },
    ...(mode === 'gm' ? [{ ariaLabel: 'Инструменты мастера', tabs: toolTabs, wrapperClassName: characterStyles.toolTabs, showLabel: true }] : []),
  ];
  const routeDirty = contentDirty || characterPageDirty || metadataDirty;
  const selectTab = (nextTabId: string) => {
    if (nextTabId === selectedTabId) return;
    const applySelection = () => {
      setSelectedTabId(nextTabId);
      setPageRefreshConflict(false);
    };
    if (isInternalContentDirty()) {
      confirmation.confirm({
        title: 'Покинуть страницу?',
        message: 'Есть несохранённые изменения. Покинуть страницу?',
        confirmLabel: 'Покинуть страницу',
        onConfirm: applySelection,
      });
      return;
    }
    applySelection();
  };
  const canManageViews = Boolean(campaignWorkspace?.permissions.canWrite && !campaignWorkspace.permissionsLoading);
  canWriteRef.current = canWrite;
  blockedRef.current = sheetBlocked;
  const updateDrafts = (update: (current: Record<string, JsonValue>) => Record<string, JsonValue>) => {
    const next = update(fieldDraftsRef.current);
    fieldDraftsRef.current = next;
    setFieldDrafts(next);
  };
  const updateValidity = (update: (current: Record<string, string | undefined>) => Record<string, string | undefined>) => {
    const next = update(validityRef.current);
    validityRef.current = next;
    setValidity(next);
  };
  const updateRawDrafts = (update: (current: Record<string, string>) => Record<string, string>) => {
    const next = update(rawDraftsRef.current); rawDraftsRef.current = next; setRawDrafts(next);
  };
  const updateFingerprints = (update: (current: Record<string, FieldFingerprint>) => Record<string, FieldFingerprint>) => {
    const next = update(fieldFingerprintsRef.current); fieldFingerprintsRef.current = next; setFieldFingerprints(next);
  };
  const captureFingerprint = (field: ComputedSheet['baseFields'][number]) => {
    if (Object.prototype.hasOwnProperty.call(fieldFingerprintsRef.current, field.id)) return;
    updateFingerprints(current => Object.prototype.hasOwnProperty.call(current, field.id) ? current : { ...current, [field.id]: fieldFingerprint(field) });
  };
  const explicitDraftDirty = Boolean(
    (descriptionDraft !== undefined && descriptionDraft !== sheet?.description) ||
    characterPageDirty ||
    Boolean(contentServerSnapshot) ||
    (variant === 'sheet' && metadataDirty)
  );
  const clearCharacterDirty = useDirtyDraft(`${variant === 'card' ? 'character-card' : 'character-sheet'}-${scope}`, explicitDraftDirty);

  const acceptFreshSheet = (fresh: ComputedSheet) => {
    const currentSheet = sheetRef.current;
    const changed = (contentRevisionRef.current !== undefined && stringifyJson(fresh.contentRevision) !== stringifyJson(contentRevisionRef.current)) || Boolean(currentSheet && sheetSchemaFingerprint(currentSheet) !== sheetSchemaFingerprint(fresh));
    if (changed && hasUnconfirmedDrafts()) {
      setServerSheetSnapshot(fresh); blockedRef.current = true; stopPendingFields(); setSheetBlocked(true);
      return;
    }
    if (descriptionDraftRef.current !== undefined && currentSheet && descriptionDraftRef.current === currentSheet.description) setDescriptionDraft(fresh.description);
    updateSheet(() => fresh); contentRevisionRef.current = fresh.contentRevision; setServerSheetSnapshot(undefined);
    if (!hasUnconfirmedDrafts()) { blockedRef.current = false; setSheetBlocked(false); }
    else if (!changed) { blockedRef.current = false; setSheetBlocked(false); }
  };
  const refreshPermissions = () => {
    campaignWorkspace?.reloadPermissions();
    if (playerScreenMode) refreshAllRef.current?.();
    else permissionResource.reload();
  };
  useEffect(() => {
    if (characterContentResource.error instanceof CampaignApiError && characterContentResource.error.status === 403) refreshPermissions();
  }, [characterContentResource.error]);
  const deletePermissionAllowed = Boolean(mode === 'gm' && variant === 'sheet' && campaignWorkspace?.mode === 'gm' && !campaignWorkspace.permissionsLoading && campaignWorkspace.permissions.canWrite && campaignWorkspace.permissions.canManageAccess);
  const characterDeletionRef: CharacterDeletionRef = { campaignId, characterId };
  const deletionBlockedForCharacter = Boolean(characterDeletion?.blockedRef
    && characterDeletion.blockedRef.campaignId === campaignId
    && characterDeletion.blockedRef.characterId === characterId);
  const deletionBusyForCharacter = Boolean(characterDeletion?.busyFor(characterDeletionRef));
  const deleteOperationBusy = contentBusy || contentBusyRef.current || contentCheckBusyRef.current || metadataBusyRef.current
    || snapshotBusy || snapshotBusyRef.current || computedReadBusy || computedReadBusyRef.current
    || processorBusyRef.current || pendingFieldWritesRef.current.size > 0;
  const deletePermissionRef = useRef(false);
  deletePermissionRef.current = deletePermissionAllowed && !deleteOperationBusy && !permissionPending && metadataConfirmed;
  const canDeleteCharacter = useCallback(() => deletePermissionRef.current, []);
  const activeCharacterDeleteState = useRef({ busy: false, hasDrafts: false });
  activeCharacterDeleteState.current = {
    busy: deleteOperationBusy || permissionPending || !metadataConfirmed || !currentPermissions
      || characterEditorBusyRef.current,
    hasDrafts: routeDirty || hasUnconfirmedDrafts(),
  };
  const readActiveCharacterDeleteState = useCallback(() => activeCharacterDeleteState.current, []);
  const clearDirtyAfterCharacterDeletion = useCallback(() => clearCharacterDirty(), [clearCharacterDirty]);
  useEffect(() => {
    if (variant !== 'sheet' || !characterDeletion) return;
    return characterDeletion.registerOpenGuard(characterDeletionRef, readActiveCharacterDeleteState, clearDirtyAfterCharacterDeletion);
  }, [campaignId, characterDeletion?.registerOpenGuard, characterId, clearDirtyAfterCharacterDeletion, readActiveCharacterDeleteState, variant]);
  const requestCharacterDeletion = () => {
    if (!deletePermissionAllowed || !metadataConfirmed || !currentPermissions || permissionPending || deleteOperationBusy) return;
    characterDeletion?.request(characterDeletionRef, canDeleteCharacter);
  };
  const openCharacterEditor = () => {
    if (characterEditorOpen || characterEditorBusyRef.current || !metadataReadAllowed || !editorCanWrite || !metadata || contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0) return;
    setMetadataDraft({ name: metadata.name, importance: metadata.importance });
    setDescriptionDraft(editorSheetReady ? sheet?.description : undefined);
    setCharacterEditorStatus('');
    setCharacterEditorOpen(true);
  };
  useEffect(() => {
    const intent = initialEditIntent;
    if (!intent || variant !== 'sheet' || consumedEditIntent.current === intent.token) return;
    if (permissionResource.loading || playerScreenResource.loading || snapshotBusy || metadataResource.loading) return;
    if (!metadata && !metadataResource.error && !playerScreenResource.error) return;
    if (!currentPermissions && !permissionError) return;
    if (
      !permissionError
      && !snapshotError
      && metadataConfirmed
      && metadataReadAllowed
      && editorCanWrite
      && metadata
      && (contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0)
    ) return;
    consumedEditIntent.current = intent.token;
    if (!permissionError && !snapshotError && metadataConfirmed && metadataReadAllowed && editorCanWrite && metadata) openCharacterEditor();
    onEditIntentConsumed?.();
  }, [currentPermissions, editorCanWrite, initialEditIntent?.token, metadata, metadataConfirmed, metadataReadAllowed, metadataResource.error, metadataResource.loading, onEditIntentConsumed, permissionError, permissionResource.loading, playerScreenResource.error, playerScreenResource.loading, snapshotBusy, snapshotError, variant]);
  const refreshComputedSheet = useCallback(async (duringContentWrite = false) => {
    if (!activeRef.current || computedReadBusyRef.current || (!duringContentWrite && contentBusyRef.current) || snapshotBusyRef.current) return;
    computedReadBusyRef.current = true;
    setComputedReadBusy(true);
    const generation = ++computedReadGenerationRef.current;
    const snapshotGeneration = snapshotGenerationRef.current;
    try {
      const fresh = await api.getComputedSheet(campaignId, characterId);
      if (!activeRef.current || generation !== computedReadGenerationRef.current || snapshotGeneration !== snapshotGenerationRef.current) return;
      setComputedReadError(undefined);
      setSheetReadBlocked(false);
      sheetResource.setData(fresh);
      acceptFreshSheet(fresh);
    } catch (error) {
      if (!activeRef.current || generation !== computedReadGenerationRef.current || snapshotGeneration !== snapshotGenerationRef.current) return;
      setComputedReadError(error);
      if (error instanceof CampaignApiError && error.status === 403) {
        setPermissionCheckError(undefined);
        refreshPermissions();
      }
    } finally {
      if (generation === computedReadGenerationRef.current) {
        computedReadBusyRef.current = false;
        if (activeRef.current) setComputedReadBusy(false);
      }
    }
  }, [api, campaignId, characterId, campaignWorkspace, permissionResource.reload, sheetResource.setData, playerScreenMode]);
  const refreshAfterSkillActivation = useCallback(() => { void refreshComputedSheet(); }, [refreshComputedSheet]);
  const refreshAll = useCallback(async () => {
    if (!initializedRef.current || !activeRef.current) return;
    if (refreshBusyRef.current || contentBusyRef.current || processorBusyRef.current || metadataBusyRef.current || characterEditorBusyRef.current) { refreshQueuedRef.current = true; return; }
    refreshBusyRef.current = true; snapshotBusyRef.current = true; setSnapshotBusy(true); setPermissionCheckError(undefined);
    computedReadGenerationRef.current += 1;
    computedReadBusyRef.current = false;
    setComputedReadBusy(false);
    const generation = ++snapshotGenerationRef.current;
    if (playerScreenMode) {
      try {
        const screen = await api.getPlayerCharacterScreen(campaignId, characterId);
        if (activeRef.current && generation === snapshotGenerationRef.current) {
          hydratedPlayerScreenRef.current = screen;
          setPlayerScreen(screen);
          const current = metadataRef.current;
          const draft = metadataDraftRef.current;
          const dirtyMetadata = Boolean(current && draft && (current.name !== draft.name || current.importance !== draft.importance));
          if (dirtyMetadata && current && stringifyJson(current.metadataRevision) !== stringifyJson(screen.character.metadataRevision)) {
            setServerMetadataSnapshot(screen.character);
            setMetadataBlocked(true);
          } else if (dirtyMetadata) {
            setServerMetadataSnapshot(undefined);
            setMetadataBlocked(false);
            setMetadataError(undefined);
          } else {
            setMetadata(screen.character);
            if (draft) setMetadataDraft({ name: screen.character.name, importance: screen.character.importance });
            setServerMetadataSnapshot(undefined);
            setMetadataBlocked(false);
            setMetadataError(undefined);
          }
          setPermissionSnapshot(screen.permissions);
          setPermissionCheckError(undefined);
          setPermissionDirectVerified(true);
          lastPermissionRef.current = screen.permissions;
          setPresentation(screen.presentation);
          setPresentationError(undefined);
          setPresentationRefreshKey(value => value + 1);
          setSnapshotError(undefined);
          setComputedReadError(undefined);
          setSheetReadBlocked(false);
          acceptFreshSheet(screen.computedSheet);
        }
      } catch (error) {
        if (activeRef.current && generation === snapshotGenerationRef.current) {
          setSnapshotError(error);
          setPermissionCheckError(error);
          setPermissionDirectVerified(false);
        }
      }
      refreshBusyRef.current = false;
      snapshotBusyRef.current = false;
      if (activeRef.current) setSnapshotBusy(false);
      if (refreshQueuedRef.current) { refreshQueuedRef.current = false; refreshAllRef.current?.(); }
      return;
    }
    const results = await Promise.allSettled([
      variant === 'sheet' ? api.getPresentation(campaignId) : Promise.resolve(undefined),
      api.getComputedSheet(campaignId, characterId),
      api.characterPermissions(campaignId, characterId),
      api.getCharacter(campaignId, characterId),
    ]);
    if (activeRef.current && generation === snapshotGenerationRef.current) {
      const [presentationResult, sheetResult, permissionResult, metadataResult] = results;
       if (variant === 'sheet') {
         if (presentationResult.status === 'fulfilled' && presentationResult.value) { setPresentation(presentationResult.value); setPresentationError(undefined); setPresentationRefreshKey(value => value + 1); }
         else if (presentationResult.status === 'rejected') setPresentationError(presentationResult.reason);
       }
       if (sheetResult.status === 'fulfilled') { setSnapshotError(undefined); setComputedReadError(undefined); setSheetReadBlocked(false); sheetResource.setData(sheetResult.value); acceptFreshSheet(sheetResult.value); }
      else setSnapshotError(sheetResult.reason);
      if (permissionResult.status === 'fulfilled') {
        setPermissionSnapshot(permissionResult.value); setPermissionCheckError(undefined); setPermissionDirectVerified(true); lastPermissionRef.current = permissionResult.value;
      } else { setPermissionCheckError(permissionResult.reason); setPermissionDirectVerified(false); }
      if (metadataResult.status === 'fulfilled') {
        const latest = metadataResult.value;
        const current = metadataRef.current;
        const draft = metadataDraftRef.current;
        const dirtyMetadata = Boolean(current && draft && (current.name !== draft.name || current.importance !== draft.importance));
        if (dirtyMetadata && current && stringifyJson(current.metadataRevision) !== stringifyJson(latest.metadataRevision)) { setServerMetadataSnapshot(latest); setMetadataBlocked(true); }
        else if (dirtyMetadata) { setServerMetadataSnapshot(undefined); setMetadataBlocked(false); setMetadataError(undefined); }
        else { setMetadata(latest); if (draft) setMetadataDraft({ name: latest.name, importance: latest.importance }); setServerMetadataSnapshot(undefined); setMetadataBlocked(false); setMetadataError(undefined); }
      } else setMetadataError(metadataResult.reason);
    }
    refreshBusyRef.current = false; snapshotBusyRef.current = false;
    if (activeRef.current) setSnapshotBusy(false);
    if (refreshQueuedRef.current) { refreshQueuedRef.current = false; refreshAllRef.current?.(); }
  }, [api, campaignId, characterId, variant, playerScreenMode, sheetResource.setData]);
  refreshAllRef.current = () => { void refreshAll(); };

  const metadataMutation = useMutation(async (draft: MetadataDraft) => {
    if (metadataBusyRef.current || snapshotBusyRef.current || metadataBlocked || !(contentPage ? contentCanWrite : canWriteRef.current) || !metadataRef.current) return false;
    metadataBusyRef.current = true;
    setMetadataError(undefined);
    try {
      const previousRevision = metadataRef.current.metadataRevision;
      const result = await api.putCharacter(campaignId, characterId, {
        ...draft,
        expectedRevision: previousRevision
      });
      publishMetadataChanged({
        entity: 'character',
        ref: { campaignId, characterId },
        previousRevision,
        metadata: result,
      });
      if (activeRef.current) {
        setMetadata(result);
        metadataResource.setData(result);
        metadataRef.current = result;
        setMetadataDraft({ name: result.name, importance: result.importance });
        setServerMetadataSnapshot(undefined);
        setMetadataBlocked(false);
      }
      return true;
    } catch (error) {
      if (activeRef.current) {
        setMetadataError(error);
        setCharacterEditorStatus('Не удалось сохранить имя и важность. Эти изменения остались в форме.');
        setMetadataBlocked(true);
        if (error instanceof CampaignApiError && error.status === 403) { setPermissionCheckError(undefined); refreshPermissions(); }
      }
      return false;
    } finally { metadataBusyRef.current = false; if (refreshQueuedRef.current && activeRef.current && !characterEditorBusyRef.current) { refreshQueuedRef.current = false; void refreshAll(); } }
  });

  const runContent = async <T extends { contentRevision: Revision }>(
    operation: (revision: Revision) => Promise<T>,
    confirmed: (result: T) => void,
    refreshComputed = false,
    characterEditorWrite = false
  ) => {
    if (!(characterEditorWrite && contentPage ? contentCanWrite : canWriteRef.current) || blockedRef.current || contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || characterEditorBusyRef.current && !characterEditorWrite || contentRevisionRef.current === undefined) return false;
    contentBusyRef.current = true;
    setContentBusy(true);
    setWriteError(undefined);
    const expectedRevision = contentRevisionRef.current;
    try {
      const result = await operation(expectedRevision);
      if (!activeRef.current) return false;
      contentRevisionRef.current = result.contentRevision;
      confirmed(result);
      if (refreshComputed) await refreshComputedSheet(true);
      return true;
    } catch (error) {
      if (!activeRef.current) return false;
      stopPendingFields();
      setWriteError(error);
      setWriteStatus('');
      if (error instanceof CampaignApiError && error.status === 403) { setPermissionCheckError(undefined); refreshPermissions(); }
      setSnapshotError(undefined); blockedRef.current = true; setSheetBlocked(true);
      return false;
    } finally {
      contentBusyRef.current = false;
      if (activeRef.current) setContentBusy(false);
      if (refreshQueuedRef.current && activeRef.current && !processorBusyRef.current && !characterEditorBusyRef.current) { refreshQueuedRef.current = false; void refreshAll(); }
    }
  };
  runContentRef.current = runContent;

  const checkCharacterContent = async () => {
    if (!activeRef.current || contentCheckBusyRef.current || !contentReadAllowed) return;
    contentCheckBusyRef.current = true;
    setContentChecking(true);
    setContentCheckError(undefined);
    setContentServerSnapshot(undefined);
    try {
      const latest = await api.getCharacterContent(campaignId, characterId);
      if (!activeRef.current) return;
      setContentServerSnapshot(latest);
    } catch (error) {
      if (!activeRef.current) return;
      setContentCheckError(error);
      if (error instanceof CampaignApiError && error.status === 403) refreshPermissions();
    } finally {
      contentCheckBusyRef.current = false;
      if (activeRef.current) setContentChecking(false);
    }
  };
  const adoptContentSnapshot = (snapshot: CharacterContentEnvelope) => {
    characterContentResource.setData(snapshot);
    syncContentRevision(snapshot.contentRevision);
    setContentServerSnapshot(undefined);
    setContentCheckError(undefined);
    if (!serverSheetSnapshot) {
      setWriteError(undefined);
      blockedRef.current = false;
      setSheetBlocked(false);
      setSnapshotError(undefined);
    }
  };
  const useContentSnapshotAsBase = (revision: Revision) => {
    const snapshot = contentServerSnapshot;
    if (!snapshot || stringifyJson(snapshot.contentRevision) !== stringifyJson(revision)) return;
    adoptContentSnapshot(snapshot);
  };
  const applyContentSnapshot = (snapshot: CharacterContentEnvelope, expectedScope: string) => {
    const current = contentServerSnapshotRef.current;
    if (
      !activeRef.current
      || scopeRef.current !== expectedScope
      || !current
      || String(current.contentRevision) !== String(snapshot.contentRevision)
      || !canWriteRef.current
      || contentBusyRef.current
      || snapshotBusyRef.current
    ) return;
    adoptContentSnapshot(snapshot);
    setContentDraft(undefined);
    setContentEditing(false);
  };
  const loadContentSnapshot = (snapshot: CharacterContentEnvelope) => {
    if (!characterPageDirty) { applyContentSnapshot(snapshot, scope); return; }
    confirmation.confirm({
      title: 'Заменить черновик текста?',
      message: 'Заменить черновик текста о персонаже серверной версией?',
      confirmLabel: 'Заменить черновик',
      onConfirm: () => applyContentSnapshot(snapshot, scope),
    });
  };
  const saveCharacterContent = async () => {
    const baseline = characterContentResource.data;
    const submitted = contentDraft;
    if (!baseline || submitted === undefined || !submitted.trim() || !contentCanWrite || contentBusyRef.current || sheetBlocked || snapshotBusy || snapshotError) return;
    if (contentRevisionRef.current === undefined || stringifyJson(baseline.contentRevision) !== stringifyJson(contentRevisionRef.current)) {
      await checkCharacterContent();
      return;
    }
    const saved = await runContent(
      revision => api.putCharacterContent(campaignId, characterId, { body: submitted, expectedRevision: revision }),
      result => {
        characterContentResource.setData(result);
        syncContentRevision(result.contentRevision);
        setContentDraft(undefined);
        setContentEditing(false);
        setContentServerSnapshot(undefined);
        setContentCheckError(undefined);
        showWriteStatus('Текст о персонаже сохранён.');
      }
    );
    if (!saved) await checkCharacterContent();
  };
  const openContentDeleteConfirmation = () => {
    const baseline = characterContentResource.data;
    const revision = contentRevisionRef.current;
    if (!baseline?.body?.trim() || !contentCanWrite || contentBusyRef.current || sheetBlocked || snapshotBusy || snapshotError || characterEditorBusyRef.current) return;
    if (revision === undefined || String(baseline.contentRevision) !== String(revision)) {
      void checkCharacterContent();
      return;
    }
    setPendingDeletion({ kind: 'delete-description', scope, id: characterId, revision: baseline.contentRevision, warning: 'Удалить текст о персонаже? Это действие нельзя отменить.' });
  };
  const deleteCharacterContent = async (target: Extract<PendingCharacterDelete, { kind: 'delete-description' }>) => {
    const baseline = characterContentResource.data;
    if (
      !activeRef.current
      || target.scope !== scope
      || target.id !== characterId
      || !baseline?.body?.trim()
      || String(baseline.contentRevision) !== String(target.revision)
      || String(contentRevisionRef.current) !== String(target.revision)
      || !contentCanWrite
      || contentBusyRef.current
      || sheetBlocked
      || snapshotBusy
      || snapshotError
      || characterEditorBusyRef.current
    ) {
      return;
    }
    const deleted = await runContent(
      revision => api.deleteCharacterContent(campaignId, characterId, revision),
      result => {
        characterContentResource.setData(result);
        syncContentRevision(result.contentRevision);
        setContentDraft(undefined);
        setContentEditing(false);
        setContentServerSnapshot(undefined);
        setContentCheckError(undefined);
        showWriteStatus('Текст удалён.');
      }
    );
    if (!deleted && activeRef.current) await checkCharacterContent();
  };
  const confirmDeleteCharacterContent = () => {
    const target = pendingDeletion;
    const baseline = characterContentResource.data;
    if (
      !target
      || target.kind !== 'delete-description'
      || target.scope !== scope
      || target.id !== characterId
      || !baseline?.body?.trim()
      || String(baseline.contentRevision) !== String(target.revision)
      || String(contentRevisionRef.current) !== String(target.revision)
      || !contentCanWrite
      || contentBusyRef.current
      || sheetBlocked
      || snapshotBusy
      || snapshotError
      || characterEditorBusyRef.current
    ) {
      const revisionChanged = Boolean(target?.kind === 'delete-description' && baseline && (
        String(baseline.contentRevision) !== String(target.revision)
        || String(contentRevisionRef.current) !== String(target.revision)
      ));
      setPendingDeletion(undefined);
      if (revisionChanged && activeRef.current) void checkCharacterContent();
      return;
    }
    setPendingDeletion(undefined);
    void deleteCharacterContent(target);
  };

  const drainFieldWrites = async () => {
    if (processorBusyRef.current) return;
    processorBusyRef.current = true;
    try {
      while (pendingFieldWritesRef.current.size > 0) {
        if (!activeRef.current) return;
        if (!canWriteRef.current) { stopPendingFields(); return; }
         if (blockedRef.current || snapshotBusyRef.current || contentBusyRef.current || computedReadBusyRef.current) return;
        const [fieldId, item] = pendingFieldWritesRef.current.entries().next().value as [string, PendingFieldWrite];
        pendingFieldWritesRef.current.delete(fieldId);
        if (validityRef.current[fieldId]) { failedFieldWritesRef.current.add(fieldId); continue; }
        const currentField = sheetRef.current?.baseFields.find(field => field.id === fieldId);
        if (!currentField) {
          updateValidity(errors => ({ ...errors, [fieldId]: 'Характеристика больше недоступна.' })); failedFieldWritesRef.current.add(fieldId); continue;
        }
        const originalFingerprint = fieldFingerprintsRef.current[fieldId];
        const currentFingerprint = fieldFingerprint(currentField);
        if (!originalFingerprint || !sameFingerprint(originalFingerprint, item.fingerprint) || !sameFingerprint(currentFingerprint, item.fingerprint)) {
          updateValidity(errors => ({ ...errors, [fieldId]: 'Тип характеристики изменился; проверьте или отмените черновик.' })); failedFieldWritesRef.current.add(fieldId); continue;
        }
        const issue = validateFieldValue({ valueType: item.fingerprint.valueType, options: item.fingerprint.options }, item.value, item.raw);
        if (issue) {
          updateValidity(errors => ({ ...errors, [fieldId]: issue })); failedFieldWritesRef.current.add(fieldId); continue;
        }
        if (stringifyJson(item.value) === stringifyJson(currentField.effectiveValue)) {
          const currentDraft = fieldDraftsRef.current[fieldId];
          const currentRaw = rawDraftsRef.current[fieldId];
          if (currentDraft !== undefined && stringifyJson(currentDraft) === stringifyJson(item.value) && currentRaw === item.raw && !validityRef.current[fieldId]) {
            updateDrafts(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
            updateRawDrafts(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
            updateFingerprints(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
            updateValidity(errors => { const next = { ...errors }; delete next[fieldId]; return next; });
            setResetCounters(counters => ({ ...counters, [fieldId]: (counters[fieldId] ?? 0) + 1 }));
          }
          continue;
        }
        let accepted = false;
        await runContentRef.current?.(
          revision => api.putBaseValue(campaignId, characterId, fieldId, { value: item.value, expectedRevision: revision }),
          result => {
            accepted = true;
            updateSheet(current => current ? { ...current, ...result, virtualFields: current.virtualFields, formulaContentRevisions: current.formulaContentRevisions } : current);
            const current = fieldDraftsRef.current[fieldId];
            const currentRaw = rawDraftsRef.current[fieldId];
            const rawMatches = item.raw === undefined ? currentRaw === undefined : currentRaw === item.raw;
            if (current !== undefined && stringifyJson(current) === stringifyJson(item.value) && rawMatches && !validityRef.current[fieldId]) {
              updateDrafts(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
              updateRawDrafts(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
              updateFingerprints(drafts => { const next = { ...drafts }; delete next[fieldId]; return next; });
              updateValidity(errors => { const next = { ...errors }; delete next[fieldId]; return next; });
              setResetCounters(counters => ({ ...counters, [fieldId]: (counters[fieldId] ?? 0) + 1 }));
              failedFieldWritesRef.current.delete(fieldId);
            }
          }, true
        );
        if (!activeRef.current) return;
        if (!accepted) { failedFieldWritesRef.current.add(fieldId); stopPendingFields(); return; }
      }
    } finally {
      processorBusyRef.current = false;
      if (refreshQueuedRef.current && activeRef.current) { refreshQueuedRef.current = false; void refreshAll(); }
    }
  };
  useEffect(() => {
    if (!canWrite || sheetBlocked) stopPendingFields();
  }, [canWrite, sheetBlocked]);

  const saveField = (fieldId: string) => {
    if (!canWriteRef.current || blockedRef.current || contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current) return;
    const currentField = sheetRef.current?.baseFields.find(field => field.id === fieldId);
    if (!currentField) { failedFieldWritesRef.current.add(fieldId); updateValidity(errors => ({ ...errors, [fieldId]: 'Характеристика больше недоступна.' })); return; }
    const fingerprint = fieldFingerprintsRef.current[fieldId];
    if (!fingerprint || !sameFingerprint(fingerprint, fieldFingerprint(currentField))) {
      updateValidity(errors => ({ ...errors, [fieldId]: 'Тип характеристики изменился; проверьте или отмените черновик.' })); return;
    }
    const value = fieldDraftsRef.current[fieldId];
    const raw = rawDraftsRef.current[fieldId];
    if (value === undefined || validityRef.current[fieldId]) return;
    const issue = validateFieldValue({ valueType: fingerprint.valueType, options: fingerprint.options }, value, raw);
    if (issue) { updateValidity(errors => ({ ...errors, [fieldId]: issue })); return; }
    pendingFieldWritesRef.current.set(fieldId, { value, ...(raw === undefined ? {} : { raw }), fingerprint });
    failedFieldWritesRef.current.delete(fieldId);
    setWriteStatus('');
    void drainFieldWrites();
  };

  const saveDescription = async (submitted = descriptionDraft): Promise<boolean> => {
    if (submitted === undefined || submitted === sheet?.description) return false;
    return await runContent(
      revision => api.putDescription(campaignId, characterId, { description: submitted, expectedRevision: revision }),
      result => {
        updateSheet(current => current ? { ...current, description: submitted, contentRevision: result.contentRevision } : current);
        syncContentRevision(result.contentRevision);
        setDescriptionDraft(submitted);
      },
      false,
      true
    );
  };

  const cancelField = (fieldId: string) => {
    if (contentBusyRef.current || computedReadBusyRef.current) return;
    const hasDraft = Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, fieldId) || Object.prototype.hasOwnProperty.call(rawDraftsRef.current, fieldId) || Boolean(validityRef.current[fieldId]);
    if (hasDraft) {
      confirmation.confirm({ title: 'Отменить черновик поля?', message: 'Отменить черновик поля?', confirmLabel: 'Отменить черновик', onConfirm: () => {
        if (contentBusyRef.current || computedReadBusyRef.current) return;
        cancelFieldDraft(fieldId);
      } });
      return;
    }
    cancelFieldDraft(fieldId);
  };
  const cancelFieldDraft = (fieldId: string) => {
    if (contentBusyRef.current || computedReadBusyRef.current) return;
    pendingFieldWritesRef.current.delete(fieldId);
    failedFieldWritesRef.current.delete(fieldId);
    updateDrafts(current => { const next = { ...current }; delete next[fieldId]; return next; });
    updateRawDrafts(current => { const next = { ...current }; delete next[fieldId]; return next; });
    updateFingerprints(current => { const next = { ...current }; delete next[fieldId]; return next; });
    updateValidity(current => { const next = { ...current }; delete next[fieldId]; return next; });
    setResetCounters(current => ({ ...current, [fieldId]: (current[fieldId] ?? 0) + 1 }));
  };
  const retrySnapshot = () => { if (!snapshotBusyRef.current) void refreshAll(); };

  const renderValue = (reference: FieldReference, label: string, display?: React.ReactNode, numericPrefix = '', textMode?: PresentationTextMode): React.ReactNode => {
    if (reference.kind !== 'Base' || !editorAllowed || permissionError) return undefined;
    const field = sheetRef.current?.baseFields.find(item => item.id === reference.fieldId);
    if (!field) return <span role="status">Характеристика недоступна.</span>;
    const inlineDisabled = permissionPending || !canWrite || sheetBlocked || snapshotBusy || contentBusy || computedReadBusy;
    const fingerprint = fieldFingerprints[field.id];
    const fingerprintMismatch = Boolean(fingerprint && !sameFingerprint(fingerprint, fieldFingerprint(field)));
    const hasDraft = Object.prototype.hasOwnProperty.call(fieldDrafts, field.id) || Object.prototype.hasOwnProperty.call(rawDrafts, field.id) || Boolean(validity[field.id]);
    const value = Object.prototype.hasOwnProperty.call(fieldDrafts, field.id) ? fieldDrafts[field.id]! : fingerprintMismatch ? fingerprint!.baselineValue : field.effectiveValue;
    const raw = Object.prototype.hasOwnProperty.call(rawDrafts, field.id) ? rawDrafts[field.id] : undefined;
    const fieldIssue = validity[field.id] ?? (fingerprintMismatch ? 'Тип характеристики изменился; проверьте или отмените черновик.' : undefined);
    const inputFingerprint = fingerprintMismatch ? fingerprint! : fingerprint ?? fieldFingerprint(field);
    const inputTextMode = textMode ?? (inputFingerprint.valueType === 'String' && typeof value === 'string' && !/[\r\n]/.test(value) ? 'single-line' : undefined);
    const inline = display !== undefined;
    const inlineNumeric = inline && (inputFingerprint.valueType === 'Integer' || inputFingerprint.valueType === 'Number');
    const inlineString = inline && inputFingerprint.valueType === 'String';
    if (field.valueType === 'Boolean' && display !== undefined) {
      return <FieldFeedback getError={() => fieldIssue}>{feedback => <SheetCheckbox
        ref={feedback.ref}
        aria-label={label}
        aria-describedby={feedback['aria-describedby']}
        aria-invalid={feedback['aria-invalid']}
        checked={field.effectiveValue === true}
        disabled={inlineDisabled}
        onChange={event => {
          if (inlineDisabled || !canWriteRef.current || blockedRef.current || contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current) return;
          captureFingerprint(field);
          updateDrafts(current => ({ ...current, [field.id]: event.currentTarget.checked }));
          updateValidity(current => { const next = { ...current }; delete next[field.id]; return next; });
          setWriteStatus('');
          saveField(field.id);
        }}
      />}</FieldFeedback>;
    }
    const editor = <div className={`${characterStyles.valueEditor} ${inline ? characterStyles.inlineValueEditor : ''}`} onKeyDown={event => {
      if (display !== undefined || event.key !== 'Enter' || event.nativeEvent.isComposing || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLButtonElement) return;
      event.preventDefault(); saveField(field.id);
    }}>
      <FieldSet className={`${characterStyles.valueField} ${inline ? characterStyles.inlineValueField : ''}`} disabled={permissionPending || !canWrite || sheetBlocked || snapshotBusy || contentBusy || computedReadBusy}>
          <ValueInput focusClassName={sheetFocusClassName} key={`${field.id}:${resetCounters[field.id] ?? 0}`} variant={inputTextMode ? 'single-line' : 'embedded'} textMode={inputTextMode} label={label} compact inline={inline} inlineNumeric={inlineNumeric} inlineString={inlineString} numericPrefix={numericPrefix} validationPresentation="accessible" validationMessage={fieldIssue} onInlineNumericBlur={!inline ? () => { if (Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, field.id) || Object.prototype.hasOwnProperty.call(rawDraftsRef.current, field.id)) saveField(field.id); } : undefined} onInlineStringBlur={!inline ? () => { if (Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, field.id) || Object.prototype.hasOwnProperty.call(rawDraftsRef.current, field.id)) saveField(field.id); } : undefined} field={{ valueType: inputFingerprint.valueType, options: inputFingerprint.options }} value={value} controlledNumericDraft={raw} onRawChange={inputFingerprint.valueType === 'Integer' || inputFingerprint.valueType === 'Number' ? next => {
          captureFingerprint(field); updateRawDrafts(current => ({ ...current, [field.id]: next })); setWriteStatus('');
        } : undefined} onChange={next => { captureFingerprint(field); updateDrafts(current => ({ ...current, [field.id]: next })); setWriteStatus(''); }} onValidityChange={error => {
          if (validityRef.current[field.id] === error) return;
          if (!Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, field.id) && !Object.prototype.hasOwnProperty.call(rawDraftsRef.current, field.id)) {
            if (validityRef.current[field.id]) updateValidity(current => { const next = { ...current }; delete next[field.id]; return next; });
            return;
          }
          updateValidity(current => ({ ...current, [field.id]: error }));
          if (error) pendingFieldWritesRef.current.delete(field.id);
        }} />
      </FieldSet>
      {display === undefined && hasDraft && <ActionRow>
        <Button type="button" disabled={!canWrite || permissionPending || contentBusy || computedReadBusy || sheetBlocked || snapshotBusy || Boolean(fieldIssue)} onClick={() => saveField(field.id)}>Сохранить значение {label}</Button>
        <Button variant="secondary" type="button" disabled={contentBusy || computedReadBusy} onClick={() => cancelField(field.id)}>Отменить</Button>
      </ActionRow>}
    </div>;
    if (display !== undefined) return <InlineValueEditor focusStyle fullBleed={inlineString && inputTextMode !== 'single-line'} fillArea={inlineString && inputTextMode === 'multiline'} display={display} label={label} disabled={inlineDisabled} issue={fieldIssue} compactNumeric={inlineNumeric} empty={inlineString && display === ''} onCommit={() => { if (Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, field.id) || Object.prototype.hasOwnProperty.call(rawDraftsRef.current, field.id)) saveField(field.id); }}>{editor}</InlineValueEditor>;
    return editor;
  };
  const onPageVisibleFieldsChange = useCallback((next: string[]) => {
    setPageVisibleFieldIds(current => current.length === next.length && current.every((id, index) => id === next[index]) ? current : next);
  }, []);
  const onHeaderVisibleFieldsChange = useCallback((next: string[]) => {
    setHeaderVisibleFieldIds(current => current.length === next.length && current.every((id, index) => id === next[index]) ? current : next);
  }, []);
  const visibleFieldIds = variant === 'card' ? cardVisibleFieldIds : [...new Set([...headerVisibleFieldIds, ...pageVisibleFieldIds])];
  const recoveryFields = useMemo(() => [...new Set([...Object.keys(fieldDrafts), ...Object.keys(rawDrafts), ...Object.keys(validity)])].filter(id => !visibleFieldIds.includes(id) || !editorAllowed || (sheetBlocked && sheetRef.current?.baseFields.some(field => field.id === id && field.valueType === 'Boolean'))), [fieldDrafts, rawDrafts, validity, visibleFieldIds, editorAllowed, sheetBlocked]);
  const applyServerSheet = (target: ComputedSheet, expectedScope: string) => {
    const current = serverSheetSnapshotRef.current;
    if (!activeRef.current || scope !== expectedScope || !current
      || String(current.contentRevision) !== String(target.contentRevision)
      || !canWriteRef.current || snapshotBusyRef.current || computedReadBusyRef.current || contentBusyRef.current) return;
    updateSheet(() => target); contentRevisionRef.current = target.contentRevision; setServerSheetSnapshot(undefined); blockedRef.current = false; setSheetBlocked(false);
    updateDrafts(() => ({})); updateRawDrafts(() => ({})); updateFingerprints(() => ({})); updateValidity(() => ({})); setDescriptionDraft(undefined); stopPendingFields();
  };
  const loadServerSheet = () => {
    const target = serverSheetSnapshot;
    if (!target) return;
    if (!hasUnconfirmedDrafts()) { applyServerSheet(target, scope); return; }
    confirmation.confirm({
      title: 'Загрузить серверную версию листа?',
      message: 'Заменить актуальные данные листа серверной версией? Несохранённые значения будут отменены.',
      confirmLabel: 'Загрузить серверную версию',
      confirmVariant: 'primary',
      onConfirm: () => applyServerSheet(target, scope),
    });
  };
  const useServerSheetAsBase = () => {
    const target = serverSheetSnapshot;
    if (!target) return;
    const expectedScope = scope;
    confirmation.confirm({
      title: 'Принять ревизию листа как основу?',
      message: 'Оставить вводимые значения и принять актуальную ревизию листа как основу? Сохранение останется отдельным явным действием.',
      confirmLabel: 'Использовать ревизию как основу',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = serverSheetSnapshotRef.current;
        if (!activeRef.current || scopeRef.current !== expectedScope || !current || String(current.contentRevision) !== String(target.contentRevision)
          || !canWriteRef.current || snapshotBusyRef.current || computedReadBusyRef.current || contentBusyRef.current) return;
        updateSheet(() => target); contentRevisionRef.current = target.contentRevision; setServerSheetSnapshot(undefined); blockedRef.current = false; setSheetBlocked(false); setWriteError(undefined);
      },
    });
  };
  const applyServerMetadata = (target: CharacterMetadata, expectedScope: string) => {
    const current = serverMetadataSnapshotRef.current;
    if (!activeRef.current || scopeRef.current !== expectedScope || !current
      || current.id !== target.id || String(current.metadataRevision) !== String(target.metadataRevision)
      || !canWriteRef.current || metadataBusyRef.current || snapshotBusyRef.current) return;
    setMetadata(target);
    setMetadataDraft(characterEditorOpen ? { name: target.name, importance: target.importance } : undefined);
    setServerMetadataSnapshot(undefined); setMetadataBlocked(false); setMetadataError(undefined);
  };
  const loadServerMetadata = () => {
    const target = serverMetadataSnapshot;
    if (!target) return;
    if (!metadataDirty) { applyServerMetadata(target, scope); return; }
    confirmation.confirm({
      title: 'Загрузить серверные метаданные?',
      message: 'Заменить несохранённые метаданные серверной версией?',
      confirmLabel: 'Загрузить серверную версию',
      confirmVariant: 'primary',
      onConfirm: () => applyServerMetadata(target, scope),
    });
  };
  const useServerMetadataAsBase = () => {
    const target = serverMetadataSnapshot;
    if (!target) return;
    const expectedScope = scope;
    confirmation.confirm({
      title: 'Принять ревизию метаданных как основу?',
      message: 'Оставить изменения метаданных и принять серверную ревизию как основу?',
      confirmLabel: 'Использовать ревизию как основу',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = serverMetadataSnapshotRef.current;
        if (!activeRef.current || scopeRef.current !== expectedScope || !current || current.id !== target.id
          || String(current.metadataRevision) !== String(target.metadataRevision)
          || !canWriteRef.current || metadataBusyRef.current || snapshotBusyRef.current) return;
        setMetadata(target); setServerMetadataSnapshot(undefined); setMetadataBlocked(false); setMetadataError(undefined);
      },
    });
  };
  const presentationPending = presentationResource.loading && !presentation;
  const presentationUnavailable = Boolean(presentationError ?? (!presentation && presentationResource.error));
  const pageNavigable = Boolean(presentation && !presentationPending && !presentationUnavailable && readAllowed);
  useEffect(() => {
    if (variant === 'card') return;
    if (gmServicePage || contentPage) { setPageRefreshConflict(false); return; }
    const first = pages[0];
    if (!selectedTabId) {
      if (!currentPermissions || permissionResource.loading || permissionError) return;
      if (contentCanWrite && contentReadAllowed) {
        if (routeDirty || hasUnconfirmedDrafts()) { setPageRefreshConflict(false); return; }
        setSelectedTabId('content');
        return;
      }
      if (contentReadAllowed && contentStartupReadError) {
        if (contentTabVisible) {
          if (routeDirty || hasUnconfirmedDrafts()) { setPageRefreshConflict(false); return; }
          setSelectedTabId('content');
          return;
        }
        setPageRefreshConflict(false);
        return;
      }
      if (contentReadAllowed && contentStartupReadPending) {
        setPageRefreshConflict(false);
        return;
      }
      if (contentTabVisible && contentReadAllowed) {
        if (routeDirty || hasUnconfirmedDrafts()) { setPageRefreshConflict(false); return; }
        setSelectedTabId('content');
        return;
      }
      if (!pageNavigable) return;
      if (first && (routeDirty || hasUnconfirmedDrafts())) { setPageRefreshConflict(false); return; }
      if (first) setSelectedTabId(first.key);
      else if (mode === 'gm') setSelectedTabId('all-stats');
      return;
    }
    if (!pageNavigable) return;
    if (pages.some(page => page.key === selectedTabId)) { setPageRefreshConflict(false); return; }
    if (isInternalContentDirty()) { setPageRefreshConflict(true); setPageVisibleFieldIds([]); return; }
    if (routeDirty || hasUnconfirmedDrafts()) { setPageRefreshConflict(true); setPageVisibleFieldIds([]); return; }
    setPageRefreshConflict(false);
    setSelectedTabId(first?.key ?? (mode === 'gm' ? 'all-stats' : undefined));
  }, [variant, gmServicePage, contentPage, mode, pageNavigable, pages, selectedTabId, routeDirty, isInternalContentDirty, currentPermissions, permissionResource.loading, permissionError, contentCanWrite, contentReadAllowed, contentStartupReadPending, contentStartupReadError, contentTabVisible]);
  useEffect(() => { if (!gmStatsPage) setPageVisibleFieldIds([]); }, [selectedTabId, gmStatsPage]);
  const goToPage = (key: string) => selectTab(key);
  const loadedRecovery = recoveryFields.map(fieldId => {
    const field = sheetRef.current?.baseFields.find(item => item.id === fieldId);
    return <article className={characterStyles.recoveryField} key={fieldId}>
      <div><strong>{field?.title ?? 'Характеристика недоступна'}</strong></div>
      {field && editorAllowed ? renderValue({ kind: 'Base', fieldId }, field.title) : <p role="status">{field ? 'Локальный ввод сохранён, но сейчас нет подтверждённого права записи.' : 'Черновик нельзя безопасно записать: исходная характеристика отсутствует.'}</p>}
      {(!field || !editorAllowed) && <Button variant="secondary" type="button" disabled={contentBusy} onClick={() => cancelField(fieldId)}>Отменить черновик</Button>}
    </article>;
  });
  const retryInitialLoad = () => {
    if (playerScreenMode) { playerScreenResource.reload(); return; }
    metadataResource.reload(); permissionResource.reload(); sheetResource.reload(); presentationResource.reload();
  };
  const retryCardData = () => {
    if (initializedRef.current) { void refreshAll(); return; }
    if (!initialMetadata) metadataResource.reload();
    permissionResource.reload();
    sheetResource.reload();
  };
  const withCatalogs = (content: React.ReactNode) => <PresentationCatalogProvider
    campaignId={campaignId}
    characterId={characterId}
    canRead={gmCatalogPage ? catalogCanRead : readAllowed}
    canWrite={gmCatalogPage ? catalogCanWrite : canWrite && !permissionPending}
    permissionsPending={gmCatalogPage ? catalogAccessPending : permissionPending}
    onForbidden={refreshPermissions}
    onSkillActivationChanged={refreshAfterSkillActivation}
    characterName={metadata?.name}
    audience={mode}
    canPublishDefinition={Boolean(campaignWorkspace?.permissions.canWrite && !campaignWorkspace.permissionsLoading)}
    definitionPermissionsPending={campaignWorkspace?.permissionsLoading ?? false}
    onDefinitionForbidden={() => campaignWorkspace?.reloadPermissions()}
  >{content}</PresentationCatalogProvider>;

  if (variant === 'card') {
    const cardFrame = metadata ? <PresentationSurfaceFrame
      surface="card"
      title={metadata.name}
      titleAside={<Badge>{importanceLabel[metadata.importance] ?? metadata.importance}</Badge>}
      description={readAllowed ? sheet?.description : undefined}
       actions={<Button type="button" size="small" variant="secondary" aria-label={`Открыть лист ${metadata.name}`} onClick={() => onOpenCharacter?.(characterId, metadata.name)}>Открыть лист</Button>}
    >
      {readAllowed && sheet && presentationSheet && cardViewMatches && <PresentationRenderer roots={cardRoots} sheet={presentationSheet} conditionSheet={sheet} surface="card" renderValue={editorAllowed ? renderValue : undefined} />}
    </PresentationSurfaceFrame> : null;
    return withCatalogs(<section className={characterStyles.cardSection} aria-label={`Карточка персонажа${metadata ? ` ${metadata.name}` : ''}`} aria-busy={cardBusy || permissionPending}>
      {cardFrame}
      {!metadata && (metadataResource.error ? <ApiError error={metadataResource.error} onRetry={retryInitialLoad} /> : <StatePanel kind="loading">Загрузка персонажа…</StatePanel>)}
      {!readAllowed && <div className={characterStyles.cardFeedback}>
        {permissionError || snapshotError ? <><ApiError error={permissionError ?? snapshotError} onRetry={retryCardData} /><Button variant="secondary" type="button" onClick={retryCardData}>Проверить доступ и данные</Button></> : <Notification kind="warning" eventKey={`${scope}:permission`}>Доступ к актуальным данным персонажа не подтверждён.</Notification>}
      </div>}
      {Boolean(sheetResource.error) && <ApiError error={sheetResource.error} onRetry={retryCardData} />}
      {readAllowed && !sheet && !sheetResource.error && <StatePanel kind="loading">Загрузка характеристик…</StatePanel>}
      {serverSheetSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={String(serverSheetSnapshot.contentRevision)}>Лист изменился на сервере. Черновые значения сохранены и не отправлены.</Notification><ActionRow><Button type="button" onClick={useServerSheetAsBase}>Использовать актуальную ревизию</Button><Button variant="secondary" type="button" onClick={loadServerSheet}>Загрузить серверную версию</Button></ActionRow></div>}
      {Boolean(sheetBlocked || snapshotError) && !serverSheetSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={`${sheetBlocked}:${String(sheet?.contentRevision ?? '')}`}>Проверка данных требуется. Черновые значения сохранены; повторная запись не выполняется.</Notification><Button variant="secondary" type="button" disabled={snapshotBusy} onClick={retryCardData}>Проверить данные и права</Button></div>}
      {Boolean(computedReadError) && <div className={characterStyles.cardFeedback}><ApiError error={computedReadError} /><Button variant="secondary" type="button" disabled={computedReadBusy || contentBusy || snapshotBusy} onClick={() => void refreshComputedSheet()}>Повторить обновление расчётов</Button></div>}
      {Boolean(writeError) && <ApiError error={writeError} onRetry={retrySnapshot} />}
      {writeStatus && <Notification kind={writeStatusKind} eventKey={writeStatusEvent}>{writeStatus}</Notification>}
      {loadedRecovery.length > 0 && <section className={characterStyles.recoveryTray} aria-label="Неподтверждённые значения"><h2>Неподтверждённые значения</h2>{loadedRecovery}</section>}
    </section>);
  }

  if (!metadata || (!sheet && !gmCatalogPage && !contentPage)) {
    return <section className={characterStyles.sheetSection} aria-busy={!metadataResource.error && !sheetResource.error}>
      {(playerScreenResource.error || metadataResource.error || sheetResource.error) ? <ApiError error={playerScreenResource.error ?? metadataResource.error ?? sheetResource.error} onRetry={retryInitialLoad} /> : <StatePanel kind="loading">Загрузка листа персонажа…</StatePanel>}
    </section>;
  }
  const descriptionFormDirty = Boolean(descriptionDraft !== undefined && sheet && descriptionDraft !== sheet.description);
  const characterEditorDirty = metadataDirty || descriptionFormDirty;
  const editorBusy = characterEditorBusy || metadataMutation.busy || contentBusy || contentChecking || computedReadBusy || snapshotBusy || metadataResource.loading || permissionResource.loading || Boolean(characterDeletion?.busyFor(characterDeletionRef)) || processorBusyRef.current || pendingFieldWritesRef.current.size > 0;
  const editorWriteDisabled = !editorCanWrite || permissionPending || !metadataConfirmed || !editorSheetReady || editorBusy || metadataBlocked || sheetBlocked || snapshotError !== undefined || !metadataDraft || descriptionDraft === undefined;
  const closeCharacterEditor = () => {
    if (characterEditorBusyRef.current || metadataBusyRef.current || contentBusyRef.current || contentCheckBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0 || characterDeletion?.busyFor(characterDeletionRef)) return;
    if (characterEditorDirty) {
      confirmation.confirm({ title: 'Отменить изменения персонажа?', message: 'Отменить несохранённые изменения персонажа?', confirmLabel: 'Отменить изменения', onConfirm: () => {
        if (characterEditorBusyRef.current || metadataBusyRef.current || contentBusyRef.current || contentCheckBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0 || characterDeletion?.busyFor(characterDeletionRef)) return;
        finishCloseCharacterEditor();
      } });
      return;
    }
    finishCloseCharacterEditor();
  };
  const finishCloseCharacterEditor = () => {
    if (characterEditorBusyRef.current || metadataBusyRef.current || contentBusyRef.current || contentCheckBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0 || characterDeletion?.busyFor(characterDeletionRef)) return;
    setCharacterEditorOpen(false);
    setMetadataDraft(undefined);
    setDescriptionDraft(undefined);
    setCharacterEditorStatus('');
  };
  const saveCharacterEditor = async () => {
    const submittedMetadata = metadataDraft && { ...metadataDraft };
    const submittedDescription = descriptionDraft;
    if (!submittedMetadata || submittedDescription === undefined || editorWriteDisabled || characterEditorBusyRef.current || metadataBusyRef.current || contentBusyRef.current || contentCheckBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current || processorBusyRef.current || pendingFieldWritesRef.current.size > 0 || characterDeletion?.busyFor(characterDeletionRef)) return;
    const saveMetadataDomain = Boolean(metadata && (submittedMetadata.name !== metadata.name || submittedMetadata.importance !== metadata.importance));
    const saveDescriptionDomain = Boolean(sheet && submittedDescription !== sheet.description);
    if (!saveMetadataDomain && !saveDescriptionDomain) { closeCharacterEditor(); return; }
    characterEditorBusyRef.current = true;
    setCharacterEditorBusy(true);
    setCharacterEditorStatus('');
    try {
      let metadataAccepted = false;
      if (saveMetadataDomain) {
        metadataAccepted = (await metadataMutation.run(submittedMetadata)) === true;
        if (!metadataAccepted) return;
      }
      if (saveDescriptionDomain) {
        const descriptionAccepted = await saveDescription(submittedDescription);
        if (!descriptionAccepted) {
          setCharacterEditorStatus(metadataAccepted
            ? 'Имя и важность сохранены. Описание не сохранено и осталось в форме; проверьте данные перед повтором.'
            : 'Описание не сохранено и осталось в форме; проверьте данные перед повтором.');
          return;
        }
      }
      setCharacterEditorOpen(false);
      setMetadataDraft(undefined);
      setDescriptionDraft(undefined);
      setCharacterEditorStatus('');
    } finally {
      characterEditorBusyRef.current = false;
      if (activeRef.current) setCharacterEditorBusy(false);
      if (refreshQueuedRef.current && activeRef.current) { refreshQueuedRef.current = false; void refreshAll(); }
    }
  };
  const identityTitle = metadata.name;
  const playerCharacterChooser = isPlayerMainSheet && <PlayerCharacterChooser
    title={identityTitle}
    characterId={characterId}
    onChoose={onChoosePlayerCharacter ? id => {
      const selectedCharacter = playerScreen?.availableCharacters.find(character => character.id === id);
      onChoosePlayerCharacter(id, selectedCharacter?.name);
    } : undefined}
    availableCharacters={playerScreen?.availableCharacters ?? []}
  />;
  const shareSourceLoading = playerScreenMode ? playerScreenResource.loading : metadataResource.loading;
  const shareSourceError = playerScreenMode ? playerScreenResource.error : metadataResource.error;
  const canShare = Boolean(
    variant === 'sheet' && shareAction && metadataConfirmed && readAllowed && !permissionPending && !metadataError
    && !shareSourceLoading && !shareSourceError && !sheetResource.loading && !sheetResource.error,
  );
  const identityAside = <Badge>{importanceLabel[metadata.importance] ?? metadata.importance}</Badge>;
  const identityDescription = readAllowed && !sheetInaccessible && sheet?.description
    ? <List layout="vertical" gap="small" stretch className={characterStyles.description}><span className={characterStyles.descriptionText}>{sheet.description}</span></List>
    : undefined;
  const identityActionItems = <>
      {currentPermissions && !currentPermissions.canWrite && <Badge>Только чтение</Badge>}
      {canShare ? shareAction : null}
      {metadataReadAllowed && editorCanWrite && variant === 'sheet' && <IconButton icon="edit" title="Редактировать персонажа" ariaLabel="Редактировать персонажа" size="small" variant="ghost" disabled={editorBusy || !metadataConfirmed} onClick={openCharacterEditor} />}
  </>;
  const renderCharacterHeader = (actions: React.ReactNode) => {
    const identityActions = <ActionRow justify="end">{identityActionItems}{actions}</ActionRow>;
    const titleLeading = !hidePageBack && !isPlayerMainSheet && variant === 'sheet' && !campaignNavigatorActive
      ? <IconButton icon="arrow-left" onClick={() => openPage
        ? openPage({ type: 'characters', list: 'world' })
        : onClosePage?.()} size="small" variant="ghost" title="К списку персонажей" ariaLabel="К списку персонажей" />
      : undefined;
    const title = isPlayerMainSheet ? playerCharacterChooser : identityTitle;
    const identity = headerViewKey
      ? <PresentationSurfaceFrame surface="header" title={title} titleLeading={titleLeading} titleAside={identityAside} description={identityDescription} actions={identityActions} headingLevel={2}>
        {readAllowed && presentationSheet && !sheetInaccessible && <CharacterPresentation campaignId={campaignId} characterId={characterId} pageKey={surfaceContextKeys.header} surface="header" sheet={presentationSheet} conditionSheet={sheet} refreshKey={presentationRefreshKey} resolvedPresentation={playerScreen?.resolvedPresentations[surfaceContextKeys.header]} onRetryResolved={playerScreenMode ? () => void refreshAll() : undefined} renderValue={editorAllowed ? renderValue : undefined} onVisibleFieldsChange={onHeaderVisibleFieldsChange} />}
      </PresentationSurfaceFrame>
      : <PageHeader title={title} headingLevel={2} titleLeading={titleLeading} titleAside={identityAside} subtitle={identityDescription} actions={identityActions} inset="none" />;
    return <>
      {identity}
      {presentationUnavailable && <ApiError error={presentationError ?? presentationResource.error} onRetry={() => { if (playerScreenMode) void refreshAll(); else presentationResource.reload(); setPresentationError(undefined); }} />}
    </>;
  };
  const openCurrentPage = () => { if (pages[0]) goToPage(pages[0].key); };
  const baseEntryWithDraft = Boolean(!gmStatsPage && !gmCatalogPage && !selectedTabId && pages[0] && (routeDirty || hasUnconfirmedDrafts()));
  const displayedPageKey = selectedTabId ?? (baseEntryWithDraft ? pages[0]?.key : undefined);
  const visiblePage = Boolean(displayedPageKey && (pages.some(page => page.key === displayedPageKey) || isInternalContentDirty()));
  const shellBusy = (!gmStatsPage && !gmCatalogPage && !contentPage && presentationPending) || snapshotBusy || computedReadBusy || (permissionResource.loading && !permissionSnapshot);
  const showContentStartupCheck = !selectedTabId && !contentCanWrite && contentReadAllowed && (contentStartupReadPending || contentStartupReadError);
  const characterContentView = <CharacterContent
    envelope={characterContentResource.data}
    loading={characterContentResource.loading || permissionResource.loading && !permissionResource.data}
    error={characterContentResource.error}
    onRetry={() => characterContentResource.reload()}
    canWrite={contentCanWrite}
    busy={contentBusy || computedReadBusy || snapshotBusy}
    blocked={sheetBlocked || Boolean(snapshotError) || Boolean(contentServerSnapshot)}
    editing={contentEditing}
    draft={contentDraft ?? ''}
    onDraftChange={setContentDraft}
    onEdit={() => { setContentDraft(characterContentResource.data?.body ?? ''); setContentEditing(true); setWriteError(undefined); }}
    onSave={() => void saveCharacterContent()}
    onCancel={() => {
      const cancelPageDraft = () => {
        if (contentBusyRef.current || computedReadBusyRef.current || snapshotBusyRef.current) return;
        setContentDraft(undefined);
        setContentEditing(false);
      };
      if (!characterPageDirty) { cancelPageDraft(); return; }
      confirmation.confirm({ title: 'Отменить текст о персонаже?', message: 'Отменить черновик текста о персонаже?', confirmLabel: 'Отменить черновик', onConfirm: cancelPageDraft });
    }}
    onDelete={openContentDeleteConfirmation}
    serverSnapshot={contentServerSnapshot}
    serverSnapshotError={contentCheckError}
    checking={contentChecking}
    onCheck={() => void checkCharacterContent()}
    onUseServerAsBase={useContentSnapshotAsBase}
    onLoadServer={loadContentSnapshot}
  />;
  const activePageContent = <>
    {gmCatalogPage && catalogCanRead && <CharacterCatalogScope kind={selectedTabId === 'inventory' ? 'Item' : 'Skill'}><CharacterCatalogPanel kind={selectedTabId === 'inventory' ? 'Item' : 'Skill'} sheetFocusStyle canPublishDefinition={canManageViews} audience="gm" characterName={metadata.name} definitionPermissionsPending={campaignWorkspace?.permissionsLoading ?? false} onDefinitionForbidden={() => campaignWorkspace?.reloadPermissions()} /></CharacterCatalogScope>}
    {gmCatalogPage && Boolean(sheetResource.error) && <ApiError error={sheetResource.error} onRetry={sheetResource.reload} />}
    {gmCatalogPage && !sheet && !sheetResource.error && <StatePanel kind="loading">Загрузка характеристик…</StatePanel>}
    {baseEntryWithDraft && pages.length > 0 && <div className={characterStyles.pageConflict}><Notification kind="info" eventKey={`${scope}:base-entry`}>Черновые значения сохранены. Сейчас показана первая доступная страница без смены адреса.</Notification><Button variant="secondary" type="button" onClick={() => goToPage(pages[0].key)}>Открыть страницу «{pages[0].title}»</Button></div>}
     {!gmServicePage && !contentPage && !presentationUnavailable && pages.length === 0 && <StatePanel kind="empty" title="Страницы кампании" actions={canManageViews && <Button type="button" variant="secondary" onClick={() => openPage?.({ type: 'view-assignments' })}>Настроить страницы</Button>}>Для кампании ещё не настроены страницы.</StatePanel>}
    {!gmServicePage && !contentPage && !presentationUnavailable && pageRefreshConflict && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={`${scope}:${selectedTabId ?? ''}`}>Текущая страница больше не назначена. Неподтверждённые значения сохранены ниже.</Notification>{pages.length > 0 && <Button type="button" onClick={openCurrentPage}>Перейти к доступной странице «{pages[0].title}»</Button>}</div>}
    {!characterEditorOpen && serverSheetSnapshot ? <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={String(serverSheetSnapshot.contentRevision)}>Лист изменился на сервере. Черновые значения сохранены и не отправлены.</Notification><ActionRow><Button type="button" onClick={useServerSheetAsBase}>Использовать актуальную ревизию</Button><Button variant="secondary" type="button" onClick={loadServerSheet}>Загрузить серверную версию</Button></ActionRow></div> : null}
    {!characterEditorOpen && serverMetadataSnapshot ? <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={String(serverMetadataSnapshot.metadataRevision)}>Метаданные персонажа изменились на сервере.</Notification><ActionRow><Button type="button" onClick={useServerMetadataAsBase}>Использовать актуальную ревизию</Button><Button variant="secondary" type="button" onClick={loadServerMetadata}>Загрузить серверную версию</Button></ActionRow></div> : null}
    {!characterEditorOpen && (sheetBlocked || metadataBlocked) && !serverSheetSnapshot && !serverMetadataSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={`${sheetBlocked}:${metadataBlocked}`}>Проверяем результат сохранения. Повторная запись автоматически не выполняется.</Notification><Button variant="secondary" type="button" disabled={snapshotBusy} onClick={retrySnapshot}>Проверить данные и права</Button></div>}
    {!characterEditorOpen && Boolean(snapshotError) && <ApiError error={snapshotError} onRetry={retrySnapshot} />}
    {!characterEditorOpen && Boolean(computedReadError) && <><ApiError error={computedReadError} /><Button variant="secondary" type="button" disabled={computedReadBusy || contentBusy || snapshotBusy} onClick={() => void refreshComputedSheet()}>Повторить обновление расчётов</Button></>}
    {gmStatsPage && readAllowed && presentationSheet && <CharacterStatsTable sheet={presentationSheet} renderValue={editorAllowed ? renderValue : undefined} onVisibleFieldsChange={onPageVisibleFieldsChange} />}
    {pageNavigable && visiblePage && (!pageRefreshConflict || isInternalContentDirty()) && presentationSheet && <CharacterPresentation campaignId={campaignId} characterId={characterId} pageKey={displayedPageKey!} surface="page" sheet={presentationSheet} conditionSheet={sheet} refreshKey={presentationRefreshKey} resolvedPresentation={playerScreen?.resolvedPresentations[displayedPageKey!]} onRetryResolved={playerScreenMode ? () => void refreshAll() : undefined} renderValue={editorAllowed ? renderValue : undefined} onVisibleFieldsChange={onPageVisibleFieldsChange} />}
    {(contentPage || showContentStartupCheck) && characterContentView}
    {!characterEditorOpen && Boolean(writeError) && <ApiError error={writeError} onRetry={() => void refreshAll()} />}{!characterEditorOpen && Boolean(metadataError) && <ApiError error={metadataError} onRetry={() => void refreshAll()} />}
    {writeStatus && <Notification kind={writeStatusKind} eventKey={writeStatusEvent}>{writeStatus}</Notification>}
  </>;
  return withCatalogs(<section className={`${characterStyles.sheetSection} ${isPlayerMainSheet ? characterStyles.playerMainSheet : ''}`} aria-busy={shellBusy}>
    {!(contentPage ? contentReadAllowed : gmCatalogPage ? catalogCanRead : readAllowed) ? <div className={characterStyles.accessState}>
       {Boolean(permissionError || snapshotError) ? <><ApiError error={permissionError ?? snapshotError} onRetry={() => void refreshAll()} /><Button variant="secondary" type="button" onClick={() => void refreshAll()}>Проверить доступ и данные</Button></> : <Notification kind="warning" eventKey={`${scope}:permission`}>Доступ к актуальным данным персонажа не подтверждён.</Notification>}
       {Boolean(writeError) && <ApiError error={writeError} onRetry={() => void refreshAll()} />}{Boolean(metadataError) && <ApiError error={metadataError} onRetry={() => void refreshAll()} />}
       </div> : <List layout="vertical" gap="medium" stretch className={characterStyles.sheetContent}>
      <LocalCampaignTabbedScreen
        renderHeader={renderCharacterHeader}
        containerClassName={characterStyles.tabNavigation}
        tabGroups={characterTabGroups}
        activeTabId={selectedTabId ?? null}
        onSelect={selectTab}
        content={<DirtyScopeProvider scope={internalContentScope}>{activePageContent}</DirtyScopeProvider>}
      />
    </List>}
    {loadedRecovery.length > 0 && <section className={characterStyles.recoveryTray} aria-label="Неподтверждённые значения"><h2>Неподтверждённые значения</h2>{loadedRecovery}</section>}
    {characterEditorOpen && <ModalPortal isOpen onClose={closeCharacterEditor} title="Редактировать персонажа" footer={<ActionRow justify="end">
      <Button type="button" variant="secondary" disabled={editorBusy} onClick={closeCharacterEditor}>Отмена</Button>
      <Button type="button" disabled={editorWriteDisabled || !characterEditorDirty} busy={characterEditorBusy} onClick={() => void saveCharacterEditor()}>{characterEditorBusy ? 'Сохранение…' : 'Сохранить'}</Button>
    </ActionRow>} dismissDisabled={characterEditorBusy || editorBusy || confirmation.pending || Boolean(pendingDeletion?.scope === scope)}>
      <>
      {metadataDraft && <List layout="vertical" stretch>
        <Field label="Имя" htmlFor={`${scope}-character-name`}>
          <SheetInput variant="single-line" id={`${scope}-character-name`} autoFocus value={metadataDraft.name} disabled={!editorCanWrite || editorBusy || permissionPending || metadataBlocked} onChange={event => { setCharacterEditorStatus(''); setMetadataDraft(current => current ? { ...current, name: event.target.value } : current); }} />
        </Field>
        <Field label="Важность" htmlFor={`${scope}-character-importance`}>
          <SheetSelect variant="single-line" id={`${scope}-character-importance`} value={metadataDraft.importance} disabled={!editorCanWrite || editorBusy || permissionPending || metadataBlocked} onChange={event => { setCharacterEditorStatus(''); setMetadataDraft(current => current ? { ...current, importance: event.target.value as CharacterMetadata['importance'] } : current); }}>
            <option value="Background">Фоновый</option><option value="Secondary">Второстепенный</option><option value="Key">Ключевой</option>
          </SheetSelect>
        </Field>
        <Field label="Описание" htmlFor={`${scope}-character-description`}>
          <SheetTextarea variant="multiline" id={`${scope}-character-description`} rows={4} value={descriptionDraft ?? ''} disabled={!editorCanWrite || editorBusy || !editorSheetReady || sheetBlocked} onChange={event => { setCharacterEditorStatus(''); setDescriptionDraft(event.target.value); }} />
        </Field>
      </List>}
      {!editorSheetReady && sheetResource.error && <><ApiError error={sheetResource.error} /><Button type="button" variant="secondary" disabled={editorBusy} onClick={() => void refreshComputedSheet()}>Повторить загрузку описания</Button></>}
      {!editorSheetReady && !sheetResource.error && <StatePanel kind="loading">Загрузка описания персонажа…</StatePanel>}
      {Boolean(metadataError) && <><ApiError error={metadataError} onRetry={retrySnapshot} /><Button type="button" variant="secondary" disabled={editorBusy || snapshotBusy} onClick={retrySnapshot}>Проверить имя и важность</Button></>}
      {Boolean(writeError) && <><ApiError error={writeError} onRetry={retrySnapshot} /><Button type="button" variant="secondary" disabled={editorBusy || snapshotBusy} onClick={retrySnapshot}>Проверить описание и данные</Button></>}
      {Boolean(snapshotError) && <><ApiError error={snapshotError} onRetry={retrySnapshot} /><Button type="button" variant="secondary" disabled={editorBusy || snapshotBusy} onClick={retrySnapshot}>Проверить данные и права</Button></>}
      {Boolean(computedReadError) && <><ApiError error={computedReadError} /><Button type="button" variant="secondary" disabled={editorBusy || computedReadBusy} onClick={() => void refreshComputedSheet()}>Повторить загрузку описания</Button></>}
      {serverSheetSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={String(serverSheetSnapshot.contentRevision)}>Лист изменился на сервере. Черновые значения сохранены и не отправлены.</Notification><ActionRow><Button type="button" disabled={editorBusy} onClick={useServerSheetAsBase}>Использовать актуальную ревизию</Button><Button variant="secondary" type="button" disabled={editorBusy} onClick={loadServerSheet}>Загрузить серверную версию</Button></ActionRow></div>}
      {serverMetadataSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={String(serverMetadataSnapshot.metadataRevision)}>Метаданные персонажа изменились на сервере.</Notification><ActionRow><Button type="button" disabled={editorBusy} onClick={useServerMetadataAsBase}>Использовать актуальную ревизию</Button><Button variant="secondary" type="button" disabled={editorBusy} onClick={loadServerMetadata}>Загрузить серверную версию</Button></ActionRow></div>}
      {(sheetBlocked || metadataBlocked) && !serverSheetSnapshot && !serverMetadataSnapshot && <div className={characterStyles.pageConflict}><Notification kind="warning" eventKey={`${sheetBlocked}:${metadataBlocked}`}>Проверяем результат сохранения. Повторная запись автоматически не выполняется.</Notification><Button variant="secondary" type="button" disabled={editorBusy || snapshotBusy} onClick={retrySnapshot}>Проверить данные и права</Button></div>}
      {characterEditorStatus && <p role="status">{characterEditorStatus}</p>}
       {deletePermissionAllowed && <ActionRow justify="start"><Button variant="danger" type="button" disabled={deletionBlockedForCharacter || deleteOperationBusy || editorBusy || permissionPending || !metadataConfirmed || deletionBusyForCharacter} busy={deletionBusyForCharacter} onClick={requestCharacterDeletion}>{deletionBusyForCharacter ? 'Проверка или удаление…' : 'Удалить персонажа'}</Button></ActionRow>}
      </>
    </ModalPortal>}
    <ConfirmationDialog
      isOpen={Boolean(pendingDeletion && pendingDeletion.scope === scope)}
       title="Удалить текст о персонаже?"
       confirmLabel="Удалить текст"
       disabled={contentBusy}
       onConfirm={() => void confirmDeleteCharacterContent()}
      onCancel={() => setPendingDeletion(undefined)}
    >
      {pendingDeletion?.warning ?? ''}
    </ConfirmationDialog>
    {confirmation.dialog}
  </section>);
};

export default CharacterSheet;
