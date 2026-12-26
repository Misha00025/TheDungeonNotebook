import React, { useEffect, useId, useRef, useState } from 'react';
import { ActionRow, Button, FormattedText, Notification, Panel, StatePanel } from '@tdn/shared';
import { CampaignApiError } from './api';
import { useResource } from './hooks';
import { useCampaignWorkspace } from './Shell';
import { useDirtyDraft, useWorkspace } from './Workspace';
import type { MaterialKind, WorldMaterialSecret } from './types';
import { WorldErrorPanel } from './WorldErrorPanel';
import { ApiError } from './Feedback';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import styles from './World.module.css';

const emptySecret = (): WorldMaterialSecret => ({ body: null, bodyVersion: null });
const recoverableWrite = (error: unknown) => error instanceof CampaignApiError
  && (error.conflict || error.unknownOutcome || error.status === 0);
const isNotFound = (error: unknown) => error instanceof CampaignApiError && error.status === 404;

const WorldMaterialSecrets: React.FC<{
  campaignId: number;
  kind: MaterialKind;
  materialId: string;
  scope: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  coordinated?: boolean;
  editingRequested?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onRequestEdit?: () => void;
  onActions?: (actions?: { start: () => void; save: () => Promise<boolean>; cancel: () => void; isDirty: () => boolean }) => void;
}> = ({ campaignId, kind, materialId, scope, canWrite, permissionsLoading, coordinated = false, editingRequested = false, onDirtyChange, onRequestEdit, onActions }) => {
  const confirmation = useConfirmation();
  const { api, sessionKey } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const enabled = canWrite && !permissionsLoading;
  const secret = useResource(
    `${scope}:${sessionKey}:${campaignId}:${kind}:${materialId}:secret`,
    () => api.getMaterialSecrets(campaignId, kind, materialId),
    enabled,
  );
  const [draft, setDraft] = useState<string>();
  const [operation, setOperation] = useState<'saving' | 'deleting' | 'checking'>();
  const [failure, setFailure] = useState<unknown>();
  const [checkFailure, setCheckFailure] = useState<unknown>();
  const [notice, setNotice] = useState<{ eventKey: string; message: string }>();
  const [blockedOperation, setBlockedOperation] = useState<'save' | 'delete'>();
  const [verified, setVerified] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ scope: string; campaignId: number; kind: MaterialKind; materialId: string; bodyVersion: string; warning: string }>();
  const operationRef = useRef(false);
  const mountedRef = useRef(false);
  const secretEditStarted = useRef(false);
  useEffect(() => { confirmation.cancel(); }, [scope, sessionKey, campaignId, kind, materialId]);
  const noticeSequence = useRef(0);
  const editorId = useId();
  const clearDirty = useDirtyDraft(
    `campaign-material-secret-${scope}-${sessionKey}-${campaignId}-${kind}-${materialId}`,
    draft !== undefined && draft !== secret.data?.body
      || blockedOperation !== undefined
      || operation === 'deleting',
  );
  const current = secret.data;
  const hasSecret = current?.body !== null && current?.body !== undefined;
  const dirty = draft !== undefined && draft !== current?.body;
  const notify = (message: string) => {
    noticeSequence.current += 1;
    setNotice({ eventKey: `${scope}:${materialId}:secret:${noticeSequence.current}`, message });
  };

  const handleForbidden = (error: unknown) => {
    if (!(error instanceof CampaignApiError) || error.status !== 403) return false;
    setForbidden(true);
    secret.setData(emptySecret());
    setDraft(undefined);
    setFailure(undefined);
    setCheckFailure(undefined);
    setBlockedOperation(undefined);
    setVerified(false);
    clearDirty();
    reloadPermissions();
    return true;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    if (secret.error) handleForbidden(secret.error);
  }, [secret.error, secret.setData, reloadPermissions, clearDirty]);
  useEffect(() => { setPendingDelete(undefined); }, [scope, sessionKey, campaignId, kind, materialId]);

  const startEditing = () => {
    if (!enabled || !current) return;
    secretEditStarted.current = true;
    setDraft(current.body ?? '');
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    setBlockedOperation(undefined);
    setVerified(false);
  };
  useEffect(() => {
    if (!editingRequested) {
      secretEditStarted.current = false;
      return;
    }
    if (!secretEditStarted.current && current) startEditing();
  }, [editingRequested, draft, current]);
  useEffect(() => {
    onDirtyChange?.(Boolean(dirty || blockedOperation));
  }, [dirty, blockedOperation, onDirtyChange]);

  const finishCancelEditing = () => {
    if (operationRef.current) return;
    secretEditStarted.current = false;
    setDraft(undefined);
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    setBlockedOperation(undefined);
    setVerified(false);
  };
  const cancelEditing = () => {
    if (operationRef.current) return;
    if (!dirty && !blockedOperation) { finishCancelEditing(); return; }
    confirmation.confirm({ title: 'Отменить черновик секрета?', message: 'Отменить черновик секрета и состояние восстановления?', confirmLabel: 'Отменить черновик', onConfirm: finishCancelEditing });
  };

  const save = async (): Promise<boolean> => {
    if (!enabled || !current || draft === undefined || !dirty || blockedOperation || operationRef.current) return false;
    operationRef.current = true;
    setOperation('saving');
    setFailure(undefined);
    setCheckFailure(undefined);
    try {
      const saved = await api.updateMaterialSecrets(campaignId, kind, materialId, {
        body: draft,
        expectedVersion: current.bodyVersion,
      });
      secret.setData(saved);
      setDraft(undefined);
      setBlockedOperation(undefined);
      setVerified(false);
      notify('Секрет сохранён.');
      return true;
    } catch (error) {
      if (!handleForbidden(error)) {
        setFailure(error);
        if (recoverableWrite(error)) {
          setBlockedOperation('save');
          setVerified(false);
        }
      }
      return false;
    } finally {
      operationRef.current = false;
      setOperation(undefined);
    }
  };
  useEffect(() => {
    onActions?.({ start: startEditing, save, cancel: finishCancelEditing, isDirty: () => Boolean(dirty || blockedOperation) });
    return () => onActions?.(undefined);
  });

  const openDeleteConfirmation = () => {
    if (!enabled || forbidden || !current || current.body === null || !current.bodyVersion || blockedOperation || operationRef.current) return;
    setPendingDelete({ scope, campaignId, kind, materialId, bodyVersion: current.bodyVersion, warning: 'Удалить секрет материала?' });
  };

  const deleteSecret = async (target: NonNullable<typeof pendingDelete>) => {
    if (
      !enabled
      || !mountedRef.current
      || forbidden
      || !current
      || current.body === null
      || !current.bodyVersion
      || current.bodyVersion !== target.bodyVersion
      || target.scope !== scope
      || target.campaignId !== campaignId
      || target.kind !== kind
      || target.materialId !== materialId
      || blockedOperation
      || operationRef.current
    ) return;
    operationRef.current = true;
    setOperation('deleting');
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    try {
      await api.deleteMaterialSecrets(target.campaignId, target.kind, target.materialId, target.bodyVersion);
      secret.setData(emptySecret());
      setDraft(undefined);
      setBlockedOperation(undefined);
      setVerified(false);
      notify('Секрет удалён.');
    } catch (error) {
      if (!handleForbidden(error)) {
        setFailure(error);
        if (recoverableWrite(error) || isNotFound(error)) {
          setBlockedOperation('delete');
          setVerified(false);
        }
      }
    } finally {
      operationRef.current = false;
      setOperation(undefined);
    }
  };

  const confirmDeleteSecret = () => {
    const target = pendingDelete;
    if (
      !target
      || !mountedRef.current
      || target.scope !== scope
      || target.campaignId !== campaignId
      || target.kind !== kind
      || target.materialId !== materialId
      || !current
      || current.body === null
      || current.bodyVersion !== target.bodyVersion
      || !enabled
      || forbidden
      || blockedOperation
      || operationRef.current
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void deleteSecret(target);
  };

  const checkLatest = async () => {
    if (!blockedOperation || operationRef.current) return;
    operationRef.current = true;
    setOperation('checking');
    setCheckFailure(undefined);
    setVerified(false);
    try {
      const latest = await api.getMaterialSecrets(campaignId, kind, materialId);
      secret.setData(latest);
      if (blockedOperation === 'delete' && latest.body === null) {
        setBlockedOperation(undefined);
        setFailure(undefined);
        setVerified(false);
        notify('Удаление секрета подтверждено.');
      } else {
        setVerified(true);
      }
    } catch (error) {
      if (!handleForbidden(error)) setCheckFailure(error);
    } finally {
      operationRef.current = false;
      setOperation(undefined);
    }
  };

  const continueAfterCheck = () => {
    if (!verified) return;
    setBlockedOperation(undefined);
    setVerified(false);
    setFailure(undefined);
    setCheckFailure(undefined);
  };

  if (!enabled || forbidden) return null;
  if (secret.loading && !current) return <Panel title="Только для ГМ" headingLevel={3}><StatePanel kind="loading">Загрузка секрета…</StatePanel></Panel>;
  if (secret.error && !current) return <Panel title="Только для ГМ" headingLevel={3}><WorldErrorPanel error={secret.error} onRetry={secret.reload} /></Panel>;

  return <>
    {confirmation.dialog}
    <Panel title="Только для ГМ" headingLevel={3}>
    <>
      {secret.error && <WorldErrorPanel error={secret.error} onRetry={secret.reload} />}
      {notice && !coordinated && <Notification kind="success" eventKey={notice.eventKey}>{notice.message}</Notification>}
      {draft === undefined && !hasSecret && <StatePanel kind="empty" actions={<ActionRow>
        <Button type="button" size="small" disabled={!enabled || Boolean(operation)} onClick={coordinated ? onRequestEdit : startEditing}>Добавить</Button>
      </ActionRow>}>Секретов пока нет</StatePanel>}
      {draft === undefined && hasSecret && <>
        <FormattedText state={{ mode: 'read', text: current.body! }} className={styles.markdown} />
        <ActionRow justify="end">
          <Button type="button" size="small" disabled={!enabled || Boolean(operation) || Boolean(blockedOperation)} onClick={coordinated ? onRequestEdit : startEditing}>Изменить</Button>
         <Button type="button" size="small" variant="secondary" disabled={!enabled || Boolean(operation) || Boolean(blockedOperation)} onClick={openDeleteConfirmation}>Удалить</Button>
        </ActionRow>
      </>}
      {draft !== undefined && <>
        <FormattedText id={editorId} height={400} preview="edit" state={{ mode: 'edit', text: draft, change: setDraft, disabled: Boolean(operation), label: 'Секрет для ГМ' }} />
        {!coordinated && <ActionRow justify="end">
          <Button type="button" size="small" disabled={!enabled || !dirty || Boolean(blockedOperation) || Boolean(operation)} onClick={() => void save()}>Сохранить</Button>
          <Button type="button" size="small" variant="secondary" disabled={Boolean(operation)} onClick={cancelEditing}>Отменить</Button>
        </ActionRow>}
      </>}
      {blockedOperation === 'delete' && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={operation === 'checking'} onClick={() => void checkLatest()}>{operation === 'checking' ? 'Проверка…' : 'Проверить данные'}</Button>
        {verified && <Button type="button" size="small" variant="secondary" onClick={continueAfterCheck}>Продолжить с моим черновиком</Button>}
      </ActionRow>}>
        <>
          Результат удаления не подтверждён. Повторное удаление заблокировано до проверки данных.
          {checkFailure && <WorldErrorPanel error={checkFailure} />}
        </>
      </StatePanel>}
      {failure && !coordinated && (blockedOperation === 'save' ? <ApiError error={failure} context="edit-write" /> : <WorldErrorPanel error={failure} />)}
    </>
    </Panel>
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.scope === scope && pendingDelete.campaignId === campaignId && pendingDelete.kind === kind && pendingDelete.materialId === materialId)}
      decisionIdentity={pendingDelete}
      title="Удалить секрет материала?"
      confirmLabel="Удалить"
      disabled={operation === 'deleting'}
      onConfirm={confirmDeleteSecret}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
  </>;
};

export default WorldMaterialSecrets;
