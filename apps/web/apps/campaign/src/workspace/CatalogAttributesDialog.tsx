import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableCell, FieldFeedback, IconButton, Input, ModalPortal, Notification, Select, StatePanel } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { stringifyJson } from './json';
import { useConfirmation } from './useConfirmation';
import type { CatalogAttributeDefinition, CatalogAttributeInput, CatalogAttributeSchemaEnvelope, CatalogAttributeType, CatalogKind } from './catalogTypes';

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

const CatalogAttributesDialog: React.FC<Props> = ({
  campaignId,
  kind,
  canManage,
  permissionsPending = false,
  onClose,
  onSaved,
  onForbidden,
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
  const onSavedRef = useRef(onSaved);
  const onForbiddenRef = useRef(onForbidden);
  onCloseRef.current = onClose;
  onSavedRef.current = onSaved;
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
  const titleInputRefs = useRef(new Map<string, HTMLInputElement>());
  const optionInputRefs = useRef(new Map<string, HTMLInputElement>());
  const [optionsValidationAttempted, setOptionsValidationAttempted] = useState(false);
  const [optionsDraft, setOptionsDraft] = useState<AttributeRow['options']>([]);
  const identityRef = useRef(`${sessionKey}:${campaignId}:${kind}`);
  const baselineRef = useRef(baseline);
  const rowsRef = useRef(rows);
  const recoverySchemaRef = useRef(recoverySchema);
  const optionsRowKeyRef = useRef(optionsRowKey);
  const optionsDraftRef = useRef(optionsDraft);
  const blockedRef = useRef(blocked);
  baselineRef.current = baseline;
  rowsRef.current = rows;
  recoverySchemaRef.current = recoverySchema;
  optionsRowKeyRef.current = optionsRowKey;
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

  const finishClose = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    onCloseRef.current();
  };
  const close = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    if (!dirty && !optionsDraftDirty && !blocked) { finishClose(); return; }
    confirmation.confirm({ title: 'Закрыть схему атрибутов?', message: 'Есть несохранённые изменения. Закрыть и потерять их?', confirmLabel: 'Закрыть без сохранения', onConfirm: finishClose });
  };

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

  const acceptServerSchema = (result: CatalogAttributeSchemaEnvelope) => {
    if (!mountedRef.current || busyRef.current || recoveryBusyRef.current || !canWriteRef.current || !blockedRef.current) return;
    setBaseline(result);
    setRows(toRows(result.data.definitions));
    setRecoverySchema(undefined);
    setBlocked(false);
    setAcceptOnly(false);
    setFailure(undefined);
    setStatus('Принята серверная схема атрибутов.');
    onSavedRef.current(result);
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
      onSavedRef.current(result);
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
    recoveryBusyRef.current = true;
    setRecovering(true);
    setRecoverySchema(undefined);
    setFailure(undefined);
    setStatus('');
    try {
      const result = await api.getCatalogAttributes(campaignId, kind);
      if (!mountedRef.current) return;
      setRecoverySchema(result);
      onSavedRef.current(result);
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
          acceptServerSchema(target);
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

  const optionsRow = rows.find(row => row.clientKey === optionsRowKey && !row.removed);
  const applyOptions = () => {
    if (!optionsRowKey || writesDisabled) return;
    const current = rows.find(row => row.clientKey === optionsRowKey);
    if (!current || (current.typeKey !== 'singleChoice' && current.typeKey !== 'multiChoice')) return;
    const invalidOption = optionsDraft.find(option => !option.title.trim());
    if (invalidOption) {
      setOptionsValidationAttempted(true);
      optionInputRefs.current.get(invalidOption.optionKey)?.focus();
      return;
    }
    setRows(current => current.map(row => row.clientKey === optionsRowKey ? { ...row, options: optionsDraft.map(option => ({ ...option })) } : row));
    setOptionsRowKey(undefined);
  };

  useEffect(() => {
    if (!optionsValidationAttempted || !optionsRowKey) return;
    const invalidOption = optionsDraft.find(option => !option.title.trim());
    if (invalidOption) optionInputRefs.current.get(invalidOption.optionKey)?.focus();
  }, [optionsDraft, optionsRowKey, optionsValidationAttempted]);

  return <ModalPortal isOpen onClose={close} title="Схема атрибутов каталога" size="wide" dismissDisabled={busy || recovering || confirmation.pending}>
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
      <ActionRow><Button type="button" disabled={writesDisabled || !dirty} onClick={() => void save()}>{busy ? 'Сохранение…' : 'Сохранить схему'}</Button><Button type="button" variant="secondary" disabled={busy || recovering} onClick={close}>Отмена</Button></ActionRow>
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
             ? <Button type="button" size="small" variant="secondary" disabled={writesDisabled} onClick={() => { setOptionsValidationAttempted(false); setOptionsDraft(row.options.map(option => ({ ...option }))); setOptionsRowKey(row.clientKey); }}>Варианты ({row.options.length})</Button>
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
    {optionsRow && <ModalPortal isOpen onClose={() => setOptionsRowKey(undefined)} title={`Варианты: ${optionsRow.title || 'новый атрибут'}`} size="compact" dismissDisabled={confirmation.pending}>
      <DataTable aria-label={`Варианты атрибута ${optionsRow.title || 'новый'}`}>
        <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
        <tbody>{optionsDraft.map((option, index) => <tr key={option.optionKey}>
          <DataTableCell sizing="editor"><FieldFeedback getError={() => optionsValidationAttempted && !option.title.trim() ? 'Введите название варианта.' : undefined}>{feedback => <Input ref={element => { if (element) optionInputRefs.current.set(option.optionKey, element); else optionInputRefs.current.delete(option.optionKey); feedback.ref(element); }} variant="embedded" aria-label={`Название варианта ${index + 1}`} value={option.title} disabled={writesDisabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => setOptionsDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} />}</FieldFeedback></DataTableCell>
          <DataTableCell sizing="control"><IconButton size="small" icon="delete" variant="danger" title={`Удалить вариант ${option.title || index + 1}`} ariaLabel={`Удалить вариант ${option.title || index + 1}`} disabled={writesDisabled} onClick={() => removeOption(optionsRow, option.optionKey)} /></DataTableCell>
        </tr>)}</tbody>
      </DataTable>
      <ActionRow><Button type="button" size="small" disabled={writesDisabled} onClick={() => { setOptionsValidationAttempted(false); setOptionsDraft(current => [...current, { optionKey: crypto.randomUUID(), title: '' }]); }}>Добавить вариант</Button></ActionRow>
      <ActionRow><Button type="button" disabled={writesDisabled} onClick={applyOptions}>Применить</Button><Button type="button" variant="secondary" onClick={() => setOptionsRowKey(undefined)}>Отмена</Button></ActionRow>
    </ModalPortal>}
    {confirmation.dialog}
  </ModalPortal>;
};

export default CatalogAttributesDialog;
