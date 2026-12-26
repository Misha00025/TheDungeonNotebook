import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, Notification, StatePanel } from './CampaignSheetUI';
import { compareNumber } from 'lossless-json';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { characterEntryFromBestiaryChoice, useCharacterCatalog } from './CharacterCatalogContext';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { CharacterQuantityInput } from './CharacterQuantityInput';
import { validateCharacterQuantity } from './characterCatalogModel';
import { CatalogAttributeReadout } from './CatalogAttributeReadout';
import CatalogBrowser from './CatalogBrowser';
import { useConfirmation } from './useConfirmation';
import styles from './CharacterCatalogDialog.module.css';
import type { CatalogContentEnvelope, CatalogKind, CatalogMetadata, CharacterCatalogEntryEnvelope, BestiaryChoiceAddRequest } from './catalogTypes';
import type { JsonNumber } from './types';
import CharacterDirectCatalogAdd from './CharacterDirectCatalogAdd';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';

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

function defaultQuantityRaw(metadata: Pick<CatalogMetadata, 'kind' | 'quantityUnit'>): string {
  return metadata.kind === 'Skill' ? '' : '1';
}

function isQuantityServerError(error: unknown): boolean {
  return error instanceof CampaignApiError
    && error.status === 400
    && ['invalid_quantity', 'invalid_quantity_unit', 'quantity_overflow'].includes(error.problem.code);
}

function sameNumericValue(left: JsonNumber | null | undefined, right: JsonNumber | null | undefined): boolean {
  if (left === null || left === undefined || right === null || right === undefined) return left === right;
  return compareNumber(String(left), String(right)) === 0;
}

export default function CharacterCatalogAddDialog(props: CharacterCatalogAddDialogProps) {
  const catalog = useCharacterCatalog();
  return catalog.resourceKind === 'character'
    ? <CharacterDirectCatalogAdd
        kind={catalog.kind}
        sheetFocusStyle={props.sheetFocusStyle}
        canPublishDefinition={props.canPublishDefinition ?? false}
        characterName={props.characterName}
        definitionPermissionsPending={props.definitionPermissionsPending ?? false}
        audience={props.audience ?? 'player'}
        onDefinitionForbidden={props.onDefinitionForbidden}
        onAdded={props.onAdded}
        onClose={props.onClose}
      />
    : <BestiaryCatalogAdd
        sheetFocusStyle={props.sheetFocusStyle ?? false}
        characterName={props.characterName}
        definitionPermissionsPending={props.definitionPermissionsPending ?? false}
        audience={props.audience ?? 'player'}
        onDefinitionForbidden={props.onDefinitionForbidden}
        onAdded={props.onAdded}
        onClose={props.onClose}
      />;
}

type BestiaryProps = {
  sheetFocusStyle: boolean;
  characterName?: string;
  definitionPermissionsPending: boolean;
  audience: 'gm' | 'player';
  onDefinitionForbidden?: () => void;
  onAdded?: (entry: CharacterCatalogEntryEnvelope) => void;
  onClose: () => void;
};

function BestiaryCatalogAdd({
  sheetFocusStyle,
  characterName,
  definitionPermissionsPending,
  audience,
  onDefinitionForbidden,
  onAdded,
  onClose,
}: BestiaryProps) {
  const { api, sessionKey } = useWorkspace();
  const confirmation = useConfirmation();
  const catalog = useCharacterCatalog();
  const kind = catalog.kind;
  const identity = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${kind}`;
  const [openingKey] = useState(() => crypto.randomUUID());
  const liveOpeningKey = useRef(openingKey);
  liveOpeningKey.current = openingKey;
  useEffect(() => { confirmation.invalidate(); }, [identity]);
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

  const [choosing, setChoosing] = useState(true);
  const [selectedEntryId, setSelectedEntryId] = useState<string>();
  const [selectedSource, setSelectedSource] = useState<{ metadata: CatalogMetadata; content: CatalogContentEnvelope }>();
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<unknown>();
  const [sourceRetry, setSourceRetry] = useState(0);
  const [quantityRaw, setQuantityRaw] = useState('1');
  const [quantityInitialRaw, setQuantityInitialRaw] = useState('1');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const fieldsRef = useRef<HTMLDivElement>(null);
  const exitStateRef = useRef({ dirty: false, blocked: false });
  const scope = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${kind}`;
  const schemaReady = catalog.definitions !== undefined && !catalog.schemaLoading;
  const quantityPolicy = selectedSource?.metadata;
  const quantityValidation = quantityPolicy ? validateCharacterQuantity(quantityRaw, quantityPolicy) : undefined;
  const initialQuantityValidation = quantityPolicy ? validateCharacterQuantity(quantityInitialRaw, quantityPolicy) : undefined;
  const quantityEditable = quantityPolicy?.kind === 'Item'
    && (quantityPolicy.quantityUnit === 'Whole' || quantityPolicy.quantityUnit === 'Fractional');
  const quantityDirty = Boolean(quantityEditable && (
    quantityValidation?.issue
      ? quantityRaw !== quantityInitialRaw
      : quantityValidation?.value !== undefined && initialQuantityValidation?.value !== undefined
        && !sameNumericValue(quantityValidation.value, initialQuantityValidation.value)
  ));
  const dirty = Boolean(selectedEntryId && !choosing && quantityDirty);
  exitStateRef.current = { dirty, blocked };
  const fieldsDisabled = busy || blocked || !catalog.canWrite || catalog.permissionsPending || definitionPermissionsPending;
  useDirtyDraft(`character-catalog-add-${scope}-${requestIdRef.current}`, dirty || blocked);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sourceReadGeneration.current += 1;
    };
  }, []);
  useEffect(() => {
    if (!selectedEntryId || blocked) {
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
      if (metadata.id !== selectedEntryId || metadata.campaignId !== catalog.campaignId || metadata.kind !== kind) {
        setSourceError(new CampaignApiError(404, { code: 'not_found', title: 'Not found', detail: 'Definition type changed.' }));
        return;
      }
      setSelectedSource({ metadata, content });
      const initial = defaultQuantityRaw(metadata);
      setQuantityInitialRaw(initial);
      setQuantityRaw(initial);
    }).catch(error => {
      if (mountedRef.current && generation === sourceReadGeneration.current) setSourceError(error);
    }).finally(() => {
      if (mountedRef.current && generation === sourceReadGeneration.current) setSourceLoading(false);
    });
    return () => { sourceReadGeneration.current += 1; };
  }, [selectedEntryId, blocked, sourceRetry, api, catalog.campaignId, kind]);

  const targetIsCurrent = () => mountedRef.current && liveTarget.current === identity && liveOpeningKey.current === openingKey;
  const chooseEntry = (metadata: CatalogMetadata) => {
    if (busyRef.current || blocked || !canWriteRef.current || catalog.permissionsPending || definitionPermissionsPending) return;
    const proceed = () => {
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
      const initial = defaultQuantityRaw(metadata);
      setQuantityRaw(initial);
      setQuantityInitialRaw(initial);
      setSourceLoading(true);
      setSelectedEntryId(metadata.id);
      setChoosing(false);
    };
    if (selectedEntryId === metadata.id || !dirty) { proceed(); return; }
    confirmation.confirm({
      title: 'Выбрать другую запись?',
      message: 'Отменить черновик выбранной записи и выбрать другую?',
      confirmLabel: 'Выбрать запись',
      onConfirm: proceed,
    });
  };
  const retrySource = () => setSourceRetry(value => value + 1);
  const submit = async (reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean) => {
    if (busyRef.current || blocked || !targetIsCurrent() || !catalog.canRead || !canWriteRef.current
      || catalog.permissionsPending || definitionPermissionsPending || !schemaReady || !selectedSource || choosing) return;
    if (quantityDirty && quantityValidation?.issue) {
      fieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const requestId = requestIdRef.current;
    if (!requestId) return;
    const quantity = kind === 'Skill' ? null : quantityValidation?.value;
    if (kind === 'Item' && (quantity === undefined || quantity === null)) return;
    const payload: BestiaryChoiceAddRequest = {
      requestId,
      catalogEntryId: selectedSource.metadata.id,
      quantity: quantity ?? null,
    };
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await catalog.runWrite(() => api.addBestiaryCreatureChoice(catalog.campaignId, catalog.characterId, kind, payload));
      if (!targetIsCurrent()) return;
      if (response.requestId !== requestId) {
        setBlocked(true);
        setFailure(new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: 'The add response did not match the submitted operation.' }, true));
        return;
      }
      const entry = characterEntryFromBestiaryChoice(response.entry);
      if (entry.record.campaignId !== catalog.campaignId || entry.record.characterId !== catalog.characterId || entry.definition.kind !== kind) {
        setBlocked(true);
        setFailure(new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: 'The add response did not match the current catalog scope.' }, true));
        return;
      }
      reportResult(entry);
    } catch (error) {
      if (!targetIsCurrent()) return;
      if ((error as { status?: number })?.status === 403) catalog.reportAccessFailure(error);
      if (isUncertainOrDuplicate(error)) setBlocked(true);
      setFailure(error);
    } finally {
      busyRef.current = false;
      if (targetIsCurrent()) setBusy(false);
    }
  };
  const completeConfirmedEntry = (entry: CharacterCatalogEntryEnvelope) => {
    if (!targetIsCurrent()) return;
    catalog.upsert(entry);
    setBlocked(false);
    onAddedRef.current?.(entry);
    onCloseRef.current();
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
        message: wasBlocked ? 'Результат добавления неизвестен. Закрыть операцию?' : 'Закрыть и потерять несохранённые изменения?',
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
  const state = { choosing, selectedEntryId, selectedSource, sourceLoading, sourceError, quantityRaw, busy, blocked, failure, dirty, schemaReady, fieldsDisabled };
  const commands = { chooseEntry, retrySource, setQuantityRaw, setChoosing, submit };
  const footer = (
    reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean,
    exit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>,
  ) => <div className={styles.footer}>
    <span />
    <ActionRow className={styles.footerActions} justify="end">
      <Button type="button" variant="secondary" disabled={busy} onClick={() => { void exit('cancel'); }}>Отмена</Button>
      <Button
        type="button"
        disabled={busy || blocked || !catalog.canWrite || catalog.permissionsPending || definitionPermissionsPending
          || !schemaReady || !selectedSource || choosing}
        onClick={() => void submit(reportResult)}
      >{busy ? 'Добавление…' : 'Добавить персонажу'}</Button>
    </ActionRow>
  </div>;
  const page = {
    descriptor: { key: identity, title },
    state,
    commands,
    requestExit,
    isCurrent: targetIsCurrent,
    isResultValid: (entry: CharacterCatalogEntryEnvelope) => entry.record.campaignId === catalog.campaignId
      && entry.record.characterId === catalog.characterId && entry.definition.kind === kind,
    resultless: false as const,
    continuation: completeConfirmedEntry,
    completionKey: (entry: CharacterCatalogEntryEnvelope) => `${entry.record.id}:${entry.record.metadataRevision}:${entry.localContentRevision}`,
    bindBody: ({ state: { choosing, selectedEntryId, selectedSource, sourceLoading, sourceError, quantityRaw, busy, blocked, failure, fieldsDisabled }, commands: { chooseEntry, retrySource, setQuantityRaw, setChoosing } }) => <>
      <div ref={fieldsRef} className={styles.content}>
        {catalog.permissionsPending && <p role="status">Проверка прав. Запись до её завершения отключена.</p>}
        {!catalog.canRead && !catalog.permissionsPending && <StatePanel kind="error">Нет доступа к записям этого персонажа.</StatePanel>}
        {Boolean(catalog.schemaError) && <>
          <ApiError error={catalog.schemaError} />
          <Button type="button" disabled={busy || blocked || definitionPermissionsPending} onClick={catalog.reload}>Повторить чтение схемы</Button>
        </>}
        {catalog.canRead && !blocked && <div style={{ display: choosing ? undefined : 'none' }}>
          <CatalogBrowser
            campaignId={catalog.campaignId}
            kind={kind}
            audience={audience}
            canManage={false}
            permissionsPending={definitionPermissionsPending}
            onForbidden={() => onDefinitionForbidden?.()}
            onSelectEntry={chooseEntry}
            selectionDisabled={fieldsDisabled || !schemaReady}
            sheetFocusStyle={sheetFocusStyle}
          />
        </div>}
        {selectedEntryId && !choosing && <section className={styles.section}>
          <Button type="button" size="small" variant="secondary" disabled={busy || blocked} onClick={() => setChoosing(true)}>Выбрать другой {kind === 'Item' ? 'предмет' : 'навык'}</Button>
          {sourceLoading && <StatePanel kind="loading">Загрузка {kind === 'Item' ? 'предмета' : 'навыка'}…</StatePanel>}
          {Boolean(sourceError) && <>
            <ApiError error={sourceError} />
            <Button type="button" disabled={busy || blocked} onClick={retrySource}>Повторить загрузку {kind === 'Item' ? 'предмета' : 'навыка'}</Button>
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
                <CatalogAttributeReadout definitions={catalog.definitions ?? []} values={selectedSource.content.data.attributes} />
              </section>
            </>)}
        </section>}
        {failure instanceof CampaignApiError && failure.status === 400 && failure.problem.code === 'stack_state_not_supported'
          ? <Notification kind="error" eventKey={failure}>Личные характеристики доступны только для навыков и предметов с количеством «Единичный».</Notification>
          : Boolean(failure) && <ApiError error={failure} />}
        {blocked && <section className={styles.section}>
          <h3>Операция остановлена</h3>
          <p>Результат добавления неизвестен. Операция остановлена; не повторяйте её вслепую.</p>
        </section>}
      </div>
      {confirmation.dialog}
    </>,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CharacterCatalogEntryEnvelope>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${identity}:${openingKey}`} title={title} subtitle={characterName ? `У персонажа «${characterName}»` : undefined} size="wide" dismissDisabled={busy || confirmation.pending} footer={footer} />;
}
