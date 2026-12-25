import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableCell, FieldFeedback, IconButton, Input, Notification, Select, StatePanel } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { stringifyJson } from './json';
import { useConfirmation } from './useConfirmation';
import type { CatalogAttributeDefinition, CatalogAttributeInput, CatalogAttributeSchemaEnvelope, CatalogAttributeType, CatalogKind } from './catalogTypes';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

type AttributeRow = {
  clientKey: string;
  id?: string;
  title: string;
  typeKey: CatalogAttributeType;
  options: { optionKey: string; title: string }[];
  removed?: boolean;
};

type Props = {
  campaignId: number;
  kind: CatalogKind;
  canManage: boolean;
  permissionsPending?: boolean;
  onClose: () => void;
  onSaved: (schema: CatalogAttributeSchemaEnvelope) => void;
  onForbidden: () => void;
};

const typeLabels: Record<CatalogAttributeType, string> = {
  integer: 'Целое число',
  number: 'Число',
  string: 'Текст',
  boolean: 'Да или нет',
  singleChoice: 'Один вариант',
  multiChoice: 'Несколько вариантов',
};

const schemaTypes: CatalogAttributeType[] = ['integer', 'number', 'string', 'boolean', 'singleChoice', 'multiChoice'];

const toRows = (definitions: CatalogAttributeDefinition[]): AttributeRow[] => definitions.map(definition => ({
  clientKey: `schema-${definition.id}`,
  id: definition.id,
  title: definition.title,
  typeKey: definition.typeKey,
  options: definition.options.map(option => ({ ...option })),
}));

const toInputs = (rows: AttributeRow[]): CatalogAttributeInput[] => rows.filter(row => !row.removed).map(({ id, title, typeKey, options }) => ({
  ...(id ? { id } : {}),
  title,
  typeKey,
  options,
}));

const isRecoverable = (error: unknown) => error instanceof CampaignApiError
  && (error.conflict || error.unknownOutcome || error.status === 0);

type SchemaSaveResult = { readonly operationKey: string; readonly schema: CatalogAttributeSchemaEnvelope };
type OptionsApplyResult = { readonly targetKey: string; readonly openingKey: string; readonly options: AttributeRow['options'] };
type OptionsOpeningTarget = { readonly openingKey: string; readonly clientKey: string; readonly id: string | undefined; readonly typeKey: CatalogAttributeType; readonly options: AttributeRow['options'] };
type DialogBodyProps = Omit<Props, 'onSaved'> & {
  reportResult: (result: SchemaSaveResult) => void;
  requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  registerExit: (
    handler: ((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined,
    expected?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>,
  ) => void;
  onChromeChange: (closeDisabled: boolean) => void;
};

const CatalogAttributesDialogBody: React.FC<DialogBodyProps> = ({
  campaignId,
  kind,
  canManage,
  permissionsPending = false,
  onClose,
  onForbidden,
  reportResult,
  requestExit,
  registerExit,
  onChromeChange,
}) => {
  const { api, sessionKey } = useWorkspace();
  const confirmation = useConfirmation();
  useEffect(() => { confirmation.cancel(); }, [sessionKey, campaignId, kind]);
  const mountedRef = useRef(false);
  const loadGeneration = useRef(0);
  const busyRef = useRef(false);
  const recoveryBusyRef = useRef(false);
  const canWriteRef = useRef(canManage && !permissionsPending);
  const onCloseRef = useRef(onClose);
  const onForbiddenRef = useRef(onForbidden);
  onCloseRef.current = onClose;
  onForbiddenRef.current = onForbidden;

  const [baseline, setBaseline] = useState<CatalogAttributeSchemaEnvelope>();
  const [rows, setRows] = useState<AttributeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>();
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [recoverySchema, setRecoverySchema] = useState<CatalogAttributeSchemaEnvelope>();
  const [acceptOnly, setAcceptOnly] = useState(false);
  const [status, setStatusValue] = useState('');
  const [statusEvent, setStatusEvent] = useState(0);
  const setStatus = (message: string) => {
    setStatusValue(message);
    if (message) setStatusEvent(value => value + 1);
  };
  const [optionsRowKey, setOptionsRowKey] = useState<string>();
  const [optionsOpeningKey, setOptionsOpeningKey] = useState<string>();
  const optionsOpeningTargetRef = useRef<OptionsOpeningTarget | undefined>(undefined);
  const titleInputRefs = useRef(new Map<string, HTMLInputElement>());
  const optionInputRefs = useRef(new Map<string, HTMLInputElement>());
  const [optionsValidationAttempted, setOptionsValidationAttempted] = useState(false);
  const [optionsDraft, setOptionsDraft] = useState<AttributeRow['options']>([]);
  const identityRef = useRef(`${sessionKey}:${campaignId}:${kind}`);
  const baselineRef = useRef(baseline);
  const rowsRef = useRef(rows);
  const recoverySchemaRef = useRef(recoverySchema);
  const optionsRowKeyRef = useRef(optionsRowKey);
  const optionsOpeningKeyRef = useRef(optionsOpeningKey);
  const optionsDraftRef = useRef(optionsDraft);
  const blockedRef = useRef(blocked);
  const writesDisabledRef = useRef(false);
  baselineRef.current = baseline;
  rowsRef.current = rows;
  recoverySchemaRef.current = recoverySchema;
  optionsRowKeyRef.current = optionsRowKey;
  optionsOpeningKeyRef.current = optionsOpeningKey;
  optionsDraftRef.current = optionsDraft;
  blockedRef.current = blocked;
  identityRef.current = `${sessionKey}:${campaignId}:${kind}`;

  canWriteRef.current = canManage && !permissionsPending && !revoked;
  const baselineInputs = useMemo(() => baseline ? toInputs(toRows(baseline.data.definitions)) : [], [baseline]);
  const dirty = Boolean(baseline && stringifyJson(toInputs(rows)) !== stringifyJson(baselineInputs));
  const invalid = rows.some(row => !row.removed && (!row.title.trim() || row.options.some(option => !option.title.trim())));
  const optionsDraftDirty = Boolean(optionsRowKey && rows.some(row => row.clientKey === optionsRowKey)
    && stringifyJson(optionsDraft) !== stringifyJson(rows.find(row => row.clientKey === optionsRowKey)?.options ?? []));
  useDirtyDraft(`catalog-attributes-${sessionKey}-${campaignId}-${kind}`, dirty || blocked || optionsDraftDirty);

  const reportForbidden = () => {
    if (!mountedRef.current) return;
    setRevoked(true);
    onForbiddenRef.current();
  };

  const loadSchema = async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setLoadError(undefined);
    try {
      const result = await api.getCatalogAttributes(campaignId, kind);
      if (!mountedRef.current || generation !== loadGeneration.current) return;
      setBaseline(result);
      setRows(toRows(result.data.definitions));
    } catch (error) {
      if (!mountedRef.current || generation !== loadGeneration.current) return;
      setLoadError(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
    } finally {
      if (mountedRef.current && generation === loadGeneration.current) setLoading(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void loadSchema();
    return () => {
      mountedRef.current = false;
      loadGeneration.current += 1;
    };
  }, [campaignId, kind, api]);

  const finishClose = (): CampaignPageExitResult => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return 'stayed';
    onCloseRef.current();
    return 'left';
  };
  const close = (): Promise<CampaignPageExitResult> => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return Promise.resolve('stayed');
    if (!dirty && !optionsDraftDirty && !blocked) return Promise.resolve(finishClose());
    return new Promise(resolve => {
      const accepted = confirmation.confirm({
        title: 'Закрыть схему атрибутов?',
        message: 'Есть несохранённые изменения. Закрыть и потерять их?',
        confirmLabel: 'Закрыть без сохранения',
        onConfirm: () => resolve(finishClose()),
        onCancel: () => resolve('stayed'),
      });
      if (!accepted) resolve('stayed');
    });
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useLayoutEffect(() => {
    const handler = async (reason: CampaignPageExitReason) =>
      reason === 'close' && confirmation.pending ? 'stayed' : closeRef.current();
    registerExit(handler);
    return () => registerExit(undefined, handler);
  }, [confirmation.pending, registerExit]);
  useLayoutEffect(() => {
    onChromeChange(busy || recovering || confirmation.pending);
  }, [busy, confirmation.pending, onChromeChange, recovering]);

  const addDefinition = () => setRows(current => [...current, {
    clientKey: `new:${crypto.randomUUID()}`,
    title: '',
    typeKey: 'string',
    options: [],
  }]);

  const changeType = (row: AttributeRow, typeKey: CatalogAttributeType) => {
    if (typeKey === row.typeKey || !canWriteRef.current || busyRef.current) return;
    const identity = `${sessionKey}:${campaignId}:${kind}`;
    confirmation.confirm({
      title: 'Изменить тип характеристики?',
      message: 'Смена типа не преобразует значения, уже сохранённые у предметов и навыков каталога. Продолжить?',
      confirmLabel: 'Изменить тип',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = rowsRef.current.find(item => item.clientKey === row.clientKey);
        if (identityRef.current !== identity || !current || current.typeKey !== row.typeKey || !canWriteRef.current || busyRef.current || blockedRef.current) return;
        setRows(currentRows => currentRows.map(item => item.clientKey === row.clientKey ? {
          ...item,
          typeKey,
          options: typeKey === 'singleChoice' || typeKey === 'multiChoice' ? item.options : [],
        } : item));
      },
    });
  };
  const removeOption = (attribute: AttributeRow, optionKey: string) => {
    const option = optionsDraftRef.current.find(item => item.optionKey === optionKey);
    if (!option || busyRef.current || !canWriteRef.current) return;
    const remove = () => setOptionsDraft(current => current.filter(item => item.optionKey !== optionKey));
    if (!attribute.id) { remove(); return; }
    confirmation.confirm({
      title: 'Удалить вариант?',
      message: 'Удаление варианта может сделать сохранённые значения несовместимыми. Удалить вариант?',
      confirmLabel: 'Удалить вариант',
      onConfirm: () => {
        const currentAttribute = rowsRef.current.find(item => item.clientKey === attribute.clientKey);
        if (
          busyRef.current
          || !canWriteRef.current
          || blockedRef.current
          || optionsRowKeyRef.current !== attribute.clientKey
          || currentAttribute?.id !== attribute.id
          || !optionsDraftRef.current.some(item => item.optionKey === optionKey)
        ) return;
        remove();
      },
    });
  };

  const acceptServerSchema = (result: CatalogAttributeSchemaEnvelope, operationKey: string) => {
    if (!mountedRef.current || busyRef.current || recoveryBusyRef.current || !canWriteRef.current || !blockedRef.current) return;
    setBaseline(result);
    setRows(toRows(result.data.definitions));
    setRecoverySchema(undefined);
    setBlocked(false);
    setAcceptOnly(false);
    setFailure(undefined);
    setStatus('Принята серверная схема атрибутов.');
    reportResult({ operationKey, schema: result });
  };

  const performSave = async (saveBaseline: CatalogAttributeSchemaEnvelope, submitted: CatalogAttributeInput[], submittedRows: AttributeRow[]) => {
    if (
      !mountedRef.current
      || busyRef.current
      || blockedRef.current
      || !canWriteRef.current
      || baselineRef.current?.campaignId !== saveBaseline.campaignId
      || String(baselineRef.current?.contentRevision) !== String(saveBaseline.contentRevision)
      || stringifyJson(toInputs(rowsRef.current)) !== stringifyJson(submitted)
    ) return;
    const hadNewRows = submitted.some(item => !item.id);
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setStatus('');
    try {
      const result = await api.putCatalogAttributes(campaignId, kind, {
        expectedRevision: saveBaseline.contentRevision,
        definitions: submitted,
      });
      if (!mountedRef.current) return;
      const acceptedRows = result.data.definitions.map((definition, index) => {
        const submittedRow = submittedRows.filter(row => !row.removed)[index];
        return {
          clientKey: submittedRow?.clientKey ?? `schema-${definition.id}`,
          id: definition.id,
          title: definition.title,
          typeKey: definition.typeKey,
          options: definition.options.map(option => ({ ...option })),
        } satisfies AttributeRow;
      });
      setBaseline(result);
      setRows(acceptedRows);
      setStatus('Схема атрибутов подтверждённо сохранена.');
      reportResult({ operationKey: `save:${campaignId}:${kind}:${result.contentRevision}`, schema: result });
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
      if (isRecoverable(error)) {
        setBlocked(true);
        setAcceptOnly(Boolean(error instanceof CampaignApiError && (error.unknownOutcome || error.status === 0) && hadNewRows));
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const save = () => {
    const saveBaseline = baseline;
    if (!saveBaseline || !dirty || busyRef.current || blocked || !canWriteRef.current) return;
    if (invalid) {
      const firstInvalid = rows.find(row => !row.removed && !row.title.trim());
      if (firstInvalid) {
        titleInputRefs.current.get(firstInvalid.clientKey)?.focus();
      } else {
        const row = rows.find(candidate => !candidate.removed && candidate.options.some(option => !option.title.trim()));
        if (row) {
          setOptionsValidationAttempted(true);
          setOptionsDraft(row.options.map(option => ({ ...option })));
          setOptionsRowKey(row.clientKey);
        }
      }
      return;
    }
    const submittedRows = rows;
    const submitted = toInputs(submittedRows);
    const submittedIds = new Set(submitted.flatMap(item => item.id ? [item.id] : []));
    const removedExisting = saveBaseline.data.definitions.some(definition => !submittedIds.has(definition.id));
    if (!removedExisting) { void performSave(saveBaseline, submitted, submittedRows); return; }
    const serialized = stringifyJson(submitted);
    confirmation.confirm({
      title: 'Сохранить удаление характеристик?',
      message: `Удалённые характеристики исчезнут из ${kind === 'Item' ? 'предметов' : 'навыков'} этого каталога и записей персонажей. Условия групп, которые их используют, будут отключены. Сохранить изменения?`,
      confirmLabel: 'Сохранить изменения',
      onConfirm: () => {
        const currentBaseline = baselineRef.current;
        if (
          busyRef.current
          || blockedRef.current
          || !canWriteRef.current
          || currentBaseline?.campaignId !== saveBaseline.campaignId
          || String(currentBaseline?.contentRevision) !== String(saveBaseline.contentRevision)
          || stringifyJson(toInputs(rowsRef.current)) !== serialized
        ) return;
        void performSave(saveBaseline, submitted, submittedRows);
      },
    });
  };

  const reread = async () => {
    if (busyRef.current || recoveryBusyRef.current) return;
    const operationKey = `reread:${crypto.randomUUID()}`;
    recoveryBusyRef.current = true;
    setRecovering(true);
    setRecoverySchema(undefined);
    setFailure(undefined);
    setStatus('');
    try {
      const result = await api.getCatalogAttributes(campaignId, kind);
      if (!mountedRef.current) return;
      setRecoverySchema(result);
      reportResult({ operationKey, schema: result });
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
    } finally {
      recoveryBusyRef.current = false;
      if (mountedRef.current) setRecovering(false);
    }
  };

  const resolveRecovery = (action: 'accept' | 'keep') => {
    if (!recoverySchema || !blocked) return;
    if (action === 'accept') {
      const target = recoverySchema;
      const operationKey = `accept:${campaignId}:${kind}:${crypto.randomUUID()}`;
      confirmation.confirm({
        title: 'Принять серверную схему?',
        message: 'Заменить черновик схемы актуальной серверной версией?',
        confirmLabel: 'Принять серверную схему',
        confirmVariant: 'primary',
        onConfirm: () => {
          const current = recoverySchemaRef.current;
          if (
            !mountedRef.current
            || !current
            || current.campaignId !== target.campaignId
            || String(current.contentRevision) !== String(target.contentRevision)
            || !blockedRef.current
            || busyRef.current
            || recoveryBusyRef.current
            || !canWriteRef.current
          ) return;
          acceptServerSchema(target, operationKey);
        },
      });
      return;
    }
    if (acceptOnly) return;
    const recoveryIds = new Set(recoverySchema.data.definitions.map(definition => definition.id));
    const priorIds = new Set(baseline?.data.definitions.map(definition => definition.id) ?? []);
    const localIds = new Set(rows.flatMap(row => row.id ? [row.id] : []));
    const serverAddedRows = recoverySchema.data.definitions
      .filter(definition => !priorIds.has(definition.id) && !localIds.has(definition.id))
      .map(definition => ({
        clientKey: `schema-${definition.id}`,
        id: definition.id,
        title: definition.title,
        typeKey: definition.typeKey,
        options: definition.options.map(option => ({ ...option })),
      }));
    setBaseline(recoverySchema);
    setRows([...rows.filter(row => !row.id || recoveryIds.has(row.id)), ...serverAddedRows]);
    setRecoverySchema(undefined);
    setBlocked(false);
    setFailure(undefined);
    setStatus('Черновик сохранён; удалённые на сервере характеристики исключены. Следующее явное сохранение заменит схему целиком.');
  };

  const writesDisabled = busy || recovering || permissionsPending || revoked || !canManage || blocked;
  writesDisabledRef.current = writesDisabled;

  const optionsRow = rows.find(row => row.clientKey === optionsRowKey && !row.removed);
  useEffect(() => {
    if (!optionsValidationAttempted || !optionsRowKey) return;
    const invalidOption = optionsDraft.find(option => !option.title.trim());
    if (invalidOption) optionInputRefs.current.get(invalidOption.optionKey)?.focus();
  }, [optionsDraft, optionsRowKey, optionsValidationAttempted]);

  const optionsDialog = optionsRow ? (() => {
    const targetKey = optionsRow.clientKey;
    const openingKey = optionsOpeningKey;
    if (!openingKey) return null;
    const openingTarget = optionsOpeningTargetRef.current;
    const isTargetCurrent = () => optionsRowKeyRef.current === targetKey
      && optionsOpeningKeyRef.current === openingKey
      && Boolean(openingTarget?.openingKey === openingKey && rowsRef.current.some(row => row.clientKey === targetKey
        && !row.removed && row.id === openingTarget.id && row.typeKey === openingTarget.typeKey
        && stringifyJson(row.options) === stringifyJson(openingTarget.options)));
    const requestOptionsExit = async (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
      if (!isTargetCurrent()) return 'stayed';
      if (reason === 'close' && confirmation.pending) return 'stayed';
      optionsRowKeyRef.current = undefined;
      optionsOpeningKeyRef.current = undefined;
      optionsOpeningTargetRef.current = undefined;
      setOptionsRowKey(undefined);
      setOptionsOpeningKey(undefined);
      return 'left';
    };
    const isOptionsResultValid = (result: OptionsApplyResult) => result.targetKey === targetKey
      && result.openingKey === openingKey
      && isTargetCurrent()
      && !writesDisabledRef.current
      && result.options.every(option => Boolean(option.title.trim()))
      && stringifyJson(result.options) === stringifyJson(optionsDraftRef.current);
    const page = {
      descriptor: { key: `catalog-attribute-options:${sessionKey}:${campaignId}:${kind}:${targetKey}`, title: `Варианты: ${optionsRow.title || 'новый атрибут'}` },
      state: { row: optionsRow, options: optionsDraft, disabled: writesDisabled },
      commands: { requestExit: requestOptionsExit },
      requestExit: requestOptionsExit,
      isCurrent: isTargetCurrent,
      isResultValid: isOptionsResultValid,
      resultless: false as const,
      body: (reportResult: (result: OptionsApplyResult) => void) => <>
        <DataTable aria-label={`Варианты атрибута ${optionsRow.title || 'новый'}`}>
          <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
          <tbody>{optionsDraft.map((option, index) => <tr key={option.optionKey}>
            <DataTableCell sizing="editor"><FieldFeedback getError={() => optionsValidationAttempted && !option.title.trim() ? 'Введите название варианта.' : undefined}>{feedback => <Input ref={element => { if (element) optionInputRefs.current.set(option.optionKey, element); else optionInputRefs.current.delete(option.optionKey); feedback.ref(element); }} variant="embedded" aria-label={`Название варианта ${index + 1}`} value={option.title} disabled={writesDisabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => setOptionsDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} />}</FieldFeedback></DataTableCell>
            <DataTableCell sizing="control"><IconButton size="small" icon="delete" variant="danger" title={`Удалить вариант ${option.title || index + 1}`} ariaLabel={`Удалить вариант ${option.title || index + 1}`} disabled={writesDisabled} onClick={() => removeOption(optionsRow, option.optionKey)} /></DataTableCell>
          </tr>)}</tbody>
        </DataTable>
        <ActionRow><Button type="button" size="small" disabled={writesDisabled} onClick={() => { setOptionsValidationAttempted(false); setOptionsDraft(current => [...current, { optionKey: crypto.randomUUID(), title: '' }]); }}>Добавить вариант</Button></ActionRow>
        <ActionRow>
          <Button type="button" disabled={writesDisabled} onClick={() => {
            const invalidOption = optionsDraft.find(option => !option.title.trim());
            if (invalidOption) {
              setOptionsValidationAttempted(true);
              optionInputRefs.current.get(invalidOption.optionKey)?.focus();
              return;
            }
            reportResult({ targetKey, openingKey, options: optionsDraft.map(option => ({ ...option })) });
          }}>Применить</Button>
          <Button type="button" variant="secondary" onClick={() => { void requestOptionsExit('cancel'); }}>Отмена</Button>
        </ActionRow>
      </>,
      continuation: (result: OptionsApplyResult) => {
        if (!isOptionsResultValid(result)) return;
        const current = rowsRef.current.find(row => row.clientKey === targetKey);
        if (!current) return;
        setRows(currentRows => currentRows.map(row => row.clientKey === targetKey
          ? { ...row, options: result.options.map(option => ({ ...option })) }
          : row));
        optionsRowKeyRef.current = undefined;
        optionsOpeningKeyRef.current = undefined;
        optionsOpeningTargetRef.current = undefined;
        setOptionsRowKey(undefined);
        setOptionsOpeningKey(undefined);
      },
    };
    return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Варианты: ${optionsRow.title || 'новый атрибут'}`} size="compact" dismissDisabled={confirmation.pending} />;
  })() : null;

  return <>
    {loading && <StatePanel kind="loading">Загрузка схемы атрибутов…</StatePanel>}
    {!loading && Boolean(loadError) && <>
      <ApiError error={loadError} />
      <Button type="button" onClick={() => void loadSchema()}>Повторить чтение</Button>
    </>}
    {!loading && !loadError && baseline ? <>
      {permissionsPending && <p role="status">Проверка прав. Запись до её завершения отключена.</p>}
       {revoked && <p role="alert">Управление схемой недоступно.</p>}
      {rows.length === 0 && <StatePanel kind="empty">В схеме пока нет атрибутов. Добавьте атрибут, чтобы использовать типизированные поля.</StatePanel>}
      <p>При смене типа или удалении варианта существующие значения не преобразуются автоматически.</p>
       <ActionRow><Button type="button" disabled={writesDisabled || !dirty} onClick={() => void save()}>{busy ? 'Сохранение…' : 'Сохранить схему'}</Button><Button type="button" variant="secondary" disabled={busy || recovering} onClick={() => { void requestExit('cancel'); }}>Отмена</Button></ActionRow>
      {!writesDisabled && <ActionRow><Button type="button" onClick={addDefinition}>Добавить атрибут</Button></ActionRow>}
      <DataTable aria-label="Атрибуты каталога">
        <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell><DataTableCell as="th" scope="col" sizing="editor">Тип значения</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Варианты</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
        <tbody>{rows.map(row => <tr key={row.clientKey}>
          {row.removed ? <DataTableCell colSpan={4}><strong>{row.title || 'Новая характеристика'}</strong><p>Будет удалена после сохранения</p><Button type="button" size="small" variant="secondary" disabled={writesDisabled} onClick={() => setRows(current => current.map(item => item.clientKey === row.clientKey ? { ...item, removed: false } : item))}>Восстановить характеристику: {row.title || 'новая'}</Button></DataTableCell> : <>
          <DataTableCell sizing="editor"><FieldFeedback getError={() => !row.title.trim() ? 'Введите название атрибута.' : undefined}>{feedback => <Input ref={element => { if (element) titleInputRefs.current.set(row.clientKey, element); else titleInputRefs.current.delete(row.clientKey); feedback.ref(element); }} variant="embedded" aria-label={`Название атрибута ${row.title || 'новый'}`} value={row.title} disabled={writesDisabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => setRows(current => current.map(item => item.clientKey === row.clientKey ? { ...item, title: event.target.value } : item))} />}</FieldFeedback></DataTableCell>
          <DataTableCell sizing="editor"><Select variant="embedded" aria-label={`Тип атрибута ${row.title || 'новый'}`} value={row.typeKey} disabled={writesDisabled} onChange={event => changeType(row, event.target.value as CatalogAttributeType)}>
            {schemaTypes.map(type => <option key={type} value={type}>{typeLabels[type]}</option>)}
          </Select></DataTableCell>
          <DataTableCell sizing="control">{row.typeKey === 'singleChoice' || row.typeKey === 'multiChoice'
              ? <Button type="button" size="small" variant="secondary" disabled={writesDisabled} onClick={() => {
                const openingKey = crypto.randomUUID();
                setOptionsValidationAttempted(false);
                setOptionsDraft(row.options.map(option => ({ ...option })));
                optionsOpeningTargetRef.current = { openingKey, clientKey: row.clientKey, id: row.id, typeKey: row.typeKey, options: row.options.map(option => ({ ...option })) };
                optionsRowKeyRef.current = row.clientKey;
                optionsOpeningKeyRef.current = openingKey;
                setOptionsRowKey(row.clientKey);
                setOptionsOpeningKey(openingKey);
              }}>Варианты ({row.options.length})</Button>
             : '—'}</DataTableCell>
          <DataTableCell sizing="control"><IconButton size="small" icon="delete" variant="danger" title={`Удалить характеристику: ${row.title || 'новая'}`} ariaLabel={`Удалить характеристику: ${row.title || 'новая'}`} disabled={writesDisabled} onClick={() => row.id
            ? (setOptionsRowKey(current => current === row.clientKey ? undefined : current), setRows(current => current.map(item => item.clientKey === row.clientKey ? { ...item, removed: true } : item)))
            : setRows(current => current.filter(item => item.clientKey !== row.clientKey))} /></DataTableCell>
          </>}
        </tr>)}</tbody>
      </DataTable>
      {Boolean(failure) && <ApiError error={failure} context="edit-write" />}
      {status && <Notification kind="info" eventKey={`catalog-attributes:${campaignId}:${kind}:${statusEvent}`}>{status}</Notification>}
    </> : null}
     {optionsDialog}
    {confirmation.dialog}
  </>;
};

const CatalogAttributesDialog: React.FC<Props> = props => {
  const { sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, props.campaignId, props.kind, 'catalog-attributes']);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const exitHandler = useRef<((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined>(undefined);
  const [closeDisabled, setCloseDisabled] = useState(false);
  const registerExit = (handler: ((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined, expected?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => {
    if (handler) exitHandler.current = handler;
    else if (!expected || exitHandler.current === expected) exitHandler.current = undefined;
  };
  const requestExit = (reason: CampaignPageExitReason) => currentTarget.current === targetKey
    ? exitHandler.current?.(reason) ?? Promise.resolve('stayed' as const)
    : Promise.resolve('stayed' as const);
  const page = {
    descriptor: { key: targetKey, title: 'Схема атрибутов каталога' },
    state: { campaignId: props.campaignId, kind: props.kind, canManage: props.canManage, permissionsPending: props.permissionsPending },
    commands: { requestExit },
    requestExit,
    isCurrent: () => currentTarget.current === targetKey,
    isResultValid: (result: SchemaSaveResult) => Boolean(result.operationKey && result.schema.campaignId === props.campaignId),
    resultless: false as const,
    body: (reportResult: (result: SchemaSaveResult) => void) => <CatalogAttributesDialogBody
      {...props}
      reportResult={reportResult}
      requestExit={requestExit}
      registerExit={registerExit}
      onChromeChange={next => setCloseDisabled(current => current === next ? current : next)}
    />,
    continuation: (result: SchemaSaveResult) => props.onSaved(result.schema),
    completionKey: (result: SchemaSaveResult) => result.operationKey,
  };
  return <CampaignModalPage page={page} isOpen title="Схема атрибутов каталога" size="wide" dismissDisabled={closeDisabled} />;
};

export default CatalogAttributesDialog;
