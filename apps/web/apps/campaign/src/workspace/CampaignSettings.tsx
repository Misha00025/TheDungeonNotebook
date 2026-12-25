import React, { useEffect, useId, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useMutation } from './hooks';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { Button, Field, Input, Notification } from '@tdn/shared';
import type { Revision } from './types';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import commonStyles from '@tdn/shared/styles/common.module.css';
import styles from './Workspace.module.css';

export const CampaignSettingsPage: React.FC<{ campaignId: number; onDeleted: () => void }> = ({ campaignId: id, onDeleted }) => {
  const { api, sessionKey } = useWorkspace();
  const confirmation = useConfirmation();
  useEffect(() => { confirmation.cancel(); }, [sessionKey, id]);
  const { campaign, permissions, permissionsLoading = false, mode, reloadPermissions, updateCampaign } = useCampaignWorkspace();
  const [name, setName] = useState(campaign.name);
  const [nameSubmitAttempted, setNameSubmitAttempted] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const [baseName, setBaseName] = useState(campaign.name);
  const [revision, setRevision] = useState(campaign.metadataRevision);
  const [savedMessage, setSavedMessage] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteBusyRef = useRef(false);
  const activeRef = useRef(true);
  const [pendingDelete, setPendingDelete] = useState<{ campaignId: number; sessionKey: string; metadataRevision: Revision; name: string; warning: string }>();
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [deleteForbidden, setDeleteForbidden] = useState(false);
  const [deleteReconcileBusy, setDeleteReconcileBusy] = useState(false);
  const [deleteMissing, setDeleteMissing] = useState(false);
  const [deleteStatus, setDeleteStatusValue] = useState('');
  const [deleteStatusEvent, setDeleteStatusEvent] = useState(0);
  const setDeleteStatus = (message: string) => {
    setDeleteStatusValue(message);
    if (message) setDeleteStatusEvent(value => value + 1);
  };
  const [deleteStatusKind, setDeleteStatusKind] = useState<'warning' | 'error' | 'info'>('warning');
  const seenCampaignRevision = useRef(String(campaign.metadataRevision));
  const ownSavedRevision = useRef<string | undefined>(undefined);
  const dirty = name !== baseName;
  const clearDirty = useDirtyDraft(`campaign-settings-${id}`, dirty);
  const save = useMutation((value: { name: string; expectedRevision: typeof revision }) => api.renameCampaign(id, value));

  useEffect(() => { activeRef.current = true; return () => { activeRef.current = false; }; }, []);
  useEffect(() => { setPendingDelete(undefined); }, [id, sessionKey]);
  useEffect(() => {
    const nextRevision = String(campaign.metadataRevision);
    if (seenCampaignRevision.current === nextRevision) return;
    seenCampaignRevision.current = nextRevision;
    if (ownSavedRevision.current === nextRevision) { ownSavedRevision.current = undefined; return; }
    if (!dirty) { setRevision(campaign.metadataRevision); setBaseName(campaign.name); setName(campaign.name); }
  }, [campaign.metadataRevision, campaign.name, dirty]);
  const finishCancel = () => { if (deleteBusy || save.busy) return; setName(baseName); clearDirty(); };
  const cancel = () => {
    if (deleteBusy || save.busy) return;
    if (!dirty) { finishCancel(); return; }
    confirmation.confirm({ title: 'Отказаться от черновика настроек?', message: 'Отказаться от черновика настроек?', confirmLabel: 'Отказаться', onConfirm: finishCancel });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameSubmitAttempted(true);
      nameInputRef.current?.focus();
      return;
    }
    if (deleteBusy || mode !== 'gm' || !permissions.canWrite || permissionsLoading || !dirty || save.busy) return;
    const submittedName = name.trim();
    setSavedMessage(false);
    try {
      const saved = await save.run({ name: submittedName, expectedRevision: revision });
      if (saved) {
        setName(saved.name); setBaseName(saved.name); setRevision(saved.metadataRevision);
        ownSavedRevision.current = String(saved.metadataRevision); clearDirty();
        setSavedMessage(true); updateCampaign(saved);
      }
    } catch (error) {
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
    }
  };

  const deleteAllowed = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  const deleteDisabled = !deleteAllowed || dirty || save.busy || deleteBusy || deleteBlocked || deleteForbidden || deleteMissing;
  const reconcileDeletion = async () => {
    if (deleteReconcileBusy || deleteBusyRef.current || !deleteBlocked) return;
    setDeleteReconcileBusy(true);
    setDeleteStatus('Проверяем актуальное состояние кампании…');
    try {
      const fresh = await api.getCampaign(id);
      if (!activeRef.current) return;
      updateCampaign(fresh); setRevision(fresh.metadataRevision); setBaseName(fresh.name); setName(fresh.name);
      seenCampaignRevision.current = String(fresh.metadataRevision);
      setDeleteBlocked(false); setDeleteMissing(false);
      setDeleteStatus('Кампания найдена. Ревизия обновлена; для удаления потребуется новое подтверждение.');
      setDeleteStatusKind('info');
    } catch (error) {
      if (!activeRef.current) return;
      const missing = error instanceof CampaignApiError && error.status === 404;
      setDeleteMissing(missing);
      setDeleteStatus(missing
        ? 'Кампания отсутствует или недоступна. Нельзя подтвердить, что её удалил предыдущий запрос; можно вернуться к списку.'
        : 'Не удалось проверить кампанию. Удаление остаётся заблокированным; повторите только проверку.');
      setDeleteStatusKind(missing ? 'info' : 'error');
    } finally {
      if (activeRef.current) setDeleteReconcileBusy(false);
    }
  };
  const openCampaignDeleteConfirmation = () => {
    if (deleteDisabled || deleteBusyRef.current || !deleteAllowed) return;
    const warning = `Удалить кампанию «${campaign.name}»? Будут удалены все принадлежащие ей данные: персонажи и назначения, формулы, отображения (Views), определения и экземпляры каталога, подключённые материалы мира, участники и метаданные шаблона. Это действие нельзя отменить. Внешние учётные записи пользователей и данные других кампаний не удаляются.`;
    setPendingDelete({ campaignId: id, sessionKey, metadataRevision: revision, name: campaign.name, warning });
  };
  const removeCampaign = async () => {
    const target = pendingDelete;
    if (
      !target
      || !activeRef.current
      || target.campaignId !== id
      || target.sessionKey !== sessionKey
      || campaign.id !== target.campaignId
      || String(revision) !== String(target.metadataRevision)
      || String(campaign.metadataRevision) !== String(target.metadataRevision)
      || deleteDisabled
      || deleteBusyRef.current
      || !deleteAllowed
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    deleteBusyRef.current = true; setDeleteBusy(true); setDeleteStatus('');
    try {
      await api.deleteCampaign(target.campaignId, target.metadataRevision);
      if (!activeRef.current) return;
      clearDirty();
       onDeleted();
    } catch (error) {
      if (!activeRef.current) return;
      setDeleteBlocked(true);
      if (error instanceof CampaignApiError && error.status === 403) {
        setDeleteForbidden(true); reloadPermissions();
        setDeleteStatus('Недостаточно прав для удаления. Права кампании обновляются; действие заблокировано.');
        setDeleteStatusKind('error');
      } else {
        const status = error instanceof CampaignApiError ? error.status : undefined;
        const unknownOutcome = error instanceof CampaignApiError && (
          error.status === 0 || error.unknownOutcome || error.status === 502 || error.status === 504 ||
          error.problem.code === 'deletion_outcome_unknown'
        );
        if (status === 409) {
          setDeleteStatus('Ревизия кампании изменилась. Удаление заблокировано; сначала явно проверьте состояние кампании.');
          setDeleteStatusKind('warning');
        } else if (status === 404) {
          setDeleteStatus('Кампания не найдена. Нельзя подтвердить, что её удалил этот запрос; сначала явно проверьте состояние кампании.');
          setDeleteStatusKind('info');
        } else if (unknownOutcome) {
          setDeleteStatus('Результат удаления не подтверждён. Не повторяйте удаление; сначала явно проверьте состояние кампании.');
          setDeleteStatusKind('warning');
        } else {
          setDeleteStatus('Запрос на удаление отклонён. Удаление заблокировано; сначала явно проверьте состояние кампании.');
          setDeleteStatusKind('error');
        }
      }
    } finally {
      deleteBusyRef.current = false;
      if (activeRef.current) setDeleteBusy(false);
    }
  };

  return <section className={styles.page}>
    {!permissionsLoading && (mode !== 'gm' || !permissions.canWrite) && <Notification kind="error" eventKey={`${mode}:${permissions.canWrite}`}>Нет доступа к управлению кампанией.</Notification>}
    <form className={commonStyles.form} aria-busy={deleteBusy || save.busy || permissionsLoading || undefined} onSubmit={submit}>
      <Field className={commonStyles.formGroup} label="Название кампании" htmlFor={nameId} getError={() => nameSubmitAttempted && !name.trim() ? 'Введите название кампании.' : undefined}>
        {props => <Input ref={nameInputRef} variant="single-line" id={nameId} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} value={name} disabled={deleteBusy || save.busy || permissionsLoading || mode !== 'gm' || !permissions.canWrite} onChange={event => { setName(event.target.value); setSavedMessage(false); }} />}
      </Field>
      {Boolean(save.error) && <ApiError error={save.error} context="edit-write" />}
      {savedMessage && <Notification kind="success" eventKey={String(revision)}>Название сохранено.</Notification>}
      <div className={commonStyles.formActions}>
        <Button type="submit" disabled={deleteBusy || !dirty || save.busy || permissionsLoading || mode !== 'gm' || !permissions.canWrite}>{save.busy ? 'Сохранение…' : 'Сохранить'}</Button>
        <Button type="button" variant="secondary" disabled={deleteBusy || !dirty || save.busy} onClick={cancel}>Отменить</Button>
      </div>
    </form>
    {confirmation.dialog}
    {mode === 'gm' && <section aria-label="Удаление кампании">
       <Button variant="danger" type="button" disabled={deleteDisabled} busy={deleteBusy} aria-busy={deleteBusy || undefined} aria-label={`Удалить кампанию ${campaign.name}`} onClick={openCampaignDeleteConfirmation}>{deleteBusy ? 'Удаление…' : 'Удалить кампанию'}</Button>
       {deleteStatus && <Notification kind={deleteStatusKind} eventKey={`campaign-delete:${id}:${deleteStatusEvent}`}>{deleteStatus}</Notification>}
      {deleteBlocked && !deleteForbidden && !deleteMissing && <Button type="button" disabled={deleteReconcileBusy} aria-busy={deleteReconcileBusy || undefined} onClick={reconcileDeletion}>{deleteReconcileBusy ? 'Проверка…' : 'Проверить состояние кампании'}</Button>}
      {deleteBlocked && !deleteForbidden && deleteMissing && <Button type="button" onClick={onDeleted}>К списку кампаний</Button>}
     </section>}
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.campaignId === id && pendingDelete.sessionKey === sessionKey)}
      decisionIdentity={pendingDelete}
      title={`Удалить кампанию «${pendingDelete?.name ?? ''}»?`}
      confirmLabel="Удалить кампанию"
      disabled={deleteBusy}
      onConfirm={() => void removeCampaign()}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
  </section>;
};

const CampaignSettings: React.FC = () => {
  const { groupId = '' } = useParams();
  const { path, navigate } = useWorkspace();
  return <CampaignSettingsPage campaignId={Number(groupId)} onDeleted={() => navigate(path('/'), { replace: true })} />;
};

export default CampaignSettings;
