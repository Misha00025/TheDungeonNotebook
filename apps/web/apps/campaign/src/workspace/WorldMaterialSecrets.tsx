import React, { useEffect, useId, useRef, useState } from 'react';
import { ActionRow, Button, MarkdownEditor, MarkdownViewer, Notification, Panel, StatePanel } from '@tdn/shared';
import { CampaignApiError } from './api';
import { useResource } from './hooks';
import { useCampaignWorkspace } from './Shell';
import { useDirtyDraft, useWorkspace } from './Workspace';
import type { MaterialKind, WorldMaterialSecret } from './types';
import { WorldErrorPanel } from './WorldErrorPanel';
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
}> = ({ campaignId, kind, materialId, scope, canWrite, permissionsLoading }) => {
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
  const operationRef = useRef(false);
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
    if (secret.error) handleForbidden(secret.error);
  }, [secret.error, secret.setData, reloadPermissions, clearDirty]);

  const startEditing = () => {
    if (!enabled || !current) return;
    setDraft(current.body ?? '');
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    setBlockedOperation(undefined);
    setVerified(false);
  };

  const cancelEditing = () => {
    if (operationRef.current) return;
    if ((dirty || blockedOperation) && !window.confirm('Отменить черновик секрета и состояние восстановления?')) return;
    setDraft(undefined);
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    setBlockedOperation(undefined);
    setVerified(false);
  };

  const save = async () => {
    if (!enabled || !current || draft === undefined || !dirty || blockedOperation || operationRef.current) return;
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
    } catch (error) {
      if (!handleForbidden(error)) {
        setFailure(error);
        if (recoverableWrite(error)) {
          setBlockedOperation('save');
          setVerified(false);
        }
      }
    } finally {
      operationRef.current = false;
      setOperation(undefined);
    }
  };

  const deleteSecret = async () => {
    if (!enabled || !current || current.body === null || !current.bodyVersion || blockedOperation || operationRef.current) return;
    if (!window.confirm('Удалить секрет материала?')) return;
    operationRef.current = true;
    setOperation('deleting');
    setFailure(undefined);
    setCheckFailure(undefined);
    setNotice(undefined);
    try {
      await api.deleteMaterialSecrets(campaignId, kind, materialId, current.bodyVersion);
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

  return <Panel title="Только для ГМ" headingLevel={3}>
    <>
      {secret.error && <WorldErrorPanel error={secret.error} onRetry={secret.reload} />}
      {notice && <Notification kind="success" eventKey={notice.eventKey}>{notice.message}</Notification>}
      {draft === undefined && !hasSecret && <StatePanel kind="empty" actions={<ActionRow>
        <Button type="button" size="small" disabled={!enabled || Boolean(operation)} onClick={startEditing}>Добавить</Button>
      </ActionRow>}>Секретов пока нет</StatePanel>}
      {draft === undefined && hasSecret && <>
        <MarkdownViewer value={current.body!} className={styles.markdown} />
        <ActionRow justify="end">
          <Button type="button" size="small" disabled={!enabled || Boolean(operation) || Boolean(blockedOperation)} onClick={startEditing}>Изменить</Button>
          <Button type="button" size="small" variant="secondary" disabled={!enabled || Boolean(operation) || Boolean(blockedOperation)} onClick={() => void deleteSecret()}>Удалить</Button>
        </ActionRow>
      </>}
      {draft !== undefined && <>
        <MarkdownEditor id={editorId} value={draft} onChange={setDraft} disabled={Boolean(operation)} height={400} preview="edit" textareaProps={{ 'aria-label': 'Секрет для ГМ' }} />
        <ActionRow justify="end">
          <Button type="button" size="small" disabled={!enabled || !dirty || Boolean(blockedOperation) || Boolean(operation)} onClick={() => void save()}>Сохранить</Button>
          <Button type="button" size="small" variant="secondary" disabled={Boolean(operation)} onClick={cancelEditing}>Отменить</Button>
        </ActionRow>
      </>}
      {blockedOperation && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={operation === 'checking'} onClick={() => void checkLatest()}>{operation === 'checking' ? 'Проверка…' : 'Проверить данные'}</Button>
        {verified && <Button type="button" size="small" variant="secondary" onClick={continueAfterCheck}>Продолжить с моим черновиком</Button>}
      </ActionRow>}>
        <>
          {blockedOperation === 'save'
            ? 'Сохранение не подтверждено. Черновик сохранён; повторная запись заблокирована до проверки данных.'
            : 'Результат удаления не подтверждён. Повторное удаление заблокировано до проверки данных.'}
          {checkFailure && <WorldErrorPanel error={checkFailure} />}
        </>
      </StatePanel>}
      {failure && <WorldErrorPanel error={failure} />}
    </>
  </Panel>;
};

export default WorldMaterialSecrets;
