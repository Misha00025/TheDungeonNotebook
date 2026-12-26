import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, FieldSet, Notification, StatePanel } from './CampaignSheetUI';
import { useAuth } from '@tdn/shared';
import { compareNumber } from 'lossless-json';
import { useResource } from './hooks';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { characterEntryFromBestiaryChoice, useCharacterCatalog } from './CharacterCatalogContext';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import { CatalogDefinitionBasics, CatalogDefinitionSettings, createCatalogDefinitionDraft } from './CatalogDefinitionFields';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';
import { CharacterQuantityInput } from './CharacterQuantityInput';
import { catalogAttributeField, catalogAttributeIssue } from './catalogModel';
import { supportsCharacterAttributes, validateCharacterQuantity } from './characterCatalogModel';
import { stringifyJson } from './json';
import CharacterCatalogAttributes from './CharacterCatalogAttributes';
import { CatalogAttributeReadout } from './CatalogAttributeReadout';
import CatalogBrowser from './CatalogBrowser';
import CatalogDefinitionReadView from './CatalogDefinitionReadView';
import { useConfirmation } from './useConfirmation';
import styles from './CharacterCatalogDialog.module.css';
import type { CatalogAttributeOccurrence, CatalogKind, CatalogMetadata, CatalogContentEnvelope, CharacterCatalogAddRequest, CharacterCatalogCreateRequest, CharacterCatalogEntryEnvelope } from './catalogTypes';
import type { JsonNumber } from './types';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

type Mode = 'catalog' | 'own';
export type CharacterCatalogAddDialogProps = {
  kind: CatalogKind;
  sheetFocusStyle?: boolean;
  canPublishDefinition?: boolean;
  characterName?: string;
  definitionPermissionsPending?: boolean;
  audience?: 'gm' | 'player';
  onDefinitionForbidden?: () => void;
  onAdded?: (entry: CharacterCatalogEntryEnvelope) => void;
  onClose: () => void;
};

function isUncertainOrDuplicate(error: unknown): boolean {
  return error instanceof CampaignApiError && (
    error.unknownOutcome
    || error.status === 0
    || ['addition_already_applied', 'already_published', 'content_already_prepared'].includes(error.problem.code)
  );
}

function isQuantityServerError(error: unknown): boolean {
  return error instanceof CampaignApiError
    && error.status === 400
    && ['invalid_quantity', 'invalid_quantity_unit', 'quantity_overflow'].includes(error.problem.code);
}

function defaultQuantityRaw(metadata: Pick<CatalogMetadata, 'kind' | 'quantityUnit'>): string {
  return metadata.kind === 'Skill' ? '' : '1';
}

function makeOwnDraft(kind: CatalogKind, canPublishDefinition: boolean): CatalogDefinitionDraft {
  const draft = createCatalogDefinitionDraft(kind);
  return { ...draft, isHidden: !canPublishDefinition };
}

function sameNumericValue(left: JsonNumber | null | undefined, right: JsonNumber | null | undefined): boolean {
  if (left === null || left === undefined || right === null || right === undefined) return left === right;
  return compareNumber(String(left), String(right)) === 0;
}

const CharacterCatalogAddDialog: React.FC<CharacterCatalogAddDialogProps> = ({
  sheetFocusStyle = false,
  canPublishDefinition = false,
  characterName,
  definitionPermissionsPending = false,
  audience = 'player',
  onDefinitionForbidden,
  onAdded,
  onClose,
}) => {
  const { api, sessionKey } = useWorkspace();
  const confirmation = useConfirmation();
  const auth = useAuth();
  const catalog = useCharacterCatalog();
  const kind = catalog.kind;
  const identity = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${kind}`;
  const [openingKey] = useState(() => crypto.randomUUID());
  useEffect(() => { confirmation.cancel(); }, [identity]);
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const sourceReadGeneration = useRef(0);
  const requestIdRef = useRef<string | null>(null);
  const canWriteRef = useRef(catalog.canWrite);
  const liveTarget = useRef(identity);
  liveTarget.current = identity;
  const onCloseRef = useRef(onClose);
  const onAddedRef = useRef(onAdded);
  onCloseRef.current = onClose;
  onAddedRef.current = onAdded;
  canWriteRef.current = catalog.canWrite;
  if (!requestIdRef.current) requestIdRef.current = crypto.randomUUID();

  const [mode, setMode] = useState<Mode>('catalog');
  const [choosing, setChoosing] = useState(true);
  const [previewEntryId, setPreviewEntryId] = useState<string>();
  const previewTriggerRef = useRef<HTMLElement | null>(null);
  const restorePreviewFocusRef = useRef(false);
  const previewHeadingRef = useRef<HTMLHeadingElement>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string>();
  const [selectedSource, setSelectedSource] = useState<{ metadata: CatalogMetadata; content: CatalogContentEnvelope }>();
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<unknown>();
  const [sourceRetry, setSourceRetry] = useState(0);
  const [ownDraft, setOwnDraft] = useState<CatalogDefinitionDraft>(() => makeOwnDraft(kind, canPublishDefinition));
  const [ownBaseline, setOwnBaseline] = useState<CatalogDefinitionDraft>(() => makeOwnDraft(kind, canPublishDefinition));
  const [localAttributes, setLocalAttributes] = useState<CatalogAttributeOccurrence[]>([]);
  const [quantityRaw, setQuantityRaw] = useState(defaultQuantityRaw({ kind, quantityUnit: kind === 'Item' ? 'Whole' : null }));
  const [quantityInitialRaw, setQuantityInitialRaw] = useState(defaultQuantityRaw({ kind, quantityUnit: kind === 'Item' ? 'Whole' : null }));
  const [sourceFieldsInvalid, setSourceFieldsInvalid] = useState(false);
  const [ownBaseInvalid, setOwnBaseInvalid] = useState(false);
  const [localAttributesInvalid, setLocalAttributesInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const fieldsRef = useRef<HTMLDivElement>(null);
  const exitStateRef = useRef({ dirty: false, blocked: false });

  const scope = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${kind}`;
  const preview = useResource(`${scope}:definition-preview:${previewEntryId ?? ''}`, async () => {
    if (!previewEntryId) throw new Error('Preview entry is unavailable.');
    const [metadata, content] = await Promise.all([
      api.getCatalogEntry(catalog.campaignId, kind, previewEntryId),
      api.getCatalogContent(catalog.campaignId, kind, previewEntryId),
    ]);
    return { metadata, content };
  }, mode === 'catalog' && Boolean(previewEntryId) && !blocked);
  const definitions = catalog.definitions ?? [];
  const schemaReady = catalog.definitions !== undefined && !catalog.schemaLoading;
  useEffect(() => {
    if (previewEntryId && !preview.loading && preview.data && !preview.error) previewHeadingRef.current?.focus();
  }, [previewEntryId, preview.loading, preview.data, preview.error]);
  useEffect(() => {
    if (!previewEntryId && restorePreviewFocusRef.current) {
      restorePreviewFocusRef.current = false;
      const trigger = previewTriggerRef.current;
      if (trigger?.isConnected) trigger.focus();
    }
  }, [previewEntryId]);
  useEffect(() => {
    const status = (preview.error as { status?: number } | undefined)?.status;
    if (status === 403) {
      if (onDefinitionForbidden) onDefinitionForbidden();
      else catalog.reportAccessFailure(preview.error);
    }
  }, [preview.error, onDefinitionForbidden, catalog.reportAccessFailure]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sourceReadGeneration.current += 1;
    };
  }, []);

  useEffect(() => {
    if (mode !== 'catalog' || !selectedEntryId || blocked) {
      setSourceLoading(false);
      return;
    }
    const generation = ++sourceReadGeneration.current;
    setSourceLoading(true);
    setSourceError(undefined);
    setSelectedSource(undefined);
    Promise.all([
      api.getCatalogEntry(catalog.campaignId, kind, selectedEntryId),
      api.getCatalogContent(catalog.campaignId, kind, selectedEntryId),
    ]).then(([metadata, content]) => {
      if (!mountedRef.current || generation !== sourceReadGeneration.current) return;
      if (metadata.kind !== kind) {
        setSourceError(new CampaignApiError(404, { code: 'not_found', title: 'Not found', detail: 'Definition type changed.' }));
        return;
      }
      const selected = { metadata, content };
      setSelectedSource(selected);
      const initial = defaultQuantityRaw(metadata);
      setQuantityInitialRaw(initial);
      setQuantityRaw(initial);
    }).catch(error => {
      if (mountedRef.current && generation === sourceReadGeneration.current) setSourceError(error);
    }).finally(() => {
      if (mountedRef.current && generation === sourceReadGeneration.current) setSourceLoading(false);
    });
    return () => {
      sourceReadGeneration.current += 1;
    };
  }, [mode, selectedEntryId, blocked, sourceRetry, api, catalog.campaignId, kind]);

  const ownDraftDirty = stringifyJson(ownDraft) !== stringifyJson(ownBaseline);
  const localAttributesDirty = localAttributes.length > 0;
  const quantityPolicy = mode === 'own' ? ownDraft : selectedSource?.metadata;
  const allowsLocalAttributes = catalog.resourceKind === 'character' && Boolean(quantityPolicy && supportsCharacterAttributes(quantityPolicy));
  const quantityValidation = quantityPolicy
    ? validateCharacterQuantity(quantityRaw, quantityPolicy)
    : undefined;
  const initialQuantityValidation = quantityPolicy
    ? validateCharacterQuantity(quantityInitialRaw, quantityPolicy)
    : undefined;
  const quantityEditable = quantityPolicy?.kind === 'Item'
    && (quantityPolicy.quantityUnit === 'Whole' || quantityPolicy.quantityUnit === 'Fractional');
  const quantityDirty = Boolean(quantityEditable && (
    quantityValidation?.issue
      ? quantityRaw !== quantityInitialRaw
      : quantityValidation?.value !== undefined && initialQuantityValidation?.value !== undefined
        && !sameNumericValue(quantityValidation.value, initialQuantityValidation.value)
  ));
  const sourceBindingRows = mode === 'own' ? ownDraft.attributes : selectedSource?.content.data.attributes ?? [];
  const sourceRowById = useMemo(() => new Map(sourceBindingRows.map(value => [value.id, value])), [sourceBindingRows]);
  const localBindingMismatches = localAttributes.filter(local => {
    const source = sourceRowById.get(local.id);
    return Boolean(source && source.attributeId !== local.attributeId);
  });
  const localEditLevelMismatches = localAttributes.filter(local => {
    const source = sourceRowById.get(local.id);
    return local.editLevel !== 'Character' || Boolean(source && source.editLevel !== 'Character');
  });
  const localRowsInvalid = localAttributes.some(value => {
    if (value.editLevel !== 'Character') return true;
    const attribute = definitions.find(definition => definition.id === value.attributeId);
    if (!catalogAttributeField(attribute)) return true;
    if (catalogAttributeIssue(attribute, value)) return true;
    return localBindingMismatches.some(mismatch => mismatch.id === value.id);
  });
  const ownSourceRowsInvalid = mode === 'own' && ownDraft.attributes.some(value => {
    const attribute = definitions.find(definition => definition.id === value.attributeId);
    if (!catalogAttributeField(attribute)) return true;
    return Boolean(catalogAttributeIssue(attribute, value));
  });
  const invalid = (mode === 'own' && (sourceFieldsInvalid || ownBaseInvalid))
    || localAttributesInvalid
    || Boolean(!allowsLocalAttributes && localAttributes.length > 0)
    || localRowsInvalid
    || Boolean(quantityDirty && quantityValidation?.issue)
    || Boolean(ownSourceRowsInvalid);
  const ownDirty = mode === 'own' && (ownDraftDirty || localAttributesDirty || quantityDirty);
  const sourceDirty = mode === 'catalog' && Boolean(selectedEntryId) && (localAttributesDirty || quantityDirty);
  const dirty = ownDirty || sourceDirty;
  exitStateRef.current = { dirty, blocked };

  const lockedOccurrenceIds = [...new Set([
    ...localBindingMismatches.map(value => value.id),
    ...localEditLevelMismatches.map(value => value.id),
  ])];
  const fieldsDisabled = busy || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending;
  const canPublish = canPublishDefinition && canWriteRef.current && !catalog.permissionsPending && !definitionPermissionsPending;
  useDirtyDraft(`character-catalog-add-${scope}-${requestIdRef.current}`, dirty || blocked);

  const acceptConfirmedEntry = (entry: CharacterCatalogEntryEnvelope, reportResult: (entry: CharacterCatalogEntryEnvelope) => void) => {
    reportResult(entry);
  };

  const completeConfirmedEntry = (entry: CharacterCatalogEntryEnvelope) => {
    catalog.upsert(entry);
    setBlocked(false);
    onAddedRef.current?.(entry);
    onCloseRef.current();
  };

  const submit = async (reportResult: (entry: CharacterCatalogEntryEnvelope) => void) => {
    if (busyRef.current || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending || !schemaReady) return;
    if (invalid || mode === 'own' && !ownDraft.name.trim()) {
      fieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const requestId = requestIdRef.current;
    if (!requestId) return;
    const quantity = kind === 'Skill' ? null : quantityValidation?.value;
    if (kind === 'Item' && (quantity === undefined || quantity === null)) return;
    let payload: CharacterCatalogAddRequest | CharacterCatalogCreateRequest;
    if (mode === 'catalog') {
      if (!selectedSource || !selectedEntryId) return;
      payload = {
        requestId,
        catalogEntryId: selectedSource.metadata.id,
        quantity: quantity ?? null,
        attributes: allowsLocalAttributes ? localAttributes : [],
      } satisfies CharacterCatalogAddRequest;
    } else {
      const definition = {
        name: ownDraft.name,
        isHidden: canPublish ? ownDraft.isHidden : true,
        quantityUnit: kind === 'Item' ? ownDraft.quantityUnit ?? 'Whole' : null,
        allowNegative: kind === 'Item' && ownDraft.allowNegative,
        description: ownDraft.description,
        attributes: ownDraft.attributes,
      };
      payload = {
        requestId,
        definition,
        quantity: quantity ?? null,
        attributes: allowsLocalAttributes ? localAttributes : [],
      } satisfies CharacterCatalogCreateRequest;
    }

    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      let response: { requestId: string; entry: CharacterCatalogEntryEnvelope };
      if (mode === 'catalog' && catalog.resourceKind === 'bestiary') {
        const result = await catalog.runWrite(() => api.addBestiaryCreatureChoice(catalog.campaignId, catalog.characterId, kind, {
          requestId,
          catalogEntryId: (payload as CharacterCatalogAddRequest).catalogEntryId,
          quantity: (payload as CharacterCatalogAddRequest).quantity,
        }));
        response = { requestId: result.requestId, entry: characterEntryFromBestiaryChoice(result.entry) };
      } else if (mode === 'catalog') {
        response = await catalog.runWrite(() => api.addCharacterEntry(
          catalog.campaignId,
          kind,
          catalog.characterId,
          payload as CharacterCatalogAddRequest,
        ));
      } else {
        response = await catalog.runWrite(() => api.createOwnCharacterEntry(
          catalog.campaignId,
          kind,
          catalog.characterId,
          payload as CharacterCatalogCreateRequest,
        ));
      }
      if (!mountedRef.current) return;
      if (response.requestId !== requestId) {
        const mismatch = new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: 'The publication response did not match the submitted operation.' }, true);
        setBlocked(true);
        setFailure(mismatch);
        return;
      }
      if (response.entry.record.campaignId !== catalog.campaignId || response.entry.record.characterId !== catalog.characterId || response.entry.definition.kind !== kind) {
        const mismatch = new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: 'The publication response did not match the current catalog scope.' }, true);
        setBlocked(true);
        setFailure(mismatch);
        return;
      }
      acceptConfirmedEntry(response.entry, reportResult);
    } catch (error) {
      if (!mountedRef.current) return;
      const status = (error as { status?: number })?.status;
      if (status === 403) catalog.reportAccessFailure(error);
      if (isUncertainOrDuplicate(error)) {
        setBlocked(true);
        setFailure(error);
      } else setFailure(error);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const startNewOwnMode = () => {
    const next = makeOwnDraft(kind, canPublishDefinition);
    setOwnDraft(next);
    setOwnBaseline(next);
  };

  const resetForModeChange = (nextMode: Mode) => {
    sourceReadGeneration.current += 1;
    requestIdRef.current = crypto.randomUUID();
    setFailure(undefined);
    setBlocked(false);
    setSelectedEntryId(undefined);
    setSelectedSource(undefined);
    setSourceError(undefined);
    setSourceLoading(false);
    setPreviewEntryId(undefined);
    restorePreviewFocusRef.current = false;
    setLocalAttributes([]);
    setLocalAttributesInvalid(false);
    setSourceFieldsInvalid(false);
    setOwnBaseInvalid(false);
    setChoosing(true);
    const initialQuantity = defaultQuantityRaw({ kind, quantityUnit: kind === 'Item' ? 'Whole' : null });
    setQuantityRaw(initialQuantity);
    setQuantityInitialRaw(initialQuantity);
    if (nextMode === 'own') startNewOwnMode();
    setMode(nextMode);
  };

  const changeMode = (nextMode: Mode) => {
    if (nextMode === mode || previewEntryId || busyRef.current || blocked || !canWriteRef.current) return;
    if (!dirty) { resetForModeChange(nextMode); return; }
    confirmation.confirm({ title: 'Сменить способ добавления?', message: 'Отменить черновик текущего способа добавления?', confirmLabel: 'Сменить способ', onConfirm: () => {
      if (busyRef.current || blocked || !canWriteRef.current || nextMode === mode || previewEntryId) return;
      resetForModeChange(nextMode);
    } });
  };

  const performChooseEntry = (metadata: CatalogMetadata) => {
    if (busyRef.current || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending) return;
    if (selectedEntryId === metadata.id) {
      setChoosing(false);
      return;
    }
    sourceReadGeneration.current += 1;
    requestIdRef.current = crypto.randomUUID();
    setFailure(undefined);
    setSelectedSource(undefined);
    setSourceError(undefined);
    setLocalAttributes([]);
    setLocalAttributesInvalid(false);
    setSourceFieldsInvalid(false);
    setOwnBaseInvalid(false);
    const initialQuantity = defaultQuantityRaw(metadata);
    setQuantityRaw(initialQuantity);
    setQuantityInitialRaw(initialQuantity);
    setSourceLoading(true);
    setSelectedEntryId(metadata.id);
    setChoosing(false);
  };
  const chooseEntry = (metadata: CatalogMetadata, closePreviewAfter = false) => {
    if (busyRef.current || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending) return;
    const proceed = () => {
      if (busyRef.current || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending) return;
      performChooseEntry(metadata);
      if (closePreviewAfter) closePreview(false);
    };
    if (selectedEntryId === metadata.id || !dirty) { proceed(); return; }
    confirmation.confirm({ title: 'Выбрать другую запись?', message: 'Отменить черновик выбранной записи и выбрать другую?', confirmLabel: 'Выбрать запись', onConfirm: proceed });
  };

  const openPreview = (metadata: CatalogMetadata) => {
    if (busyRef.current || blocked) return;
    previewTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    restorePreviewFocusRef.current = false;
    setPreviewEntryId(metadata.id);
  };

  const closePreview = (restoreFocus = true) => {
    restorePreviewFocusRef.current = restoreFocus;
    setPreviewEntryId(undefined);
  };

  const choosePreview = () => {
    const metadata = preview.data?.metadata;
    if (!metadata || preview.loading || preview.error || busy || blocked || !schemaReady || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending) return;
    chooseEntry(metadata, true);
  };

  const selectFromBrowser = (metadata: CatalogMetadata) => {
    chooseEntry(metadata, Boolean(previewEntryId));
  };

  const changeSourceRetry = () => setSourceRetry(value => value + 1);

  const title = kind === 'Item' ? 'Добавить предмет' : 'Добавить навык';
  const requestExit = (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    void reason;
    if (busyRef.current || liveTarget.current !== identity) return Promise.resolve('stayed');
    if (!exitStateRef.current.dirty && !exitStateRef.current.blocked) {
      onCloseRef.current();
      return Promise.resolve('left');
    }
    return new Promise(resolve => {
      let settled = false;
      const finish = (result: CampaignPageExitResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      const accepted = confirmation.confirm({
        title: exitStateRef.current.blocked ? 'Закрыть операцию с неизвестным результатом?' : 'Закрыть добавление?',
        message: exitStateRef.current.blocked ? 'Результат добавления неизвестен. Закрыть операцию?' : 'Закрыть и потерять несохранённые изменения?',
        confirmLabel: exitStateRef.current.blocked ? 'Закрыть операцию' : 'Закрыть без сохранения',
        onConfirm: () => {
          if (busyRef.current || liveTarget.current !== identity || !exitStateRef.current.dirty && !exitStateRef.current.blocked) { finish('stayed'); return; }
          onCloseRef.current();
          finish('left');
        },
        onCancel: () => finish('stayed'),
      });
      if (!accepted) finish('stayed');
    });
  };
  const state = {
    kind, mode, dirty, blocked, busy, failure, previewEntryId, choosing, selectedEntryId,
    selectedSource, sourceLoading, sourceError, ownDraft, localAttributes, quantityRaw,
    sourceFieldsInvalid, ownBaseInvalid, localAttributesInvalid, fieldsDisabled,
    canPublish, allowsLocalAttributes, definitions, schemaReady, lockedOccurrenceIds,
  };
  const commands = {
    submit, changeMode, choosePreview, closePreview, setChoosing, setQuantityRaw,
    setLocalAttributes, setLocalAttributesInvalid, setOwnDraft, setSourceFieldsInvalid,
    setOwnBaseInvalid, selectFromBrowser, openPreview, changeSourceRetry,
  };
  const footer = (reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean, exit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => <div className={styles.footer}>
    <span />
    <ActionRow className={styles.footerActions} justify="end">
      {previewEntryId
          ? <>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { void exit('cancel'); }}>Отмена</Button>
            <Button type="button" disabled={busy || blocked || !catalog.canWrite || catalog.permissionsPending || definitionPermissionsPending || !schemaReady || preview.loading || Boolean(preview.error) || !preview.data} onClick={choosePreview}>Выбрать</Button>
          </>
        : <>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { void exit('cancel'); }}>Отмена</Button>
          <Button
            type="button"
            disabled={busy || blocked || !catalog.canWrite || catalog.permissionsPending || definitionPermissionsPending
              || !schemaReady || (mode === 'catalog' ? !selectedSource || choosing : false)}
            onClick={() => void commands.submit(reportResult)}
          >{busy ? 'Добавление…' : mode === 'catalog' ? 'Добавить персонажу' : 'Создать и добавить'}</Button>
        </>}
    </ActionRow>
  </div>;
  const page = {
    descriptor: { key: identity, title },
    state,
    commands,
    requestExit,
    isCurrent: () => mountedRef.current && liveTarget.current === identity,
    isResultValid: (entry: CharacterCatalogEntryEnvelope) => entry.record.campaignId === catalog.campaignId
      && entry.record.characterId === catalog.characterId && entry.definition.kind === kind,
    resultless: false as const,
    bindBody: ({ state: { kind, mode, blocked, busy, failure, previewEntryId, choosing, selectedEntryId, selectedSource, sourceLoading, sourceError, ownDraft, localAttributes, quantityRaw, fieldsDisabled, canPublish, allowsLocalAttributes, definitions, schemaReady, lockedOccurrenceIds }, commands: { changeMode, choosePreview, closePreview, setChoosing, setQuantityRaw, setLocalAttributes, setLocalAttributesInvalid, setOwnDraft, setSourceFieldsInvalid, setOwnBaseInvalid, selectFromBrowser, openPreview, changeSourceRetry } }) => <>
    <div ref={fieldsRef} className={styles.content}>
        {!previewEntryId && <ActionRow className={styles.modeActions}>
          <Button type="button" size="small" variant={mode === 'catalog' ? 'primary' : 'secondary'} disabled={busy || blocked || !canWriteRef.current} onClick={() => changeMode('catalog')}>Из каталога</Button>
          {catalog.resourceKind === 'character' && <Button type="button" size="small" variant={mode === 'own' ? 'primary' : 'secondary'} disabled={busy || blocked || !canWriteRef.current} onClick={() => changeMode('own')}>Создать своё</Button>}
        </ActionRow>}

        {catalog.permissionsPending && <p role="status">Проверка прав. Запись до её завершения отключена.</p>}
        {definitionPermissionsPending && <p role="status">Проверка прав каталога. Добавление пока недоступно.</p>}
        {!catalog.canRead && <StatePanel kind="error">Нет доступа к записям этого персонажа.</StatePanel>}
        {Boolean(catalog.schemaError) && <>
          <ApiError error={catalog.schemaError} />
          <Button type="button" disabled={busy || blocked || definitionPermissionsPending} onClick={catalog.reload}>Повторить чтение схемы</Button>
        </>}

        {mode === 'catalog' && catalog.canRead && !blocked && <div style={{ display: choosing && !previewEntryId ? undefined : 'none' }}>
          <CatalogBrowser campaignId={catalog.campaignId} kind={kind} audience={audience} canManage={false} permissionsPending={definitionPermissionsPending} onForbidden={() => onDefinitionForbidden?.()} onSelectEntry={selectFromBrowser} selectionDisabled={fieldsDisabled || !schemaReady} sheetFocusStyle={sheetFocusStyle} />
        </div>}

        {previewEntryId && <section className={styles.section}>
          <Button type="button" size="small" variant="secondary" disabled={busy || blocked} onClick={() => closePreview(true)}>{choosing ? 'К каталогу' : 'К добавлению'}</Button>
          {preview.loading && <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>}
          {Boolean(preview.error) && <ApiError error={preview.error} onRetry={preview.reload} />}
          {!preview.loading && !preview.error && preview.data && <>
            <h3 ref={previewHeadingRef} tabIndex={-1}>{preview.data.metadata.name}</h3>
            {catalog.schemaError && <><ApiError error={catalog.schemaError} /><Button type="button" disabled={busy || blocked || definitionPermissionsPending} onClick={catalog.reload}>Повторить чтение схемы</Button></>}
            {!schemaReady && !catalog.schemaError && <StatePanel kind="loading">Загрузка схемы характеристик…</StatePanel>}
            {schemaReady && <CatalogDefinitionReadView metadata={preview.data.metadata} content={preview.data.content} definitions={definitions} showSettings={audience === 'gm' || preview.data.metadata.kind === 'Item' && preview.data.metadata.creatorUserId !== null && preview.data.metadata.creatorUserId === Number(auth.userId)} showVisibility={audience === 'gm'} showEditRules={audience === 'gm'} />}
          </>}
        </section>}

        {mode === 'catalog' && selectedEntryId && !choosing && <section className={styles.section} style={{ display: previewEntryId ? 'none' : undefined }}>
          <Button type="button" size="small" variant="secondary" disabled={busy || blocked} onClick={() => setChoosing(true)}>Выбрать другой {kind === 'Item' ? 'предмет' : 'навык'}</Button>
          <Button type="button" size="small" variant="secondary" disabled={busy || blocked || !selectedSource} onClick={() => { if (selectedSource) openPreview(selectedSource.metadata); }}>Подробности</Button>
          {sourceLoading && <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>}
          {Boolean(sourceError) && <>
            <ApiError error={sourceError} />
            <Button type="button" disabled={busy || blocked} onClick={changeSourceRetry}>Повторить загрузку {kind === 'Item' ? 'предмета' : 'навыка'}</Button>
          </>}
          {!sourceLoading && !sourceError && selectedSource && (!schemaReady
            ? catalog.schemaError
              ? <p role="alert">Схема характеристик недоступна. Добавление невозможно.</p>
              : <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>
            : <>
              <div className={styles.selectedHeader}>
                <h3>{selectedSource.metadata.name}</h3>
                <p className={styles.description}>{selectedSource.content.data.description || 'Описание отсутствует.'}</p>
              </div>
               {selectedSource.metadata.kind === 'Item' && <CharacterQuantityInput metadata={selectedSource.metadata} raw={quantityRaw} onRawChange={setQuantityRaw} required readOnly={!quantityEditable} disabled={fieldsDisabled} serverError={isQuantityServerError(failure) ? failure : undefined} />}
               <section className={styles.section}>
                <h3>Характеристики</h3>
                {allowsLocalAttributes ? <CharacterCatalogAttributes
                  definitions={definitions}
                  sourceValues={selectedSource.content.data.attributes}
                  values={localAttributes}
                  savedValues={[]}
                  lockedOccurrenceIds={lockedOccurrenceIds}
                  readOnly={!catalog.canWrite}
                  disabled={fieldsDisabled}
                  onChange={setLocalAttributes}
                  onValidityChange={setLocalAttributesInvalid}
                /> : <CatalogAttributeReadout definitions={definitions} values={selectedSource.content.data.attributes} />}
              </section>
            </>)}
        </section>}

        {mode === 'own' && <section className={styles.section}>
          {!schemaReady
            ? catalog.schemaError
              ? <p role="alert">Схема характеристик недоступна. Создание невозможно.</p>
              : <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>
            : <>
              <CatalogDefinitionBasics draft={ownDraft} onChange={setOwnDraft} readOnly={!catalog.canWrite} disabled={fieldsDisabled} onValidityChange={setSourceFieldsInvalid} sheetFocusStyle={sheetFocusStyle} />
               {kind === 'Item' && <CharacterQuantityInput metadata={ownDraft} raw={quantityRaw} onRawChange={setQuantityRaw} required readOnly={!quantityEditable} disabled={fieldsDisabled} serverError={isQuantityServerError(failure) ? failure : undefined} />}
              {!canPublishDefinition && <p className={styles.context}>Не публикуется в общем каталоге</p>}
              <section className={styles.section}>
                <h3>Характеристики</h3>
                 {allowsLocalAttributes ? <CharacterCatalogAttributes
                  definitions={definitions}
                  sourceValues={ownDraft.attributes}
                  values={localAttributes}
                  savedValues={[]}
                  lockedOccurrenceIds={lockedOccurrenceIds}
                  readOnly={!catalog.canWrite}
                  disabled={fieldsDisabled}
                  onChange={setLocalAttributes}
                  onValidityChange={setLocalAttributesInvalid}
                 /> : <>
                   <CatalogAttributeReadout definitions={definitions} values={ownDraft.attributes} />
                   <p role="status">Личные характеристики доступны только у единичных предметов. Измените «Количество» в разделе «Настройки предмета».</p>
                   {localAttributes.length > 0 && <>
                     <p role="alert">Черновик личных характеристик не поддерживается для выбранного типа предмета и не будет отправлен.</p>
                     <Button type="button" size="small" variant="secondary" disabled={fieldsDisabled} onClick={() => { setLocalAttributes([]); setLocalAttributesInvalid(false); }}>Убрать личные характеристики</Button>
                   </>}
                 </>}
              </section>
              <details className={styles.advanced}>
                <summary>Настройки {kind === 'Item' ? 'предмета' : 'навыка'}</summary>
                <div className={styles.advancedBody}>
                  <p>{kind === 'Item' ? 'Базовые характеристики относятся к самому предмету; личные значения выше — к этому персонажу.' : 'Базовые характеристики относятся к самому навыку; личные значения выше — к этому персонажу.'}</p>
                   <CatalogDefinitionSettings draft={ownDraft} onChange={setOwnDraft} canPublish={canPublish} readOnly={!catalog.canWrite} disabled={fieldsDisabled} sheetFocusStyle={sheetFocusStyle} />
                  <FieldSet legend="Базовые характеристики">
                      <CatalogAttributeValuesEditor definitions={definitions} values={ownDraft.attributes} savedValues={[]} onChange={attributes => setOwnDraft(current => ({ ...current, attributes }))} onValidityChange={setOwnBaseInvalid} disabled={fieldsDisabled} readOnly={!catalog.canWrite} sheetFocusStyle={sheetFocusStyle} />
                  </FieldSet>
                </div>
              </details>
            </>}
        </section>}

        {failure instanceof CampaignApiError && failure.status === 400 && failure.problem.code === 'stack_state_not_supported'
          ? <Notification kind="error" eventKey={failure}>Личные характеристики доступны только для навыков и предметов с количеством «Единичный». Измените настройки предмета или удалите личные характеристики.</Notification>
          : Boolean(failure) && <ApiError error={failure} />}
        {blocked && <section className={styles.section}>
          <h3>Операция остановлена</h3>
          <p>Результат добавления неизвестен. Операция остановлена; не повторяйте её вслепую.</p>
        </section>}
      </div>
    {confirmation.dialog}
  </>,
    continuation: completeConfirmedEntry,
    completionKey: (entry: CharacterCatalogEntryEnvelope) => `${entry.record.id}:${entry.record.metadataRevision}:${entry.localContentRevision}`,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CharacterCatalogEntryEnvelope>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${identity}:${openingKey}`} title={title} subtitle={characterName ? `У персонажа «${characterName}»` : undefined} size="wide" dismissDisabled={busy || confirmation.pending} footer={footer} />;
};

export default CharacterCatalogAddDialog;
