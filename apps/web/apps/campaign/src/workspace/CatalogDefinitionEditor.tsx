import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionRow, Button, IconButton, ModalPortal, Notification, PageHeader, Panel, StatePanel } from './CampaignSheetUI';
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
import { CatalogDefinitionFields, createCatalogDefinitionDraft } from './CatalogDefinitionFields';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';
import OwnCatalogDefinitionFields from './OwnCatalogDefinitionFields';
import CatalogDefinitionReadView from './CatalogDefinitionReadView';
import { PlayerMaterialDetailFrame } from './PlayerMaterialDetailFrame';
import { useConfirmation } from './useConfirmation';
import type { WorkspaceEditIntent } from './WorkspacePageRequest';

type Domain = 'metadata' | 'content';
type RecoverySnapshot = { metadata: CatalogMetadata; content: CatalogContentEnvelope; schema: CatalogAttributeSchemaEnvelope };

export type CatalogDefinitionEditorProps = {
  campaignId: number;
  entryId?: string;
  initialMode?: 'view' | 'edit';
  editIntent?: WorkspaceEditIntent;
  initialKind: CatalogKind;
  canAdmin: boolean;
  audience?: 'gm' | 'player';
  permissionsPending?: boolean;
  onClose: () => void;
  onSaved?: (metadata: CatalogMetadata, content?: CatalogContentEnvelope) => void;
  onTitleResolved?: (title: string) => void;
  onEditIntentConsumed?: (intent: WorkspaceEditIntent) => void;
  onForbidden: () => void;
  presentation?: 'modal' | 'page';
  hidePageBack?: boolean;
  playerMaterialDetail?: 'desktop' | 'mobile';
  sheetFocusStyle?: boolean;
};

function draftFromServer(metadata: CatalogMetadata, content: CatalogContentEnvelope): CatalogDefinitionDraft {
  return {
    name: metadata.name,
    kind: metadata.kind,
    isHidden: metadata.isHidden,
    quantityUnit: metadata.quantityUnit,
    allowNegative: metadata.allowNegative,
    description: content.data.description,
    attributes: content.data.attributes,
    skillActivation: content.data.skillActivation ?? { isSwitchable: false, modifiers: [] },
  };
}

function safeFailureMessage(error: unknown): string {
  if (!(error instanceof CampaignApiError)) return 'Не удалось выполнить операцию. Попробуйте ещё раз.';
  if (error.unknownOutcome || error.status === 0) return 'Результат записи пока не подтверждён. Проверьте актуальные данные перед продолжением.';
  if (error.status === 400) return 'Проверьте введённые данные.';
  if (error.status === 403) return 'Право записи больше недоступно.';
  if (error.status === 404) return 'Не удалось подтвердить созданную запись каталога.';
  if (error.status === 409) return 'Данные изменились на сервере. Перечитайте актуальную версию.';
  if (error.status === 503) return 'Сервис временно недоступен.';
  return 'Не удалось выполнить операцию. Попробуйте ещё раз.';
}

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
  presentation = 'modal',
  hidePageBack = false,
  playerMaterialDetail,
  sheetFocusStyle = false,
}) => {
  const { api, sessionKey } = useWorkspace();
  const { publishMetadataChanged } = useMaterialMetadataChanges();
  const catalogDeletion = useOptionalCatalogDeletion();
  const confirmation = useConfirmation();
  useEffect(() => { confirmation.cancel(); }, [sessionKey, campaignId, entryId, initialKind]);
  const auth = useAuth();
  const requestIdRef = useRef<string | null>(null);
  const requestId = requestIdRef.current ?? (requestIdRef.current = crypto.randomUUID());
  const retryRequestRef = useRef<CatalogCreateRequest | undefined>(undefined);
  const busyRef = useRef(false);
  const recoveryBusyRef = useRef(false);
  const mountedRef = useRef(false);
  const readGeneration = useRef(0);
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
  const [fieldsGeneration, setFieldsGeneration] = useState(0);
  const [failure, setFailure] = useState<unknown>();
  const [status, setStatus] = useState('');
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
        setDraft(draftFromServer(metadata, content));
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

  const finishClose = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    if (presentation === 'page') clearDirty();
    onCloseRef.current();
  };
  const close = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    if (!dirty && blockedDomains.size === 0 && !creationBlocked) { finishClose(); return; }
    confirmation.confirm({ title: 'Закрыть редактор?', message: 'Закрыть и потерять несохранённые изменения и состояние восстановления?', confirmLabel: 'Закрыть без сохранения', onConfirm: finishClose });
  };

  const acceptCreated = (created: CatalogCreateResult) => {
    if (!mountedRef.current) return;
    setCreationBlocked(false);
    setCreationCheckFailed(false);
    onSavedRef.current?.(created.entry, created.content);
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
        onSavedRef.current?.(result);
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
          onSavedRef.current?.(savedMetadataBaseline, freshContent);
          setStatus('Название и настройки сохранены.');
          setEditing(false);
          return;
        }
        if (contentChanged) {
          setBlockedDomains(current => new Set(current).add('content'));
          setRecoverySnapshots(current => ({ ...current, content: { metadata: savedMetadataBaseline, content: freshContent, schema: freshSchema } }));
          onSavedRef.current?.(savedMetadataBaseline, freshContent);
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
          onSavedRef.current?.(savedMetadataBaseline, freshContent);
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
        onSavedRef.current?.(savedMetadataBaseline, result);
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
    if (entryId) void saveExisting();
    else void saveCreation();
  };

  const readRecovery = async (domain: Domain) => {
    if (!entryId || busyRef.current || recoveryBusyRef.current) return;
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
      onSavedRef.current?.(metadata, content);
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
  const fieldReadOnly = !canEdit || loading || Boolean(loadingError);
  const fieldDisabled = busy || recovering || permissionsPending || revoked || creationBlocked;
  const finishCancelEditing = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering || blockedDomains.size > 0 || creationBlocked) return;
    if (metadataBaseline && contentBaseline) setDraft(draftFromServer(metadataBaseline, contentBaseline));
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
  const closeLabel = presentation === 'page' ? 'К списку' : 'Закрыть';
  const showPageBack = presentation !== 'page' || !hidePageBack;
  const footer = <ActionRow justify="end">
    {!loading && !loadingError && schema && (!entryId || Boolean(metadataBaseline && contentBaseline)) && (entryId && !initialEditResolved
      ? showPageBack && <Button type="button" variant="secondary" disabled={busy || recovering} onClick={close}>{closeLabel}</Button>
      : entryId
      ? editing
        ? <>
          <Button type="button" variant="secondary" disabled={busy || recovering || blockedDomains.size > 0 || creationBlocked} onClick={cancelEditing}>Отменить изменения</Button>
          {canEdit && <Button type="button" disabled={busy || recovering || invalid || !metadataDirty && !contentDirty || blockedDomains.size > 0} onClick={save}>{busy ? 'Сохранение…' : 'Сохранить'}</Button>}
        </>
        : <>
          {showPageBack && <Button type="button" variant="secondary" disabled={busy || recovering} onClick={close}>{closeLabel}</Button>}
          {canEdit && <Button type="button" onClick={() => { setAutoFocusName(true); setEditing(true); }}>Редактировать</Button>}
        </>
      : <>
        <Button type="button" variant="secondary" disabled={busy || recovering} onClick={close}>Отмена</Button>
        {canPublish && <Button type="button" disabled={busy || recovering || invalid || !draft.name.trim() || creationBlocked} onClick={save}>{busy ? 'Создание…' : `Создать ${kindName}`}</Button>}
      </>)}
    {(loading || loadingError || !schema) && showPageBack && <Button type="button" variant="secondary" disabled={busy || recovering} onClick={close}>{closeLabel}</Button>}
  </ActionRow>;

  const body = <>
    {loading && <StatePanel kind="loading">Загрузка {kindGenitive}…</StatePanel>}
    {!loading && Boolean(loadingError) && <>
      {presentation === 'page' && (loadingError instanceof CampaignApiError && loadingError.status === 404
        ? <StatePanel kind="empty">Запись недоступна или не найдена.</StatePanel>
        : loadingError instanceof CampaignApiError && loadingError.status === 403
          ? <StatePanel kind="error">Нет доступа к этой записи.</StatePanel>
          : <ApiError error={loadingError} />)}
      {presentation === 'modal' && <><ApiError error={loadingError} /><p role="alert">Не удалось загрузить полные данные {entryKind === 'Item' ? 'предмета' : 'навыка'}. Редактирование недоступно.</p></>}
      <Button type="button" onClick={() => void loadInitial()}>Повторить чтение</Button>
    </>}
    {!loading && !loadingError && schema && (!entryId || Boolean(metadataBaseline && contentBaseline)) ? <>
      {permissionsPending && <p role="status">Проверка прав. До её завершения доступно только чтение.</p>}
      {revoked && <p role="alert">Запись заблокирована после отказа сервера. Проверьте права кампании.</p>}
      {entryId && !editing && initialEditResolved && metadataBaseline && contentBaseline && <>
        <CatalogDefinitionReadView metadata={metadataBaseline} content={contentBaseline} definitions={schema.data.definitions} showSettings={audience === 'gm' || isOwner && entryKind === 'Item'} showVisibility={audience === 'gm'} showEditRules={audience === 'gm'} playerMaterialDetail={Boolean(playerMaterialDetail)} />
      </>}
      {(!entryId || editing) && <>
        {entryId && isOwner && !canAdmin && <p>Изменения затрагивают {entryKind === 'Item' ? 'предмет' : 'навык'} в каталоге, а не только запись у персонажа.</p>}
        {entryId && isOwner && !canAdmin
          ? <OwnCatalogDefinitionFields key={fieldsGeneration} campaignId={campaignId} draft={draft} onChange={setDraft} definitions={schema.data.definitions} savedAttributes={contentBaseline?.data.attributes ?? []} readOnly={fieldReadOnly} disabled={fieldDisabled} onValidityChange={setInvalid} autoFocusName={autoFocusName} sheetFocusStyle={sheetFocusStyle} />
          : <CatalogDefinitionFields key={fieldsGeneration} campaignId={campaignId} draft={draft} onChange={setDraft} definitions={schema.data.definitions} canPublish={canPublish} savedAttributes={contentBaseline?.data.attributes ?? []} readOnly={fieldReadOnly} disabled={fieldDisabled} onValidityChange={setInvalid} autoFocusName={autoFocusName} sheetFocusStyle={sheetFocusStyle} />}
      </>}
      {Boolean(failure) && <>
        <ApiError error={failure} />
        <p role="alert">{safeFailureMessage(failure)}</p>
      </>}
      {status && <p role="status">{status}</p>}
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
      {entryId && blockedDomains.size > 0 && <section>
        <h3>Восстановление сохранения</h3>
        {[...blockedDomains].map(domain => {
          const snapshot = recoverySnapshots[domain];
          const label = domain === 'metadata' ? 'названия и настроек' : 'описания и характеристик';
          return <div key={domain}>
            <p>Изменения {label} не сохранены. Проверьте актуальные данные перед продолжением.</p>
            {!snapshot
              ? <Button type="button" disabled={recovering || busy} onClick={() => void readRecovery(domain)}>Проверить актуальные данные</Button>
              : <>
                <p>Актуальные данные загружены. Выберите, как продолжить.</p>
                <Button type="button" disabled={recovering || busy} onClick={() => resolveRecovery(domain, 'accept')}>Использовать актуальные значения</Button>
                <Button type="button" variant="secondary" disabled={recovering || busy} onClick={() => resolveRecovery(domain, 'keep')}>Оставить мой черновик</Button>
              </>}
          </div>;
        })}
      </section>}
      </> : null}
      {!initialEditResolved && !loading && !loadingError && <StatePanel kind="loading">Проверка прав…</StatePanel>}
    {!loading && !loadingError && !schema && <Notification kind="error">Схема атрибутов недоступна. Сохранение невозможно.</Notification>}
    {confirmation.dialog}
  </>;

  if (playerMaterialDetail && audience === 'player' && entryId) return <PlayerMaterialDetailFrame
    title={title}
    type={subtitle}
    mobile={playerMaterialDetail === 'mobile'}
    onClose={onClose}
    closeDisabled={busy || recovering || confirmation.pending}
    editAction={!editing && canEdit && initialEditResolved && !loading && !loadingError && schema && metadataBaseline && contentBaseline
      ? <IconButton icon="edit" title="Редактировать" ariaLabel="Редактировать" size="small" variant="ghost" onClick={() => { setAutoFocusName(true); setEditing(true); }} />
      : undefined}
  >{body}{editing && footer}</PlayerMaterialDetailFrame>;

  if (presentation === 'page') return <article>
    <PageHeader title={title} subtitle={subtitle} actions={footer} />
    <Panel>{body}</Panel>
  </article>;

  return <ModalPortal isOpen onClose={close} title={title} subtitle={subtitle} footer={footer} size="wide" dismissDisabled={busy || recovering || confirmation.pending}>
    {body}
  </ModalPortal>;
};
