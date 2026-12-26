import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, NamedParameters, Notification, StatePanel } from '@tdn/shared';
import type { CollectionCardTool, NamedParameterCellModel, NamedParameterField, NamedParameterRecord } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { stringifyJson } from './json';
import { useConfirmation } from './useConfirmation';
import type { CatalogAttributeDefinition, CatalogAttributeInput, CatalogAttributeSchemaEnvelope, CatalogAttributeType, CatalogKind } from './catalogTypes';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';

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
const schemaFields: NamedParameterField[] = [
  { key: 'title', label: 'Название' },
  { key: 'type', label: 'Тип значения' },
  { key: 'options', label: 'Варианты' },
];
const optionFields: NamedParameterField[] = [{ key: 'title', label: 'Название' }];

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
const CatalogAttributesDialogBody: React.FC<Props> = ({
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
  useEffect(() => { confirmation.invalidate(); }, [sessionKey, campaignId, kind]);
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
  const exitStateRef = useRef({ dirty: false, optionsDraftDirty: false, blocked: false, recovering: false });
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
  exitStateRef.current = { dirty, optionsDraftDirty, blocked, recovering };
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
    return requestGuardedPageExit(confirmation, {
      isCurrent: () => mountedRef.current,
      canLeave: () => !busyRef.current && !recoveryBusyRef.current && !exitStateRef.current.recovering,
      isDirty: () => exitStateRef.current.dirty || exitStateRef.current.optionsDraftDirty || exitStateRef.current.blocked,
      decision: {
        title: 'Закрыть схему атрибутов?',
        message: 'Есть несохранённые изменения. Закрыть и потерять их?',
        confirmLabel: 'Закрыть без сохранения',
      },
      leave: finishClose,
    });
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

  const acceptServerSchema = (result: CatalogAttributeSchemaEnvelope, operationKey: string, reportResult: (result: SchemaSaveResult) => boolean) => {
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

  const performSave = async (saveBaseline: CatalogAttributeSchemaEnvelope, submitted: CatalogAttributeInput[], submittedRows: AttributeRow[], reportResult: (result: SchemaSaveResult) => boolean) => {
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

  const save = (reportResult: (result: SchemaSaveResult) => boolean) => {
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
     if (!removedExisting) { void performSave(saveBaseline, submitted, submittedRows, reportResult); return; }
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
         void performSave(saveBaseline, submitted, submittedRows, reportResult);
      },
    });
  };

  const reread = async (reportResult: (result: SchemaSaveResult) => boolean) => {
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

  const resolveRecovery = (action: 'accept' | 'keep', reportResult: (result: SchemaSaveResult) => boolean) => {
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
           acceptServerSchema(target, operationKey, reportResult);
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
    const isOpeningCurrent = () => optionsRowKeyRef.current === targetKey
      && optionsOpeningKeyRef.current === openingKey;
    const isOptionsTargetApplicable = () => isOpeningCurrent()
      && Boolean(openingTarget?.openingKey === openingKey && rowsRef.current.some(row => row.clientKey === targetKey
        && !row.removed && row.id === openingTarget.id && row.typeKey === openingTarget.typeKey
        && stringifyJson(row.options) === stringifyJson(openingTarget.options)));
    const requestOptionsExit = async (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
      if (!isOpeningCurrent()) return 'stayed';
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
      && isOptionsTargetApplicable()
      && !writesDisabledRef.current
      && result.options.every(option => Boolean(option.title.trim()))
      && stringifyJson(result.options) === stringifyJson(optionsDraftRef.current);
    const state = { row: optionsRow, options: optionsDraft, disabled: writesDisabled, validationAttempted: optionsValidationAttempted };
    const commands = {
      onOptionTitleChange: (optionKey: string, title: string) => setOptionsDraft(current => current.map(option => option.optionKey === optionKey ? { ...option, title } : option)),
      onRemoveOption: (optionKey: string) => removeOption(optionsRow, optionKey),
      onAddOption: () => { setOptionsValidationAttempted(false); setOptionsDraft(current => [...current, { optionKey: crypto.randomUUID(), title: '' }]); },
      onApply: (report: (result: OptionsApplyResult) => boolean) => {
        const invalidOption = optionsDraft.find(option => !option.title.trim());
        if (invalidOption) {
          setOptionsValidationAttempted(true);
          optionInputRefs.current.get(invalidOption.optionKey)?.focus();
          return;
        }
        report({ targetKey, openingKey, options: optionsDraft.map(option => ({ ...option })) });
      },
    };
    const page = {
      descriptor: { key: `catalog-attribute-options:${sessionKey}:${campaignId}:${kind}:${targetKey}`, title: `Варианты: ${optionsRow.title || 'новый атрибут'}` },
      state,
      commands,
      requestExit: requestOptionsExit,
      isCurrent: isOpeningCurrent,
      isResultValid: isOptionsResultValid,
      resultless: false as const,
      bindBody: ({ state, commands, requestExit: exit, reportResult }) => <>
          <NamedParameters
            heading={`Варианты атрибута ${state.row.title || 'новый'}`}
            fields={optionFields}
            records={state.options.map((option, index) => ({
              key: option.optionKey,
              values: {
                title: {
                  mode: 'field',
                  kind: 'text',
                  state: {
                    mode: 'edit',
                    label: `Название варианта ${index + 1}`,
                    raw: option.title,
                    disabled: state.disabled,
                    validation: state.validationAttempted && !option.title.trim() ? 'Введите название варианта.' : undefined,
                    change: (title: string) => commands.onOptionTitleChange(option.optionKey, title),
                  },
                },
              },
              tools: [{
                id: `delete:${option.optionKey}`,
                icon: 'delete',
                label: `Удалить вариант ${option.title || index + 1}`,
                variant: 'danger',
                disabled: state.disabled,
                onClick: () => commands.onRemoveOption(option.optionKey),
              }],
            }))}
            tools={[
              { id: 'add-option', icon: 'add', label: 'Добавить вариант', disabled: state.disabled, onClick: commands.onAddOption },
              { id: 'apply-options', icon: 'check', label: 'Применить', variant: 'primary', disabled: state.disabled, onClick: () => commands.onApply(reportResult) },
              { id: 'cancel-options', icon: 'close', label: 'Отмена', variant: 'secondary', onClick: () => { void exit('cancel'); } },
            ]}
            getInputRef={(recordKey, fieldKey) => fieldKey === 'title'
              ? element => { if (element) optionInputRefs.current.set(recordKey, element); else optionInputRefs.current.delete(recordKey); }
              : undefined}
          />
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
    } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, OptionsApplyResult>, 'instance'>;
    return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Варианты: ${optionsRow.title || 'новый атрибут'}`} size="compact" dismissDisabled={confirmation.pending} />;
  })() : null;

  const state = {
    loading, loadError, baseline, rows, permissionsPending, revoked, writesDisabled, dirty, busy, recovering,
    failure, status, statusEvent, optionsDialog, confirmationDialog: confirmation.dialog,
  };
  const requestExit = (reason: CampaignPageExitReason) => reason === 'close' && confirmation.pending
    ? Promise.resolve('stayed' as const)
    : close();
  const commands = {
    loadSchema,
    addDefinition,
    changeType,
    save,
    reread,
    resolveRecovery,
    restoreDefinition: (clientKey: string) => setRows(current => current.map(item => item.clientKey === clientKey ? { ...item, removed: false } : item)),
    changeTitle: (clientKey: string, title: string) => setRows(current => current.map(item => item.clientKey === clientKey ? { ...item, title } : item)),
    openOptions: (row: AttributeRow) => {
      const openingKey = crypto.randomUUID();
      setOptionsValidationAttempted(false);
      setOptionsDraft(row.options.map(option => ({ ...option })));
      optionsOpeningTargetRef.current = { openingKey, clientKey: row.clientKey, id: row.id, typeKey: row.typeKey, options: row.options.map(option => ({ ...option })) };
      optionsRowKeyRef.current = row.clientKey;
      optionsOpeningKeyRef.current = openingKey;
      setOptionsRowKey(row.clientKey);
      setOptionsOpeningKey(openingKey);
    },
    removeDefinition: (row: AttributeRow) => row.id
      ? (setOptionsRowKey(current => current === row.clientKey ? undefined : current), setRows(current => current.map(item => item.clientKey === row.clientKey ? { ...item, removed: true } : item)))
      : setRows(current => current.filter(item => item.clientKey !== row.clientKey)),
  };
  const targetKey = JSON.stringify([sessionKey, campaignId, kind, 'catalog-attributes']);
  const page = {
    descriptor: { key: targetKey, title: 'Схема атрибутов каталога' },
    state,
    commands,
    requestExit,
    isResultValid: (result: SchemaSaveResult) => Boolean(result.operationKey && result.schema.campaignId === campaignId),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit, reportResult }) => {
      const { loading, loadError, baseline, rows, permissionsPending, revoked, writesDisabled, dirty, busy, recovering, failure, status, statusEvent, optionsDialog, confirmationDialog } = state;
      const { loadSchema, addDefinition, changeType, save, restoreDefinition, changeTitle, openOptions, removeDefinition } = commands;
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
          <NamedParameters
            heading="Атрибуты каталога"
            fields={schemaFields}
            records={rows.map(row => {
              const values: Record<string, NamedParameterCellModel | undefined> = row.removed
                ? { title: { mode: 'read', text: row.title || 'Новая характеристика', notes: ['Будет удалена после сохранения'] } }
                : {
                  title: {
                    mode: 'field',
                    kind: 'text',
                    state: {
                      mode: 'edit',
                      label: `Название атрибута ${row.title || 'новый'}`,
                      raw: row.title,
                      disabled: writesDisabled,
                      validation: !row.title.trim() ? 'Введите название атрибута.' : undefined,
                      change: (title: string) => changeTitle(row.clientKey, title),
                    },
                  },
                  type: {
                    mode: 'field',
                    kind: 'choice',
                    state: {
                      mode: 'edit',
                      label: `Тип атрибута ${row.title || 'новый'}`,
                      raw: row.typeKey,
                      disabled: writesDisabled,
                      change: (typeKey: string) => {
                        const knownType = schemaTypes.find(candidate => candidate === typeKey);
                        if (knownType) changeType(row, knownType);
                      },
                    },
                    options: schemaTypes.map(type => ({ key: type, label: typeLabels[type] })),
                  },
                  options: row.typeKey === 'singleChoice' || row.typeKey === 'multiChoice'
                    ? { mode: 'command', label: `Варианты (${row.options.length})`, disabled: writesDisabled, run: () => openOptions(row) }
                    : { mode: 'read', text: '—' },
                };
              const tools: CollectionCardTool[] = [row.removed
                ? {
                  id: `restore:${row.clientKey}`,
                  icon: 'undo',
                  label: `Восстановить характеристику: ${row.title || 'новая'}`,
                  variant: 'secondary',
                  disabled: writesDisabled,
                  onClick: () => restoreDefinition(row.clientKey),
                }
                : {
                  id: `delete:${row.clientKey}`,
                  icon: 'delete',
                  label: `Удалить характеристику: ${row.title || 'новая'}`,
                  variant: 'danger',
                  disabled: writesDisabled,
                  onClick: () => removeDefinition(row),
                }];
              return { key: row.clientKey, values, tools } satisfies NamedParameterRecord;
            })}
            tools={[
              ...(!writesDisabled ? [{ id: 'add-attribute', icon: 'add', label: 'Добавить атрибут', onClick: addDefinition } satisfies CollectionCardTool] : []),
              { id: 'save-schema', icon: 'check', label: busy ? 'Сохранение…' : 'Сохранить схему', variant: 'primary', disabled: writesDisabled || !dirty, onClick: () => void save(reportResult) },
              { id: 'cancel-schema', icon: 'close', label: 'Отмена', variant: 'secondary', disabled: busy || recovering, onClick: () => { void requestExit('cancel'); } },
            ]}
            getInputRef={(recordKey, fieldKey) => fieldKey === 'title'
              ? element => { if (element) titleInputRefs.current.set(recordKey, element); else titleInputRefs.current.delete(recordKey); }
              : undefined}
          />
          {Boolean(failure) && <ApiError error={failure} context="edit-write" />}
          {status && <Notification kind="info" eventKey={`catalog-attributes:${campaignId}:${kind}:${statusEvent}`}>{status}</Notification>}
        </> : null}
         {optionsDialog}
        {confirmationDialog}
      </>;
    },
    continuation: (result: SchemaSaveResult) => onSaved(result.schema),
    completionKey: (result: SchemaSaveResult) => result.operationKey,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, SchemaSaveResult>, 'instance'>;

  const dismissDisabled = busy || recovering || confirmation.pending;
  return <CampaignModalPage page={page} isOpen title="Схема атрибутов каталога" size="wide" dismissDisabled={dismissDisabled} />;
};

const CatalogAttributesDialog: React.FC<Props> = props => {
  const { sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, props.campaignId, props.kind, 'catalog-attributes']);
  return <CatalogAttributesDialogBody key={targetKey} {...props} />;
};

export default CatalogAttributesDialog;
