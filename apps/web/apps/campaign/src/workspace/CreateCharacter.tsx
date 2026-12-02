import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, List, ModalPortal, Select } from '@tdn/shared';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useMutation } from './hooks';
import { CampaignApiError } from './api';
import type { Importance } from './types';
import { ApiError } from './Feedback';

const isUncertain = (error: unknown) => error instanceof CampaignApiError && (error.unknownOutcome || ['operation_outcome_unknown', 'operation_in_progress', 'request_id_conflict', 'creation_already_published', 'already_published', 'content_already_prepared'].includes(error.problem.code));

const CreateCharacter: React.FC<{ campaignId: number; onClose: () => void }> = ({ campaignId, onClose }) => {
  const { api, path, navigate } = useWorkspace();
  const { campaign, permissions, lastKnownPermissions, permissionsLoading, mode } = useCampaignWorkspace();
  const writable = permissions.canWrite && !permissionsLoading;
  const [requestId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [importance, setImportance] = useState<Importance | ''>('');
  const [createError, setCreateError] = useState<unknown>();
  const [checkError, setCheckError] = useState<unknown>();
  const [uncertain, setUncertain] = useState(false);
  const [checkBusy, setCheckBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const nameId = React.useId();
  const importanceId = React.useId();
  const active = useRef(true);
  const checkBusyRef = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const clearDirty = useDirtyDraft(`character-create-${campaignId}-${requestId}`, Boolean(name || importance));
  const creation = useMutation((payload: { name: string; importance?: Importance; requestId: string }) => api.createCharacter(campaignId, payload));
  const finish = (characterId: string) => {
    if (!active.current) return;
    clearDirty();
    onClose();
    navigate(path(`/${campaign.id}/gm/characters/${encodeURIComponent(characterId)}`));
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode !== 'gm' || !writable || !name.trim() || uncertain || creation.busy || checkBusyRef.current) return;
    setCreateError(undefined);
    setCheckError(undefined);
    try {
      const result = await creation.run({ requestId, name: name.trim(), ...(importance ? { importance } : {}) });
      if (result) finish(result.id);
    } catch (error) {
      if (active.current) { setCreateError(error); setUncertain(isUncertain(error)); }
    }
  };
  const checkCreation = async () => {
    if (creation.busy || checkBusyRef.current) return;
    checkBusyRef.current = true;
    setCheckBusy(true);
    setCheckError(undefined);
    setStatusMessage('');
    try {
      const result = await api.characterCreationStatus(campaignId, requestId);
      if (!active.current) return;
      if (result.state === 'completed' && result.result) finish(result.result.id);
      else if (result.state === 'running') setStatusMessage('Создание ещё выполняется. Повторите проверку позже; запрос создания не будет отправлен повторно.');
      else setStatusMessage('Сервис пока не подтвердил результат. Повторите проверку позже; запрос создания не будет отправлен повторно.');
    } catch (error) { if (active.current) setCheckError(error); }
    finally {
      checkBusyRef.current = false;
      if (active.current) setCheckBusy(false);
    }
  };
  const close = () => { clearDirty(); onClose(); };
  const cancel = () => { if (creation.busy || checkBusyRef.current) return; if (!name && !importance || window.confirm('Отказаться от черновика персонажа?')) close(); };
  const abandon = () => { if (creation.busy || checkBusyRef.current) return; if (window.confirm('Отказаться от проверки операции? Результат создания может оставаться неизвестным.')) close(); };
  if (mode !== 'gm' || !lastKnownPermissions.canWrite) return null;
   return <ModalPortal isOpen title="Создать персонажа" onClose={uncertain ? abandon : cancel} dismissDisabled={creation.busy || checkBusy}>
      <form aria-busy={permissionsLoading || creation.busy || checkBusy || undefined} onSubmit={submit}>
      <p>Персонаж использует единственный шаблон кампании.</p>
      <List layout="vertical" stretch>
        <Field label="Имя" htmlFor={nameId}><Input variant="single-line" id={nameId} autoFocus required value={name} disabled={!writable || uncertain || creation.busy} onChange={event => setName(event.target.value)} /></Field>
        <Field label="Важность" htmlFor={importanceId}><Select variant="single-line" id={importanceId} value={importance} disabled={!writable || uncertain || creation.busy} onChange={event => setImportance(event.target.value as Importance | '')}><option value="">По умолчанию (фоновый)</option><option value="Background">Фоновый</option><option value="Secondary">Второстепенный</option><option value="Key">Ключевой</option></Select></Field>
      </List>
      {Boolean(createError) && <ApiError error={createError} />}{Boolean(checkError) && <ApiError error={checkError} />}{statusMessage && <p role="status">{statusMessage}</p>}
      <ActionRow>
      {uncertain
         ? <Button type="button" busy={checkBusy} disabled={creation.busy || checkBusy} onClick={() => void checkCreation()}>Проверить создание</Button>
         : <Button type="submit" busy={creation.busy} disabled={!writable || uncertain || !name.trim() || checkBusy}>{creation.busy ? 'Создание…' : 'Создать'}</Button>}
       <Button variant="secondary" type="button" disabled={creation.busy || checkBusy} onClick={uncertain ? abandon : cancel}>{uncertain ? 'Отказаться от операции' : 'Отмена'}</Button>
      </ActionRow>
    </form>
  </ModalPortal>;
};

export default CreateCharacter;
