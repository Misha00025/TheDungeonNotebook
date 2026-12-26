import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, DocumentView, StatePanel } from './CampaignSheetUI';
import { useAuth } from '@tdn/shared';
import { useResource } from './hooks';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCharacterCatalog } from './CharacterCatalogContext';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import { createCatalogDefinitionDraft } from './CatalogDefinitionFields';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';
import { catalogDefinitionDocument, catalogDefinitionDraftFromServer } from './catalogDefinitionDocument';
import { stringifyJson } from './json';
import { useConfirmation } from './useConfirmation';
import styles from './CharacterCatalogDialog.module.css';
import CatalogBrowser from './CatalogBrowser';
import type { CatalogKind, CatalogMetadata, CharacterCatalogEntryEnvelope, CharacterCatalogAddRequest, CharacterCatalogCreateRequest } from './catalogTypes';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';

type Props = {
  kind: CatalogKind;
  sheetFocusStyle?: boolean;
  canPublishDefinition: boolean;
  characterName?: string;
  definitionPermissionsPending: boolean;
  audience: 'gm' | 'player';
  onDefinitionForbidden?: () => void;
  onAdded?: (entry: CharacterCatalogEntryEnvelope) => void;
  onClose: () => void;
};

type Preview = { metadata: CatalogMetadata; content: import('./catalogTypes').CatalogContentEnvelope };
type AddResponse = { requestId: string; entry: CharacterCatalogEntryEnvelope };
type Mode = 'catalog' | 'create';

function isUncertainOrDuplicate(error: unknown): boolean {
  return error instanceof CampaignApiError && (
    error.unknownOutcome
    || error.status === 0
    || ['addition_already_applied', 'already_published', 'content_already_prepared'].includes(error.problem.code)
  );
}

function unknownOutcome(detail: string) {
  return new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail }, true);
}

export default function CharacterDirectCatalogAdd({
  kind,
  sheetFocusStyle = false,
  canPublishDefinition,
  characterName,
  definitionPermissionsPending,
  audience,
  onDefinitionForbidden,
  onAdded,
  onClose,
}: Props) {
  const { api, sessionKey } = useWorkspace();
  const confirmation = useConfirmation();
  const auth = useAuth();
  const catalog = useCharacterCatalog();
  const [openingKey] = useState(() => crypto.randomUUID());
  const identity = `${sessionKey}:${catalog.campaignId}:${catalog.characterId}:${kind}`;
  const targetIdentity = `${identity}:${openingKey}`;
  const liveTarget = useRef(identity);
  liveTarget.current = targetIdentity;
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const expectedDefinitionIdRef = useRef<string | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  const onAddedRef = useRef(onAdded);
  const canWriteRef = useRef(false);
  const previewTriggerRef = useRef<HTMLElement | null>(null);
  const createTriggerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef<'preview' | 'create' | undefined>(undefined);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('catalog');
  const [previewEntryId, setPreviewEntryId] = useState<string>();
  const [draft, setDraft] = useState<CatalogDefinitionDraft>(() => ({
    ...createCatalogDefinitionDraft(kind),
    isHidden: !canPublishDefinition,
  }));
  const [baseline, setBaseline] = useState(draft);
  const [attributesInvalid, setAttributesInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyDefinitionId, setBusyDefinitionId] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const schemaReady = catalog.definitions !== undefined && !catalog.schemaLoading;
  const canWrite = catalog.canRead && catalog.canWrite && !catalog.permissionsPending && !definitionPermissionsPending;
  const canPublish = canPublishDefinition && canWrite;
  canWriteRef.current = canWrite;
  onCloseRef.current = onClose;
  onAddedRef.current = onAdded;
  const preview = useResource(`${targetIdentity}:definition-preview:${previewEntryId ?? ''}`, async () => {
    if (!previewEntryId) throw new Error('Preview entry is unavailable.');
    const [metadata, content] = await Promise.all([
      api.getCatalogEntry(catalog.campaignId, kind, previewEntryId),
      api.getCatalogContent(catalog.campaignId, kind, previewEntryId),
    ]);
    if (metadata.id !== previewEntryId || metadata.campaignId !== catalog.campaignId || metadata.kind !== kind) {
      throw new CampaignApiError(404, { code: 'not_found', title: 'Not found', detail: 'Catalog definition is unavailable.' });
    }
    return { metadata, content };
  }, mode === 'catalog' && Boolean(previewEntryId) && !blocked && catalog.canRead && !catalog.permissionsPending);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { confirmation.invalidate(); }, [identity]);
  useEffect(() => {
    if ((preview.error as { status?: number } | undefined)?.status !== 403) return;
    if (onDefinitionForbidden) onDefinitionForbidden();
    else catalog.reportAccessFailure(preview.error);
  }, [catalog.reportAccessFailure, onDefinitionForbidden, preview.error]);
  useEffect(() => {
    if (previewEntryId && mode === 'catalog') {
      fieldsRef.current?.focus();
      return;
    }
    const restore = restoreFocusRef.current;
    if (!restore || previewEntryId || mode === 'create') return;
    restoreFocusRef.current = undefined;
    const target = restore === 'preview' ? previewTriggerRef.current : createTriggerRef.current;
    if (target?.isConnected) target.focus();
  }, [mode, previewEntryId]);

  const draftDirty = stringifyJson(draft) !== stringifyJson(baseline);
  const invalid = !draft.name.trim() || attributesInvalid;
  const dirty = mode === 'create' && draftDirty;
  const exitStateRef = useRef({ dirty: false, blocked: false });
  exitStateRef.current = { dirty, blocked };
  useDirtyDraft(`character-catalog-direct-add-${identity}`, dirty || blocked);

  const targetIsCurrent = () => mountedRef.current && liveTarget.current === targetIdentity;
  const completeConfirmedEntry = (entry: CharacterCatalogEntryEnvelope) => {
    if (!targetIsCurrent()) return;
    catalog.upsert(entry);
    setBlocked(false);
    onAddedRef.current?.(entry);
    onCloseRef.current();
  };
  const acceptResult = (
    response: AddResponse,
    requestId: string,
    existingDefinitionId?: string,
  ): response is AddResponse => {
    if (response.requestId !== requestId) {
      setBlocked(true);
      setFailure(unknownOutcome('The add response did not match the submitted operation.'));
      return false;
    }
    const entry = response.entry;
    if (entry.record.campaignId !== catalog.campaignId || entry.record.characterId !== catalog.characterId
      || entry.definition.kind !== kind
      || existingDefinitionId && (entry.record.catalogEntryId !== existingDefinitionId || entry.definition.id !== existingDefinitionId)) {
      setBlocked(true);
      setFailure(unknownOutcome('The add response did not match the current character and definition.'));
      return false;
    }
    return true;
  };
  const startWrite = (definitionId?: string) => {
    if (busyRef.current || blocked || !targetIsCurrent() || !catalog.canRead || !canWriteRef.current
      || catalog.permissionsPending || definitionPermissionsPending || !schemaReady) return undefined;
    const requestId = crypto.randomUUID();
    expectedDefinitionIdRef.current = definitionId;
    busyRef.current = true;
    setBusy(true);
    setBusyDefinitionId(definitionId);
    setFailure(undefined);
    return requestId;
  };
  const addDefinition = async (
    metadata: CatalogMetadata,
    reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean,
  ) => {
    if (metadata.id === '' || metadata.campaignId !== catalog.campaignId || metadata.kind !== kind) return;
    const requestId = startWrite(metadata.id);
    if (!requestId) return;
    const payload: CharacterCatalogAddRequest = {
      requestId,
      catalogEntryId: metadata.id,
      quantity: kind === 'Item' ? 1 : null,
      attributes: [],
    };
    try {
      const response = await catalog.runWrite(() => api.addCharacterEntry(catalog.campaignId, kind, catalog.characterId, payload));
      if (!targetIsCurrent()) return;
      if (acceptResult(response, requestId, metadata.id)) reportResult(response.entry);
    } catch (error) {
      if (!targetIsCurrent()) return;
      if (error instanceof CampaignApiError && error.status === 403) catalog.reportAccessFailure(error);
      if (isUncertainOrDuplicate(error)) setBlocked(true);
      setFailure(error);
    } finally {
      busyRef.current = false;
      if (targetIsCurrent()) {
        setBusy(false);
        setBusyDefinitionId(undefined);
      }
    }
  };
  const createAndAdd = async (reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean) => {
    if (busyRef.current || blocked || !targetIsCurrent() || !catalog.canRead || !canWriteRef.current
      || catalog.permissionsPending || definitionPermissionsPending || !schemaReady) return;
    if (invalid) {
      fieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const requestId = startWrite();
    if (!requestId) return;
    const payload: CharacterCatalogCreateRequest = {
      requestId,
      definition: {
        name: draft.name,
        isHidden: canPublish ? draft.isHidden : true,
        quantityUnit: kind === 'Item' ? draft.quantityUnit ?? 'Whole' : null,
        allowNegative: kind === 'Item' && draft.allowNegative,
        description: draft.description,
        attributes: draft.attributes,
      },
      quantity: kind === 'Item' ? 1 : null,
      attributes: [],
    };
    try {
      const response = await catalog.runWrite(() => api.createOwnCharacterEntry(catalog.campaignId, kind, catalog.characterId, payload));
      if (!targetIsCurrent()) return;
      if (acceptResult(response, requestId)) reportResult(response.entry);
    } catch (error) {
      if (!targetIsCurrent()) return;
      if (error instanceof CampaignApiError && error.status === 403) catalog.reportAccessFailure(error);
      if (isUncertainOrDuplicate(error)) setBlocked(true);
      setFailure(error);
    } finally {
      busyRef.current = false;
      if (targetIsCurrent()) setBusy(false);
    }
  };

  const openPreview = (metadata: CatalogMetadata) => {
    if (busyRef.current || blocked || metadata.campaignId !== catalog.campaignId || metadata.kind !== kind) return;
    previewTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    restoreFocusRef.current = undefined;
    setPreviewEntryId(metadata.id);
  };
  const closePreview = () => {
    restoreFocusRef.current = 'preview';
    setPreviewEntryId(undefined);
  };
  const startCreate = () => {
    if (busyRef.current || blocked || !canWriteRef.current || !schemaReady) return;
    createTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const initial = { ...createCatalogDefinitionDraft(kind), isHidden: !canPublishDefinition };
    setDraft(initial);
    setBaseline(initial);
    setAttributesInvalid(false);
    setFailure(undefined);
    setMode('create');
  };
  const returnToCatalog = () => {
    if (busyRef.current || blocked || confirmation.pending) return;
    if (!dirty) {
      setMode('catalog');
      setDraft(baseline);
      setAttributesInvalid(false);
      restoreFocusRef.current = 'create';
      return;
    }
    confirmation.confirm({
      title: 'Отменить создание записи?',
      message: 'Отменить черновик и вернуться к каталогу?',
      confirmLabel: 'Отменить создание',
      onConfirm: () => {
        if (busyRef.current || blocked || !targetIsCurrent()) return;
        setDraft(baseline);
        setAttributesInvalid(false);
        setMode('catalog');
        restoreFocusRef.current = 'create';
      },
    });
  };
  const requestExit = (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    void reason;
    const wasBlocked = exitStateRef.current.blocked;
    return requestGuardedPageExit(confirmation, {
      isCurrent: targetIsCurrent,
      canLeave: () => !busyRef.current,
      isDirty: () => exitStateRef.current.dirty || exitStateRef.current.blocked,
      decision: {
        title: wasBlocked ? 'Закрыть операцию с неизвестным результатом?' : 'Закрыть добавление?',
        message: wasBlocked ? 'Результат добавления неизвестен. Закрыть операцию?' : 'Закрыть и потерять черновик?',
        confirmLabel: wasBlocked ? 'Закрыть операцию' : 'Закрыть без сохранения',
      },
      leave: () => {
        if (!targetIsCurrent()) return false;
        onCloseRef.current();
        return true;
      },
    });
  };

  const title = kind === 'Item' ? 'Добавить предмет' : 'Добавить навык';
  const state = { mode, previewEntryId, preview, draft, attributesInvalid, busy, blocked, failure, dirty, schemaReady, canWrite, canPublish };
  const commands = { openPreview, closePreview, startCreate, returnToCatalog, addDefinition, createAndAdd, setDraft, setAttributesInvalid };
  const footer = (
    _reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean,
    exit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>,
  ) => <div className={styles.footer}>
    <span />
    <ActionRow className={styles.footerActions} justify="end">
      {mode === 'create'
        ? <Button type="button" variant="secondary" disabled={busy || blocked} onClick={returnToCatalog}>Отмена</Button>
        : <Button type="button" variant="secondary" disabled={busy} onClick={() => { void exit('cancel'); }}>Закрыть</Button>}
    </ActionRow>
  </div>;
  const page = {
    descriptor: { key: targetIdentity, title },
    state,
    commands,
    requestExit,
    isCurrent: targetIsCurrent,
    isResultValid: (entry: CharacterCatalogEntryEnvelope) => entry.record.campaignId === catalog.campaignId
      && targetIsCurrent() && entry.record.characterId === catalog.characterId && entry.definition.kind === kind
      && (!expectedDefinitionIdRef.current || entry.record.catalogEntryId === expectedDefinitionIdRef.current
        && entry.definition.id === expectedDefinitionIdRef.current),
    resultless: false as const,
    continuation: completeConfirmedEntry,
    completionKey: (entry: CharacterCatalogEntryEnvelope) => `${entry.record.id}:${entry.record.metadataRevision}:${entry.localContentRevision}`,
    bindBody: ({ state: { mode, previewEntryId, preview, draft, attributesInvalid, busy, blocked, failure, schemaReady, canWrite, canPublish }, commands: { openPreview, closePreview, startCreate, returnToCatalog, addDefinition, createAndAdd, setDraft, setAttributesInvalid }, reportResult }) => {
      const readyPreview = preview.data && schemaReady && !preview.loading && !preview.error ? preview.data : undefined;
      const previewDocument = readyPreview
        ? (() => {
            const { metadata, content } = readyPreview;
            const document = catalogDefinitionDocument({
              mode: 'read',
              draft: catalogDefinitionDraftFromServer(metadata, content),
              definitions: catalog.definitions ?? [],
              canEdit: false,
              showSettings: audience === 'gm' || metadata.kind === 'Item'
                && metadata.creatorUserId !== null && metadata.creatorUserId === Number(auth.userId),
              showVisibility: audience === 'gm',
              showEditRules: audience === 'gm',
            });
            return {
              ...document,
              summary: {
                ...document.summary,
                tools: [
                  ...document.summary.tools,
                  {
                    id: 'add-to-character',
                    icon: 'add' as const,
                    label: 'Добавить персонажу',
                    variant: 'primary' as const,
                    disabled: busy || blocked || !catalog.canRead || !canWrite || !schemaReady,
                    busy,
                    onClick: () => { void addDefinition(metadata, reportResult); },
                  },
                  {
                    id: 'back-to-catalog',
                    icon: 'arrow-left' as const,
                    label: 'Назад к каталогу',
                    variant: 'secondary' as const,
                    disabled: busy || blocked,
                    onClick: closePreview,
                  },
                ],
              },
            };
          })()
        : undefined;
      return <>
      <div ref={fieldsRef} tabIndex={-1} className={styles.content}>
      <div style={{ display: mode === 'catalog' && !previewEntryId ? undefined : 'none' }}>
          {catalog.canRead && !blocked && <CatalogBrowser
            campaignId={catalog.campaignId}
            kind={kind}
            audience={audience}
            canManage={false}
            permissionsPending={definitionPermissionsPending}
            onForbidden={() => onDefinitionForbidden?.()}
            onOpenDefinition={openPreview}
            onAddDefinition={metadata => { void addDefinition(metadata, reportResult); }}
            addDefinitionDisabled={busy || blocked || !catalog.canRead || !canWrite || !schemaReady}
            addDefinitionBusyId={busy ? expectedDefinitionIdRef.current ?? undefined : undefined}
            onCreateDefinition={startCreate}
            createDefinitionDisabled={busy || blocked || !catalog.canRead || !canWrite || !schemaReady}
            createDefinitionBusy={busy && mode === 'create'}
            sheetFocusStyle={sheetFocusStyle}
          />}
        </div>
        {catalog.permissionsPending && <p role="status">Проверка прав. Добавление пока недоступно.</p>}
        {!catalog.canRead && !catalog.permissionsPending && <StatePanel kind="error">Нет доступа к записям этого персонажа.</StatePanel>}
        {Boolean(catalog.schemaError) && <>
          <ApiError error={catalog.schemaError} />
          <Button type="button" disabled={busy || blocked || definitionPermissionsPending} onClick={catalog.reload}>Повторить чтение схемы</Button>
        </>}
        {previewEntryId && <section className={styles.section}>
          {preview.loading && <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>}
          {Boolean(preview.error) && <ApiError error={preview.error} onRetry={preview.reload} />}
          {previewDocument && <DocumentView document={previewDocument} readTitle="show" />}
          {!schemaReady && !catalog.schemaError && <StatePanel kind="loading">Загрузка характеристик…</StatePanel>}
          {!readyPreview && <Button type="button" size="small" variant="secondary" disabled={busy || blocked} onClick={closePreview}>Назад к каталогу</Button>}
        </section>}
        {mode === 'create' && <section className={styles.section}>
          {!schemaReady
            ? catalog.schemaError
              ? <p role="alert">Схема характеристик недоступна. Создание невозможно.</p>
              : <StatePanel kind="loading">Загрузка характеристик…</StatePanel>
            : <>
              <DocumentView document={catalogDefinitionDocument({
                mode: 'create',
                draft,
                definitions: catalog.definitions ?? [],
                canEdit: canWrite,
                canPublish,
                canCreate: canWrite && !blocked,
                createLabel: kind === 'Item' ? 'Создать предмет и добавить' : 'Создать навык и добавить',
                disabled: busy || blocked || !canWrite,
                busy,
                recovering: false,
                dirty: stringifyJson(draft) !== stringifyJson(baseline),
                blocked,
                onChange: {
                  name: name => setDraft(current => ({ ...current, name })),
                  description: description => setDraft(current => ({ ...current, description })),
                  isHidden: isHidden => setDraft(current => ({ ...current, isHidden })),
                  quantityUnit: quantityUnit => setDraft(current => ({ ...current, quantityUnit })),
                  allowNegative: allowNegative => setDraft(current => ({ ...current, allowNegative })),
                },
                onSave: () => undefined,
                onCreate: () => { void createAndAdd(reportResult); },
                onCancel: returnToCatalog,
              })} readTitle="host" />
              <section className={styles.section}>
                <h3>Характеристики</h3>
                <CatalogAttributeValuesEditor
                  definitions={catalog.definitions ?? []}
                  values={draft.attributes}
                  onChange={attributes => setDraft(current => ({ ...current, attributes }))}
                  onValidityChange={setAttributesInvalid}
                  disabled={busy || blocked || !canWrite}
                  readOnly={!canWrite}
                  sheetFocusStyle={sheetFocusStyle}
                />
              </section>
              {!canPublish && <p className={styles.context}>Не публикуется в общем каталоге</p>}
            </>}
        </section>}
        {Boolean(failure) && <ApiError error={failure} />}
        {blocked && <section className={styles.section}>
          <h3>Операция остановлена</h3>
          <p>Результат добавления неизвестен. Операция остановлена; не повторяйте её вслепую.</p>
        </section>}
      </div>
      {confirmation.dialog}
      </>;
    },
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CharacterCatalogEntryEnvelope>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={targetIdentity} title={title} subtitle={characterName ? `У персонажа «${characterName}»` : undefined} size="wide" dismissDisabled={busy || confirmation.pending} footer={footer} />;
}
