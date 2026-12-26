import React, { useEffect, useId, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { CampaignApiError } from './api';
import { useMutation } from './hooks';
import type { DefinitionCreate, Revision } from './types';
import { ApiError } from './Feedback';
import { ActionRow, Button, DataTable, DataTableCell, DataTableRow, Field, IconButton, Input, Notification, PageHeader, Textarea } from '@tdn/shared';
import { rowDirty, useFormulaRows } from './useFormulaRows';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import styles from './Formulas.module.css';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

const parametersFrom = (text: string) => text.split('\n').filter((item, index, values) => index < values.length - 1 || item.length > 0);
const isUncertain = (failure: unknown) => failure instanceof CampaignApiError && (failure.unknownOutcome || ['already_published', 'content_already_prepared', 'creation_already_published'].includes(failure.problem.code));

export const CreateFormula: React.FC<{ campaignId: number; onCreated: (formula: DefinitionCreate) => void; onCancel: () => void }> = ({ campaignId, onCreated, onCancel }) => {
  const confirmation = useConfirmation();
  const { api, sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, campaignId]);
  const active = React.useRef(true);
  const currentTarget = React.useRef(targetKey);
  currentTarget.current = targetKey;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const { permissions, permissionsLoading, campaign } = useCampaignWorkspace();
  const writable = permissions.canWrite && !permissionsLoading && campaign.id === campaignId;
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [parametersText, setParametersText] = useState('');
  const nameId = useId();
  const expressionId = useId();
  const parametersId = useId();
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<unknown>();
  const [checkError, setCheckError] = useState<unknown>();
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const [uncertain, setUncertain] = useState(false);
  const retryPayload = React.useRef<Parameters<typeof api.createFormula>[1] | undefined>(undefined);
  const dirty = Boolean(name || expression || parametersText);
  const clearDirty = useDirtyDraft(`formula-create-${campaignId}-${requestId}`, dirty);
  const mutation = useMutation((payload: Parameters<typeof api.createFormula>[1]) => api.createFormula(campaignId, payload));
  const create = async (event: React.FormEvent, reportResult: (result: DefinitionCreate) => void) => {
    event.preventDefault();
    if (!name.trim()) { setNameSubmitted(true); nameInputRef.current?.focus(); return; }
    if (!writable || mutation.busy || uncertain) return;
    try {
      const payload = retryPayload.current ?? { requestId, name: name.trim(), expression, parameters: parametersFrom(parametersText) };
      const result = await mutation.run(payload);
      if (result && active.current) { clearDirty(); reportResult(result); }
    } catch (failure) {
      if (active.current) {
        setError(failure);
        const nowUncertain = isUncertain(failure);
        if (nowUncertain) {
          retryPayload.current ??= { requestId, name: name.trim(), expression, parameters: parametersFrom(parametersText) };
          setUncertain(true);
        }
      }
    }
  };
  const check = async (reportResult: (result: DefinitionCreate) => void) => {
    setError(undefined);
    setCheckError(undefined);
    if (!writable || mutation.busy || !retryPayload.current) return;
    try {
      const result = await api.createFormula(campaignId, retryPayload.current!);
      if (active.current) { clearDirty(); reportResult(result); }
    }
    catch (failure) { if (active.current) setCheckError(failure); }
  };
  const requestExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!active.current || currentTarget.current !== targetKey || mutation.busy) return Promise.resolve('stayed');
    if (uncertain) {
      return new Promise(resolve => {
        const accepted = confirmation.confirm({
        title: 'Отказаться от проверки создания?',
        message: 'Результат создания формулы неизвестен. Отказаться от проверки? Формула может существовать.',
        confirmLabel: 'Отказаться от проверки',
        onConfirm: () => {
          if (!active.current || currentTarget.current !== targetKey || mutation.busy || !uncertain) { resolve('stayed'); return; }
          clearDirty();
          onCancel();
          resolve('left');
        },
        onCancel: () => resolve('stayed'),
      });
        if (!accepted) resolve('stayed');
      });
    } else if (dirty) {
      return new Promise(resolve => {
        const accepted = confirmation.confirm({ title: 'Отказаться от черновика формулы?', message: 'Отказаться от черновика формулы?', confirmLabel: 'Отказаться', onConfirm: () => {
        if (!active.current || currentTarget.current !== targetKey || mutation.busy || uncertain) { resolve('stayed'); return; }
        clearDirty();
        onCancel();
        resolve('left');
      }, onCancel: () => resolve('stayed') });
        if (!accepted) resolve('stayed');
      });
    }
    clearDirty();
    onCancel();
    return Promise.resolve('left');
  };
  const state = { name, expression, parametersText, writable, busy: mutation.busy, uncertain, error, checkError, nameSubmitted, confirmation: confirmation.dialog };
  const commands = { requestExit, create, check, setName, setExpression, setParametersText };
  const page = {
    descriptor: { key: targetKey, title: 'Создать формулу' },
    state,
    commands,
    requestExit,
    isCurrent: () => active.current && currentTarget.current === targetKey,
    isResultValid: (result: DefinitionCreate) => result.campaignId === campaignId,
    resultless: false as const,
    bindBody: ({ state: { name, expression, parametersText, writable, busy, uncertain, error, checkError, nameSubmitted, confirmation: confirmationDialog }, commands: { requestExit, create, check, setName, setExpression, setParametersText }, reportResult }) => <>
    <form onSubmit={event => { void create(event, reportResult); }}>
      <Field label="Название" htmlFor={nameId} getError={() => nameSubmitted && !name.trim() ? 'Введите название формулы.' : undefined}>
        {props => <Input ref={nameInputRef} variant="single-line" id={nameId} autoFocus value={name} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={!writable || uncertain || busy} onChange={event => setName(event.target.value)} />}
      </Field>
      <Field label="Выражение" htmlFor={expressionId}><Textarea variant="multiline" id={expressionId} value={expression} disabled={!writable || uncertain || busy} onChange={event => setExpression(event.target.value)} /></Field>
      <Field label="Параметры, по одному в строке" htmlFor={parametersId}><Textarea variant="multiline" id={parametersId} value={parametersText} disabled={!writable || uncertain || busy} onChange={event => setParametersText(event.target.value)} /></Field>
      {Boolean(error) && <ApiError error={error} />}{Boolean(checkError) && <ApiError error={checkError} />}
      <ActionRow>
        {uncertain ? <Button type="button" disabled={!writable || busy} onClick={() => void check(reportResult)}>Повторить проверку создания</Button> : <Button type="submit" disabled={!writable || busy}>Создать</Button>}
        <Button variant="secondary" type="button" disabled={busy} onClick={() => { void requestExit('cancel'); }}>{uncertain ? 'Отказаться от проверки' : 'Отмена'}</Button>
      </ActionRow>
    </form>
    {confirmationDialog}
    </>,
    continuation: onCreated,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, DefinitionCreate>, 'instance'>;
  return <CampaignModalPage page={page} isOpen title="Создать формулу" dismissDisabled={mutation.busy || confirmation.pending} />;
};

const FormulaTableEditor: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const rows = useFormulaRows(campaignId);
  const confirmation = useConfirmation();
  const { sessionKey } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const identity = `${sessionKey}:${campaignId}`;
  useEffect(() => { confirmation.cancel(); }, [identity]);
  const [pendingDelete, setPendingDelete] = useState<{ identity: string; id: string; revision: Revision; label: string; warning: string }>();
  const mountedRef = React.useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { setPendingDelete(undefined); }, [identity]);
  const openDeleteConfirmation = (row: (typeof rows.rows)[number], label: string) => {
    if (!rows.writable || rows.busy || creating || rows.dirty || rowDirty(row) || row.missing || rows.deleteRecovery || !row.metadataBaseline.metadataRevision) return;
    setPendingDelete({
      identity,
      id: row.id,
      revision: row.metadataBaseline.metadataRevision,
      label,
      warning: `Удалить формулу «${label}» вместе с выражением и параметрами? Виртуальные поля не будут изменены.`,
    });
  };
  const confirmDeleteFormula = () => {
    const target = pendingDelete;
    const current = target && rows.rows.find(item => item.id === target.id);
    if (
      !target
      || !mountedRef.current
      || target.identity !== identity
      || !current
      || String(current.metadataBaseline.metadataRevision) !== String(target.revision)
      || !rows.writable
      || rows.busy
      || creating
      || rows.dirty
      || rowDirty(current)
      || current.missing
      || rows.deleteRecovery
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void rows.deleteFormula(target.id, target.revision);
  };
  const header = <PageHeader title="Формулы" headingLevel={1} actions={<>
    <ActionRow>
      <Button type="button" disabled={!rows.canSave || creating} busy={rows.busy} onClick={() => void rows.saveAll()}>Сохранить</Button>
      <Button type="button" variant="secondary" disabled={!rows.dirty || rows.busy || creating} onClick={() => confirmation.confirm({ title: 'Отменить изменения формул?', message: 'Отменить все изменения формул?', confirmLabel: 'Отменить изменения', onConfirm: () => { if (!rows.busy && !creating && rows.dirty) rows.cancelAll(); } })}>Отмена</Button>
    </ActionRow>
    {rows.rows.length > 0 && <ActionRow><Button type="button" variant="secondary" disabled={!rows.writable || rows.busy || creating} onClick={() => setCreating(true)}>Создать формулу</Button></ActionRow>}
  </>} />;
  if (rows.loading && !rows.loaded) return <main className={styles.page}>{header}<p>Загрузка формул…</p></main>;
  return <main className={styles.page}>{header}{confirmation.dialog}
    {Boolean(rows.listError) && <ApiError error={rows.listError} onRetry={() => void rows.reload()} />}
    {rows.feedback && <Notification kind={rows.feedback.kind} eventKey={String(rows.feedback.event)}>{rows.feedback.message}</Notification>}
    {rows.loaded && rows.rows.length === 0 && !rows.listError && <p>Формул пока нет.</p>}
    {rows.rows.length > 0 && <DataTable aria-label="Формулы">
      <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell><DataTableCell as="th" scope="col" sizing="editor">Выражение</DataTableCell><DataTableCell as="th" scope="col" sizing="editor">Параметры · по одному в строке</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
      <tbody>{rows.rows.map(row => {
        const label = row.metadataBaseline.name || row.name || 'Без названия';
        const modified = rowDirty(row);
        const canDelete = rows.writable && !rows.busy && !creating && !rows.dirty && !modified && !row.missing && !rows.deleteRecovery;
        return <DataTableRow key={row.id} aria-label={`Формула ${label}`} change={modified ? 'modified' : undefined}>
          <DataTableCell sizing="editor"><Input variant="embedded" aria-label={`Название формулы ${label}`} value={row.name} disabled={!rows.writable || rows.busy || creating || row.missing || !row.contentBaseline} onChange={event => rows.change(row.id, 'name', event.target.value)} /></DataTableCell>
          <DataTableCell sizing="editor"><Textarea variant="embedded" rows={2} aria-label={`Выражение формулы ${label}`} value={row.expression} disabled={!rows.writable || rows.busy || creating || row.missing || !row.contentBaseline} onChange={event => rows.change(row.id, 'expression', event.target.value)} /></DataTableCell>
          <DataTableCell sizing="editor"><Textarea variant="embedded" rows={2} aria-label={`Параметры формулы ${label}`} placeholder="По одному в строке" value={row.parametersText} disabled={!rows.writable || rows.busy || creating || row.missing || !row.contentBaseline} onChange={event => rows.change(row.id, 'parametersText', event.target.value)} />
            {Boolean(row.loadError) && <ApiError error={row.loadError} />}
            {Boolean(row.nameError) && <ApiError error={row.nameError} context="edit-write" />}
              {Boolean(row.contentError) && <ApiError error={row.contentError} context="edit-write" />}
              {row.missing && <p role="alert">{row.nameBlocked || row.contentBlocked ? 'Не получилось записать изменения.' : 'Формула отсутствует на сервере. Отмените черновик.'}</p>}
              {Boolean(row.loadError) && <Button type="button" variant="secondary" disabled={rows.busy || creating} onClick={() => void rows.rereadRow(row.id)}>Перечитать формулу {label}</Button>}
            </DataTableCell>
            <DataTableCell sizing="control">{canDelete && <IconButton icon="delete" variant="danger" size="small" title={`Удалить формулу ${label}`} ariaLabel={`Удалить формулу ${label}`} onClick={() => openDeleteConfirmation(row, label)} />}</DataTableCell>
         </DataTableRow>;
      })}</tbody>
    </DataTable>}
    {rows.rows.length === 0 && rows.loaded && !rows.listError && <Button type="button" disabled={!rows.writable || rows.busy || creating} onClick={() => setCreating(true)}>Создать формулу</Button>}
    {rows.deleteRecovery && <p role="alert">{rows.deleteRecovery === 'confirmed'
      ? 'Удаление подтверждено, но список не удалось обновить. Перечитайте список; повторять удаление не нужно.'
      : 'Результат удаления неизвестен. Перечитайте список; повторное удаление до этого заблокировано.'}
      {' '}<Button type="button" variant="secondary" disabled={rows.busy || creating} onClick={() => void rows.reload()}>Перечитать список</Button>
    </p>}
     {creating && <CreateFormula campaignId={campaignId} onCancel={() => setCreating(false)} onCreated={() => { setCreating(false); rows.created(); }} />}
      <ConfirmationDialog
        isOpen={Boolean(pendingDelete && pendingDelete.identity === identity)}
        decisionIdentity={pendingDelete}
        title={`Удалить формулу «${pendingDelete?.label ?? ''}»?`}
       confirmLabel="Удалить формулу"
       disabled={rows.busy}
       onConfirm={confirmDeleteFormula}
       onCancel={() => setPendingDelete(undefined)}
     >
       {pendingDelete?.warning ?? ''}
     </ConfirmationDialog>
  </main>;
};

export const FormulasPage: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { sessionKey } = useWorkspace();
  return <FormulaTableEditor key={`${sessionKey}:${campaignId}`} campaignId={campaignId} />;
};
export const Formulas: React.FC = () => {
  const { groupId = '' } = useParams();
  return <FormulasPage campaignId={Number(groupId)} />;
};
export default Formulas;
