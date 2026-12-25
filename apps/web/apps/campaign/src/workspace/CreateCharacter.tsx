import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, List, Select } from './CampaignSheetUI';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useMutation } from './hooks';
import { CampaignApiError } from './api';
import type { Importance } from './types';
import { ApiError } from './Feedback';
import { useConfirmation } from './useConfirmation';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

const isUncertain = (error: unknown) => error instanceof CampaignApiError && (error.unknownOutcome || ['already_published', 'content_already_prepared', 'publication_outcome_unknown'].includes(error.problem.code));

type CreatePayload = { requestId: string; name: string; importance?: Importance } | { command: 'CreateCharacterFromCreature'; creatureId: string; requestId: string; name: string; importance?: Importance };
const CreateCharacter: React.FC<{ campaignId: number; onClose: () => void; onCreated?: (characterId: string, title: string) => void; initialCreatureId?: string }> = ({ campaignId, onClose, onCreated, initialCreatureId }) => {
  const { api, sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, campaignId, initialCreatureId ?? null]);
  const openingKey = useState(() => crypto.randomUUID())[0];
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const bestiary = useBestiaryDirectory();
  useEffect(() => { confirmation.cancel(); }, [sessionKey, campaignId]);
  const confirmation = useConfirmation();
  const { permissions, lastKnownPermissions, permissionsLoading, mode } = useCampaignWorkspace();
  const writable = permissions.canWrite && !permissionsLoading;
  const [requestId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [importance, setImportance] = useState<Importance | ''>('');
  const [creatureId, setCreatureId] = useState(initialCreatureId ?? '');
  const creatureIdRef = useRef(creatureId);
  creatureIdRef.current = creatureId;
  const [createError, setCreateError] = useState<unknown>();
  const [retryPayload, setRetryPayload] = useState<CreatePayload>();
  const [uncertain, setUncertain] = useState(false);
  const nameId = React.useId();
  const importanceId = React.useId();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const clearDirty = useDirtyDraft(`character-create-${campaignId}-${requestId}`, Boolean(name || importance || creatureId));
  const creation = useMutation((payload: CreatePayload) => 'command' in payload
    ? api.createCharacterFromCreature(campaignId, payload)
    : api.createCharacter(campaignId, payload));
  const finish = (characterId: string, reportResult: (result: { characterId: string; title: string }) => void) => {
    if (!active.current || currentTarget.current !== targetKey) return;
    clearDirty();
    reportResult({ characterId, title: name.trim() });
  };
  const performCreate = async (payload: CreatePayload, reportResult: (result: { characterId: string; title: string }) => void) => {
    setCreateError(undefined);
    try {
      const result = await creation.run(payload);
      if (result) finish(result.id, reportResult);
    } catch (error) {
      if (active.current) {
        setCreateError(error);
        const nowUncertain = isUncertain(error);
        if (nowUncertain) setRetryPayload(payload);
        setUncertain(nowUncertain);
      }
    }
  };
  const submitNew = async (payload: CreatePayload, reportResult: (result: { characterId: string; title: string }) => void) => {
    if ('command' in payload) {
      try {
        const source = await api.getBestiaryCreature(campaignId, payload.creatureId);
        if (source.id !== creatureIdRef.current) return;
      } catch (error) {
        setCreateError(error);
        return;
      }
    }
    await performCreate(payload, reportResult);
  };
  const submit = async (event: React.FormEvent, reportResult: (result: { characterId: string; title: string }) => void) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameSubmitted(true);
      nameInputRef.current?.focus();
      return;
    }
    if (mode !== 'gm' || !writable || creation.busy) return;
    const payload: CreatePayload = uncertain && retryPayload
      ? retryPayload
      : creatureId
        ? { command: 'CreateCharacterFromCreature', creatureId, requestId, name: name.trim(), ...(importance ? { importance } : {}) }
        : { requestId, name: name.trim(), ...(importance ? { importance } : {}) };
    if (uncertain) { await performCreate(payload, reportResult); return; }
    if (!creatureId) { await submitNew(payload, reportResult); return; }
    const editor = bestiary?.getEditor(creatureId);
    if (editor && await editor.waitForIdle() === false) { editor.focusProblem(); return; }
    if (!editor?.hasDraft()) { await submitNew(payload, reportResult); return; }
    confirmation.confirm({
      title: 'Сохранить изменения существа?',
      message: 'Перед созданием персонажа нужно сохранить несохранённые изменения существа.',
      confirmLabel: 'Сохранить и продолжить',
      onConfirm: async () => {
        if (await editor.waitForIdle() === false) { editor.focusProblem(); return; }
        if (creatureIdRef.current !== creatureId) return;
        if (!editor.hasDraft()) { await submitNew(payload, reportResult); return; }
        if (!await editor.save() || creatureIdRef.current !== creatureId || editor.hasDraft()) {
          editor.focusProblem();
          return;
        }
        await submitNew(payload, reportResult);
      },
    });
  };
  const close = () => { clearDirty(); onClose(); };
  const requestExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!active.current || currentTarget.current !== targetKey || creation.busy) return Promise.resolve('stayed');
    if (uncertain) return new Promise(resolve => {
      const accepted = confirmation.confirm({
      title: 'Отказаться от операции с неизвестным результатом?',
      message: 'Отказаться от операции с неизвестным результатом?',
      confirmLabel: 'Отказаться от операции',
      onConfirm: () => {
        if (!active.current || currentTarget.current !== targetKey || creation.busy || !uncertain) { resolve('stayed'); return; }
        close();
        resolve('left');
      },
      onCancel: () => resolve('stayed'),
    });
      if (!accepted) resolve('stayed');
    });
    if (!name && !importance && !creatureId) { close(); return Promise.resolve('left'); }
    return new Promise(resolve => {
      const accepted = confirmation.confirm({ title: 'Отказаться от черновика персонажа?', message: 'Отказаться от черновика персонажа?', confirmLabel: 'Отказаться', onConfirm: () => {
        if (!active.current || currentTarget.current !== targetKey || creation.busy || uncertain) { resolve('stayed'); return; }
        close();
        resolve('left');
      }, onCancel: () => resolve('stayed') });
      if (!accepted) resolve('stayed');
    });
  };
  if (mode !== 'gm' || !lastKnownPermissions.canWrite) return null;
  const page = {
    descriptor: { key: targetKey, title: 'Создать персонажа' },
    state: { campaignId, busy: creation.busy, uncertain },
    commands: { requestExit },
    requestExit,
    isCurrent: () => active.current && currentTarget.current === targetKey,
    isResultValid: (result: { characterId: string; title: string }) => Boolean(result.characterId),
    resultless: false as const,
    body: (reportResult: (result: { characterId: string; title: string }) => void) => <>
        <form aria-busy={permissionsLoading || creation.busy || undefined} onSubmit={event => { void submit(event, reportResult); }}>
         <List layout="vertical" stretch>
           <>
           {initialCreatureId && <Field label="Исходное существо" htmlFor={`${nameId}-creature`}><Select variant="single-line" id={`${nameId}-creature`} value={creatureId} disabled={!writable || uncertain || creation.busy || confirmation.pending} onChange={event => setCreatureId(event.target.value)}>
            <option value="">Без исходного существа</option>
            {creatureId && !bestiary?.creatures?.some(creature => creature.id === creatureId) && <option value={creatureId}>Выбранное существо (проверка недоступна)</option>}
            {(bestiary?.creatures ?? []).map(creature => <option key={creature.id} value={creature.id}>{creature.name}</option>)}
          </Select></Field>}
         {bestiary?.error && <ApiError error={bestiary.error} />}
           <Field label="Имя" htmlFor={nameId} getError={() => nameSubmitted && !name.trim() ? 'Введите имя персонажа.' : undefined}>
             {props => <Input ref={nameInputRef} id={props.id} variant="single-line" autoFocus value={name} disabled={!writable || uncertain || creation.busy || confirmation.pending} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => setName(event.target.value)} />}
           </Field>
           <Field label="Важность" htmlFor={importanceId}><Select variant="single-line" id={importanceId} value={importance} disabled={!writable || uncertain || creation.busy || confirmation.pending} onChange={event => setImportance(event.target.value as Importance | '')}><option value="">По умолчанию (фоновый)</option><option value="Background">Фоновый</option><option value="Secondary">Второстепенный</option><option value="Key">Ключевой</option></Select></Field>
           {!initialCreatureId && <Field label="Исходное существо" htmlFor={`${nameId}-creature`}><Select variant="single-line" id={`${nameId}-creature`} value={creatureId} disabled={!writable || uncertain || creation.busy || confirmation.pending} onChange={event => setCreatureId(event.target.value)}>
            <option value="">Без исходного существа</option>
            {creatureId && !bestiary?.creatures?.some(creature => creature.id === creatureId) && <option value={creatureId}>Выбранное существо (проверка недоступна)</option>}
            {(bestiary?.creatures ?? []).map(creature => <option key={creature.id} value={creature.id}>{creature.name}</option>)}
          </Select></Field>}
          </>
       </List>
       {Boolean(createError) && <ApiError error={createError} />}
      <ActionRow>
      {uncertain
          ? <Button type="submit" busy={creation.busy} disabled={creation.busy}>Повторить отправку</Button>
           : <Button type="submit" busy={creation.busy} disabled={!writable}>{creation.busy ? 'Создание…' : 'Создать'}</Button>}
          <Button variant="secondary" type="button" disabled={creation.busy} onClick={() => { void requestExit('cancel'); }}>{uncertain ? 'Отказаться от операции' : 'Отмена'}</Button>
        </ActionRow>
         {confirmation.dialog}
        </form>
     </>,
    continuation: (result: { characterId: string; title: string }) => {
      if (!active.current || currentTarget.current !== targetKey) return;
      onCreated?.(result.characterId, result.title);
      onClose();
    },
  };
  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title="Создать персонажа" dismissDisabled={creation.busy || confirmation.pending} />;
};

export default CreateCharacter;
