import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, List, ModalPortal, Select } from '@tdn/shared';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useMutation } from './hooks';
import { CampaignApiError } from './api';
import type { Importance } from './types';
import { ApiError } from './Feedback';
import { useConfirmation } from './useConfirmation';

const isUncertain = (error: unknown) => error instanceof CampaignApiError && (error.unknownOutcome || ['already_published', 'content_already_prepared', 'publication_outcome_unknown'].includes(error.problem.code));

const CreateCharacter: React.FC<{ campaignId: number; onClose: () => void; onCreated?: () => void }> = ({ campaignId, onClose, onCreated }) => {
  const { api, path, navigate, sessionKey } = useWorkspace();
  useEffect(() => { confirmation.cancel(); }, [sessionKey, campaignId]);
  const confirmation = useConfirmation();
  const { campaign, permissions, lastKnownPermissions, permissionsLoading, mode } = useCampaignWorkspace();
  const writable = permissions.canWrite && !permissionsLoading;
  const [requestId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [importance, setImportance] = useState<Importance | ''>('');
  const [createError, setCreateError] = useState<unknown>();
  const [retryPayload, setRetryPayload] = useState<{ name: string; importance?: Importance; requestId: string }>();
  const [uncertain, setUncertain] = useState(false);
  const nameId = React.useId();
  const importanceId = React.useId();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const clearDirty = useDirtyDraft(`character-create-${campaignId}-${requestId}`, Boolean(name || importance));
  const creation = useMutation((payload: { name: string; importance?: Importance; requestId: string }) => api.createCharacter(campaignId, payload));
  const finish = (characterId: string) => {
    if (!active.current) return;
    clearDirty();
    onCreated?.();
    onClose();
    navigate(path(`/${campaign.id}/gm/characters/${encodeURIComponent(characterId)}`));
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode !== 'gm' || !writable || !name.trim() || creation.busy) return;
    setCreateError(undefined);
    const payload = uncertain && retryPayload
      ? retryPayload
      : { requestId, name: name.trim(), ...(importance ? { importance } : {}) };
    try {
      const result = await creation.run(payload);
      if (result) finish(result.id);
    } catch (error) {
      if (active.current) {
        setCreateError(error);
        const nowUncertain = isUncertain(error);
        if (nowUncertain) setRetryPayload(payload);
        setUncertain(nowUncertain);
      }
    }
  };
  const close = () => { clearDirty(); onClose(); };
  const cancel = () => {
    if (creation.busy) return;
    if (!name && !importance) { close(); return; }
    confirmation.confirm({ title: 'Отказаться от черновика персонажа?', message: 'Отказаться от черновика персонажа?', confirmLabel: 'Отказаться', onConfirm: () => { if (!creation.busy) close(); } });
  };
  const abandon = () => {
    if (creation.busy || !uncertain) return;
    confirmation.confirm({
      title: 'Отказаться от операции с неизвестным результатом?',
      message: 'Отказаться от операции с неизвестным результатом?',
      confirmLabel: 'Отказаться от операции',
      onConfirm: () => { if (!creation.busy && uncertain) close(); },
    });
  };
  if (mode !== 'gm' || !lastKnownPermissions.canWrite) return null;
    return <ModalPortal isOpen title="Создать персонажа" onClose={uncertain ? abandon : cancel} dismissDisabled={creation.busy || confirmation.pending}>
       <form aria-busy={permissionsLoading || creation.busy || undefined} onSubmit={submit}>
      <p>Персонаж использует единственный шаблон кампании.</p>
      <List layout="vertical" stretch>
        <Field label="Имя" htmlFor={nameId}><Input variant="single-line" id={nameId} autoFocus required value={name} disabled={!writable || uncertain || creation.busy} onChange={event => setName(event.target.value)} /></Field>
        <Field label="Важность" htmlFor={importanceId}><Select variant="single-line" id={importanceId} value={importance} disabled={!writable || uncertain || creation.busy} onChange={event => setImportance(event.target.value as Importance | '')}><option value="">По умолчанию (фоновый)</option><option value="Background">Фоновый</option><option value="Secondary">Второстепенный</option><option value="Key">Ключевой</option></Select></Field>
      </List>
       {Boolean(createError) && <ApiError error={createError} />}
      <ActionRow>
      {uncertain
          ? <Button type="submit" busy={creation.busy} disabled={creation.busy}>Повторить отправку</Button>
          : <Button type="submit" busy={creation.busy} disabled={!writable || !name.trim()}>{creation.busy ? 'Создание…' : 'Создать'}</Button>}
        <Button variant="secondary" type="button" disabled={creation.busy} onClick={uncertain ? abandon : cancel}>{uncertain ? 'Отказаться от операции' : 'Отмена'}</Button>
       </ActionRow>
       {confirmation.dialog}
    </form>
  </ModalPortal>;
};

export default CreateCharacter;
