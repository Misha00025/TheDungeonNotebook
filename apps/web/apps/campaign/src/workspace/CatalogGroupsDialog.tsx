import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableActions, DataTableCell, FieldFeedback, IconButton, Input, Notification, StatePanel } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import CatalogGroupConditionDialog from './CatalogGroupConditionDialog';
import CatalogGroupMembersDialog from './CatalogGroupMembersDialog';
import CatalogGroupMoveDialog from './CatalogGroupMoveDialog';
import { useConfirmation } from './useConfirmation';
import styles from './CatalogGroupsDialog.module.css';
import type { CatalogAttributeDefinition, CatalogGroupCondition, CatalogGroupConfigurationEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import { assignConfirmedIds, createGroupDraftRow, groupDraftHierarchyError, groupDraftIsDirty, planGroupSaveStage, rowsFromAcceptedGroups, rowsFromConfiguration } from './catalogGroupDraft';
import type { CatalogGroupDraftRow } from './catalogGroupDraft';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';

type RecoverySnapshot = {
  configuration: CatalogGroupConfigurationEnvelope;
  entries: CatalogMetadata[];
  definitions: CatalogAttributeDefinition[];
};

type ActiveEditor = { kind: 'members' | 'condition' | 'move'; clientKey: string; openingKey: string; row: CatalogGroupDraftRow };

type Props = {
  campaignId: number;
  kind: CatalogKind;
  canManage: boolean;
  permissionsPending?: boolean;
  onClose: () => void;
  onSaved: (configuration: CatalogGroupConfigurationEnvelope) => void;
  onForbidden: () => void;
};

const diagnosticLabels: Record<string, string> = {
  invalid_condition: 'Условие сохранено в некорректной форме; автоматический отбор отключён.',
  unknown_attribute: 'Условие ссылается на отсутствующий атрибут.',
  incompatible_attribute_type: 'Тип или версия атрибута в условии устарели.',
  invalid_attribute_value: 'Значение условия не соответствует текущей схеме.',
  invalid_group_condition: 'Условие группы не прошло проверку схемы.',
  invalid_group_parent: 'Некорректная связь родителя группы.',
  invalid_group_entries: 'Состав группы содержит недопустимую запись.',
};

function initialExpandedKeys(rows: CatalogGroupDraftRow[]) {
  const parentKeys = new Set(rows.flatMap(row => row.parentKey ? [row.parentKey] : []));
  return new Set(rows.filter(row => row.parentKey === null || !parentKeys.has(row.clientKey)).map(row => row.clientKey));
}

const isRecoverable = (error: unknown) => error instanceof CampaignApiError
  && (error.conflict || error.unknownOutcome || error.status === 0);

type GroupSaveResult = { readonly operationKey: string; readonly configuration: CatalogGroupConfigurationEnvelope };
const CatalogGroupsDialogBody: React.FC<Props> = ({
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

  const [baseline, setBaseline] = useState<CatalogGroupConfigurationEnvelope>();
  const [rows, setRows] = useState<CatalogGroupDraftRow[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [focusGroupKey, setFocusGroupKey] = useState<string>();
  const titleInputRefs = useRef(new Map<string, HTMLInputElement>());
  const [catalogEntries, setCatalogEntries] = useState<CatalogMetadata[]>([]);
  const [definitions, setDefinitions] = useState<CatalogAttributeDefinition[]>([]);
  const [diagnostics, setDiagnostics] = useState<CatalogGroupConfigurationEnvelope['diagnostics']>([]);
  const [activeEditor, setActiveEditor] = useState<ActiveEditor>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>();
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [acceptOnly, setAcceptOnly] = useState(false);
  const [recovery, setRecovery] = useState<RecoverySnapshot>();
  const recoveryRef = useRef(recovery);
  const blockedRef = useRef(blocked);
  recoveryRef.current = recovery;
  blockedRef.current = blocked;
  const [status, setStatusValue] = useState('');
  const [statusEvent, setStatusEvent] = useState(0);
  const setStatus = (message: string) => {
    setStatusValue(message);
    if (message) setStatusEvent(value => value + 1);
  };
  const [draftError, setDraftError] = useState<string>();
  const [validationEvent, setValidationEvent] = useState(0);
  const exitStateRef = useRef({ dirty: false, blocked: false, recovering: false });

  canWriteRef.current = canManage && !permissionsPending && !revoked;
  const dirty = groupDraftIsDirty(rows, baseline);
  const invalidTitles = rows.some(row => !row.title.trim());
  const hierarchyError = groupDraftHierarchyError(rows);
  exitStateRef.current = { dirty, blocked, recovering };
  useDirtyDraft(`catalog-groups-${sessionKey}-${campaignId}-${kind}`, dirty || blocked);

  useEffect(() => {
    if (!focusGroupKey) return;
    titleInputRefs.current.get(focusGroupKey)?.focus();
    setFocusGroupKey(undefined);
  }, [focusGroupKey, rows, expandedKeys]);

  const reportForbidden = () => {
    if (!mountedRef.current) return;
    setRevoked(true);
    onForbiddenRef.current();
  };

  const acceptConfiguration = (snapshot: RecoverySnapshot, operationKey: string, reportResult: (result: GroupSaveResult) => boolean) => {
    if (
      !mountedRef.current
      || busyRef.current
      || recoveryBusyRef.current
      || !canWriteRef.current
      || !blockedRef.current
      || recoveryRef.current?.configuration.campaignId !== snapshot.configuration.campaignId
      || String(recoveryRef.current?.configuration.contentRevision) !== String(snapshot.configuration.contentRevision)
    ) return;
    const nextRows = rowsFromConfiguration(snapshot.configuration.data.groups);
    setBaseline(snapshot.configuration);
    setRows(nextRows);
    setExpandedKeys(initialExpandedKeys(nextRows));
    setCatalogEntries(snapshot.entries);
    setDefinitions(snapshot.definitions);
    setDiagnostics(snapshot.configuration.diagnostics);
    setActiveEditor(undefined);
    setRecovery(undefined);
    setBlocked(false);
    setAcceptOnly(false);
    setFailure(undefined);
    setDraftError(undefined);
    setStatus('Принята серверная конфигурация групп.');
    reportResult({ operationKey, configuration: snapshot.configuration });
  };

  const loadConfiguration = async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setLoadError(undefined);
    try {
      const [configuration, entries, schema] = await Promise.all([
        api.getCatalogGroupConfiguration(campaignId, kind),
        api.listCatalog(campaignId, kind),
        api.getCatalogAttributes(campaignId, kind),
      ]);
      if (!mountedRef.current || generation !== loadGeneration.current) return;
      setBaseline(configuration);
      const loadedRows = rowsFromConfiguration(configuration.data.groups);
      setRows(loadedRows);
      setExpandedKeys(initialExpandedKeys(loadedRows));
      setCatalogEntries(entries);
      setDefinitions(schema.data.definitions);
      setDiagnostics(configuration.diagnostics);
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
    void loadConfiguration();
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
      isDirty: () => exitStateRef.current.dirty || exitStateRef.current.blocked,
      decision: {
        title: 'Закрыть редактор групп?',
        message: 'Есть несохранённые изменения. Закрыть и потерять их?',
        confirmLabel: 'Закрыть без сохранения',
      },
      leave: finishClose,
    });
  };

  const updateRow = (clientKey: string, updater: (row: CatalogGroupDraftRow) => CatalogGroupDraftRow) => {
    setDraftError(undefined);
    setRows(current => current.map(row => row.clientKey === clientKey ? updater(row) : row));
  };

  const hasChildren = (row: CatalogGroupDraftRow) => {
    return rows.some(child => child.parentKey === row.clientKey);
  };

  const removeGroup = (row: CatalogGroupDraftRow) => {
    if (!canWriteRef.current || busyRef.current || blocked || activeEditor || hasChildren(row)) return;
    setDraftError(undefined);
    setRows(current => current.filter(item => item.clientKey !== row.clientKey));
    setExpandedKeys(current => {
      const next = new Set(current);
      next.delete(row.clientKey);
      return next;
    });
  };

  const addGroup = (parentKey: string | null = null) => {
    if (!canWriteRef.current || busyRef.current || blocked || activeEditor) return;
    if (parentKey !== null && !rows.some(row => row.clientKey === parentKey)) return;
    setDraftError(undefined);
    const row = createGroupDraftRow(parentKey);
    setRows(current => [...current, row]);
    setExpandedKeys(current => {
      const next = new Set(current);
      if (parentKey) next.add(parentKey);
      next.add(row.clientKey);
      return next;
    });
    setFocusGroupKey(row.clientKey);
  };

  const toggleExpanded = (clientKey: string) => setExpandedKeys(current => {
    const next = new Set(current);
    if (next.has(clientKey)) next.delete(clientKey);
    else next.add(clientKey);
    return next;
  });

  const isDescendant = (candidateKey: string, groupKey: string) => {
    let current = rows.find(row => row.clientKey === candidateKey);
    const visited = new Set<string>();
    while (current?.parentKey && !visited.has(current.parentKey)) {
      const parentKey = current.parentKey;
      if (parentKey === groupKey) return true;
      visited.add(parentKey);
      current = rows.find(row => row.clientKey === parentKey);
    }
    return false;
  };

  const save = async (reportResult: (result: GroupSaveResult) => boolean) => {
    if (!baseline || !canWriteRef.current || busyRef.current || blocked || activeEditor || !dirty) return;
    if (invalidTitles) {
      setValidationEvent(value => value + 1);
      setFocusGroupKey(rows.find(row => !row.title.trim())?.clientKey);
      return;
    }
    if (hierarchyError || draftError) {
      setValidationEvent(value => value + 1);
      return;
    }
    const generation = loadGeneration.current;
    let confirmed = baseline;
    let workingRows = rows;
    let confirmedStages = 0;
    let failedStageContainsNewGroups = false;
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setStatus('');
    setDraftError(undefined);
    try {
      while (true) {
        if (!mountedRef.current || generation !== loadGeneration.current) return;
        if (!canWriteRef.current || blocked) {
          setStatus('Дальнейшее сохранение остановлено после изменения доступа.');
          break;
        }
        const plan = planGroupSaveStage(workingRows, confirmed.data.groups);
        if ('error' in plan) {
          setDraftError(plan.error);
          setValidationEvent(value => value + 1);
          break;
        }
        failedStageContainsNewGroups = plan.stage.containsNewGroups;
        const result = await api.putCatalogGroups(campaignId, kind, {
          expectedRevision: confirmed.contentRevision,
          groups: plan.stage.groups,
        });
        if (!mountedRef.current || generation !== loadGeneration.current) return;
        workingRows = plan.stage.kind === 'final'
          ? rowsFromAcceptedGroups(result.data.groups, plan.stage.clientKeys)
          : assignConfirmedIds(workingRows, plan.stage.clientKeys, result.data.groups);
        confirmed = result;
        confirmedStages += 1;
        setBaseline(result);
        setRows(workingRows);
        setDiagnostics(result.diagnostics);
        reportResult({ operationKey: `save:${campaignId}:${kind}:${result.contentRevision}`, configuration: result });
        if (plan.stage.kind === 'final') {
          setStatus('Конфигурация групп подтверждённо сохранена.');
          break;
        }
        setStatus('Новые группы подтверждены; остальные изменения ещё не сохранены.');
        failedStageContainsNewGroups = false;
        if (!canWriteRef.current) {
          setStatus('Сохранённый этап принят; дальнейшая запись остановлена после изменения доступа.');
          break;
        }
      }
    } catch (error) {
      if (!mountedRef.current || generation !== loadGeneration.current) return;
      setFailure(error);
      if (confirmedStages > 0) setStatus('Часть изменений сохранена. Не получилось записать оставшиеся изменения.');
      if ((error as { status?: number })?.status === 403) reportForbidden();
      if (isRecoverable(error)) {
        setBlocked(true);
        setAcceptOnly(Boolean(error instanceof CampaignApiError && (error.unknownOutcome || error.status === 0) && failedStageContainsNewGroups));
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const reread = async (reportResult: (result: GroupSaveResult) => boolean) => {
    if (busyRef.current || recoveryBusyRef.current) return;
    const operationKey = `reread:${crypto.randomUUID()}`;
    recoveryBusyRef.current = true;
    setRecovering(true);
    setRecovery(undefined);
    setFailure(undefined);
    setStatus('');
    try {
      const [configuration, entries, schema] = await Promise.all([
        api.getCatalogGroupConfiguration(campaignId, kind),
        api.listCatalog(campaignId, kind),
        api.getCatalogAttributes(campaignId, kind),
      ]);
      if (!mountedRef.current) return;
      const snapshot = { configuration, entries, definitions: schema.data.definitions };
      setRecovery(snapshot);
      reportResult({ operationKey, configuration });
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      if ((error as { status?: number })?.status === 403) reportForbidden();
    } finally {
      recoveryBusyRef.current = false;
      if (mountedRef.current) setRecovering(false);
    }
  };

  const resolveRecovery = (action: 'accept' | 'keep', reportResult: (result: GroupSaveResult) => boolean) => {
    if (!recovery || !blocked) return;
    if (action === 'accept') {
      const target = recovery;
      const operationKey = `accept:${campaignId}:${kind}:${crypto.randomUUID()}`;
      confirmation.confirm({
        title: 'Принять серверную конфигурацию групп?',
        message: 'Заменить черновик групп актуальной серверной конфигурацией?',
        confirmLabel: 'Принять конфигурацию',
        confirmVariant: 'primary',
        onConfirm: () => {
          const current = recoveryRef.current;
          if (
            !current
            || current.configuration.campaignId !== target.configuration.campaignId
            || String(current.configuration.contentRevision) !== String(target.configuration.contentRevision)
            || !blockedRef.current
            || busyRef.current
            || recoveryBusyRef.current
            || !canWriteRef.current
          ) return;
          acceptConfiguration(target, operationKey, reportResult);
        },
      });
      return;
    }
    if (acceptOnly) return;
    setBaseline(recovery.configuration);
    setCatalogEntries(recovery.entries);
    setDefinitions(recovery.definitions);
    setDiagnostics(recovery.configuration.diagnostics);
    setRecovery(undefined);
    setBlocked(false);
    setFailure(undefined);
    setDraftError(undefined);
    setStatus('Черновик оставлен; актуальная ревизия принята для следующего явного сохранения.');
  };

  const controlsDisabled = busy || recovering || permissionsPending || revoked || !canManage || blocked;
  const tableDisabled = controlsDisabled || Boolean(activeEditor);
  const entryById = useMemo(() => new Map(catalogEntries.map(entry => [entry.id, entry])), [catalogEntries]);
  const diagnosticRows = (groupId: string) => diagnostics.filter(item => item.groupId === groupId);
  const diagnosticMessage = (diagnostic: CatalogGroupConfigurationEnvelope['diagnostics'][number]) => {
    const message = diagnosticLabels[diagnostic.code] ?? 'Сервер обнаружил проблему в настройке группы.';
    const entryName = diagnostic.entryId ? entryById.get(diagnostic.entryId)?.name : undefined;
    return diagnostic.entryId ? `${message} Запись: ${entryName ?? 'недоступно'}.` : message;
  };
  const childOpeningCurrent = (editor: ActiveEditor['kind'], clientKey: string, openingKey: string) =>
    activeEditor?.kind === editor && activeEditor.clientKey === clientKey
      && activeEditor.openingKey === openingKey;
  const childTargetApplicable = (editor: ActiveEditor['kind'], clientKey: string, openingKey: string) =>
    childOpeningCurrent(editor, clientKey, openingKey) && rows.some(row => row.clientKey === clientKey);
  const childTargetCanApply = (editor: ActiveEditor['kind'], clientKey: string) =>
    Boolean(activeEditor && childTargetApplicable(editor, clientKey, activeEditor.openingKey))
      && !controlsDisabled
      && canWriteRef.current
      && !busyRef.current
      && !recoveryBusyRef.current
      && !blockedRef.current
      && !recovering;
  const moveResultIsValid = (clientKey: string, parentKey: string | null) =>
    childTargetCanApply('move', clientKey)
      && rows.some(row => row.clientKey === clientKey)
      && (parentKey === null || rows.some(row => row.clientKey === parentKey)
        && parentKey !== clientKey && !isDescendant(parentKey, clientKey));
  const applyMembers = (clientKey: string, entryIds: string[]) => {
    if (!childTargetCanApply('members', clientKey)) return;
    if (!rows.some(row => row.clientKey === clientKey)) return;
    updateRow(clientKey, row => ({ ...row, entryIds: [...new Set(entryIds)] }));
    setActiveEditor(undefined);
  };
  const applyCondition = (clientKey: string, condition: CatalogGroupCondition | null) => {
    if (!childTargetCanApply('condition', clientKey)) return;
    if (!rows.some(row => row.clientKey === clientKey)) return;
    updateRow(clientKey, row => ({ ...row, condition }));
    setActiveEditor(undefined);
  };
  const applyMove = (clientKey: string, parentKey: string | null) => {
    if (!childTargetCanApply('move', clientKey)) return;
    if (!rows.some(row => row.clientKey === clientKey)) return;
    if (parentKey !== null && (!rows.some(row => row.clientKey === parentKey)
      || parentKey === clientKey || isDescendant(parentKey, clientKey))) return;
    updateRow(clientKey, row => ({ ...row, parentKey }));
    setExpandedKeys(current => {
      const next = new Set(current);
      let currentKey: string | null = parentKey;
      const visited = new Set<string>();
      while (currentKey && !visited.has(currentKey)) {
        next.add(currentKey);
        visited.add(currentKey);
        currentKey = rows.find(row => row.clientKey === currentKey)?.parentKey ?? null;
      }
      next.add(clientKey);
      return next;
    });
    setActiveEditor(undefined);
  };
  const renderGroupRows = () => {
    const rendered = new Set<string>();
    const renderGroup = (row: CatalogGroupDraftRow, depth: number, detached = false): React.ReactNode[] => {
      if (rendered.has(row.clientKey)) return [];
      rendered.add(row.clientKey);
      const children = rows.filter(candidate => candidate.parentKey === row.clientKey);
      const expanded = expandedKeys.has(row.clientKey);
      const safeDiagnostics = row.id ? diagnosticRows(row.id) : [];
      const groupLabel = row.title || 'Новая группа';
      const diagnosticTitle = safeDiagnostics.map(diagnosticMessage).join(' ');
      const result: React.ReactNode[] = [<tr key={row.clientKey}>
        <DataTableCell sizing="editor" indent={depth}><DataTableActions fullWidth>
          <Button
            type="button"
            variant="ghost"
            size="small"
            aria-label={`${expanded ? 'Свернуть' : 'Развернуть'} группу ${groupLabel}`}
            aria-expanded={expanded}
            disabled={tableDisabled}
            onClick={() => toggleExpanded(row.clientKey)}
          ><span aria-hidden="true">{expanded ? '▾' : '▸'}</span></Button>
          <FieldFeedback getError={() => !row.title.trim() ? 'Введите название.' : undefined}>{feedback => <Input
            variant="embedded"
            ref={element => {
              if (element) titleInputRefs.current.set(row.clientKey, element);
              else titleInputRefs.current.delete(row.clientKey);
              feedback.ref(element);
            }}
            aria-label="Название группы"
            value={row.title}
            disabled={tableDisabled}
            aria-describedby={feedback['aria-describedby']}
            aria-invalid={feedback['aria-invalid']}
            onChange={event => updateRow(row.clientKey, current => ({ ...current, title: event.target.value }))}
          />}</FieldFeedback>
          {detached && <small className={styles.hierarchyWarning} aria-hidden="true" title={hierarchyError}>!</small>}
          {safeDiagnostics.length > 0 && <small className={styles.groupDiagnostic} role="status" aria-label={`Проблемы: ${safeDiagnostics.length}. ${diagnosticTitle}`} title={diagnosticTitle}>!</small>}
        </DataTableActions></DataTableCell>
        <DataTableCell sizing="control"><Button type="button" size="small" variant="ghost" aria-label={`Состав группы ${groupLabel}: ${row.entryIds.length}`} disabled={tableDisabled} onClick={() => setActiveEditor({ kind: 'members', clientKey: row.clientKey, openingKey: crypto.randomUUID(), row })}>Состав ({row.entryIds.length})</Button></DataTableCell>
        <DataTableCell sizing="control"><Button type="button" size="small" variant="ghost" aria-label={`Условие группы ${groupLabel}: ${row.condition ? 'задано' : 'не задано'}`} disabled={tableDisabled} onClick={() => setActiveEditor({ kind: 'condition', clientKey: row.clientKey, openingKey: crypto.randomUUID(), row })}>{row.condition ? 'Изменить' : 'Добавить'}</Button></DataTableCell>
        <DataTableCell sizing="control"><DataTableActions>
          <Button type="button" size="small" variant="secondary" disabled={tableDisabled} onClick={() => setActiveEditor({ kind: 'move', clientKey: row.clientKey, openingKey: crypto.randomUUID(), row })}>Переместить</Button>
          <IconButton icon="delete" size="small" variant="danger" title={children.length > 0 ? 'Сначала перенесите дочерние группы' : `Удалить группу ${groupLabel}`} ariaLabel={`Удалить группу ${groupLabel}`} disabled={tableDisabled || children.length > 0} onClick={() => removeGroup(row)} />
        </DataTableActions></DataTableCell>
      </tr>];
      if (expanded) {
        for (const child of children) result.push(...renderGroup(child, depth + 1));
        result.push(<tr key={`add-child-${row.clientKey}`}>
          <DataTableCell colSpan={4} indent={depth + 1}><Button size="small" type="button" variant="ghost" aria-label={`Добавить дочернюю группу: ${groupLabel}`} disabled={tableDisabled} onClick={() => addGroup(row.clientKey)}>+ Добавить дочернюю группу</Button></DataTableCell>
        </tr>);
      }
      return result;
    };

    const reachable = new Set<string>();
    const pending = rows.filter(row => row.parentKey === null).map(row => row.clientKey);
    while (pending.length > 0) {
      const clientKey = pending.pop()!;
      if (reachable.has(clientKey)) continue;
      reachable.add(clientKey);
      rows.filter(row => row.parentKey === clientKey).forEach(row => pending.push(row.clientKey));
    }

    const treeRows: React.ReactNode[] = [];
    for (const root of rows.filter(row => row.parentKey === null)) treeRows.push(...renderGroup(root, 0));
    for (const row of rows) {
      if (!reachable.has(row.clientKey)) treeRows.push(...renderGroup(row, 0, true));
    }
    treeRows.push(<tr key="add-root-group">
      <DataTableCell colSpan={4}><Button size="small" type="button" variant="ghost" aria-label="Добавить группу" disabled={tableDisabled} onClick={() => addGroup(null)}>+ Добавить группу</Button></DataTableCell>
    </tr>);
    return treeRows;
  };

  const state = {
    loading, loadError, baseline, permissionsPending, revoked, validationEvent, hierarchyError, draftError,
    controlsDisabled, dirty, busy, recovering, rows, activeEditor, catalogEntries, definitions,
    failure, status, statusEvent, confirmationDialog: confirmation.dialog,
  };
  const requestExit = (reason: CampaignPageExitReason) => reason === 'close' && confirmation.pending
    ? Promise.resolve('stayed' as const)
    : close();
  const commands = {
    loadConfiguration,
    save: (reportResult: (result: GroupSaveResult) => boolean) => save(reportResult),
    reread: (reportResult: (result: GroupSaveResult) => boolean) => reread(reportResult),
    resolveRecovery: (action: 'accept' | 'keep', reportResult: (result: GroupSaveResult) => boolean) => resolveRecovery(action, reportResult),
  };
  const targetKey = JSON.stringify([sessionKey, campaignId, kind, 'catalog-groups']);
  const page = {
    descriptor: { key: targetKey, title: 'Группы каталога' },
    state,
    commands,
    requestExit,
    isResultValid: (result: GroupSaveResult) => Boolean(result.operationKey && result.configuration.campaignId === campaignId),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit, reportResult }) => {
      const { loading, loadError, baseline, permissionsPending, revoked, validationEvent, hierarchyError, draftError, controlsDisabled, dirty, busy, recovering, rows, activeEditor, catalogEntries, definitions, failure, status, statusEvent, confirmationDialog } = state;
      const { loadConfiguration, save } = commands;
      return <>
    {loading && <StatePanel kind="loading">Загрузка групп, состава каталога и схемы условий…</StatePanel>}
    {!loading && Boolean(loadError) && <>
      <ApiError error={loadError} />
      <Button type="button" onClick={() => void loadConfiguration()}>Повторить чтение</Button>
    </>}
    {!loading && !loadError && baseline ? <>
      {permissionsPending && <p role="status">Проверка прав. Запись до её завершения отключена.</p>}
      {revoked && <p role="alert">Управление группами заблокировано после отказа сервера.</p>}
      {validationEvent > 0 && (hierarchyError || draftError) && <Notification kind="error" eventKey={`catalog-groups-validation:${campaignId}:${kind}:${validationEvent}`}>{hierarchyError ?? draftError}</Notification>}
      <ActionRow><Button type="button" disabled={controlsDisabled || Boolean(activeEditor) || !dirty} onClick={() => void save(reportResult)}>{busy ? 'Сохранение…' : 'Сохранить группы'}</Button><Button type="button" variant="secondary" disabled={busy || recovering} onClick={() => { void requestExit('cancel'); }}>Отмена</Button></ActionRow>
      <DataTable aria-label="Группы каталога">
        <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Группа</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Состав</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Условие</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
      <tbody>{renderGroupRows()}</tbody>
      </DataTable>
      {activeEditor?.kind === 'members' && (() => {
        const row = rows.find(candidate => candidate.clientKey === activeEditor.clientKey) ?? activeEditor.row;
        const targetExists = rows.some(candidate => candidate.clientKey === activeEditor.clientKey);
        return <CatalogGroupMembersDialog
          key={row.clientKey}
          groupLabel={row.title || 'Новая группа'}
          targetKey={JSON.stringify([sessionKey, campaignId, kind, row.clientKey])}
          openingKey={activeEditor.openingKey}
          initialEntryIds={row.entryIds}
          catalogEntries={catalogEntries}
          disabled={controlsDisabled || !targetExists}
          isCurrent={() => childOpeningCurrent('members', row.clientKey, activeEditor.openingKey)}
          canApplyResult={() => childTargetCanApply('members', row.clientKey)}
          onApply={entryIds => applyMembers(row.clientKey, entryIds)}
          onClose={() => { if (childOpeningCurrent('members', row.clientKey, activeEditor.openingKey)) setActiveEditor(undefined); }}
        />;
      })()}
      {activeEditor?.kind === 'condition' && (() => {
        const row = rows.find(candidate => candidate.clientKey === activeEditor.clientKey) ?? activeEditor.row;
        const targetExists = rows.some(candidate => candidate.clientKey === activeEditor.clientKey);
        return <CatalogGroupConditionDialog
          key={row.clientKey}
          groupLabel={row.title || 'Новая группа'}
          targetKey={JSON.stringify([sessionKey, campaignId, kind, row.clientKey])}
          openingKey={activeEditor.openingKey}
          initialCondition={row.condition}
          definitions={definitions}
          disabled={controlsDisabled || !targetExists}
          isCurrent={() => childOpeningCurrent('condition', row.clientKey, activeEditor.openingKey)}
          canApplyResult={() => childTargetCanApply('condition', row.clientKey)}
          onApply={condition => applyCondition(row.clientKey, condition)}
          onClose={() => { if (childOpeningCurrent('condition', row.clientKey, activeEditor.openingKey)) setActiveEditor(undefined); }}
        />;
      })()}
      {activeEditor?.kind === 'move' && (() => {
        const row = rows.find(candidate => candidate.clientKey === activeEditor.clientKey) ?? activeEditor.row;
        const targetExists = rows.some(candidate => candidate.clientKey === activeEditor.clientKey);
        const choices = row
          ? rows.filter(candidate => candidate.clientKey !== row.clientKey && !isDescendant(candidate.clientKey, row.clientKey))
            .map(candidate => ({ key: candidate.clientKey, title: candidate.title || 'Новая группа' }))
          : [];
        return <CatalogGroupMoveDialog
          key={row.clientKey}
          groupLabel={row.title || 'Новая группа'}
          targetKey={JSON.stringify([sessionKey, campaignId, kind, row.clientKey])}
          openingKey={activeEditor.openingKey}
          initialParentKey={row.parentKey}
          choices={choices}
          disabled={controlsDisabled || !targetExists}
          isCurrent={() => childOpeningCurrent('move', row.clientKey, activeEditor.openingKey)}
          canApplyResult={parentKey => moveResultIsValid(row.clientKey, parentKey)}
          onApply={parentKey => applyMove(row.clientKey, parentKey)}
          onClose={() => { if (childOpeningCurrent('move', row.clientKey, activeEditor.openingKey)) setActiveEditor(undefined); }}
        />;
      })()}
      {Boolean(failure) && !status && <ApiError error={failure} context="edit-write" />}
      {status && <Notification kind={failure ? 'warning' : 'info'} eventKey={`catalog-groups:${campaignId}:${kind}:${statusEvent}`}>{status}</Notification>}
    </> : null}
    {confirmationDialog}
  </>;
    },
    continuation: (result: GroupSaveResult) => onSaved(result.configuration),
    completionKey: (result: GroupSaveResult) => result.operationKey,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, GroupSaveResult>, 'instance'>;

  const dismissDisabled = busy || recovering || confirmation.pending;
  return <CampaignModalPage page={page} isOpen title="Группы каталога" size="wide" dismissDisabled={dismissDisabled} />;
};

const CatalogGroupsDialog: React.FC<Props> = props => {
  const { sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, props.campaignId, props.kind, 'catalog-groups']);
  return <CatalogGroupsDialogBody key={targetKey} {...props} />;
};

export default CatalogGroupsDialog;
