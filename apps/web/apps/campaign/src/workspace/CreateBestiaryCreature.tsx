import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input } from './CampaignSheetUI';
import { useWorkspace } from './Workspace';
import { useMutation } from './hooks';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

const CreateBestiaryCreature: React.FC<{
  campaignId: number;
  onClose: () => void;
  onCreated: (id: string, name: string) => void;
}> = ({ campaignId, onClose, onCreated }) => {
  const { api, sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, campaignId]);
  const requestId = useRef(crypto.randomUUID());
  const active = useRef(true);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const [name, setName] = useState('');
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [failure, setFailure] = useState<unknown>();
  const [retry, setRetry] = useState<{ requestId: string; name: string }>();
  const mutation = useMutation((payload: { requestId: string; name: string }) => api.createBestiaryCreature(campaignId, payload));
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const submit = async (event: React.FormEvent, reportResult: (result: { id: string; name: string }) => void) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameSubmitted(true);
      nameInputRef.current?.focus();
      return;
    }
    if (mutation.busy) return;
    const body = retry ?? { requestId: requestId.current, name: name.trim() };
    try {
      const result = await mutation.run(body);
      if (result && active.current && currentTarget.current === targetKey) reportResult({ id: result.id, name: result.name });
    } catch (error) {
      if (!active.current) return;
      setFailure(error);
      if (error instanceof CampaignApiError && (error.unknownOutcome || ['already_published', 'content_already_prepared', 'publication_outcome_unknown'].includes(error.problem.code))) setRetry(body);
    }
  };
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!active.current || currentTarget.current !== targetKey || mutation.busy) return 'stayed';
    onClose();
    return 'left';
  };
  const state = { name, nameSubmitted, busy: mutation.busy, failure, retry };
  const commands = { requestExit, submit, setName };
  const page = {
    descriptor: { key: targetKey, title: 'Создать существо' },
    state,
    commands,
    requestExit,
    isCurrent: () => active.current && currentTarget.current === targetKey,
    isResultValid: (result: { id: string; name: string }) => Boolean(result.id),
    resultless: false as const,
    bindBody: ({ state: { name, nameSubmitted, busy, failure, retry }, commands: { requestExit, submit, setName }, reportResult }) => <form onSubmit={event => { void submit(event, reportResult); }}>
      <Field label="Имя" htmlFor="bestiary-creature-name" getError={() => nameSubmitted && !name.trim() ? 'Введите имя существа.' : undefined}>
        {props => <Input ref={nameInputRef} id={props.id} variant="single-line" autoFocus value={name} disabled={busy || Boolean(retry)} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => setName(event.target.value)} />}
      </Field>
      {Boolean(failure) && <ApiError error={failure} />}
      <ActionRow>
        <Button type="submit" disabled={busy} busy={busy}>{retry ? 'Повторить отправку' : 'Создать'}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </form>,
    continuation: (result: { id: string; name: string }) => {
      if (active.current && currentTarget.current === targetKey) onCreated(result.id, result.name);
    },
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, { id: string; name: string }>, 'instance'>;
  return <CampaignModalPage page={page} isOpen title="Создать существо" dismissDisabled={mutation.busy} />;
};

export default CreateBestiaryCreature;
