import React, { useEffect, useRef, useState } from 'react';
import { ActionRow, Button, ModalPortal } from './CampaignSheetUI';
import { useWorkspace } from './Workspace';
import { useMutation } from './hooks';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import NameField from './NameField';

const CreateBestiaryCreature: React.FC<{
  campaignId: number;
  onClose: () => void;
  onCreated: (id: string, name: string) => void;
}> = ({ campaignId, onClose, onCreated }) => {
  const { api } = useWorkspace();
  const requestId = useRef(crypto.randomUUID());
  const active = useRef(true);
  const [name, setName] = useState('');
  const [failure, setFailure] = useState<unknown>();
  const [retry, setRetry] = useState<{ requestId: string; name: string }>();
  const mutation = useMutation((payload: { requestId: string; name: string }) => api.createBestiaryCreature(campaignId, payload));
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || mutation.busy) return;
    const body = retry ?? { requestId: requestId.current, name: name.trim() };
    try {
      const result = await mutation.run(body);
      if (result && active.current) onCreated(result.id, result.name);
    } catch (error) {
      if (!active.current) return;
      setFailure(error);
      if (error instanceof CampaignApiError && (error.unknownOutcome || ['already_published', 'content_already_prepared', 'publication_outcome_unknown'].includes(error.problem.code))) setRetry(body);
    }
  };
  return <ModalPortal isOpen title="Создать существо" onClose={onClose} dismissDisabled={mutation.busy}>
    <form onSubmit={submit}>
      <NameField id="bestiary-creature-name" label="Имя" autoFocus required value={name} disabled={mutation.busy || Boolean(retry)} onChange={setName} />
      {Boolean(failure) && <ApiError error={failure} />}
      <ActionRow>
        <Button type="submit" disabled={!name.trim() || mutation.busy} busy={mutation.busy}>{retry ? 'Повторить отправку' : 'Создать'}</Button>
        <Button type="button" variant="secondary" disabled={mutation.busy} onClick={onClose}>Отмена</Button>
      </ActionRow>
    </form>
  </ModalPortal>;
};

export default CreateBestiaryCreature;
