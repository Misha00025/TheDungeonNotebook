import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useMutation, useResource } from './hooks';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { Button, Input, Notification } from '@tdn/shared';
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
  const [baseName, setBaseName] = useState(campaign.name);
  const [revision, setRevision] = useState(campaign.metadataRevision);
  const [conflict, setConflict] = useState(false);
  const [verificationKey, setVerificationKey] = useState(0);
  const [verified, setVerified] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [readLatest, setReadLatest] = useState(false);
  const [verifiedSnapshot, setVerifiedSnapshot] = useState<{ name: string; metadataRevision: typeof revision }>();
  const [savedMessage, setSavedMessage] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteBusyRef = useRef(false);
  const activeRef = useRef(true);
  const [pendingDelete, setPendingDelete] = useState<{ campaignId: number; sessionKey: string; metadataRevision: Revision; name: string; warning: string }>();
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [deleteForbidden, setDeleteForbidden] = useState(false);
  const [deleteReconcileBusy, setDeleteReconcileBusy] = useState(false);
  const [deleteMissing, setDeleteMissing] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState('');
  const [deleteStatusKind, setDeleteStatusKind] = useState<'warning' | 'error' | 'info'>('warning');
  const seenCampaignRevision = useRef(String(campaign.metadataRevision));
  const ownSavedRevision = useRef<string | undefined>(undefined);
  const latest = useResource(`${sessionKey}:${id}:settings-latest:${verificationKey}`, () => api.getCampaign(id), readLatest);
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
    if (!dirty && !conflict && !frozen) { setRevision(campaign.metadataRevision); setBaseName(campaign.name); setName(campaign.name); setVerifiedSnapshot(undefined); }
    else if (dirty && nextRevision !== String(revision)) { setVerifiedSnapshot({ name: campaign.name, metadataRevision: campaign.metadataRevision }); setConflict(true); setFrozen(true); setVerified(false); }
  }, [campaign.metadataRevision, campaign.name, dirty, conflict, frozen, revision]);
  const reloadVersion = () => { setReadLatest(true); setVerified(false); setVerificationKey(value => value + 1); };
  useEffect(() => {
    if (!readLatest || latest.loading) return;
    if (latest.error) { setVerified(false); return; }
    if (latest.data) {
      setVerifiedSnapshot({ name: latest.data.name, metadataRevision: latest.data.metadataRevision });
      setRevision(latest.data.metadataRevision);
      seenCampaignRevision.current = String(campaign.metadataRevision);
      setVerified(true); setConflict(true); setFrozen(false); setReadLatest(false);
    }
  }, [readLatest, latest.loading, latest.error, latest.data, campaign.metadataRevision]);
  const finishCancel = () => { if (deleteBusy || save.busy) return; setName(baseName); clearDirty(); };
  const cancel = () => {
    if (deleteBusy || save.busy) return;
    if (!dirty) { finishCancel(); return; }
    confirmation.confirm({ title: 'Отказаться от черновика настроек?', message: 'Отказаться от черновика настроек?', confirmLabel: 'Отказаться', onConfirm: finishCancel });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (deleteBusy || mode !== 'gm' || !permissions.canWrite || permissionsLoading || !dirty || !name.trim() || save.busy || ((conflict || frozen) && !verified)) return;
    const submittedName = name.trim();
    setSavedMessage(false);
    try {
      const saved = await save.run({ name: submittedName, expectedRevision: revision });
      if (saved) {
        setName(saved.name); setBaseName(saved.name); setRevision(saved.metadataRevision);
        ownSavedRevision.current = String(saved.metadataRevision); setVerifiedSnapshot(undefined); clearDirty();
        setConflict(false); setVerified(false); setFrozen(false); setSavedMessage(true); updateCampaign(saved);
      }
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : undefined;
      const outcomeUnknown = Boolean(error && typeof error === 'object' && 'unknownOutcome' in error && error.unknownOutcome);
      if (status === 409) { setConflict(true); setVerified(false); }
      if (outcomeUnknown) { setFrozen(true); setVerified(false); }
      if (status === 403) reloadPermissions();
    }
  };

  const deleteAllowed = mode === 'gm' && !permissionsLoading && permissions.canWrite;
  const deleteDisabled = !deleteAllowed || dirty || save.busy || readLatest || latest.loading || conflict || frozen || deleteBusy || deleteBlocked || deleteForbidden || deleteMissing;
  const reconcileDeletion = async () => {
    if (deleteReconcileBusy || deleteBusyRef.current || !deleteBlocked) return;
    setDeleteReconcileBusy(true);
    setDeleteStatus('Проверяем актуальное состояние кампании…');
    try {
      const fresh = await api.getCampaign(id);
      if (!activeRef.current) return;
      updateCampaign(fresh); setRevision(fresh.metadataRevision); setBaseName(fresh.name); setName(fresh.name);
      seenCampaignRevision.current = String(fresh.metadataRevision); setVerifiedSnapshot(undefined);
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
    <form className={commonStyles.form} aria-busy={deleteBusy || save.busy || permissionsLoading || (readLatest && latest.loading) || undefined} onSubmit={submit}>
      <label className={commonStyles.formGroup}>Название кампании<Input variant="single-line" value={name} disabled={deleteBusy || save.busy || permissionsLoading || mode !== 'gm' || !permissions.canWrite} onChange={event => { setName(event.target.value); setSavedMessage(false); }} /></label>
      {(conflict || frozen) && <div>
        <Notification kind="warning" eventKey={`${conflict}:${frozen}:${String(verifiedSnapshot?.metadataRevision ?? revision)}`}>{conflict ? 'Версия изменилась. Черновик названия сохранён; перечитайте актуальную версию перед повторной записью.' : 'Результат записи неизвестен. Запись заблокирована до проверки актуальной версии.'}</Notification>
        <Button type="button" disabled={latest.loading} aria-busy={latest.loading || undefined} onClick={reloadVersion}>{latest.loading ? 'Чтение…' : 'Перечитать версию'}</Button>
        {Boolean(latest.error) && <ApiError error={latest.error} onRetry={reloadVersion} />}
        {verifiedSnapshot && <p>Текущая версия: «{verifiedSnapshot.name}». Черновик: «{name}».</p>}
      </div>}
      {Boolean(save.error) && <ApiError error={save.error} />}
      {readLatest && Boolean(latest.error) && <Notification kind="warning" eventKey={latest.error}>Не удалось проверить версию; запись заблокирована до успешного перечитывания.</Notification>}
      {savedMessage && <Notification kind="success" eventKey={String(revision)}>Название сохранено.</Notification>}
      <div className={commonStyles.formActions}>
        <Button type="submit" disabled={deleteBusy || !name.trim() || !dirty || save.busy || permissionsLoading || mode !== 'gm' || !permissions.canWrite || ((conflict || frozen) && !verified) || (readLatest && !verified)}>{save.busy ? 'Сохранение…' : 'Сохранить'}</Button>
        <Button type="button" variant="secondary" disabled={deleteBusy || !dirty || save.busy} onClick={cancel}>Отменить</Button>
      </div>
    </form>
    {confirmation.dialog}
    {mode === 'gm' && <section aria-label="Удаление кампании">
       <Button variant="danger" type="button" disabled={deleteDisabled} busy={deleteBusy} aria-busy={deleteBusy || undefined} aria-label={`Удалить кампанию ${campaign.name}`} onClick={openCampaignDeleteConfirmation}>{deleteBusy ? 'Удаление…' : 'Удалить кампанию'}</Button>
      {deleteBusy && <p role="status">Удаление кампании…</p>}
      {deleteStatus && <Notification kind={deleteStatusKind} eventKey={deleteStatus}>{deleteStatus}</Notification>}
      {deleteBlocked && !deleteForbidden && !deleteMissing && <Button type="button" disabled={deleteReconcileBusy} aria-busy={deleteReconcileBusy || undefined} onClick={reconcileDeletion}>{deleteReconcileBusy ? 'Проверка…' : 'Проверить состояние кампании'}</Button>}
      {deleteBlocked && !deleteForbidden && deleteMissing && <Button type="button" onClick={onDeleted}>К списку кампаний</Button>}
     </section>}
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.campaignId === id && pendingDelete.sessionKey === sessionKey)}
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
