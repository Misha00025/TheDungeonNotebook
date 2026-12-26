import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableCell, DataTableRow, IconButton, Input, Notification, StatePanel, Tooltip } from './CampaignSheetUI';
import { CampaignApiError } from './api';
import { useConfirmation } from './useConfirmation';
import { useDirtyDraft } from './Workspace';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { publishJournalChanged } from './journalEvents';
import type { JournalStatus } from './types';

type Feedback = { id: number; kind: 'error' | 'warning' | 'info'; message: string };
type StatusDraft = { key: string; id?: string; name: string; deleted?: boolean; missing?: boolean };
type StatusModel = { baseline: JournalStatus[]; rows: StatusDraft[] };
type StatusSaveResult = {
  campaignId: number; scope: string; requestKey: string; completionKey: string;
  operation: 'create' | 'update' | 'delete'; statusId: string;
  expectedRevision?: JournalStatus['revision'];
};

const uncertainCreates = new Map<string, string>();
const reconcileScopes = new Set<string>();

const draftsFrom = (statuses: JournalStatus[]): StatusDraft[] =>
  statuses.map(status => ({ key: `status:${status.id}`, id: status.id, name: status.name }));
const isDirty = (model: StatusModel | undefined) => Boolean(model?.rows.some(row =>
  !row.id || row.deleted || row.missing || row.name.trim() !== model.baseline.find(status => status.id === row.id)?.name,
));
const isConflictOrUncertain = (error: unknown) => error instanceof CampaignApiError
  && (error.status === 409 || error.unknownOutcome || error.status === 0 || error.status === 502 || error.status === 504);
const isUncertain = (error: unknown) => error instanceof CampaignApiError && error.unknownOutcome;
const statusOperationError = (error: unknown) => error instanceof CampaignApiError && error.status === 403
  ? 'Нет прав на управление статусами.'
  : isConflictOrUncertain(error)
    ? 'Результат операции требует перечитывания. Действие не повторялось.'
    : 'Не удалось сохранить изменения статусов.';

export function JournalStatusesPage() {
  return <StatePanel kind="empty">Откройте «Управление статусами» в меню раздела «Приключение».</StatePanel>;
}

export function JournalStatusesDialog({
  campaignId, canManage, permissionsLoading, onClose, onForbidden, onSaved,
}: {
  campaignId: number; canManage: boolean; permissionsLoading: boolean; onClose: () => void; onForbidden: () => void;
  onSaved?: (result: StatusSaveResult) => void;
}) {
  const { api, sessionKey } = useWorkspace();
  const scope = `${sessionKey}:${campaignId}`;
  const allowed = canManage && !permissionsLoading;
  const resource = useResource<JournalStatus[]>(
    `${scope}:journal-statuses`,
    () => api.listJournalStatuses(campaignId),
    allowed,
  );
  const [model, setModel] = useState<StatusModel>();
  const modelRef = useRef<StatusModel | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [reconcile, setReconcile] = useState(() => reconcileScopes.has(scope));
  const [uncertainName, setUncertainName] = useState(() => uncertainCreates.get(scope));
  const [invalidKeys, setInvalidKeys] = useState<Set<string>>(new Set());
  const [focusKey, setFocusKey] = useState<string>();
  const [feedback, setFeedback] = useState<Feedback>();
  const feedbackId = useRef(0);
  const confirmation = useConfirmation();
  const openingKey = useRef(crypto.randomUUID()).current;
  const active = useRef(true);
  const liveScope = useRef(scope);
  liveScope.current = scope;
  useEffect(() => () => { active.current = false; }, []);
  useDirtyDraft(`journal-status-draft-${scope}`, isDirty(model) || reconcile);

  useEffect(() => {
    if (resource.data === undefined || modelRef.current) return;
    const initial = { baseline: resource.data, rows: draftsFrom(resource.data) };
    modelRef.current = initial;
    setModel(initial);
  }, [model, resource.data]);
  const notify = (kind: Feedback['kind'], message: string) => {
    setFeedback({ id: ++feedbackId.current, kind, message });
  };
  const commitModel = (next: StatusModel) => {
    modelRef.current = next;
    setModel(next);
  };
  const cancelDraft = () => {
    const current = modelRef.current;
    if (!current || savingRef.current) return false;
    commitModel({ baseline: current.baseline, rows: draftsFrom(current.baseline) });
    setInvalidKeys(new Set());
    return true;
  };
  const updateRow = (key: string, change: (row: StatusDraft) => StatusDraft) => {
    const current = modelRef.current;
    if (!allowed || !current || savingRef.current) return;
    commitModel({ ...current, rows: current.rows.map(row => row.key === key ? change(row) : row) });
  };
  const requestExit = (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!active.current || liveScope.current !== scope || savingRef.current) return Promise.resolve('stayed');
    if (reason === 'cancel') {
      if (!isDirty(model)) return Promise.resolve('stayed');
      return new Promise(resolve => {
        const accepted = confirmation.confirm({
          title: 'Отменить изменения статусов?',
          message: 'Отменить все изменения статусов?',
          confirmLabel: 'Отменить изменения',
          onConfirm: () => {
            if (!active.current || liveScope.current !== scope || !cancelDraft()) { resolve('stayed'); return; }
            resolve('stayed');
          },
          onCancel: () => resolve('stayed'),
        });
        if (!accepted) resolve('stayed');
      });
    }
    if (isDirty(model) || reconcile) {
      return new Promise(resolve => {
        const accepted = confirmation.confirm({
          title: 'Закрыть управление статусами?',
          message: 'Есть несохранённые изменения или операция требует перечитывания. Закрыть и потерять черновик?',
          confirmLabel: 'Закрыть без сохранения',
          onConfirm: () => {
            if (!active.current || liveScope.current !== scope || savingRef.current) { resolve('stayed'); return; }
            onClose();
            resolve('left');
          },
          onCancel: () => resolve('stayed'),
        });
        if (!accepted) resolve('stayed');
      });
    }
    if (!active.current || liveScope.current !== scope) return Promise.resolve('stayed');
    onClose();
    return Promise.resolve('left');
  };
  const addRow = () => {
    const current = modelRef.current;
    if (!allowed || savingRef.current || !current) return;
    const row = { key: `draft:${crypto.randomUUID()}`, name: '' };
    commitModel({ ...current, rows: [...current.rows, row] });
    setFocusKey(row.key);
  };
  const deleteRow = (key: string) => {
    const current = modelRef.current;
    const row = current?.rows.find(item => item.key === key);
    if (!allowed || !current || !row || savingRef.current) return;
    if (!row.id) {
      commitModel({ ...current, rows: current.rows.filter(item => item.key !== key) });
      setInvalidKeys(keys => new Set([...keys].filter(item => item !== key)));
      return;
    }
    updateRow(key, item => ({ ...item, deleted: true }));
  };
  const reread = async () => {
    if (savingRef.current || !allowed) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const latest = await api.listJournalStatuses(campaignId);
      resource.setData(latest);
      const current = modelRef.current;
      if (!current) {
        const initial = { baseline: latest, rows: draftsFrom(latest) };
        modelRef.current = initial;
        setModel(initial);
      } else {
        const oldById = new Map(current.baseline.map(status => [status.id, status]));
        const latestById = new Map(latest.map(status => [status.id, status]));
        let observedChange = false;
        const existingIds = new Set(current.rows.flatMap(row => row.id ? [row.id] : []));
        const nextRows = current.rows.flatMap(row => {
          if (!row.id) return [row];
          const previous = oldById.get(row.id);
          const fresh = latestById.get(row.id);
          if (!fresh) {
            if (row.deleted) {
              observedChange = true;
              return [];
            }
            return [{ ...row, missing: true }];
          }
          const unchanged = previous !== undefined && row.name.trim() === previous.name;
          if (!previous || String(previous.revision) !== String(fresh.revision) || previous.name !== fresh.name) observedChange = true;
          return [{
            ...row,
            name: unchanged ? fresh.name : row.name,
            deleted: row.deleted,
            missing: false,
          }];
        });
        const nextRowsWithExternal = [
          ...nextRows,
          ...latest.filter(status => !oldById.has(status.id) && !existingIds.has(status.id))
            .map(status => ({ key: `status:${status.id}`, id: status.id, name: status.name })),
        ];
        if (latest.length !== current.baseline.length) observedChange = true;
        commitModel({ baseline: latest, rows: nextRowsWithExternal });
        if (observedChange) publishJournalChanged(sessionKey, campaignId);
      }
      reconcileScopes.delete(scope);
      setReconcile(false);
      notify('info', 'Список перечитан. Черновики сохранены; неизвестное создание не повторялось.');
    } catch (failure) {
      if (failure instanceof CampaignApiError && failure.status === 403) onForbidden();
      notify('error', 'Не удалось перечитать список статусов.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const saveAll = async (reportResult: (result: StatusSaveResult) => void) => {
    const initial = modelRef.current;
    if (!allowed || savingRef.current || reconcile || !initial || initial.rows.some(row => row.missing)) return;
    const emptyRows = initial.rows.filter(row => !row.deleted && !row.missing && !row.name.trim());
    if (emptyRows.length) {
      setInvalidKeys(new Set(emptyRows.map(row => row.key)));
      setFocusKey(emptyRows[0].key);
      notify('error', 'Укажите название для каждой строки.');
      return;
    }
    if (uncertainName && initial.rows.some(row => !row.id && !row.deleted && row.name.trim() === uncertainName)) {
      notify('warning', 'Неизвестный запрос создания не повторялся. Измените название перед новым созданием.');
      return;
    }
    const deletes = initial.rows.filter(row => row.id && row.deleted);
    const updates = initial.rows.filter(row => row.id && !row.deleted
      && row.name.trim() !== initial.baseline.find(status => status.id === row.id)?.name);
    const creates = initial.rows.filter(row => !row.id && !row.deleted);
    if (!deletes.length && !updates.length && !creates.length) return;
    savingRef.current = true;
    setSaving(true);
    setFeedback(undefined);
    const requestKey = crypto.randomUUID();
    let working = initial;
    let confirmed = 0;
    let failed: unknown;
    let failedCreateName: string | undefined;
    const commit = (next: StatusModel) => {
      working = next;
      commitModel(next);
    };
    try {
      for (const row of deletes) {
        const baseline = working.baseline.find(status => status.id === row.id);
        if (!baseline) throw new Error('Status baseline unavailable');
        await api.deleteJournalStatus(campaignId, baseline.id, baseline.revision);
        reportResult({ campaignId, scope, requestKey, completionKey: `${requestKey}:delete:${baseline.id}`, operation: 'delete', statusId: baseline.id, expectedRevision: baseline.revision });
        commit({
          baseline: working.baseline.filter(status => status.id !== baseline.id),
          rows: working.rows.filter(item => item.key !== row.key),
        });
        confirmed++;
        publishJournalChanged(sessionKey, campaignId);
      }
      for (const row of updates) {
        const baseline = working.baseline.find(status => status.id === row.id);
        if (!baseline) throw new Error('Status baseline unavailable');
        const updated = await api.updateJournalStatus(campaignId, baseline.id, {
          expectedRevision: baseline.revision,
          name: row.name.trim(),
        });
        reportResult({ campaignId, scope, requestKey, completionKey: `${requestKey}:update:${updated.id}`, operation: 'update', statusId: updated.id, expectedRevision: baseline.revision });
        commit({
          baseline: working.baseline.map(status => status.id === updated.id ? updated : status),
          rows: working.rows.map(item => item.key === row.key ? { ...item, name: updated.name } : item),
        });
        confirmed++;
        publishJournalChanged(sessionKey, campaignId);
      }
      for (const row of creates) {
        failedCreateName = row.name.trim();
        const created = await api.createJournalStatus(campaignId, { name: row.name.trim() });
        reportResult({ campaignId, scope, requestKey, completionKey: `${requestKey}:create:${created.id}`, operation: 'create', statusId: created.id });
        commit({
          baseline: [...working.baseline, created],
          rows: working.rows.map(item => item.key === row.key
            ? { ...item, id: created.id, name: created.name, deleted: false, missing: false }
            : item),
        });
        confirmed++;
        publishJournalChanged(sessionKey, campaignId);
        failedCreateName = undefined;
      }
    } catch (failure) {
      failed = failure;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (failed !== undefined) {
      if (failed instanceof CampaignApiError && failed.status === 403) onForbidden();
      if (failedCreateName && isConflictOrUncertain(failed)) {
        reconcileScopes.add(scope);
        setReconcile(true);
      }
      if (isUncertain(failed) && failedCreateName) {
        uncertainCreates.set(scope, failedCreateName);
        setUncertainName(failedCreateName);
      }
      notify(failedCreateName && isConflictOrUncertain(failed) ? 'warning' : 'error', confirmed
        ? failedCreateName
          ? `Часть изменений сохранена. Оставшиеся черновики сохранены. ${statusOperationError(failed)}`
          : 'Часть изменений сохранена. Остальные изменения не записаны.'
        : failedCreateName ? statusOperationError(failed) : 'Не получилось записать изменения.');
      return;
    }
    notify('info', 'Изменения статусов сохранены.');
  };
  const changeName = (key: string, name: string) => {
    if (uncertainName && name.trim() !== uncertainName) {
      uncertainCreates.delete(scope);
      setUncertainName(undefined);
    }
    setInvalidKeys(keys => new Set([...keys].filter(item => item !== key)));
    updateRow(key, row => ({ ...row, name }));
  };
  const dirty = isDirty(model);
  const missing = Boolean(model?.rows.some(row => row.missing));

  const pageState = { campaignId, scope, model, saving, reconcile, allowed, permissionsLoading, canManage, feedback, invalidKeys, focusKey, resourceLoading: resource.loading, resourceError: resource.error, dirty, missing };
  const pageCommands = { requestExit, addRow, saveAll, reread, changeName, deleteRow, updateRow, setFocusKey };
  const page = {
    descriptor: { key: `journal-statuses:${scope}`, title: 'Управление статусами' },
    state: pageState,
    commands: pageCommands,
    requestExit,
    isCurrent: () => active.current && liveScope.current === scope,
    isResultValid: (result: StatusSaveResult) => result.campaignId === campaignId && result.scope === scope,
    resultless: false as const,
    bindBody: ({ state: boundState, commands: boundCommands, requestExit: boundExit, reportResult }) => {
      const { permissionsLoading: checkingPermissions, canManage: mayManage, feedback: currentFeedback, model: currentModel, saving: isSaving, reconcile: needsReconcile, missing: hasMissing, dirty: hasChanges, invalidKeys: invalidRows, focusKey: focusedKey, resourceLoading, resourceError } = boundState;
      const { addRow: add, saveAll: save, reread: refresh, changeName: rename, deleteRow: remove, updateRow: update, setFocusKey: setFocused } = boundCommands;
      return <>
    {checkingPermissions
      ? <StatePanel kind="loading">Проверка прав управления статусами…</StatePanel>
      : !mayManage
        ? <StatePanel kind="error">Нет прав управления статусами кампании.</StatePanel>
        : <>
          {currentFeedback && <Notification kind={currentFeedback.kind} eventKey={currentFeedback.id}>{currentFeedback.message}</Notification>}
          {currentModel && <ActionRow>
            <IconButton icon="add" title="Добавить статус" ariaLabel="Добавить статус" size="small" variant="ghost"
              disabled={isSaving} onClick={add} />
            <Button type="button" size="small" disabled={isSaving || needsReconcile || hasMissing || !hasChanges} onClick={() => void save(result => { reportResult(result); })}>
              {isSaving ? 'Сохранение…' : 'Сохранить'}
            </Button>
            <Button type="button" size="small" variant="secondary" disabled={isSaving || !hasChanges} onClick={() => { void boundExit('cancel'); }}>Отмена</Button>
          </ActionRow>}
          {needsReconcile && <Button type="button" size="small" variant="secondary" disabled={isSaving} onClick={() => void refresh()}>Перечитать</Button>}
          {hasMissing && <Notification kind="warning" eventKey="journal-status-missing">Некоторые статусы больше недоступны. Отмените черновик после перечитывания.</Notification>}
          {resourceLoading && !currentModel && <StatePanel kind="loading">Загрузка статусов…</StatePanel>}
          {resourceError && <>
            <Notification kind="error" eventKey={resourceError}>Не удалось загрузить список статусов.</Notification>
            <Button type="button" size="small" variant="secondary" disabled={isSaving} onClick={() => void refresh()}>Перечитать</Button>
          </>}
          {currentModel && !currentModel.rows.length && <StatePanel kind="empty">Статусов ещё нет.</StatePanel>}
          {currentModel && currentModel.rows.length > 0 && <DataTable aria-label="Статусы кампании">
            <thead><tr>
              <DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell>
              <DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell>
            </tr></thead>
            <tbody>{currentModel.rows.map(row => <StatusDraftRow key={row.key} row={row}
              disabled={!boundState.allowed || isSaving} invalid={invalidRows.has(row.key)} autoFocus={focusedKey === row.key}
              onFocused={() => setFocused(current => current === row.key ? undefined : current)}
              onChange={name => rename(row.key, name)}
              onDelete={() => remove(row.key)}
              onRestore={() => update(row.key, item => ({ ...item, deleted: false }))} />)}</tbody>
          </DataTable>}
        </>}
    {confirmation.dialog}
    </>;
    },
    continuation: (result: StatusSaveResult) => onSaved?.(result),
    completionKey: (result: StatusSaveResult) => result.completionKey,
  } satisfies Omit<ResultCampaignPage<typeof pageState, typeof pageCommands, StatusSaveResult>, 'instance'>;
  return <CampaignModalPage isOpen page={page} openingKey={`${scope}:${openingKey}`} title="Управление статусами" size="wide" dismissDisabled={saving || confirmation.pending} />;
}

function StatusDraftRow({
  row, disabled, invalid, autoFocus, onFocused, onChange, onDelete, onRestore,
}: {
  row: StatusDraft; disabled: boolean; invalid: boolean; autoFocus: boolean;
  onFocused: () => void; onChange: (name: string) => void;
  onDelete: () => void; onRestore: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmation = useConfirmation();
  useLayoutEffect(() => {
    if (!autoFocus || disabled) return;
    inputRef.current?.focus();
    onFocused();
  }, [autoFocus, disabled, onFocused]);
  const input = <Input ref={inputRef} variant="embedded"
    aria-label={`Название статуса ${row.name || 'новый'}`} aria-invalid={invalid || undefined}
    value={row.name} disabled={disabled || Boolean(row.deleted) || Boolean(row.missing)}
    onChange={event => onChange(event.target.value)} />;
  return <>
    <DataTableRow>
      <DataTableCell sizing="editor">
        {invalid
          ? <Tooltip text="Укажите название статуса.">{props =>
            <span ref={props.ref}><Input ref={inputRef} variant="embedded"
              aria-label={`Название статуса ${row.name || 'новый'}`} aria-describedby={props['aria-describedby']}
              aria-invalid value={row.name} disabled={disabled || Boolean(row.deleted) || Boolean(row.missing)}
              onChange={event => onChange(event.target.value)} /></span>}</Tooltip>
          : input}
        {row.deleted && <span>Будет удалён после сохранения</span>}
        {row.missing && <span>Статус больше недоступен</span>}
      </DataTableCell>
      <DataTableCell sizing="control">
        {row.deleted
          ? <IconButton icon="undo" title={`Отменить удаление статуса ${row.name}`} ariaLabel={`Отменить удаление статуса ${row.name}`}
            size="small" variant="ghost" disabled={disabled} onClick={onRestore} />
          : <IconButton icon="delete" title={`Удалить статус ${row.name || 'новый'}`} ariaLabel={`Удалить статус ${row.name || 'новый'}`}
            size="small" variant="danger" disabled={disabled || Boolean(row.missing)} onClick={() => {
              if (!row.id) { onDelete(); return; }
              confirmation.confirm({
                title: 'Удалить статус?',
                message: 'Все задания и обещания потеряют этот статус после сохранения изменений. Их открытость и закрытость не изменится.',
                confirmLabel: 'Удалить',
                confirmVariant: 'danger',
                onConfirm: onDelete,
              });
            }} />}
      </DataTableCell>
    </DataTableRow>
    {confirmation.dialog}
  </>;
}
