import React, { useLayoutEffect, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, List, Select } from './CampaignSheetUI';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { CampaignApiError } from './api';
import type { Importance } from './types';
import { ApiError } from './Feedback';
import { useConfirmation } from './useConfirmation';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { requestGuardedPageExit } from './CampaignPageExit';

const isUncertain = (error: unknown) => error instanceof CampaignApiError && (error.unknownOutcome || ['already_published', 'content_already_prepared', 'publication_outcome_unknown'].includes(error.problem.code));

type CreatePayload = { requestId: string; name: string; importance?: Importance } | { command: 'CreateCharacterFromCreature'; creatureId: string; requestId: string; name: string; importance?: Importance };
const CreateCharacter: React.FC<{ campaignId: number; onClose: () => void; onCreated?: (characterId: string, title: string) => void; initialCreatureId?: string }> = ({ campaignId, onClose, onCreated, initialCreatureId }) => {
  const { api, sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, campaignId, initialCreatureId ?? null]);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const bestiary = useBestiaryDirectory();
  const confirmation = useConfirmation();
  const { permissions, lastKnownPermissions, permissionsLoading, mode } = useCampaignWorkspace();
  const writable = permissions.canWrite && !permissionsLoading;
  const liveState = useRef({ mode, canWrite: lastKnownPermissions.canWrite, writable, uncertain: false });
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
  const [busy, setBusy] = useState(false);
  const operation = useRef<object | undefined>(undefined);
  liveState.current = { mode, canWrite: lastKnownPermissions.canWrite, writable, uncertain };
  const nameId = React.useId();
  const importanceId = React.useId();
  const active = useRef(true);
  const visible = mode === 'gm' && lastKnownPermissions.canWrite;
  useLayoutEffect(() => {
    active.current = true;
    setBusy(false);
    confirmation.invalidate();
    return () => {
      active.current = false;
      operation.current = undefined;
    };
  }, [targetKey, visible, confirmation.invalidate]);
  const clearDirty = useDirtyDraft(`character-create-${campaignId}-${requestId}`, Boolean(name || importance || creatureId));
  const isLive = (token: object, selectedCreatureId: string) => operation.current === token
    && active.current
    && currentTarget.current === targetKey
    && liveState.current.mode === 'gm'
    && liveState.current.canWrite
    && creatureIdRef.current === selectedCreatureId;
  const canWriteNow = (token: object, selectedCreatureId: string) => isLive(token, selectedCreatureId)
    && liveState.current.writable;
  const finish = (characterId: string, title: string, reportResult: (result: { characterId: string; title: string }) => void) => {
    clearDirty();
    reportResult({ characterId, title });
  };
  const submit = async (event: React.FormEvent, reportResult: (result: { characterId: string; title: string }) => void) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameSubmitted(true);
      nameInputRef.current?.focus();
      return;
    }
    if (mode !== 'gm' || !writable || operation.current) return;
    const payload: CreatePayload = uncertain && retryPayload
      ? retryPayload
      : creatureId
        ? { command: 'CreateCharacterFromCreature', creatureId, requestId, name: name.trim(), ...(importance ? { importance } : {}) }
        : { requestId, name: name.trim(), ...(importance ? { importance } : {}) };
    const token = {};
    const selectedCreatureId = creatureId;
    const title = name.trim();
    operation.current = token;
    setBusy(true);
    setCreateError(undefined);
    const current = () => isLive(token, selectedCreatureId);
    try {
      const confirmSave = () => new Promise<boolean>(resolve => {
        const accepted = confirmation.confirm({
          title: 'Сохранить изменения существа?',
          message: 'Перед созданием персонажа нужно сохранить несохранённые изменения существа.',
          confirmLabel: 'Сохранить и продолжить',
          isCurrent: current,
          onConfirm: () => resolve(true),
          onCancel: () => resolve(false),
          onInvalidate: () => resolve(false),
        });
        if (!accepted) resolve(false);
      });

      const editor = !uncertain && selectedCreatureId ? bestiary?.getEditor(selectedCreatureId) : undefined;
      if (editor) {
        if (await editor.waitForIdle() === false) {
          if (current()) editor.focusProblem();
          return;
        }
        if (!canWriteNow(token, selectedCreatureId)) return;
        if (editor.hasDraft()) {
          if (!await confirmSave() || !canWriteNow(token, selectedCreatureId)) return;
          if (await editor.waitForIdle() === false) {
            if (current()) editor.focusProblem();
            return;
          }
          if (!canWriteNow(token, selectedCreatureId)) return;
          if (editor.hasDraft()) {
            if (!canWriteNow(token, selectedCreatureId)) return;
            if (!await editor.save()) {
              if (current()) editor.focusProblem();
              return;
            }
            if (!canWriteNow(token, selectedCreatureId)) return;
            if (editor.hasDraft()) {
              editor.focusProblem();
              return;
            }
          }
        }
      }

      if (!canWriteNow(token, selectedCreatureId)) return;
      if (!uncertain && 'command' in payload) {
        try {
          const source = await api.getBestiaryCreature(campaignId, payload.creatureId);
          if (!canWriteNow(token, selectedCreatureId)) return;
          if (source.id !== payload.creatureId || source.campaignId !== campaignId) {
            setCreateError(new Error('Исходное существо недоступно.'));
            return;
          }
        } catch (error) {
          if (current()) setCreateError(error);
          return;
        }
      }
      if (!canWriteNow(token, selectedCreatureId)) return;
      try {
        const result = 'command' in payload
          ? await api.createCharacterFromCreature(campaignId, payload)
          : await api.createCharacter(campaignId, payload);
        if (current()) finish(result.id, title, reportResult);
      } catch (error) {
        if (current()) {
          setCreateError(error);
          const nowUncertain = isUncertain(error);
          if (nowUncertain) setRetryPayload(payload);
          setUncertain(nowUncertain);
        }
      }
    } catch (error) {
      if (current()) setCreateError(error);
    } finally {
      if (operation.current === token) {
        operation.current = undefined;
        setBusy(false);
      }
    }
  };
  const close = () => { clearDirty(); onClose(); };
  const requestExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    const promptUncertain = liveState.current.uncertain;
    const current = () => active.current && currentTarget.current === targetKey
      && liveState.current.mode === 'gm' && liveState.current.canWrite && liveState.current.uncertain === promptUncertain;
    return requestGuardedPageExit(confirmation, {
      isCurrent: current,
      isDirty: () => uncertain || Boolean(name || importance || creatureId),
      canLeave: () => !operation.current,
      leave: () => {
        if (!current() || operation.current) return false;
        close();
        return true;
      },
      decision: uncertain ? {
        title: 'Отказаться от операции с неизвестным результатом?',
        message: 'Отказаться от операции с неизвестным результатом?',
        confirmLabel: 'Отказаться от операции',
      } : {
        title: 'Отказаться от черновика персонажа?',
        message: 'Отказаться от черновика персонажа?',
        confirmLabel: 'Отказаться',
      },
    });
  };
  if (mode !== 'gm' || !lastKnownPermissions.canWrite) return null;
  const state = { initialCreatureId, writable, permissionsLoading, busy, uncertain, name, nameSubmitted, importance, creatureId, bestiary, createError, confirmationPending: confirmation.pending, confirmationDialog: confirmation.dialog };
  const commands = { submit, setCreatureId, setName, setImportance };
  const page = {
    descriptor: { key: targetKey, title: 'Создать персонажа' },
    state,
    commands,
    requestExit,
    isCurrent: () => active.current && currentTarget.current === targetKey,
    isResultValid: (result: { characterId: string; title: string }) => Boolean(result.characterId),
    resultless: false as const,
    bindBody: ({ state: { initialCreatureId, writable, permissionsLoading, busy, uncertain, name, nameSubmitted, importance, creatureId, bestiary, createError, confirmationPending, confirmationDialog }, commands: { submit, setCreatureId, setName, setImportance }, requestExit, reportResult }) => <>
        <form aria-busy={permissionsLoading || busy || undefined} onSubmit={event => { void submit(event, reportResult); }}>
         <List layout="vertical" stretch>
           <>
            {initialCreatureId && <Field label="Исходное существо" htmlFor={`${nameId}-creature`}><Select variant="single-line" id={`${nameId}-creature`} value={creatureId} disabled={!writable || uncertain || busy || confirmationPending} onChange={event => setCreatureId(event.target.value)}>
            <option value="">Без исходного существа</option>
            {creatureId && !bestiary?.creatures?.some(creature => creature.id === creatureId) && <option value={creatureId}>Выбранное существо (проверка недоступна)</option>}
            {(bestiary?.creatures ?? []).map(creature => <option key={creature.id} value={creature.id}>{creature.name}</option>)}
          </Select></Field>}
         {bestiary?.error && <ApiError error={bestiary.error} />}
           <Field label="Имя" htmlFor={nameId} getError={() => nameSubmitted && !name.trim() ? 'Введите имя персонажа.' : undefined}>
              {props => <Input ref={nameInputRef} id={props.id} variant="single-line" autoFocus value={name} disabled={!writable || uncertain || busy || confirmationPending} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => setName(event.target.value)} />}
           </Field>
            <Field label="Важность" htmlFor={importanceId}><Select variant="single-line" id={importanceId} value={importance} disabled={!writable || uncertain || busy || confirmationPending} onChange={event => setImportance(event.target.value as Importance | '')}><option value="">По умолчанию (фоновый)</option><option value="Background">Фоновый</option><option value="Secondary">Второстепенный</option><option value="Key">Ключевой</option></Select></Field>
            {!initialCreatureId && <Field label="Исходное существо" htmlFor={`${nameId}-creature`}><Select variant="single-line" id={`${nameId}-creature`} value={creatureId} disabled={!writable || uncertain || busy || confirmationPending} onChange={event => setCreatureId(event.target.value)}>
            <option value="">Без исходного существа</option>
            {creatureId && !bestiary?.creatures?.some(creature => creature.id === creatureId) && <option value={creatureId}>Выбранное существо (проверка недоступна)</option>}
            {(bestiary?.creatures ?? []).map(creature => <option key={creature.id} value={creature.id}>{creature.name}</option>)}
          </Select></Field>}
          </>
       </List>
       {Boolean(createError) && <ApiError error={createError} />}
      <ActionRow>
       {uncertain
           ? <Button type="submit" busy={busy} disabled={busy}>Повторить отправку</Button>
            : <Button type="submit" busy={busy} disabled={!writable || busy}>{busy ? 'Создание…' : 'Создать'}</Button>}
           <Button variant="secondary" type="button" disabled={busy} onClick={() => { void requestExit('cancel'); }}>{uncertain ? 'Отказаться от операции' : 'Отмена'}</Button>
        </ActionRow>
          {confirmationDialog}
        </form>
     </>,
    continuation: (result: { characterId: string; title: string }) => {
      if (!active.current || currentTarget.current !== targetKey) return;
      onCreated?.(result.characterId, result.title);
      onClose();
    },
   } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, { characterId: string; title: string }>, 'instance'>;
    return <CampaignModalPage page={page} isOpen title="Создать персонажа" dismissDisabled={busy || confirmation.pending} />;
};

export default CreateCharacter;
