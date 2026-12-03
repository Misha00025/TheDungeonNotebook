import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActionRow, Button, Field, Input, ModalPortal, Select, StatePanel } from '@tdn/shared';
import type { DefinitionCreate, ViewMetadata } from './types';
import { useWorkspace, useDirtyDraft, useDirtyState } from './Workspace';
import { CampaignApiError } from './api';
import { useCampaignWorkspace } from './Shell';
import type { PresentationSurface } from './presentationModel';
import { useResource, useMutation } from './hooks';
import { ApiError } from './Feedback';
import ViewEditor from './ViewEditor';
import CampaignPagesEditor from './CampaignPagesEditor';
import { useConfirmation } from './useConfirmation';
import commonStyles from '@tdn/shared/styles/common.module.css';
import sectionStyles from './ViewEditor.module.css';
import styles from './Workspace.module.css';

const uncertain = (error: unknown) => error instanceof CampaignApiError && (error.conflict || error.unknownOutcome);

const CreateView: React.FC<{ campaignId: number; canWrite: boolean; onCancel: () => void; onCreated: (view: DefinitionCreate, surface: PresentationSurface) => void }> = ({ campaignId, canWrite, onCancel, onCreated }) => {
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
  const retryPayload = useRef<Parameters<typeof api.createView>[1] | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const clearDirty = useDirtyDraft(`view-create-${campaignId}-${requestId}`, Boolean(name) || surface !== 'page');
  const mutation = useMutation((payload: Parameters<typeof api.createView>[1]) => api.createView(campaignId, payload));
  const check = async () => {
    if (!canWrite || forbidden || mutation.busy || !blocked || !retryPayload.current) return;
    setCheckError(undefined);
    try {
      const created = await api.createView(campaignId, retryPayload.current);
      if (mounted.current) { clearDirty(); onCreated(created, surface); }
    } catch (failure) {
      if (mounted.current) { setCheckError(failure); if (failure instanceof CampaignApiError && failure.status === 403) setForbidden(true); }
    }
  };
  const finishCancel = () => {
    if (mutation.busy) return;
    if (blocked) return;
    clearDirty();
    onCancel();
  };
  const cancel = () => {
    if (mutation.busy) return;
    if (blocked) {
      confirmation.confirm({
        title: 'Отказаться от проверки создания?',
        message: 'Результат создания неизвестен. Отказаться от проверки и оставить созданное отображение в списке?',
        confirmLabel: 'Отказаться от проверки',
        onConfirm: () => {
          if (mutation.busy || !blocked) return;
          clearDirty();
          onCancel();
        },
      });
      return;
    }
    if (!name && surface === 'page') { finishCancel(); return; }
    confirmation.confirm({ title: 'Отказаться от черновика отображения?', message: 'Отказаться от черновика отображения?', confirmLabel: 'Отказаться', onConfirm: finishCancel });
  };
  return <ModalPortal isOpen title="Создать отображение" onClose={cancel} dismissDisabled={mutation.busy || confirmation.pending}><form className={commonStyles.form} onSubmit={event => {
    event.preventDefault(); if (!canWrite || forbidden || !name.trim() || blocked || mutation.busy) return;
      const payload = retryPayload.current ?? { requestId, name: name.trim(), roots: [] };
      void mutation.run(payload).then(result => { if (result && mounted.current) { clearDirty(); onCreated(result, surface); } }).catch(failure => {
        if (mounted.current) {
          setError(failure);
          const isBlocked = uncertain(failure);
          if (isBlocked) { retryPayload.current ??= payload; setBlocked(true); }
          if (failure instanceof CampaignApiError && failure.status === 403) setForbidden(true);
        }
      });
  }}>
    <Field label="Название" htmlFor={nameId}><Input variant="single-line" id={nameId} autoFocus value={name} disabled={!canWrite || forbidden || blocked || mutation.busy} onChange={event => setName(event.target.value)} /></Field>
    <Field label="Назначение" htmlFor={surfaceId}><Select variant="single-line" id={surfaceId} value={surface} disabled={!canWrite || forbidden || blocked || mutation.busy} onChange={event => setSurface(event.target.value as PresentationSurface)}><option value="page">Страница персонажа</option><option value="header">Шапка персонажа</option><option value="card">Карточка персонажа</option></Select></Field>
    {Boolean(error) && <ApiError error={error} />}{Boolean(checkError) && <ApiError error={checkError} />}
    <ActionRow>{blocked ? <Button type="button" disabled={!canWrite || forbidden || mutation.busy} onClick={() => void check()}>Повторить проверку создания</Button> : <Button type="submit" disabled={!canWrite || forbidden || !name.trim() || mutation.busy}>Создать</Button>}
      <Button variant="secondary" type="button" disabled={mutation.busy} onClick={cancel}>{blocked ? 'Отказаться от проверки' : 'Отмена'}</Button></ActionRow>
  </form>{confirmation.dialog}</ModalPortal>;
};

const Views: React.FC = () => {
  const confirmation = useConfirmation();
  const { groupId = '' } = useParams();
  const viewSelectId = useId();
  const campaignId = Number(groupId);
  const { api, sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const canWrite = Boolean(permissions.canWrite && !permissionsLoading);
  const scope = `${sessionKey}:${campaignId}`;
  useEffect(() => { confirmation.cancel(); }, [scope]);
  const viewsResource = useResource<ViewMetadata[]>(`${scope}:views`, () => api.listViews(campaignId));
  const [confirmedViews, setConfirmedViews] = useState<{ scope: string; items: ViewMetadata[] }>({ scope, items: [] });
  const [removedViews, setRemovedViews] = useState<{ scope: string; ids: string[] }>({ scope, ids: [] });
  const onMetadataChange = useCallback((metadata: ViewMetadata) => {
    if (metadata.campaignId !== campaignId) return;
    setConfirmedViews(current => {
      const items = current.scope === scope ? current.items : [];
      const index = items.findIndex(item => item.id === metadata.id);
      if (index < 0) return { scope, items: [...items, metadata] };
      const next = [...items];
      next[index] = metadata;
      return { scope, items: next };
    });
  }, [campaignId, scope]);
  const onViewDeleted = useCallback((viewId: string) => {
    setRemovedViews(current => ({ scope, ids: [...(current.scope === scope ? current.ids : []), viewId] }));
    setConfirmedViews(current => ({ scope, items: (current.scope === scope ? current.items : []).filter(view => view.id !== viewId) }));
    setSelectedId(current => current === viewId ? '' : current);
    void viewsResource.reload();
  }, [scope, viewsResource.reload]);
  const refreshListAfterUncertainDelete = useCallback(() => {
    setSelectedId('');
    void viewsResource.reload();
  }, [viewsResource.reload]);
  const views = useMemo(() => {
    const merged = new Map((viewsResource.data ?? []).map(view => [view.id, view]));
    if (confirmedViews.scope === scope) for (const view of confirmedViews.items) merged.set(view.id, view);
    if (removedViews.scope === scope) for (const viewId of removedViews.ids) merged.delete(viewId);
    return [...merged.values()];
  }, [viewsResource.data, confirmedViews, removedViews, scope]);
  const [selectedId, setSelectedId] = useState('');
  const [editorInitialSurface, setEditorInitialSurface] = useState<PresentationSurface>();
  const [editorFocusSurface, setEditorFocusSurface] = useState<Exclude<PresentationSurface, 'page'>>();
  const [creating, setCreating] = useState(false);
  const [showPages, setShowPages] = useState(false);
  const [pageState, setPageState] = useState({ dirty: false, busy: false, confirmationPending: false });
  const dirty = useDirtyState();
  const pagesStateRef = useRef(pageState);
  pagesStateRef.current = pageState;
  const onPagesStateChange = useCallback((state: { dirty: boolean; busy: boolean; confirmationPending: boolean }) => setPageState(current => current.dirty === state.dirty && current.busy === state.busy && current.confirmationPending === state.confirmationPending ? current : state), []);
  const applySelection = (id: string, focusSurface?: Exclude<PresentationSurface, 'page'>, discardCurrent = false) => {
    if (dirty && !discardCurrent) return;
    if (id === selectedId) { setEditorFocusSurface(focusSurface); return; }
    setSelectedId(id); setCreating(false); setEditorInitialSurface(undefined); setEditorFocusSurface(focusSurface);
  };
  const changeSelection = (id: string, focusSurface?: Exclude<PresentationSurface, 'page'>) => {
    if (id === selectedId) { setEditorFocusSurface(focusSurface); return; }
    if (!dirty) { applySelection(id, focusSurface); return; }
    confirmation.confirm({ title: 'Переключить отображение?', message: 'Есть несохранённые изменения. Переключить раздел?', confirmLabel: 'Переключить', confirmVariant: 'primary', onConfirm: () => applySelection(id, focusSurface, true) });
  };
  const finishOpenPages = () => {
    if (!canWrite || permissionsLoading || initialLoading) return;
    setPageState({ dirty: false, busy: false, confirmationPending: false });
    setSelectedId('');
    setCreating(false);
    setEditorInitialSurface(undefined);
    setEditorFocusSurface(undefined);
    setShowPages(true);
  };
  const openPages = () => {
    if (!canWrite || permissionsLoading || initialLoading) return;
    if (!dirty) { finishOpenPages(); return; }
    confirmation.confirm({ title: 'Открыть назначения?', message: 'Есть несохранённые изменения. Открыть назначения?', confirmLabel: 'Открыть назначения', confirmVariant: 'primary', onConfirm: finishOpenPages });
  };
  const closePages = (continuation?: () => void) => {
    if (pagesStateRef.current.busy) return;
    const finish = () => {
      if (!showPages || pagesStateRef.current.busy) return;
      setShowPages(false);
      continuation?.();
    };
    if (!pagesStateRef.current.dirty) { finish(); return; }
    confirmation.confirm({ title: 'Отменить назначения?', message: 'Отменить несохранённые назначения?', confirmLabel: 'Отменить назначения', onConfirm: finish });
  };
  const finishOpenCreate = () => {
    if (creating || !canWrite || permissionsLoading || initialLoading) return;
    setCreating(true); setSelectedId(''); setEditorInitialSurface(undefined); setEditorFocusSurface(undefined); setShowPages(false);
  };
  const openCreate = () => {
    if (creating) return;
    if (!dirty) { finishOpenCreate(); return; }
    confirmation.confirm({ title: 'Открыть создание отображения?', message: 'Есть несохранённые изменения. Открыть создание отображения?', confirmLabel: 'Открыть создание', confirmVariant: 'primary', onConfirm: finishOpenCreate });
  };
  const initialLoading = !viewsResource.data && viewsResource.loading;
  return <main className={styles.page}>
    <h1>Отображения</h1>
    <div className={sectionStyles.sectionBody} aria-busy={initialLoading || permissionsLoading || undefined}>
    {Boolean(viewsResource.error) && <ApiError error={viewsResource.error} onRetry={viewsResource.reload} />}
    {initialLoading && <StatePanel kind="loading">Загрузка отображений кампании…</StatePanel>}
    <div className={styles.actions}>
      <Button type="button" disabled={!canWrite || creating || initialLoading} onClick={openCreate}>Создать отображение</Button>
       <Button variant="secondary" type="button" disabled={!canWrite || permissionsLoading || initialLoading} onClick={openPages}>Назначение</Button>
    </div>
    <Field label="Сохранённое отображение" htmlFor={viewSelectId}><Select variant="single-line" id={viewSelectId} value={selectedId} disabled={!viewsResource.data} onChange={event => changeSelection(event.target.value)}><option value="">Выберите отображение</option>{views.map(view => <option key={view.id} value={view.id}>{view.name}</option>)}</Select></Field>
    {viewsResource.data && views.length === 0 && <StatePanel kind="empty">Сохранённых отображений пока нет.</StatePanel>}
    {creating && <CreateView key={`${sessionKey}:${campaignId}:create`} campaignId={campaignId} canWrite={canWrite} onCancel={() => setCreating(false)} onCreated={(created, surface) => { onMetadataChange(created); setSelectedId(created.id); setEditorInitialSurface(surface); setEditorFocusSurface(undefined); setCreating(false); }} />}
    {selectedId && !creating && <ViewEditor key={`${sessionKey}:${campaignId}:${selectedId}`} sessionKey={sessionKey} campaignId={campaignId} viewId={selectedId} initialSurface={editorInitialSurface} focusSurface={editorFocusSurface} canWrite={canWrite} permissionsLoading={Boolean(permissionsLoading)} onMetadataChange={onMetadataChange} onDeleted={onViewDeleted} onRefreshList={refreshListAfterUncertainDelete} />}
    <ModalPortal isOpen={showPages} title="Назначение" size="wide" onClose={() => closePages()} dismissDisabled={pageState.busy || pageState.confirmationPending || confirmation.pending}>
      <CampaignPagesEditor key={`${sessionKey}:${campaignId}:pages`} campaignId={campaignId} sessionKey={sessionKey} canWrite={canWrite} permissionsLoading={Boolean(permissionsLoading)} views={views} onStateChange={onPagesStateChange} onEditView={(viewId, surface) => { const view = views.find(item => item.key === viewId); if (view) closePages(() => applySelection(view.id, surface, true)); }} embedded />
    </ModalPortal>
    {confirmation.dialog}
    </div>
  </main>;
};

export const ViewsPage = Views;
export { Views };
export default Views;
