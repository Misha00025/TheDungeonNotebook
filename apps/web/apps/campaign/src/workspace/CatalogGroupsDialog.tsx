import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, CancelTool, DeleteTool, HierarchicalParameters, Notification, SaveTool, StatePanel } from '@tdn/shared';
import type { CollectionCardTool, HierarchicalParameterNode, RecordMoveModel } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import CatalogGroupConditionDialog from './CatalogGroupConditionDialog';
import { useConfirmation } from './useConfirmation';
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

type ActiveEditor = { kind: 'condition'; clientKey: string; openingKey: string; row: CatalogGroupDraftRow };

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

const rootTargetKey = '\u0000catalog-group-root';

function projectGroupHierarchy(rows: CatalogGroupDraftRow[], diagnostics: CatalogGroupConfigurationEnvelope['diagnostics'], disabled: boolean, updateRow: (key: string, updater: (row: CatalogGroupDraftRow) => CatalogGroupDraftRow) => void, openCondition: (row: CatalogGroupDraftRow) => void, addGroup: (parentKey: string | null) => void, removeGroup: (row: CatalogGroupDraftRow) => void, hasChildren: (row: CatalogGroupDraftRow) => boolean, diagnosticMessage: (diagnostic: CatalogGroupConfigurationEnvelope['diagnostics'][number]) => string): HierarchicalParameterNode[] {
  const childrenByParent = new Map<string | null, CatalogGroupDraftRow[]>();
  for (const row of rows) {
    const children = childrenByParent.get(row.parentKey) ?? [];
    children.push(row);
    childrenByParent.set(row.parentKey, children);
  }
  const visited = new Set<string>();
  const project = (row: CatalogGroupDraftRow, detached = false): HierarchicalParameterNode | undefined => {
    if (visited.has(row.clientKey)) return undefined;
    visited.add(row.clientKey);
    const rowDiagnostics = row.id ? diagnostics.filter(item => item.groupId === row.id) : [];
    const warnings = [
      ...(detached ? ['Некорректная связь родителя группы.'] : []),
      ...rowDiagnostics.map(diagnosticMessage),
    ];
    const label = row.title || 'Новая группа';
    const childRows = (childrenByParent.get(row.clientKey) ?? []).flatMap(child => {
      const node = project(child);
      return node ? [node] : [];
    });
    const tools: CollectionCardTool[] = [
      { id: `add-child:${row.clientKey}`, icon: 'add', label: `Добавить дочернюю группу: ${label}`, disabled, onClick: () => addGroup(row.clientKey) },
      DeleteTool(() => removeGroup(row), {
        id: `delete:${row.clientKey}`,
        label: `Удалить группу ${label}`,
        disabled: disabled || hasChildren(row),
      }),
    ];
    return {
      record: {
        key: row.clientKey,
        values: {
          group: {
            mode: 'field',
            kind: 'text',
            state: {
              mode: 'edit',
              label: 'Название группы',
              raw: row.title,
              disabled,
              validation: !row.title.trim() ? 'Введите название.' : undefined,
              change: (title: string) => updateRow(row.clientKey, current => ({ ...current, title })),
            },
            notes: warnings,
          },
          condition: {
            mode: 'command',
            label: `Условие группы ${label}: ${row.condition ? 'задано' : 'не задано'}`,
            text: row.condition ? 'Изменить' : 'Добавить',
            disabled,
            run: () => openCondition(row),
          },
        },
        tools,
      },
      children: childRows,
      expansionLabel: `группу ${label}`,
    };
  };
  const result = (childrenByParent.get(null) ?? []).flatMap(row => {
    const node = project(row);
    return node ? [node] : [];
  });
  for (const row of rows) {
    if (visited.has(row.clientKey)) continue;
    const node = project(row, true);
    if (node) result.push(node);
  }
  return result;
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
  const rowsRef = useRef(rows);
  const [catalogEntries, setCatalogEntries] = useState<CatalogMetadata[]>([]);
  const [definitions, setDefinitions] = useState<CatalogAttributeDefinition[]>([]);
  const [diagnostics, setDiagnostics] = useState<CatalogGroupConfigurationEnvelope['diagnostics']>([]);
  const [activeEditor, setActiveEditor] = useState<ActiveEditor>();
  const activeEditorRef = useRef(activeEditor);
  rowsRef.current = rows;
  activeEditorRef.current = activeEditor;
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
    if (busyRef.current || recoveryBusyRef.current || !canWriteRef.current) return;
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
    const currentRecovery = recoveryRef.current;
    if (!mountedRef.current || !currentRecovery || !blockedRef.current || busyRef.current
      || recoveryBusyRef.current || !canWriteRef.current) return;
    if (action === 'accept') {
      const target = currentRecovery;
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
    setBaseline(currentRecovery.configuration);
    setCatalogEntries(currentRecovery.entries);
    setDefinitions(currentRecovery.definitions);
    setDiagnostics(currentRecovery.configuration.diagnostics);
    setRecovery(undefined);
    setBlocked(false);
    setFailure(undefined);
    setDraftError(undefined);
    setStatus('Черновик оставлен; актуальная ревизия принята для следующего явного сохранения.');
  };

  const controlsDisabled = busy || recovering || permissionsPending || revoked || !canManage || blocked;
  const tableDisabled = controlsDisabled || Boolean(activeEditor);
  const entryById = useMemo(() => new Map(catalogEntries.map(entry => [entry.id, entry])), [catalogEntries]);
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
  const applyCondition = (clientKey: string, condition: CatalogGroupCondition | null) => {
    if (!childTargetCanApply('condition', clientKey)) return;
    if (!rows.some(row => row.clientKey === clientKey)) return;
    updateRow(clientKey, row => ({ ...row, condition }));
    setActiveEditor(undefined);
  };
  const applyMove = (clientKey: string, parentKey: string | null) => {
    const currentRows = rowsRef.current;
    const source = currentRows.find(row => row.clientKey === clientKey);
    if (
      !mountedRef.current || !source || activeEditorRef.current || busyRef.current || recoveryBusyRef.current
      || blockedRef.current || !canWriteRef.current || !canManage || permissionsPending || revoked || recovering
      || (parentKey !== null && !currentRows.some(row => row.clientKey === parentKey))
      || parentKey === clientKey
      || (parentKey !== null && isDescendant(parentKey, clientKey))
      || source.parentKey === parentKey
    ) return;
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
  const hierarchy = projectGroupHierarchy(
    rows,
    diagnostics,
    tableDisabled,
    updateRow,
    row => setActiveEditor({ kind: 'condition', clientKey: row.clientKey, openingKey: crypto.randomUUID(), row }),
    addGroup,
    removeGroup,
    hasChildren,
    diagnosticMessage,
  );
  const move: RecordMoveModel = {
    disabled: tableDisabled,
    rows: rows.map(source => ({
      key: source.clientKey,
      handleLabel: `Переместить группу ${source.title || 'Новая группа'}`,
      targets: [
        ...(source.parentKey === null ? [] : [{ key: rootTargetKey, label: 'Переместить в корень' }]),
        ...rows
          .filter(target => target.clientKey !== source.clientKey
            && target.clientKey !== source.parentKey
            && !isDescendant(target.clientKey, source.clientKey))
          .map(target => ({ key: target.clientKey, label: `Переместить в группу ${target.title || 'Новая группа'}` })),
      ],
    })),
    move: (sourceKey, targetKey) => {
      const currentRows = rowsRef.current;
      const source = currentRows.find(row => row.clientKey === sourceKey);
      if (!source || activeEditorRef.current || busyRef.current || recoveryBusyRef.current
        || blockedRef.current || !canWriteRef.current || !mountedRef.current) return;
      if (targetKey === rootTargetKey) {
        if (source.parentKey !== null) applyMove(sourceKey, null);
        return;
      }
      const target = currentRows.find(row => row.clientKey === targetKey);
      if (!target || target.clientKey === source.clientKey || target.clientKey === source.parentKey
        || isDescendant(target.clientKey, source.clientKey)) return;
      applyMove(sourceKey, target.clientKey);
    },
  };

  const state = {
    loading, loadError, baseline, permissionsPending, revoked, validationEvent, hierarchyError, draftError,
    controlsDisabled, dirty, busy, recovering, blocked, rows, activeEditor, definitions, recovery, acceptOnly,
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
      const { loading, loadError, baseline, permissionsPending, revoked, validationEvent, hierarchyError, draftError, controlsDisabled, dirty, busy, recovering, blocked, rows, activeEditor, definitions, recovery, acceptOnly, failure, status, statusEvent, confirmationDialog } = state;
      const { loadConfiguration, save, reread, resolveRecovery } = commands;
      const topTools: CollectionCardTool[] = [
        { id: 'add-root', icon: 'add', label: 'Добавить группу', disabled: controlsDisabled, onClick: () => addGroup(null) },
        SaveTool(() => { void save(reportResult); }, { label: busy ? 'Сохранение…' : 'Сохранить группы', disabled: controlsDisabled || Boolean(activeEditor) || !dirty, busy }),
        CancelTool(() => { void requestExit('cancel'); }, { label: 'Отмена', disabled: busy || recovering }),
        ...(blocked ? [{
          id: 'reread-recovery',
          icon: 'view' as const,
          label: 'Перечитать группы и состав',
          disabled: busy || recovering || permissionsPending || revoked || !canManage,
          busy: recovering,
          onClick: () => { void reread(reportResult); },
        }] : []),
        ...(blocked && recovery ? [{
          id: 'accept-recovery',
          icon: 'check' as const,
          label: 'Принять серверную конфигурацию',
          disabled: busy || recovering || permissionsPending || revoked || !canManage,
          onClick: () => resolveRecovery('accept', reportResult),
        }] : []),
        ...(blocked && recovery && !acceptOnly ? [{
          id: 'keep-recovery',
          icon: 'edit' as const,
          label: 'Оставить черновик с новой ревизией',
          disabled: busy || recovering || permissionsPending || revoked || !canManage,
          onClick: () => resolveRecovery('keep', reportResult),
        }] : []),
      ];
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
      <HierarchicalParameters
        heading="Группы каталога"
        ariaLabel="Группы каталога"
        fields={[
          { key: 'group', label: 'Группа', sizing: 'editor' },
          { key: 'condition', label: 'Условие', sizing: 'control' },
        ]}
        nodes={hierarchy}
        tools={topTools}
        expandedKeys={expandedKeys}
        onToggle={toggleExpanded}
        rootTarget={{ key: rootTargetKey, label: 'Корень групп' }}
        move={move}
        getInputRef={(recordKey, fieldKey) => fieldKey === 'group' ? element => {
          if (element) titleInputRefs.current.set(recordKey, element);
          else titleInputRefs.current.delete(recordKey);
        } : undefined}
      />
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
