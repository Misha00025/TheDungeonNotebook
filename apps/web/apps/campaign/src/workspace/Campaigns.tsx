import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useMutation, useResource } from './hooks';
import { runCreation, CampaignApiError } from './api';
import { useConfirmation } from './useConfirmation';
import type { Campaign, Permissions } from './types';
import { ApiError } from './Feedback';
import { Badge, Button, Field, FieldFeedback, Input, List, PageHeader, Panel, SearchToolbar } from '@tdn/shared';
import commonStyles from '@tdn/shared/styles/common.module.css';
import styles from './Workspace.module.css';
import cardStyles from './Campaigns.module.css';

const newRequestId = () => crypto.randomUUID();
const isUncertainCreation = (error: unknown) => error instanceof CampaignApiError && (error.unknownOutcome || ['creation_already_published', 'already_published'].includes(error.problem.code));

const CampaignCard: React.FC<{ campaign: Campaign }> = ({ campaign }) => {
  const { api, path, navigate, sessionKey } = useWorkspace();
  const resource = useResource<Permissions>(`${sessionKey}:${campaign.id}:permissions`, () => api.campaignPermissions(campaign.id));
  const canWrite = Boolean(resource.data?.canWrite);
  const canRead = Boolean(resource.data?.canRead);
  return <Panel as="article" className={cardStyles.card} aria-busy={resource.loading || undefined} actions={(canWrite || canRead) ? <Button className={cardStyles.entryButton} size="small" type="button" onClick={() => navigate(path(`/${campaign.id}/${canWrite ? 'gm' : 'player'}/workspace`))}>{canWrite ? 'Вести' : 'Играть'}</Button> : undefined}>
    <div className={cardStyles.identity}><h2 className={cardStyles.title}>{campaign.name}</h2>{resource.data && (canWrite || canRead) && <Badge>{canWrite ? 'ГМ' : 'Игрок'}</Badge>}</div>
    {Boolean(resource.error) && <ApiError error={resource.error} onRetry={resource.reload} />}
    {resource.data && !canRead && !canWrite && <p>Нет доступных действий.</p>}
  </Panel>;
};

const CampaignCreateForm: React.FC<{ onClose: () => void; requestId: string; onNewRequest: () => void }> = ({ onClose, requestId, onNewRequest }) => {
  const { api, navigate, path } = useWorkspace();
  const confirmation = useConfirmation();
  const [name, setName] = useState('');
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => { nameInput.current?.focus(); }, []);
  const [administratorUserId, setAdministratorUserId] = useState('');
  const [administratorIdError, setAdministratorIdError] = useState<string>();
  const administratorIdInput = useRef<HTMLInputElement>(null);
  const [createError, setCreateError] = useState<unknown>();
  const [checkError, setCheckError] = useState<unknown>();
  const [uncertain, setUncertain] = useState(false);
  const dirty = Boolean(name || administratorUserId);
  const clearDirty = useDirtyDraft('campaign-create', dirty);

  const creation = useMutation(async (payload: { name: string; administratorUserId?: number; requestId: string }) => runCreation(
    () => api.createCampaign({ name: payload.name, requestId: payload.requestId, ...(payload.administratorUserId === undefined ? {} : { administratorUserId: payload.administratorUserId }) }),
    async () => {
      const status = await api.creationStatus(payload.requestId);
      return api.getCampaign(status.resourceId);
    }
  ));

  const finish = (campaign: Campaign) => {
    clearDirty();
    setName('');
    setAdministratorUserId('');
    setAdministratorIdError(undefined);
    setUncertain(false);
    onClose();
    onNewRequest();
    navigate(path(`/${campaign.id}/gm/workspace`));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setNameSubmitted(true);
      nameInput.current?.focus();
      return;
    }
    if (creation.busy || uncertain) return;
    let administratorId: number | undefined;
    if (administratorUserId.trim()) {
      if (!/^-?\d+$/.test(administratorUserId.trim())) { setAdministratorIdError('Введите целое число для ID администратора.'); administratorIdInput.current?.focus(); return; }
      administratorId = Number(administratorUserId);
      if (!Number.isInteger(administratorId) || administratorId < -2147483648 || administratorId > 2147483647) { setAdministratorIdError('ID администратора должен быть целым числом int32.'); administratorIdInput.current?.focus(); return; }
    }
    setAdministratorIdError(undefined);
    setCreateError(undefined);
    setCheckError(undefined);
    try {
      const result = await creation.run({ name: cleanName, administratorUserId: administratorId, requestId });
      if (result) finish(result);
    }
    catch (error) { setCreateError(error); setUncertain(isUncertainCreation(error)); }
  };

  const checkCreation = async () => {
    if (creation.busy) return;
    setCreateError(undefined);
    setCheckError(undefined);
    try {
      const status = await api.creationStatus(requestId);
      finish(await api.getCampaign(status.resourceId));
    } catch (error) { setCheckError(error); }
  };

  const finishCancel = () => {
    if (creation.busy) return;
    clearDirty();
    setName('');
    setAdministratorUserId('');
    setAdministratorIdError(undefined);
    onClose();
    onNewRequest();
  };
  const cancel = () => {
    if (creation.busy) return;
    if (!dirty) { finishCancel(); return; }
    confirmation.confirm({
      title: 'Отказаться от черновика кампании?',
      message: 'Отказаться от несохранённого черновика кампании?',
      confirmLabel: 'Отказаться',
      onConfirm: finishCancel,
    });
  };

  const abandon = () => {
    if (creation.busy || !uncertain) return;
    confirmation.confirm({
      title: 'Отказаться от проверки создания?',
      message: 'Отказаться от проверки этой операции? Результат создания может оставаться неизвестным.',
      confirmLabel: 'Отказаться от проверки',
      onConfirm: () => {
        if (creation.busy || !uncertain) return;
        clearDirty();
        setName('');
        setAdministratorUserId('');
        setAdministratorIdError(undefined);
        setUncertain(false);
        setCreateError(undefined);
        setCheckError(undefined);
        onClose();
        onNewRequest();
      },
    });
  };

  return <form className={`${commonStyles.form} ${styles.page}`} onSubmit={submit}>
    <Field className={commonStyles.formGroup} label="Название" htmlFor={`campaign-name-${requestId}`} getError={() => nameSubmitted && !name.trim() ? 'Введите название кампании.' : undefined}>
      {props => <Input ref={nameInput} variant="single-line" id={props.id} value={name} disabled={uncertain || creation.busy} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => setName(event.target.value)} />}
    </Field>
    <label className={commonStyles.formGroup}>ID администратора (необязательно)<FieldFeedback getError={() => administratorIdError}>{feedback => <Input ref={element => { administratorIdInput.current = element; feedback.ref(element); }} variant="single-line" value={administratorUserId} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={uncertain || creation.busy} onChange={event => { setAdministratorUserId(event.target.value); setAdministratorIdError(undefined); }} inputMode="numeric" />}</FieldFeedback></label>
    {Boolean(createError) && <ApiError error={createError} />}
    {Boolean(checkError) && <ApiError error={checkError} />}
    <div className={commonStyles.formActions}>
      {!uncertain && <Button type="submit" disabled={creation.busy}>{creation.busy ? 'Создание…' : 'Создать'}</Button>}
      {uncertain && <Button type="button" disabled={creation.busy} onClick={() => void checkCreation()}>Проверить создание</Button>}
      <Button type="button" disabled={creation.busy} onClick={uncertain ? abandon : cancel}>{uncertain ? 'Отказаться от операции' : 'Отмена'}</Button>
    </div>
    {confirmation.dialog}
  </form>;
};

const Campaigns: React.FC<{ allowCreate?: boolean }> = ({ allowCreate = true }) => {
  const { api, sessionKey, navigate, path } = useWorkspace();
  const campaigns = useResource(`${sessionKey}:campaign-list`, () => api.listCampaigns());
  const location = useLocation();
  const [createOpen, setCreateOpen] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleCampaigns = campaigns.data?.filter(campaign => campaign.name.toLocaleLowerCase().includes(normalizedQuery));
  const requestedCreate = new URLSearchParams(location.search).get('create') === '1';
  useEffect(() => {
    if (!allowCreate || !requestedCreate || createOpen) return;
    setRequestId(newRequestId());
    setCreateOpen(true);
    navigate(path('/'), { replace: true });
  }, [allowCreate, requestedCreate, createOpen, navigate, path]);
  const createAction = !createOpen && (allowCreate
    ? <Button type="button" onClick={() => { setRequestId(newRequestId()); setCreateOpen(true); }}>Создать кампанию</Button>
    : <Button type="button" onClick={() => navigate(`${path('/')}?create=1`)}>Создать кампанию</Button>);
  return <main className={styles.page} aria-busy={campaigns.loading || undefined}>
    <PageHeader title="Кампании" actions={createAction} />
    <SearchToolbar search={{ label: 'Поиск кампаний', placeholder: 'Найти кампанию', query, change: setQuery }} tools={[]} />
    {allowCreate && createOpen && <CampaignCreateForm key={requestId} requestId={requestId} onClose={() => setCreateOpen(false)} onNewRequest={() => setRequestId(newRequestId())} />}
    {campaigns.loading && !campaigns.data && <p>Загрузка кампаний…</p>}
    {Boolean(campaigns.error) && <ApiError error={campaigns.error} onRetry={campaigns.reload} />}
    {campaigns.data && visibleCampaigns && visibleCampaigns.length > 0
      ? <List layout="horizontal" gap="medium">{visibleCampaigns.map((campaign: Campaign) => <CampaignCard key={campaign.id} campaign={campaign} />)}</List>
      : campaigns.data && !campaigns.error && !campaigns.loading
        ? <p>{campaigns.data.length === 0 ? 'Кампаний пока нет.' : 'Кампании не найдены.'}</p>
        : null}
  </main>;
};
export default Campaigns;
