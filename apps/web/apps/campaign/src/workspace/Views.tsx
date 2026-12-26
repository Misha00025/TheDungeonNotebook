import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { ActionRow, Button, Field, Input, Select, StatePanel } from '@tdn/shared';
import type { DefinitionCreate } from './types';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { CampaignApiError } from './api';
import type { PresentationSurface } from './presentationModel';
import { useMutation } from './hooks';
import { ApiError } from './Feedback';
import ViewEditor from './ViewEditor';
import CampaignPagesEditor from './CampaignPagesEditor';
import { useConfirmation } from './useConfirmation';
import { CampaignModalChrome } from './CampaignModalPage';
import { CampaignPageBinding } from './CampaignPageBinding';
import type { CampaignPageDescriptor, CampaignPageExitReason, CampaignPageExitResult, CampaignPageInstance, ResultCampaignPage } from './CampaignPage';
import { createCampaignPageInstance } from './CampaignPage';
import { viewCollectionPath, viewPath } from './ViewDirectory';
import { useActivateViewDirectory, useViewDirectory } from './ViewDirectory';
import type { ViewAssignmentEditIntent } from './WorkspacePageRequest';
import commonStyles from '@tdn/shared/styles/common.module.css';
import sectionStyles from './ViewEditor.module.css';
import styles from './Workspace.module.css';

const uncertain = (error: unknown) => error instanceof CampaignApiError && (error.conflict || error.unknownOutcome);

const CreateView: React.FC<{
  campaignId: number;
  canWrite: boolean;
  descriptor: CampaignPageDescriptor;
  instance: CampaignPageInstance;
  isCurrent: () => boolean;
  hostExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  onCreated: (view: DefinitionCreate, surface: PresentationSurface, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => void;
}> = ({ campaignId, canWrite, descriptor, instance, isCurrent, hostExit, onCreated }) => {
  const { api } = useWorkspace();
  const confirmation = useConfirmation();
  const [name, setName] = useState('');
  const nameId = useId();
  const surfaceId = useId();
  const [surface, setSurface] = useState<PresentationSurface>('page');
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<unknown>();
  const [blocked, setBlocked] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [checkError, setCheckError] = useState<unknown>();
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const retryPayload = useRef<Parameters<typeof api.createView>[1] | undefined>(undefined);
  const mounted = useRef(true);
  const campaignRef = useRef(campaignId);
  const completed = useRef(false);
  campaignRef.current = campaignId;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const clearDirty = useDirtyDraft(`view-create-${campaignId}-${requestId}`, Boolean(name) || surface !== 'page');
  const mutation = useMutation((payload: Parameters<typeof api.createView>[1]) => api.createView(campaignId, payload));
  const check = async (reportResult: (result: { requestId: string; created: DefinitionCreate; surface: PresentationSurface }) => void) => {
    if (!canWrite || forbidden || mutation.busy || !blocked || !retryPayload.current) return;
    setError(undefined);
    setCheckError(undefined);
    try {
      const created = await api.createView(campaignId, retryPayload.current);
      if (mounted.current) reportResult({ requestId, created, surface });
    } catch (failure) {
      if (mounted.current) { setCheckError(failure); if (failure instanceof CampaignApiError && failure.status === 403) setForbidden(true); }
    }
  };
  const requestExit = (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!mounted.current || campaignRef.current !== campaignId || !isCurrent() || mutation.busy) return Promise.resolve('stayed');
    if (completed.current) return hostExit(reason);
    const finish = () => {
      if (!mounted.current || campaignRef.current !== campaignId || !isCurrent() || mutation.busy) return false;
      clearDirty();
      return true;
    };
    if (blocked || name || surface !== 'page') {
      return new Promise(resolve => {
        const accepted = confirmation.confirm(blocked ? {
          title: 'Отказаться от проверки создания?',
          message: 'Результат создания неизвестен. Отказаться от проверки и оставить созданное отображение в списке?',
          confirmLabel: 'Отказаться от проверки',
          onConfirm: () => resolve(finish() ? hostExit(reason) : 'stayed'),
          onCancel: () => resolve('stayed'),
        } : {
          title: 'Отказаться от черновика отображения?',
          message: 'Отказаться от черновика отображения?',
          confirmLabel: 'Отказаться',
          onConfirm: () => resolve(finish() ? hostExit(reason) : 'stayed'),
          onCancel: () => resolve('stayed'),
        });
        if (!accepted) resolve('stayed');
      });
    }
    return finish() ? hostExit(reason) : Promise.resolve('stayed');
  };
  type ViewCreateResult = { requestId: string; created: DefinitionCreate; surface: PresentationSurface };
  const create = (reportResult: (result: ViewCreateResult) => boolean, event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) { setNameSubmitted(true); nameInputRef.current?.focus(); return; }
    if (!canWrite || forbidden || blocked || mutation.busy) return;
    const payload = retryPayload.current ?? { requestId, name: name.trim(), roots: [] };
    void mutation.run(payload).then(result => { if (result && mounted.current) reportResult({ requestId, created: result, surface }); }).catch(failure => {
      if (mounted.current) {
        setError(failure);
        if (uncertain(failure)) { retryPayload.current ??= payload; setBlocked(true); }
        if (failure instanceof CampaignApiError && failure.status === 403) setForbidden(true);
      }
    });
  };
  const pageState = { campaignId, requestId, name, surface, canWrite, forbidden, busy: mutation.busy, blocked, error, checkError, nameSubmitted };
  const pageCommands = { requestExit, setName, setSurface, check, create };
  const page = {
    descriptor,
    instance,
    state: pageState,
    commands: pageCommands,
    requestExit,
    isCurrent: () => mounted.current && campaignRef.current === campaignId && isCurrent(),
    isResultValid: (result: ViewCreateResult) =>
      mounted.current && campaignRef.current === campaignId && result.requestId === requestId
        && Boolean(result.created.id) && result.surface === surface,
    resultless: false as const,
    bindBody: ({ state: boundState, commands: boundCommands, requestExit: boundExit, reportResult }) => {
      const { name: draftName, surface: chosenSurface, canWrite: mayWrite, forbidden: isForbidden, busy, blocked: isBlocked, error: createError, checkError: retryError, nameSubmitted: submitted } = boundState;
      const { setName: updateName, setSurface: updateSurface, check: retry, create: submit } = boundCommands;
      return <>
      <form className={commonStyles.form} onSubmit={event => submit(reportResult, event)}>
    <Field label="Название" htmlFor={nameId} getError={() => submitted && !draftName.trim() ? 'Введите название отображения.' : undefined}>
      {props => <Input ref={nameInputRef} variant="single-line" id={nameId} autoFocus value={draftName} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={!mayWrite || isForbidden || isBlocked || busy} onChange={event => updateName(event.target.value)} />}
    </Field>
    <Field label="Формат" htmlFor={surfaceId}><Select variant="single-line" id={surfaceId} value={chosenSurface} disabled={!mayWrite || isForbidden || isBlocked || busy} onChange={event => updateSurface(event.target.value as PresentationSurface)}><option value="page">Страница персонажа</option><option value="header">Шапка персонажа</option><option value="card">Карточка персонажа</option></Select></Field>
    {Boolean(createError) && <ApiError error={createError} />}{Boolean(retryError) && <ApiError error={retryError} />}
      <ActionRow>{isBlocked ? <Button type="button" disabled={!mayWrite || isForbidden || busy} onClick={() => void retry(reportResult)}>Повторить проверку создания</Button> : <Button type="submit" disabled={!mayWrite || isForbidden || busy}>Создать</Button>}
      <Button variant="secondary" type="button" disabled={busy} onClick={() => { void boundExit('cancel'); }}>{isBlocked ? 'Отказаться от проверки' : 'Отмена'}</Button></ActionRow>
      </form>
      {confirmation.dialog}
      </>;
    },
    continuation: (result: ViewCreateResult, boundExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => {
      completed.current = true;
      clearDirty();
      onCreated(result.created, result.surface, boundExit);
    },
  } satisfies ResultCampaignPage<typeof pageState, typeof pageCommands, ViewCreateResult>;
  return <CampaignPageBinding
    page={page}
    compose={(body, controls) => <CampaignModalChrome
      isOpen
      requestExit={controls.requestExit}
      title={descriptor.title}
      dismissDisabled={mutation.busy || confirmation.pending}
    >{body}</CampaignModalChrome>}
  />;
};

export type ViewCreateHost = {
  descriptor: CampaignPageDescriptor;
  instance: CampaignPageInstance;
  isCurrent: () => boolean;
  requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
};

export const ViewCreatePage: React.FC<{ campaignId: number; host: ViewCreateHost; onCreated: (created: DefinitionCreate, surface: PresentationSurface, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => void }> = ({ campaignId, host, onCreated }) => {
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const directory = useViewDirectory();
  return <CreateView
    campaignId={campaignId}
    canWrite={permissions.canWrite && !permissionsLoading}
    descriptor={host.descriptor}
    instance={host.instance}
    isCurrent={host.isCurrent}
    hostExit={host.requestExit}
    onCreated={(created, surface, requestExit) => {
      directory.accept(created);
      onCreated(created, surface, requestExit);
    }}
  />;
};

export const ViewEditorPage: React.FC<{ campaignId: number; viewId: string; initialSurface?: PresentationSurface; focusSurface?: 'header' | 'card'; onTitleResolved?: (title: string) => void; onAssignSavedView?: (viewKey: string) => void }> = ({ campaignId, viewId, initialSurface, focusSurface, onTitleResolved, onAssignSavedView }) => {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const directory = useViewDirectory();
  return <main className={styles.page}>
    <ViewEditor
      key={`${sessionKey}:${campaignId}:${viewId}`}
      sessionKey={sessionKey}
      campaignId={campaignId}
      viewId={viewId}
      initialSurface={initialSurface}
      focusSurface={focusSurface}
      canWrite={permissions.canWrite && !permissionsLoading}
      permissionsLoading={Boolean(permissionsLoading)}
      onMetadataChange={directory.accept}
      onTitleResolved={onTitleResolved}
      onAssignSavedView={onAssignSavedView}
    />
  </main>;
};

export const ViewAssignmentsPage: React.FC<{ campaignId: number; onEditView: (viewId: string, surface: 'header' | 'card') => void; editIntent?: ViewAssignmentEditIntent; onEditIntentConsumed?: () => void }> = ({ campaignId, onEditView, editIntent, onEditIntentConsumed }) => {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const directory = useViewDirectory();
  const activateDirectory = useActivateViewDirectory();
  useEffect(() => { if (editIntent) activateDirectory(); }, [activateDirectory, editIntent]);
  const pageState = useRef({ dirty: false, busy: false, confirmationPending: false });
  const onStateChange = (state: { dirty: boolean; busy: boolean; confirmationPending: boolean }) => { pageState.current = state; };
  const editView = (viewKey: string, surface: 'header' | 'card') => {
    const view = directory.views.find(item => item.key === viewKey);
    const state = pageState.current;
    if (!view || state.busy || state.confirmationPending) return;
    onEditView(view.id, surface);
  };
  return <main className={styles.page}>
    <div className={sectionStyles.sectionBody} aria-busy={directory.loading || permissionsLoading || undefined}>
      <>
        {directory.loading && !directory.data && <StatePanel kind="loading">Загрузка отображений…</StatePanel>}
        {directory.error && <ApiError error={directory.error} onRetry={directory.reload} />}
        {directory.data && <CampaignPagesEditor
          key={`${sessionKey}:${campaignId}:pages`}
          campaignId={campaignId}
          sessionKey={sessionKey}
          canWrite={permissions.canWrite && !permissionsLoading}
          views={directory.views}
          editIntent={editIntent}
          onEditIntentConsumed={onEditIntentConsumed}
          directoryReady={Boolean(directory.data && !directory.loading && !directory.error)}
          permissionsLoading={Boolean(permissionsLoading)}
          onStateChange={onStateChange}
          onEditView={editView}
        />}
      </>
    </div>
  </main>;
};

export const ViewCreateRoute: React.FC = () => {
  const { groupId = '' } = useParams();
  const campaignId = Number(groupId);
  const { path, navigate } = useWorkspace();
  const target = path(viewCollectionPath(campaignId));
  const instance = useMemo(createCampaignPageInstance, [campaignId]);
  const mounted = useRef(true);
  const currentCampaignId = useRef(campaignId);
  currentCampaignId.current = campaignId;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const descriptor = { key: `view-create-route:${campaignId}`, title: 'Создать отображение' };
  return <ViewCreatePage campaignId={campaignId} host={{
    descriptor,
    instance,
    isCurrent: () => mounted.current && currentCampaignId.current === campaignId,
    requestExit: () => {
      if (!mounted.current || currentCampaignId.current !== campaignId) return Promise.resolve('stayed');
      navigate(target, { replace: true });
      return Promise.resolve('left');
    },
  }} onCreated={(created, surface) => navigate(path(viewPath(campaignId, created.id)), { state: { viewEditorInitialSurface: surface } })} />;
};

export const ViewEditorRoute: React.FC = () => {
  const { groupId = '', viewId = '' } = useParams();
  const location = useLocation();
  const state = location.state && typeof location.state === 'object' && !Array.isArray(location.state) ? location.state as Record<string, unknown> : {};
  const initialSurface = ['page', 'header', 'card'].includes(String(state.viewEditorInitialSurface)) ? state.viewEditorInitialSurface as PresentationSurface : undefined;
  const focusSurface = state.viewEditorFocusSurface === 'header' || state.viewEditorFocusSurface === 'card' ? state.viewEditorFocusSurface : undefined;
  return <ViewEditorPage campaignId={Number(groupId)} viewId={viewId} initialSurface={initialSurface} focusSurface={focusSurface} />;
};

export const ViewAssignmentsRoute: React.FC = () => {
  const { groupId = '' } = useParams();
  const campaignId = Number(groupId);
  const { path, navigate } = useWorkspace();
  return <ViewAssignmentsPage campaignId={campaignId} onEditView={(viewId, surface) => navigate(path(viewPath(campaignId, viewId)), { state: { viewEditorFocusSurface: surface } })} />;
};

const Views: React.FC = () => <Outlet />;

export const ViewsPage = Views;
export { Views };
export default Views;
