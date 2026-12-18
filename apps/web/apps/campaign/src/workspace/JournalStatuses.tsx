import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input, List, ListItem, Notification, PageHeader, StatePanel } from './CampaignSheetUI';
import { CampaignApiError } from './api';
import { useConfirmation } from './useConfirmation';
import { useDirtyDraft } from './Workspace';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { publishJournalChanged } from './journalEvents';
import type { JournalStatus } from './types';

export function JournalStatusesPage({
  campaignId, canManage, permissionsLoading,
}: {
  campaignId: number; canManage: boolean; permissionsLoading: boolean;
}) {
  const { api, sessionKey } = useWorkspace();
  const allowed = canManage && !permissionsLoading;
  const resource = useResource<JournalStatus[]>(
    `${sessionKey}:${campaignId}:journal-statuses`,
    () => api.listJournalStatuses(campaignId),
    allowed,
  );
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reconcile, setReconcile] = useState(false);
  const [uncertainName, setUncertainName] = useState('');
  const [blockedName, setBlockedName] = useState('');
  useDirtyDraft(`journal-status-create-${sessionKey}:${campaignId}`, Boolean(name.trim()));

  const reread = async () => {
    try {
      resource.setData(await api.listJournalStatuses(campaignId));
      setError('Список перечитан. Черновик названия сохранён.');
      setReconcile(false);
      if (uncertainName !== name.trim()) setBlockedName('');
      return true;
    } catch {
      setError('Не удалось перечитать список статусов.');
      return false;
    }
  };
  const create = async () => {
    if (!allowed || saving || !name.trim()) {
      if (!name.trim()) setError('Укажите название статуса.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await api.createJournalStatus(campaignId, { name: name.trim() });
      resource.setData([...(resource.data ?? []), created]);
      setName('');
      setUncertainName('');
      publishJournalChanged(sessionKey, campaignId);
    } catch (failure) {
      const uncertain = isUncertain(failure);
      setError(statusOperationError(failure));
      setReconcile(isConflictOrUncertain(failure));
      if (isConflictOrUncertain(failure)) setBlockedName(name.trim());
      if (uncertain) setUncertainName(name.trim());
    } finally {
      setSaving(false);
    }
  };
  const update = (updated: JournalStatus) => {
    resource.setData((resource.data ?? []).map(status => status.id === updated.id ? updated : status));
    publishJournalChanged(sessionKey, campaignId);
  };
  const remove = (statusId: string) => {
    resource.setData((resource.data ?? []).filter(status => status.id !== statusId));
    publishJournalChanged(sessionKey, campaignId);
  };

  if (permissionsLoading) return <StatePanel kind="loading">Проверка прав управления статусами…</StatePanel>;
  if (!canManage) return <StatePanel kind="error" title="Нет прав управления статусами кампании." />;
  return <section aria-label="Управление статусами">
    <>
    <PageHeader title="Управление статусами" headingLevel={2} inset="none" />
    <Field label="Название статуса" htmlFor={`journal-status-new-${campaignId}`}>
      <Input id={`journal-status-new-${campaignId}`} value={name} onChange={event => {
        setName(event.target.value);
        if (event.target.value.trim() !== uncertainName) setUncertainName('');
        if (event.target.value.trim() !== blockedName) setBlockedName('');
      }} disabled={saving} />
    </Field>
    <Button type="button" disabled={saving || !resource.data || !name.trim() || name.trim() === uncertainName || name.trim() === blockedName} onClick={() => void create()}>
      {saving ? 'Сохранение…' : 'Создать статус'}
    </Button>
    {error && <Notification kind="error" eventKey={error}>{error}</Notification>}
    {reconcile && <Button type="button" variant="secondary" disabled={saving} onClick={() => void reread()}>Перечитать статусы</Button>}
    {resource.loading && !resource.data && <StatePanel kind="loading">Загрузка статусов…</StatePanel>}
    {resource.error && <>
      <Notification kind="error" eventKey={resource.error}>Не удалось загрузить список статусов.</Notification>
      <Button type="button" variant="secondary" onClick={() => void reread()}>Перечитать статусы</Button>
    </>}
    {resource.data && !resource.data.length && <StatePanel kind="empty">Статусы ещё не созданы. Записи можно создавать без статуса.</StatePanel>}
    {resource.data && resource.data.length > 0 && <List aria-label="Статусы кампании" layout="vertical" gap="small" stretch>
      {resource.data.map(status => <JournalStatusRow key={status.id} campaignId={campaignId} status={status}
        onUpdate={update} onDelete={remove} onReread={reread} canManage={allowed} />)}
    </List>}
    </>
  </section>;
}

function JournalStatusRow({
  campaignId, status, onUpdate, onDelete, onReread, canManage,
}: {
  campaignId: number; status: JournalStatus; onUpdate: (status: JournalStatus) => void;
  onDelete: (statusId: string) => void; onReread: () => Promise<boolean>; canManage: boolean;
}) {
  const { api, sessionKey } = useWorkspace();
  const [name, setName] = useState(status.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reconcile, setReconcile] = useState(false);
  const previous = useRef(status);
  const confirmation = useConfirmation();
  useEffect(() => {
    setName(current => current === previous.current.name ? status.name : current);
    previous.current = status;
  }, [status.name, status.revision]);
  const dirty = name.trim() !== status.name;
  useDirtyDraft(`journal-status-${sessionKey}:${campaignId}:${status.id}`, dirty);

  const reread = async () => {
    if (await onReread()) {
      setError('Список перечитан. Черновик названия сохранён.');
      setReconcile(false);
    }
  };
  const rename = async () => {
    if (!canManage || busy || reconcile || !dirty || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateJournalStatus(campaignId, status.id, {
        expectedRevision: status.revision,
        name: name.trim(),
      });
      onUpdate(updated);
    } catch (failure) {
      setError(statusOperationError(failure));
      setReconcile(isConflictOrUncertain(failure));
    } finally {
      setBusy(false);
    }
  };
  const deleteStatus = async () => {
    if (!canManage || busy || reconcile) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteJournalStatus(campaignId, status.id, status.revision);
      onDelete(status.id);
    } catch (failure) {
      setError(statusOperationError(failure));
      setReconcile(isConflictOrUncertain(failure));
    } finally {
      setBusy(false);
    }
  };

  return <>
    <ListItem actions={<>
      <Button type="button" disabled={busy || reconcile || !dirty || !name.trim()} onClick={() => void rename()}>Сохранить название</Button>
      <Button type="button" variant="secondary" disabled={busy || reconcile} onClick={() => confirmation.confirm({
        title: 'Удалить статус?',
        message: 'Все задания и обещания потеряют этот статус. Их открытость и закрытость не изменится.',
        confirmLabel: 'Удалить статус',
        confirmVariant: 'danger',
        onConfirm: () => { void deleteStatus(); },
      })}>Удалить</Button>
      {reconcile && <Button type="button" variant="secondary" disabled={busy} onClick={() => void reread()}>Перечитать статусы</Button>}
    </>}>
    <Field label="Название статуса" htmlFor={`journal-status-${status.id}`}>
      <Input id={`journal-status-${status.id}`} value={name} onChange={event => setName(event.target.value)} disabled={busy} />
    </Field>
    {error && <Notification kind="error" eventKey={error}>{error}</Notification>}
    </ListItem>
    {confirmation.dialog}
  </>;
}

const isConflictOrUncertain = (error: unknown) => error instanceof CampaignApiError
  && (error.status === 409 || error.unknownOutcome || error.status === 0 || error.status === 502 || error.status === 504);
const isUncertain = (error: unknown) => error instanceof CampaignApiError && error.unknownOutcome;
const statusOperationError = (error: unknown) => error instanceof CampaignApiError && error.status === 403
    ? 'Нет прав на управление статусами.'
    : isConflictOrUncertain(error)
      ? 'Результат операции требует перечитывания. Действие не повторялось.'
      : 'Не удалось выполнить операцию со статусом.';
