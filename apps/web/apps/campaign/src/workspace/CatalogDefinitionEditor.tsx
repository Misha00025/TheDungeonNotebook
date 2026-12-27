import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionRow, Button, DocumentView, FieldSet, Notification, StatePanel } from './CampaignSheetUI';
import { useAuth } from '@tdn/shared';
import type { CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogCreateRequest, CatalogCreateResult, CatalogKind, CatalogMetadata } from './catalogTypes';
import type { Revision } from './types';
import { CampaignApiError } from './api';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useOptionalCatalogDeletion } from './CatalogDeletion';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { ApiError } from './Feedback';
import { stringifyJson } from './json';
import { catalogAttributeIssue } from './catalogModel';
import { createCatalogDefinitionDraft } from './CatalogDefinitionFields';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import { catalogDefinitionDocument, catalogDefinitionDraftFromServer } from './catalogDefinitionDocument';
import { useConfirmation } from './useConfirmation';
import type { WorkspaceEditIntent } from './WorkspacePageRequest';
import { MaterialDetailPage } from './MaterialDetailPage';
import type { MaterialDetailHost } from './MaterialDetailPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';
import SkillActivationPage from './SkillActivationPage';

type Domain = 'metadata' | 'content';
type RecoverySnapshot = { metadata: CatalogMetadata; content: CatalogContentEnvelope; schema: CatalogAttributeSchemaEnvelope };

export type CatalogDefinitionEditorProps = {
  campaignId: number;
  entryId?: string;
  shareAction?: React.ReactNode;
  initialMode?: 'view' | 'edit';
  editIntent?: WorkspaceEditIntent;
  initialKind: CatalogKind;
  canAdmin: boolean;
  audience?: 'gm' | 'player';
  permissionsPending?: boolean;
  onClose: () => void;
  onSaved?: (metadata: CatalogMetadata, content?: CatalogContentEnvelope, operationKey?: string) => void;
  onTitleResolved?: (title: string) => void;
  onEditIntentConsumed?: (intent: WorkspaceEditIntent) => void;
  onForbidden: () => void;
  onExitRequestChange?: (
    handler: ((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined,
    expected?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>,
  ) => void;
  onModalRequestExit?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  onModalChromeStateChange?: (state: { title: string; closeDisabled: boolean }) => void;
  presentation?: 'modal' | 'page';
  hidePageBack?: boolean;
  renderMaterialHost?: MaterialDetailHost;
  sheetFocusStyle?: boolean;
};

function isDuplicatePublication(error: unknown): boolean {
  return error instanceof CampaignApiError
    && ['creation_already_published', 'already_published', 'content_already_prepared'].includes(error.problem.code);
}

function isRecoverableWriteFailure(error: unknown): boolean {
  return error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0);
}

function metadataDraftEqual(draft: CatalogDefinitionDraft, metadata: CatalogMetadata): boolean {
  return draft.name === metadata.name
    && draft.isHidden === metadata.isHidden
    && draft.quantityUnit === metadata.quantityUnit
    && draft.allowNegative === metadata.allowNegative;
}

function contentDraftEqual(draft: CatalogDefinitionDraft, content: CatalogContentEnvelope): boolean {
  return stringifyJson({
    description: draft.description,
    attributes: draft.attributes,
    ...(draft.kind === 'Skill' ? { skillActivation: draft.skillActivation } : {}),
  }) === stringifyJson({
    description: content.data.description,
    attributes: content.data.attributes,
    ...(draft.kind === 'Skill' ? { skillActivation: content.data.skillActivation ?? { isSwitchable: false, modifiers: [] } } : {}),
  });
}

function contentDataEqual(kind: CatalogKind, left: CatalogContentEnvelope, right: CatalogContentEnvelope): boolean {
  const normalize = (content: CatalogContentEnvelope) => ({
    description: content.data.description,
    attributes: content.data.attributes,
    ...(kind === 'Skill' ? { skillActivation: content.data.skillActivation ?? { isSwitchable: false, modifiers: [] } } : {}),
  });
  return stringifyJson(normalize(left)) === stringifyJson(normalize(right));
}

function getExpectedRevision(value: Revision): number | import('lossless-json').LosslessNumber {
  return value;
}

export const CatalogDefinitionEditor: React.FC<CatalogDefinitionEditorProps> = ({
  campaignId,
  entryId,
  shareAction,
  initialMode = 'view',
  editIntent,
  initialKind,
  canAdmin,
  audience = canAdmin ? 'gm' : 'player',
  permissionsPending = false,
  onClose,
  onSaved,
  onTitleResolved,
  onEditIntentConsumed,
  onForbidden,
  onExitRequestChange,
  onModalRequestExit,
  onModalChromeStateChange,
  presentation = 'modal',
  hidePageBack = false,
  renderMaterialHost,
  sheetFocusStyle = false,
}) => {
  const { api, sessionKey } = useWorkspace();
  const { publishMetadataChanged } = useMaterialMetadataChanges();
  const catalogDeletion = useOptionalCatalogDeletion();
  const confirmation = useConfirmation();
  useEffect(() => { confirmation.invalidate(); }, [sessionKey, campaignId, entryId, initialKind]);
  const auth = useAuth();
  const requestIdRef = useRef<string | null>(null);
  const requestId = requestIdRef.current ?? (requestIdRef.current = crypto.randomUUID());
  const retryRequestRef = useRef<CatalogCreateRequest | undefined>(undefined);
  const busyRef = useRef(false);
  const recoveryBusyRef = useRef(false);
  const mountedRef = useRef(false);
  const liveTarget = useRef('');
  const targetKey = JSON.stringify([sessionKey, campaignId, initialKind, entryId ?? `new-${requestId}`]);
  liveTarget.current = targetKey;
  const readGeneration = useRef(0);
  const recoveryGeneration = useRef(0);
  const onCloseRef = useRef(onClose);
  const onSavedRef = useRef(onSaved);
  const onForbiddenRef = useRef(onForbidden);
  onCloseRef.current = onClose;
  onSavedRef.current = onSaved;
  onForbiddenRef.current = onForbidden;

  const [draft, setDraft] = useState<CatalogDefinitionDraft>(() => createCatalogDefinitionDraft(initialKind));
  const [metadataBaseline, setMetadataBaseline] = useState<CatalogMetadata>();
  const [contentBaseline, setContentBaseline] = useState<CatalogContentEnvelope>();
  const [schema, setSchema] = useState<CatalogAttributeSchemaEnvelope>();
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [attributesInvalid, setAttributesInvalid] = useState(false);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [fieldsGeneration, setFieldsGeneration] = useState(0);
  const [activationOpening, setActivationOpening] = useState<{ key: string; ownerKey: string; fieldsGeneration: number; original: string }>();
  const activationOpener = useRef<HTMLElement | undefined>(undefined);
  const activationWasOpen = useRef(false);
  const appliedActivationOpenings = useRef(new Set<string>());
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [failure, setFailure] = useState<unknown>();
  const [status, setStatusValue] = useState('');
  const [statusEvent, setStatusEvent] = useState(0);
  const setStatus = (message: string) => {
    setStatusValue(message);
    if (message) setStatusEvent(value => value + 1);
  };
  const [revoked, setRevoked] = useState(false);
  const [blockedDomains, setBlockedDomains] = useState<Set<Domain>>(() => new Set());
  const [recoverySnapshots, setRecoverySnapshots] = useState<Partial<Record<Domain, RecoverySnapshot>>>({});
  const recoverySnapshotsRef = useRef(recoverySnapshots);
  const blockedDomainsRef = useRef(blockedDomains);
  recoverySnapshotsRef.current = recoverySnapshots;
  blockedDomainsRef.current = blockedDomains;
  const [creationBlocked, setCreationBlocked] = useState(false);
  const [creationCheckFailed, setCreationCheckFailed] = useState(false);
  const [editing, setEditing] = useState(!entryId);
  const [autoFocusName, setAutoFocusName] = useState(!entryId);
  const initialEditPending = useRef(initialMode === 'edit' && Boolean(entryId));
  const [initialEditResolved, setInitialEditResolved] = useState(!initialEditPending.current);
  const consumedEditIntent = useRef<string | undefined>(undefined);

  const userId = Number(auth.userId);
  const isOwner = Boolean(metadataBaseline && metadataBaseline.creatorUserId !== null && metadataBaseline.creatorUserId === userId);
  const canEdit = !permissionsPending && !revoked && (canAdmin || isOwner);
  const canPublish = !permissionsPending && !revoked && canAdmin;
  const fieldReadOnly = !canEdit || loading || Boolean(loadingError);
  const fieldDisabled = busy || recovering || permissionsPending || revoked || creationBlocked;
  useEffect(() => {
    const activeEditor = !entryId || editing;
    setInvalid(activeEditor && !fieldReadOnly && (!draft.name.trim() || attributesInvalid));
  }, [attributesInvalid, draft.name, editing, entryId, fieldReadOnly]);
  const writeAllowedRef = useRef(canEdit);
  const publishAllowedRef = useRef(canPublish);
  writeAllowedRef.current = canEdit;
  publishAllowedRef.current = canPublish;
  const metadataDirty = Boolean(metadataBaseline && !metadataDraftEqual(draft, metadataBaseline));
  useEffect(() => {
    if (presentation === 'page' && entryId && !loading && !loadingError && !revoked && metadataBaseline) {
      onTitleResolved?.(metadataBaseline.name);
    }
  }, [entryId, loading, loadingError, metadataBaseline, onTitleResolved, presentation, revoked]);
  const contentDirty = Boolean(contentBaseline && !contentDraftEqual(draft, contentBaseline));
  const creationDirty = !entryId && (draft.name !== '' || draft.isHidden || draft.description !== '' || draft.attributes.length > 0
    || draft.quantityUnit !== (initialKind === 'Item' ? 'Whole' : null) || draft.allowNegative
    || initialKind === 'Skill' && (draft.skillActivation.isSwitchable || draft.skillActivation.modifiers.length > 0));
  const dirty = entryId
    ? metadataDirty || contentDirty || invalid
    : creationDirty || (invalid && draft.attributes.length > 0) || creationBlocked;
  const dirtyRef = useRef(dirty);
  const recoveringRef = useRef(recovering);
  const creationBlockedRef = useRef(creationBlocked);
  dirtyRef.current = dirty;
  recoveringRef.current = recovering;
  creationBlockedRef.current = creationBlocked;
  const deletionSafeRef = useRef(false);
  deletionSafeRef.current = !dirty
    && blockedDomains.size === 0
    && !busyRef.current
    && !recoveryBusyRef.current
    && !recovering
    && !creationBlocked
    && !confirmation.pending;
  const deletionGuard = useCallback(() => deletionSafeRef.current, []);
  useEffect(() => {
    if (!entryId || presentation !== 'page') return;
    return catalogDeletion?.registerOpenGuard({ campaignId, kind: initialKind, entryId }, deletionGuard);
  }, [campaignId, catalogDeletion, deletionGuard, entryId, initialKind, presentation]);
  const ownerKey = `catalog-definition-${sessionKey}-${campaignId}-${initialKind}-${entryId ?? `new-${requestId}`}`;
  const clearDirty = useDirtyDraft(ownerKey, dirty || blockedDomains.size > 0);
  const activationAllowed = initialKind === 'Skill'
    && !fieldDisabled && !fieldReadOnly
    && (entryId ? canEdit : canPublish)
    && blockedDomains.size === 0 && !creationBlocked;
  const activationAllowedRef = useRef(activationAllowed);
  activationAllowedRef.current = activationAllowed;
  const activationOpeningRef = useRef(activationOpening);
  activationOpeningRef.current = activationOpening;
  const activationOwner = useRef(ownerKey);
  activationOwner.current = ownerKey;
  const openActivation = (opener?: HTMLElement) => {
    if (!activationAllowedRef.current || activationOpeningRef.current) return;
    activationOpener.current = opener;
    setActivationOpening({ key: crypto.randomUUID(), ownerKey, fieldsGeneration, original: stringifyJson(draftRef.current.skillActivation) });
  };
  const closeActivation = (key: string) => {
    if (activationOpeningRef.current?.key !== key) return;
    setActivationOpening(undefined);
  };
  useLayoutEffect(() => {
    if (activationOpening) {
      activationWasOpen.current = true;
      return;
    }
    if (!activationWasOpen.current) return;
    activationWasOpen.current = false;
    const opener = activationOpener.current;
    activationOpener.current = undefined;
    if (opener?.isConnected) opener.focus();
  }, [activationOpening]);
  const applyActivation = (opening: NonNullable<typeof activationOpening>, value: CatalogDefinitionDraft['skillActivation']) => {
    if (appliedActivationOpenings.current.has(opening.key)
      || activationOpeningRef.current?.key !== opening.key
      || liveTarget.current !== targetKey
      || activationOwner.current !== opening.ownerKey
      || fieldsGeneration !== opening.fieldsGeneration
      || !activationAllowedRef.current
      || busyRef.current || recoveryBusyRef.current || recoveringRef.current
      || blockedDomainsRef.current.size > 0 || creationBlockedRef.current
      || stringifyJson(draftRef.current.skillActivation) !== opening.original) return;
    appliedActivationOpenings.current.add(opening.key);
    setDraft(current => ({ ...current, skillActivation: value }));
    closeActivation(opening.key);
  };

  const reportForbidden = useCallback(() => {
    if (!mountedRef.current) return;
    setRevoked(true);
    onForbiddenRef.current();
  }, []);

  const loadInitial = useCallback(async () => {
    const generation = ++readGeneration.current;
    setLoading(true);
    setLoadingError(undefined);
    if (presentation === 'page') {
      setMetadataBaseline(undefined);
      setContentBaseline(undefined);
      setSchema(undefined);
    }
    try {
      if (entryId) {
        const [metadata, content, attributeSchema] = await Promise.all([
          api.getCatalogEntry(campaignId, initialKind, entryId),
          api.getCatalogContent(campaignId, initialKind, entryId),
          api.getCatalogAttributes(campaignId, initialKind),
        ]);
        if (!mountedRef.current || generation !== readGeneration.current) return;
        setMetadataBaseline(metadata);
        setContentBaseline(content);
        setSchema(attributeSchema);
        setDraft(catalogDefinitionDraftFromServer(metadata, content));
      } else {
        const attributeSchema = await api.getCatalogAttributes(campaignId, initialKind);
        if (!mountedRef.current || generation !== readGeneration.current) return;
        setSchema(attributeSchema);
      }
    } catch (error) {
      if (!mountedRef.current || generation !== readGeneration.current) return;
      setLoadingError(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
    } finally {
      if (mountedRef.current && generation === readGeneration.current) setLoading(false);
    }
  }, [api, campaignId, entryId, initialKind, presentation, reportForbidden]);

  useEffect(() => {
    mountedRef.current = true;
    void loadInitial();
    return () => {
      mountedRef.current = false;
      readGeneration.current += 1;
    };
  }, [loadInitial]);

  useEffect(() => {
    if (!initialEditPending.current || loading || loadingError || !schema || !metadataBaseline || !contentBaseline || permissionsPending) return;
    initialEditPending.current = false;
    setInitialEditResolved(true);
    if (canEdit) {
      setEditing(true);
      setAutoFocusName(true);
    } else {
      setStatus('Редактирование недоступно. Открыт просмотр.');
    }
  }, [canEdit, contentBaseline, loading, loadingError, metadataBaseline, permissionsPending, schema]);

  useEffect(() => {
    const intent = editIntent;
    if (!intent || consumedEditIntent.current === intent.token) return;
    if (!entryId || loading || loadingError || !schema || !metadataBaseline || !contentBaseline || permissionsPending) return;
    const consume = () => {
      consumedEditIntent.current = intent.token;
      onEditIntentConsumed?.(intent);
    };
    if (busyRef.current || recoveryBusyRef.current || recovering || blockedDomains.size > 0 || creationBlocked) {
      consume();
      return;
    }
    if (editing) {
      consume();
      return;
    }
    if (canEdit) {
      setAutoFocusName(true);
      setEditing(true);
    } else {
      setStatus('Редактирование недоступно. Открыт просмотр.');
    }
    consume();
  }, [
    blockedDomains.size,
    canEdit,
    contentBaseline,
    creationBlocked,
    editIntent?.token,
    editing,
    entryId,
    loading,
    loadingError,
    metadataBaseline,
    onEditIntentConsumed,
    permissionsPending,
    recovering,
    schema,
  ]);

  useEffect(() => {
    if (autoFocusName && editing && !loading && !loadingError && schema) setAutoFocusName(false);
  }, [autoFocusName, editing, loading, loadingError, schema]);

  const finishClose = (): CampaignPageExitResult => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return 'stayed';
    if (presentation === 'page') clearDirty();
    onCloseRef.current();
    return 'left';
  };
  const close = (): Promise<CampaignPageExitResult> => {
    const needsConfirmation = dirty || blockedDomains.size > 0 || creationBlocked;
    const isDirty = () => dirtyRef.current || blockedDomainsRef.current.size > 0 || creationBlockedRef.current;
    return requestGuardedPageExit(confirmation, {
      isCurrent: () => mountedRef.current && liveTarget.current === targetKey,
      canLeave: () => !busyRef.current && !recoveryBusyRef.current && !recoveringRef.current,
      isDirty,
      decision: {
        title: 'Закрыть редактор?',
        message: 'Закрыть и потерять несохранённые изменения и состояние восстановления?',
        confirmLabel: 'Закрыть без сохранения',
      },
      leave: () => {
        if (needsConfirmation && !isDirty()) return false;
        return finishClose();
      },
    });
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useLayoutEffect(() => {
    const requestExit = async (reason: CampaignPageExitReason) =>
      reason === 'close' && confirmation.pending ? 'stayed' : closeRef.current();
    onExitRequestChange?.(requestExit);
    return () => onExitRequestChange?.(undefined, requestExit);
  }, [confirmation.pending, onExitRequestChange]);
  const requestClose = () => presentation === 'modal' && onModalRequestExit
    ? onModalRequestExit('cancel')
    : close();

  const acceptCreated = (created: CatalogCreateResult) => {
    if (!mountedRef.current) return;
    setCreationBlocked(false);
    setCreationCheckFailed(false);
    onSavedRef.current?.(created.entry, created.content, `create:${created.entry.id}:${created.entry.metadataRevision}:${created.content?.contentRevision ?? ''}`);
    onCloseRef.current();
  };

  const lookupCreated = async () => {
    if (!publishAllowedRef.current) return false;
    setCreationBlocked(true);
    setCreationCheckFailed(false);
    setFailure(undefined);
    try {
      if (!retryRequestRef.current) return false;
      const { entry, content } = await api.createCatalogEntry(campaignId, initialKind, retryRequestRef.current);
      if (!mountedRef.current) return false;
      acceptCreated({ entry, content });
      return true;
    } catch (error) {
      if (mountedRef.current) {
        setCreationCheckFailed(true);
        setFailure(error);
      }
      return false;
    }
  };

  const saveCreation = async () => {
    if (!publishAllowedRef.current || invalid || !draft.name.trim() || busyRef.current || recoveryBusyRef.current || creationBlocked) return;
    const request = retryRequestRef.current ?? {
      requestId,
      name: draft.name,
      isHidden: draft.isHidden,
      ...(initialKind === 'Item' ? { quantityUnit: draft.quantityUnit ?? 'Whole' } : { quantityUnit: null }),
      allowNegative: initialKind === 'Item' && draft.allowNegative,
      description: draft.description,
      attributes: draft.attributes,
      ...(initialKind === 'Skill' ? { skillActivation: draft.skillActivation } : {}),
    };
    retryRequestRef.current ??= request;
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setStatus('');
    try {
      const created = await api.createCatalogEntry(campaignId, initialKind, retryRequestRef.current);
      acceptCreated(created);
    } catch (error) {
      if (!mountedRef.current) return;
      if ((error as { status?: number })?.status === 403) reportForbidden();
      if (isDuplicatePublication(error) || (error instanceof CampaignApiError && error.unknownOutcome)) {
        setCreationBlocked(true);
        setFailure(error);
      } else {
        retryRequestRef.current = undefined;
        setFailure(error);
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const saveExisting = async () => {
    if (!entryId || !editing || !metadataBaseline || !contentBaseline || !canEdit || invalid || busyRef.current || recoveryBusyRef.current || blockedDomains.size > 0) return;
    if (!metadataDirty && !contentDirty) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setStatus('');
    let metadataSaved = false;
    let savedMetadataBaseline = metadataBaseline;
    let activeDomain: Domain = metadataDirty ? 'metadata' : 'content';
    try {
      if (metadataDirty) {
        const result = await api.putCatalogMetadata(campaignId, initialKind, entryId, {
          name: draft.name,
          expectedRevision: getExpectedRevision(metadataBaseline.metadataRevision),
          ...(canPublish && draft.isHidden !== metadataBaseline.isHidden ? { isHidden: draft.isHidden } : {}),
          ...(draft.quantityUnit !== metadataBaseline.quantityUnit ? { quantityUnit: draft.quantityUnit } : {}),
          ...(draft.allowNegative !== metadataBaseline.allowNegative ? { allowNegative: draft.allowNegative } : {}),
        });
        if (!mountedRef.current) return;
        metadataSaved = true;
        savedMetadataBaseline = result;
        setMetadataBaseline(result);
        setDraft(current => ({
          ...current,
          name: result.name,
          isHidden: result.isHidden,
          quantityUnit: result.quantityUnit,
          allowNegative: result.allowNegative,
        }));
        publishMetadataChanged({
          entity: 'catalog',
          ref: { campaignId, kind: initialKind, entryId },
          previousRevision: metadataBaseline.metadataRevision,
          metadata: result,
        });
        onSavedRef.current?.(result, undefined, `metadata:${result.id}:${result.metadataRevision}`);
        setStatus('Название и настройки сохранены.');
      }
      if (metadataSaved && mountedRef.current) {
        activeDomain = 'content';
        let freshContent: CatalogContentEnvelope;
        let freshSchema: CatalogAttributeSchemaEnvelope;
        try {
          [freshContent, freshSchema] = await Promise.all([
            api.getCatalogContent(campaignId, initialKind, entryId),
            api.getCatalogAttributes(campaignId, initialKind),
          ]);
        } catch (error) {
          setBlockedDomains(current => new Set(current).add('content'));
          throw error;
        }
        if (!mountedRef.current) return;
        setSchema(freshSchema);
        const contentChanged = String(freshContent.contentRevision) !== String(contentBaseline.contentRevision)
          || !contentDataEqual(initialKind, freshContent, contentBaseline);
        if (!contentDirty) {
          setContentBaseline(freshContent);
          setDraft(current => ({ ...current, description: freshContent.data.description, attributes: freshContent.data.attributes, skillActivation: freshContent.data.skillActivation ?? { isSwitchable: false, modifiers: [] } }));
          setFieldsGeneration(value => value + 1);
          setBlockedDomains(new Set());
          onSavedRef.current?.(savedMetadataBaseline, freshContent, `saved:${savedMetadataBaseline.id}:${savedMetadataBaseline.metadataRevision}:${freshContent.contentRevision}`);
          setStatus('Название и настройки сохранены.');
          setEditing(false);
          return;
        }
        if (contentChanged) {
          setBlockedDomains(current => new Set(current).add('content'));
          setRecoverySnapshots(current => ({ ...current, content: { metadata: savedMetadataBaseline, content: freshContent, schema: freshSchema } }));
          onSavedRef.current?.(savedMetadataBaseline, freshContent, `saved:${savedMetadataBaseline.id}:${savedMetadataBaseline.metadataRevision}:${freshContent.contentRevision}`);
          setStatus('Название и настройки сохранены. Содержимое изменилось; проверьте актуальные значения перед сохранением черновика.');
          return;
        }
        const freshDefinitions = new Map(freshSchema.data.definitions.map(definition => [definition.id, definition]));
        const changedAttributes = draft.attributes.filter(attribute => {
          const baselineAttribute = contentBaseline.data.attributes.find(value => value.id === attribute.id);
          return !baselineAttribute || stringifyJson(attribute) !== stringifyJson(baselineAttribute);
        });
        const invalidChangedAttribute = changedAttributes.some(attribute => catalogAttributeIssue(freshDefinitions.get(attribute.attributeId), attribute));
        if (invalidChangedAttribute) {
          setBlockedDomains(current => new Set(current).add('content'));
          setRecoverySnapshots(current => ({ ...current, content: { metadata: savedMetadataBaseline, content: freshContent, schema: freshSchema } }));
          onSavedRef.current?.(savedMetadataBaseline, freshContent, `saved:${savedMetadataBaseline.id}:${savedMetadataBaseline.metadataRevision}:${freshContent.contentRevision}`);
          setStatus('Название и настройки сохранены. Проверьте характеристики по актуальной схеме перед сохранением содержимого.');
          return;
        }
      }
      if (contentDirty && mountedRef.current) {
        if (!writeAllowedRef.current) {
          setStatus(metadataSaved
            ? 'Название и настройки сохранены. Запись описания и характеристик остановлена, так как право доступа изменилось.'
            : 'Запись описания и характеристик остановлена, так как право доступа изменилось.');
          return;
        }
        activeDomain = 'content';
        const result = await api.putCatalogContent(campaignId, initialKind, entryId, {
          expectedRevision: getExpectedRevision(contentBaseline.contentRevision),
          description: draft.description,
          attributes: draft.attributes,
          ...(initialKind === 'Skill' ? { skillActivation: draft.skillActivation } : {}),
        });
        if (!mountedRef.current) return;
        setContentBaseline(result);
        setDraft(current => ({ ...current, description: result.data.description, attributes: result.data.attributes, skillActivation: result.data.skillActivation ?? { isSwitchable: false, modifiers: [] } }));
        setFieldsGeneration(value => value + 1);
        onSavedRef.current?.(savedMetadataBaseline, result, `saved:${savedMetadataBaseline.id}:${savedMetadataBaseline.metadataRevision}:${result.contentRevision}`);
        setStatus(metadataSaved ? 'Изменения сохранены.' : 'Описание и характеристики сохранены.');
      }
      if (mountedRef.current && !blockedDomains.size) setEditing(false);
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      if (metadataSaved) {
        setBlockedDomains(current => new Set(current).add('content'));
        setStatus('Название и настройки сохранены. Состояние содержимого не подтверждено; черновик остался.');
      }
      if ((error as { status?: number })?.status === 403) reportForbidden();
      if (isRecoverableWriteFailure(error)) setBlockedDomains(current => new Set(current).add(activeDomain));
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const save = () => {
    const invalidControl = fieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid || !draft.name.trim() || invalidControl) {
      invalidControl?.focus();
      return;
    }
    if (entryId) void saveExisting();
    else void saveCreation();
  };

  const readRecovery = async (domain: Domain) => {
    if (!entryId || busyRef.current || recoveryBusyRef.current) return;
    const operation = ++recoveryGeneration.current;
    recoveryBusyRef.current = true;
    setRecovering(true);
    setFailure(undefined);
    setRecoverySnapshots(current => {
      const next = { ...current };
      delete next[domain];
      return next;
    });
    try {
      const [metadata, content, freshSchema] = await Promise.all([
        api.getCatalogEntry(campaignId, initialKind, entryId),
        api.getCatalogContent(campaignId, initialKind, entryId),
        api.getCatalogAttributes(campaignId, initialKind),
      ]);
      if (!mountedRef.current) return;
      setSchema(freshSchema);
      setRecoverySnapshots(current => ({ ...current, [domain]: { metadata, content, schema: freshSchema } }));
      onSavedRef.current?.(metadata, content, `recovery:${entryId}:${domain}:${operation}:${metadata.metadataRevision}:${content.contentRevision}`);
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
    } finally {
      recoveryBusyRef.current = false;
      if (mountedRef.current) setRecovering(false);
    }
  };

  const applyRecovery = (domain: Domain, action: 'accept' | 'keep', snapshot: RecoverySnapshot) => {
    if (!mountedRef.current || busyRef.current || recoveryBusyRef.current || !writeAllowedRef.current || !blockedDomainsRef.current.has(domain)) return;
    if (domain === 'metadata') {
      setMetadataBaseline(snapshot.metadata);
      if (action === 'accept') {
        setDraft(current => ({
          ...current,
          name: snapshot.metadata.name,
          isHidden: snapshot.metadata.isHidden,
          quantityUnit: snapshot.metadata.quantityUnit,
          allowNegative: snapshot.metadata.allowNegative,
        }));
      }
    } else {
      setContentBaseline(snapshot.content);
      setSchema(snapshot.schema);
      if (action === 'accept') {
        setDraft(current => ({ ...current, description: snapshot.content.data.description, attributes: snapshot.content.data.attributes, skillActivation: snapshot.content.data.skillActivation ?? { isSwitchable: false, modifiers: [] } }));
        setFieldsGeneration(value => value + 1);
      } else {
        const validIds = new Set(snapshot.schema.data.definitions.map(definition => definition.id));
        setDraft(current => ({
          ...current,
          attributes: current.attributes.filter(attribute => validIds.has(attribute.attributeId)),
        }));
        setFieldsGeneration(value => value + 1);
      }
    }
    setBlockedDomains(current => {
      const next = new Set(current);
      next.delete(domain);
      return next;
    });
    setRecoverySnapshots(current => {
      const next = { ...current };
      delete next[domain];
      return next;
    });
    setFailure(undefined);
    setStatus(action === 'accept'
      ? `Использованы актуальные значения: ${domain === 'metadata' ? 'названия и настроек' : 'описания и характеристик'}.`
      : `Черновик сохранён локально; актуальные значения приняты для следующего явного сохранения: ${domain === 'metadata' ? 'названия и настроек' : 'описания и характеристик'}.`);
  };
  const resolveRecovery = (domain: Domain, action: 'accept' | 'keep') => {
    const snapshot = recoverySnapshots[domain];
    if (!snapshot || !blockedDomains.has(domain)) return;
    if (action === 'keep') { applyRecovery(domain, action, snapshot); return; }
    confirmation.confirm({
      title: 'Принять серверную версию?',
      message: 'Заменить черновик этого раздела актуальной серверной версией?',
      confirmLabel: 'Принять серверную версию',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = recoverySnapshotsRef.current[domain];
        const targetRevision = domain === 'metadata' ? snapshot.metadata.metadataRevision : snapshot.content.contentRevision;
        const currentRevision = domain === 'metadata' ? current?.metadata.metadataRevision : current?.content.contentRevision;
        if (
          !mountedRef.current
          || !current
          || current.metadata.id !== snapshot.metadata.id
          || String(currentRevision) !== String(targetRevision)
          || !blockedDomainsRef.current.has(domain)
          || !writeAllowedRef.current
          || busyRef.current
          || recoveryBusyRef.current
        ) return;
        applyRecovery(domain, action, snapshot);
      },
    });
  };

  const entryKind = metadataBaseline?.kind ?? initialKind;
  const kindName = entryKind === 'Item' ? 'предмет' : 'навык';
  const kindGenitive = entryKind === 'Item' ? 'предмета' : 'навыка';
  const title = entryId ? metadataBaseline?.name ?? (entryKind === 'Item' ? 'Предмет' : 'Навык') : `Новый ${kindName}`;
  useLayoutEffect(() => {
    onModalChromeStateChange?.({ title, closeDisabled: busy || recovering || confirmation.pending });
  }, [busy, confirmation.pending, onModalChromeStateChange, recovering, title]);
  const finishCancelEditing = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering || blockedDomains.size > 0 || creationBlocked) return;
    if (metadataBaseline && contentBaseline) setDraft(catalogDefinitionDraftFromServer(metadataBaseline, contentBaseline));
    else setDraft(createCatalogDefinitionDraft(initialKind));
    setInvalid(false);
    setFieldsGeneration(value => value + 1);
    setFailure(undefined);
    setStatus('');
    setEditing(false);
  };
  const cancelEditing = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering || blockedDomains.size > 0 || creationBlocked) return;
    if (!dirty) { finishCancelEditing(); return; }
    confirmation.confirm({ title: 'Отменить изменения?', message: 'Отменить несохранённые изменения?', confirmLabel: 'Отменить изменения', onConfirm: finishCancelEditing });
  };

  const subtitle = audience === 'gm'
    ? `${entryKind === 'Item' ? 'Предмет' : 'Навык'} · Каталог кампании`
    : entryKind === 'Item' ? 'Предмет' : 'Навык';
  const canStartEdit = Boolean(entryId && metadataBaseline && contentBaseline && schema
    && initialEditResolved && !loading && !loadingError && canEdit && !editing);
  const startEditing = () => {
    if (!canStartEdit) return;
    setAutoFocusName(true);
    setEditing(true);
  };
  const canShowPageBack = presentation === 'page' && !hidePageBack
    && (loading || Boolean(loadingError) || !schema || Boolean(entryId && (!initialEditResolved || !editing)));
  const backAction = canShowPageBack
    ? <Button type="button" variant="secondary" disabled={busy || recovering} onClick={() => { void requestClose(); }}>К списку</Button>
    : null;
  const canShare = Boolean(entryId && shareAction && !loading && !loadingError && !permissionsPending && !revoked
    && metadataBaseline && contentBaseline && schema);
  const headerActions = backAction || canShare
    ? <ActionRow justify="end">{backAction}{canShare ? shareAction : null}</ActionRow>
    : undefined;
  const canShowForm = !loading && !loadingError && schema && (!entryId || Boolean(metadataBaseline && contentBaseline));

  const mode = entryId ? editing ? 'edit' : 'read' : 'create';
  const definitionDocument = canShowForm
    ? catalogDefinitionDocument(mode === 'read'
      ? {
        mode,
        draft: metadataBaseline && contentBaseline ? catalogDefinitionDraftFromServer(metadataBaseline, contentBaseline) : draft,
        definitions: schema.data.definitions,
        canEdit: canStartEdit,
        showSettings: audience === 'gm',
        showVisibility: audience === 'gm',
        showEditRules: audience === 'gm',
        onEdit: startEditing,
      }
      : {
        mode,
        draft,
        definitions: schema.data.definitions,
        canEdit,
        canPublish,
        readOnly: fieldReadOnly,
        disabled: fieldDisabled || Boolean(activationOpening),
        busy,
        recovering,
        dirty,
        blocked: blockedDomains.size > 0 || creationBlocked || invalid,
        onChange: {
          name: name => setDraft(current => ({ ...current, name })),
          description: description => setDraft(current => ({ ...current, description })),
          isHidden: isHidden => setDraft(current => ({ ...current, isHidden })),
          quantityUnit: quantityUnit => setDraft(current => ({ ...current, quantityUnit })),
          allowNegative: allowNegative => setDraft(current => ({ ...current, allowNegative })),
        },
        onSave: save,
        onCreate: save,
        onCancel: entryId ? cancelEditing : () => { void requestClose(); },
        ...(initialKind === 'Skill' && activationAllowed
          ? { extraWriteTools: [{ id: 'configure-skill-activation', icon: 'settings' as const, label: 'Настроить активацию', onClick: () => {
            const active = document.activeElement;
            const opener = active instanceof HTMLElement && active.getAttribute('aria-label') === 'Настроить активацию' ? active : undefined;
            openActivation(opener);
          }, disabled: fieldDisabled || Boolean(activationOpening) }] }
          : {}),
        ...(activationOpening ? { blocked: true } : {}),
      })
    : undefined;
  const definitionTools = definitionDocument?.summary.tools ?? [];
  const embeddedDocument = definitionDocument && { ...definitionDocument, summary: { ...definitionDocument.summary, tools: [] } };

  const body = <>
    {loading && <StatePanel kind="loading">Загрузка {kindGenitive}…</StatePanel>}
    {!loading && Boolean(loadingError) && <>
      {presentation === 'page' && (loadingError instanceof CampaignApiError && loadingError.status === 404
        ? <StatePanel kind="empty">Запись недоступна или не найдена.</StatePanel>
        : loadingError instanceof CampaignApiError && loadingError.status === 403
          ? <StatePanel kind="error">Нет доступа к этой записи.</StatePanel>
          : <ApiError error={loadingError} />)}
      {presentation === 'modal' && <ApiError error={loadingError} />}
      <Button type="button" onClick={() => void loadInitial()}>Повторить чтение</Button>
    </>}
    {!loading && !loadingError && schema && (!entryId || Boolean(metadataBaseline && contentBaseline)) ? <>
      {permissionsPending && <p role="status">Проверка прав. До её завершения доступно только чтение.</p>}
      {revoked && <p role="alert">Запись заблокирована после отказа сервера. Проверьте права кампании.</p>}
      {embeddedDocument && <>
           {entryId && editing && isOwner && !canAdmin && <p>Изменения затрагивают {entryKind === 'Item' ? 'предмет' : 'навык'} в каталоге, а не только запись у персонажа.</p>}
           <div ref={fieldsRef}>
              <DocumentView document={embeddedDocument} readTitle="host" autoFocusTitle={autoFocusName} sheetFocusStyle={sheetFocusStyle} />
            {mode !== 'read' && <>
              <FieldSet legend="Характеристики">
                <CatalogAttributeValuesEditor
                  key={fieldsGeneration}
                  definitions={schema.data.definitions}
                  values={draft.attributes}
                  savedValues={contentBaseline?.data.attributes ?? []}
                  onChange={attributes => setDraft(current => ({ ...current, attributes }))}
                  onValidityChange={setAttributesInvalid}
                   disabled={fieldDisabled || Boolean(activationOpening)}
                  readOnly={fieldReadOnly}
                  sheetFocusStyle={sheetFocusStyle}
                />
              </FieldSet>
            </>}
           </div>
      </>}
      {Boolean(failure) && <>
        {!status && <ApiError error={failure} context="edit-write" />}
      </>}
      {status && <Notification kind={failure ? 'warning' : 'info'} eventKey={`catalog-definition:${campaignId}:${initialKind}:${entryId ?? requestId}:${statusEvent}`}>{status}</Notification>}
      {creationBlocked && <section>
        <h3>Проверка публикации</h3>
        <p>Результат создания неизвестен. Повторная команда отправит исходные данные с тем же идентификатором операции.</p>
        {creationCheckFailed && <p role="alert">Результат создания пока не удалось проверить. Проверку можно повторить.</p>}
        <Button type="button" disabled={busy || !canPublish} onClick={() => {
          if (busyRef.current || !publishAllowedRef.current) return;
          busyRef.current = true;
          setBusy(true);
          void lookupCreated().finally(() => {
            busyRef.current = false;
            if (mountedRef.current) setBusy(false);
          });
        }}>Повторить проверку создания</Button>
      </section>}
      </> : null}
      {!initialEditResolved && !loading && !loadingError && <StatePanel kind="loading">Проверка прав…</StatePanel>}
    {!loading && !loadingError && !schema && <Notification kind="error">Схема атрибутов недоступна. Сохранение невозможно.</Notification>}
      {confirmation.dialog}
      {activationOpening && <SkillActivationPage
        campaignId={campaignId}
        targetKey={ownerKey}
        openingKey={activationOpening.key}
        initial={draft.skillActivation}
        disabled={!activationAllowed}
        isCurrent={() => mountedRef.current && liveTarget.current === targetKey && activationOpeningRef.current?.key === activationOpening.key}
        canApply={() => activationAllowedRef.current
          && fieldsGeneration === activationOpening.fieldsGeneration
          && activationOwner.current === activationOpening.ownerKey
          && stringifyJson(draftRef.current.skillActivation) === activationOpening.original
          && !busyRef.current && !recoveryBusyRef.current && !recoveringRef.current
          && blockedDomainsRef.current.size === 0 && !creationBlockedRef.current}
        onApply={value => applyActivation(activationOpening, value)}
        onClose={() => closeActivation(activationOpening.key)}
      />}
  </>;

  return <MaterialDetailPage
    title={title}
    typeLabel={subtitle}
    actions={headerActions}
    tools={definitionTools}
    onDismiss={presentation === 'modal' ? close : undefined}
    closeDisabled={busy || recovering || confirmation.pending}
    renderHost={renderMaterialHost}
  >{body}</MaterialDetailPage>;
};
