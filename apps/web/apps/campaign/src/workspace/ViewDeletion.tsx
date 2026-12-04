import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Button, Notification } from '@tdn/shared';
import type { Revision, ViewMetadata } from './types';
import { CampaignApiError, createCampaignApi } from './api';
import { useCampaignWorkspace } from './Shell';
import { useAcceptedLocation, useWorkspace, useDirtyState } from './Workspace';
import { useViewDirectory, viewCollectionPath, viewPath } from './ViewDirectory';
import { ApiError } from './Feedback';
import ConfirmationDialog from './ConfirmationDialog';

export type ViewDeletionRef = {
  campaignId: number;
  viewId: string;
  metadataRevision: Revision;
  name: string;
};

export type ViewDeletionOrigin = 'editor' | 'navigator';

type ViewDeletionOperation = {
  ref: ViewDeletionRef;
  origin: ViewDeletionOrigin;
  busy: boolean;
  blocked: boolean;
  absent: boolean;
  forbidden: boolean;
  error?: unknown;
  recoveryError?: unknown;
  message: string;
};

type EditorRegistration = {
  ref: ViewDeletionRef;
  canDelete: boolean;
  onConfirmed: () => void;
  onDeleted?: (deletedViewId: string) => void;
  onRevisionRead: (metadata: ViewMetadata) => void;
};

type ConfirmTarget = { ref: ViewDeletionRef; origin: ViewDeletionOrigin; warning: string; onDeleted?: (deletedViewId: string) => void };
type ConfirmedDeletion = { id: number; ref: ViewDeletionRef };

type ViewDeletionController = {
  canRequest: (ref: ViewDeletionRef) => boolean;
  request: (ref: ViewDeletionRef, origin: ViewDeletionOrigin, warning: string) => void;
  operation: (ref: ViewDeletionRef, origin?: ViewDeletionOrigin) => ViewDeletionOperation | undefined;
  latest: (origin: ViewDeletionOrigin) => ViewDeletionOperation | undefined;
  isBusy: (ref: ViewDeletionRef) => boolean;
  reportEditor: (registration: EditorRegistration) => void;
  unregisterEditor: (campaignId: number, viewId: string) => void;
  reconcile: (ref: ViewDeletionRef) => void;
  refreshDirectory: () => void;
  confirmed?: ConfirmedDeletion;
};

const ViewDeletionContext = createContext<ViewDeletionController | undefined>(undefined);
const operationKey = (ref: Pick<ViewDeletionRef, 'campaignId' | 'viewId'>) => `${ref.campaignId}:${ref.viewId}`;
const sameRevision = (left: unknown, right: unknown) => String(left) === String(right);

type ViewDeletionDirectory = Pick<ReturnType<typeof useViewDirectory>, 'accept' | 'remove' | 'reload'>;
type ViewDeletionOwnerProps = PropsWithChildren<{
  campaignId: number;
  api: ReturnType<typeof createCampaignApi>;
  canWrite: boolean;
  permissionsLoading: boolean;
  mode: 'gm' | 'player';
  reloadPermissions: () => void;
  directory?: ViewDeletionDirectory;
}>;

const ViewDeletionOwner: React.FC<ViewDeletionOwnerProps> = ({
  campaignId,
  api,
  canWrite,
  permissionsLoading,
  mode,
  reloadPermissions,
  directory,
  children,
}) => {
  const globalDirty = useDirtyState();
  const [operations, setOperations] = useState<Map<string, ViewDeletionOperation>>(() => new Map());
  const operationsRef = useRef(operations);
  operationsRef.current = operations;
  const [latestKey, setLatestKey] = useState('');
  const [pending, setPending] = useState<ConfirmTarget>();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const editor = useRef<EditorRegistration | undefined>(undefined);
  const [confirmed, setConfirmed] = useState<ConfirmedDeletion>();
  const eventId = useRef(0);

  const updateOperation = useCallback((ref: ViewDeletionRef, update: (current: ViewDeletionOperation | undefined) => ViewDeletionOperation) => {
    const next = new Map(operationsRef.current);
    next.set(operationKey(ref), update(next.get(operationKey(ref))));
    operationsRef.current = next;
    setLatestKey(operationKey(ref));
    setOperations(next);
  }, []);

  const canRequest = useCallback((ref: ViewDeletionRef) => {
    if (
      ref.campaignId !== campaignId
      || mode !== 'gm'
      || permissionsLoading
      || !canWrite
      || globalDirty
      || busyRef.current
      || !ref.metadataRevision
    ) return false;
    const current = operationsRef.current.get(operationKey(ref));
    if (current?.blocked || current?.forbidden || current?.busy) return false;
    const activeEditor = editor.current;
    if (activeEditor && activeEditor.ref.campaignId === ref.campaignId && activeEditor.ref.viewId === ref.viewId) {
      return activeEditor.canDelete && sameRevision(activeEditor.ref.metadataRevision, ref.metadataRevision);
    }
    return true;
  }, [campaignId, canWrite, globalDirty, mode, permissionsLoading]);

  const request = useCallback((ref: ViewDeletionRef, origin: ViewDeletionOrigin, warning: string) => {
    if (!canRequest(ref) || pending) return;
    const activeEditor = editor.current;
    const onDeleted = activeEditor?.ref.campaignId === ref.campaignId && activeEditor.ref.viewId === ref.viewId
      ? activeEditor.onDeleted
      : undefined;
    setPending({ ref, origin, warning, onDeleted });
  }, [canRequest, pending]);

  const operation = useCallback((ref: ViewDeletionRef, origin?: ViewDeletionOrigin) => {
    const current = operations.get(operationKey(ref));
    return current && (!origin || current.origin === origin) ? current : undefined;
  }, [operations]);
  const latest = useCallback((origin: ViewDeletionOrigin) => {
    const current = operations.get(latestKey);
    return current?.origin === origin ? current : undefined;
  }, [latestKey, operations]);

  const isBusy = useCallback((ref: ViewDeletionRef) => busy || Boolean(operation(ref)?.busy), [busy, operation]);
  const reportEditor = useCallback((registration: EditorRegistration) => { editor.current = registration; }, []);
  const unregisterEditor = useCallback((targetCampaignId: number, viewId: string) => {
    if (editor.current?.ref.campaignId === targetCampaignId && editor.current.ref.viewId === viewId) editor.current = undefined;
  }, []);

  const execute = useCallback(async (target: ConfirmTarget) => {
    const { ref, origin } = target;
    if (!canRequest(ref)) return;
    busyRef.current = true;
    setBusy(true);
    updateOperation(ref, current => ({
      ref,
      origin,
      busy: true,
      blocked: current?.blocked ?? false,
      absent: false,
      forbidden: current?.forbidden ?? false,
      message: '',
    }));
    try {
      await api.deleteView(ref.campaignId, ref.viewId, ref.metadataRevision);
      const activeEditor = editor.current;
      if (
        activeEditor?.ref.campaignId === ref.campaignId
        && activeEditor.ref.viewId === ref.viewId
        && sameRevision(activeEditor.ref.metadataRevision, ref.metadataRevision)
      ) activeEditor.onConfirmed();
      directory?.remove(ref.viewId);
      directory?.reload();
      target.onDeleted?.(ref.viewId);
      setConfirmed({ id: ++eventId.current, ref });
      updateOperation(ref, current => ({
        ref,
        origin,
        busy: false,
        blocked: false,
        absent: false,
        forbidden: false,
        message: '',
      }));
    } catch (failure) {
      if (failure instanceof CampaignApiError && failure.status === 403) {
        reloadPermissions();
        updateOperation(ref, current => ({
          ref,
          origin,
          busy: false,
          blocked: current?.blocked ?? false,
          absent: false,
          forbidden: true,
          error: failure,
          message: 'Удаление не выполнено: доступ изменился.',
        }));
      } else if (failure instanceof CampaignApiError && failure.problem.code === 'view_in_use') {
        updateOperation(ref, current => ({
          ref,
          origin,
          busy: false,
          blocked: false,
          absent: false,
          forbidden: false,
          error: failure,
          message: 'Отображение выбрано назначением по умолчанию. Удаление отклонено; назначение не изменено. Измените назначение отдельно.',
        }));
      } else {
        const apiError = failure instanceof CampaignApiError ? failure : undefined;
        const needsReconcile = !apiError || apiError.status === 0 || apiError.status === 404 || apiError.status === 409 || apiError.unknownOutcome || apiError.status === 502 || apiError.status === 504 || apiError.problem.code === 'deletion_outcome_unknown';
        let message = 'Удаление не выполнено. Отображение и его назначения не изменены.';
        if (apiError?.status === 404) message = 'Отображение сейчас отсутствует или недоступно. Нельзя подтвердить, связано ли это с текущим запросом. Перечитайте состояние; повторное удаление заблокировано.';
        else if (apiError?.unknownOutcome || apiError?.status === 0 || apiError?.status === 502 || apiError?.status === 504 || apiError?.problem.code === 'deletion_outcome_unknown') message = 'Результат удаления неизвестен. Перечитайте отображение; повторное удаление заблокировано.';
        else if (apiError?.status === 409 && apiError.problem.code === 'revision_conflict') message = 'Отображение изменилось после загрузки. Перечитайте его перед новым подтверждением; повторное удаление заблокировано.';
        else if (apiError?.status === 409) message = 'Удаление отклонено из-за конфликта. Перечитайте отображение; повторное удаление заблокировано.';
        updateOperation(ref, current => ({
          ref,
          origin,
          busy: false,
          blocked: needsReconcile,
          absent: apiError?.status === 404,
          forbidden: false,
          error: failure,
          message,
        }));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, canRequest, directory, reloadPermissions, updateOperation]);

  const confirmPending = () => {
    const target = pending;
    setPending(undefined);
    if (target) void execute(target);
  };

  const reconcile = useCallback(async (ref: ViewDeletionRef) => {
    const current = operation(ref);
    if (!current?.blocked || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    updateOperation(ref, state => ({
      ref: state?.ref ?? ref,
      origin: state?.origin ?? current.origin,
      busy: true,
      blocked: true,
      absent: state?.absent ?? false,
      forbidden: state?.forbidden ?? false,
      message: state?.message ?? '',
    }));
    try {
      const latest = await api.getView(ref.campaignId, ref.viewId);
      directory?.accept(latest);
      const activeEditor = editor.current;
      if (activeEditor?.ref.campaignId === ref.campaignId && activeEditor.ref.viewId === ref.viewId) activeEditor.onRevisionRead(latest);
      const nextRef = { ...ref, metadataRevision: latest.metadataRevision, name: latest.name };
      updateOperation(ref, state => ({
        ref: nextRef,
        origin: state?.origin ?? current.origin,
        busy: false,
        blocked: false,
        absent: false,
        forbidden: false,
        message: 'Отображение найдено. Черновики сохранены; для удаления подтвердите действие заново.',
      }));
    } catch (failure) {
      if (failure instanceof CampaignApiError && failure.status === 403) reloadPermissions();
      updateOperation(ref, state => ({
        ref: state?.ref ?? ref,
        origin: state?.origin ?? current.origin,
        busy: false,
        blocked: true,
        absent: failure instanceof CampaignApiError && failure.status === 404,
        forbidden: failure instanceof CampaignApiError && failure.status === 403,
        error: failure,
        recoveryError: failure,
        message: failure instanceof CampaignApiError && failure.status === 404
          ? 'Отображение сейчас отсутствует или недоступно. Результат исходного запроса не подтверждён; обновите список.'
          : state?.message ?? '',
      }));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, directory, operation, reloadPermissions, updateOperation]);

  const refreshDirectory = useCallback(() => directory?.reload(), [directory]);
  const controller: ViewDeletionController = {
    canRequest,
    request,
    operation,
    latest,
    isBusy,
    reportEditor,
    unregisterEditor,
    reconcile: ref => { void reconcile(ref); },
    refreshDirectory,
    confirmed,
  };
  const activePending = pending && pending.ref.campaignId === campaignId ? pending : undefined;
  return <ViewDeletionContext.Provider value={controller}>
    {children}
    <ConfirmationDialog
      isOpen={Boolean(activePending)}
      title={`Удалить сохранённое отображение «${activePending?.ref.name ?? ''}»?`}
      confirmLabel="Удалить отображение"
      disabled={busy}
      onConfirm={confirmPending}
      onCancel={() => setPending(undefined)}
    >
      {activePending?.warning ?? ''}
    </ConfirmationDialog>
  </ViewDeletionContext.Provider>;
};

export const ViewDeletionProvider: React.FC<PropsWithChildren<{ campaignId: number }>> = ({ campaignId, children }) => {
  const { api } = useWorkspace();
  const { permissions, permissionsLoading, mode, reloadPermissions } = useCampaignWorkspace();
  const directory = useViewDirectory();
  return <ViewDeletionOwner
    campaignId={campaignId}
    api={api}
    canWrite={permissions.canWrite}
    permissionsLoading={Boolean(permissionsLoading)}
    mode={mode}
    reloadPermissions={reloadPermissions}
    directory={directory}
  >
    {children}
  </ViewDeletionOwner>;
};

export const ViewDeletionFallbackProvider: React.FC<PropsWithChildren<{
  campaignId: number;
  canWrite: boolean;
  permissionsLoading: boolean;
  reloadPermissions: () => void;
}>> = ({ campaignId, canWrite, permissionsLoading, reloadPermissions, children }) => {
  const { api } = useWorkspace();
  return <ViewDeletionOwner
    campaignId={campaignId}
    api={api}
    canWrite={canWrite}
    permissionsLoading={permissionsLoading}
    mode="gm"
    reloadPermissions={reloadPermissions}
  >
    {children}
  </ViewDeletionOwner>;
};

export const useViewDeletion = () => {
  const controller = useContext(ViewDeletionContext);
  if (!controller) throw new Error('useViewDeletion requires ViewDeletionProvider');
  return controller;
};

export const useOptionalViewDeletion = () => useContext(ViewDeletionContext);

export const ViewDeletionFeedback: React.FC<{ target?: ViewDeletionRef; origin: ViewDeletionOrigin }> = ({ target, origin }) => {
  const controller = useViewDeletion();
  const operation = target ? controller.operation(target, origin) : controller.latest(origin);
  if (!operation || operation.busy || (!operation.message && !operation.error && !operation.recoveryError)) return null;
  const ref = target ?? operation.ref;
  return <>
    {operation.recoveryError && <ApiError error={operation.recoveryError} />}
    {operation.message && <Notification kind={operation.blocked || operation.forbidden ? 'warning' : 'info'} eventKey={operation.message}>{operation.message}</Notification>}
    {operation.blocked && <div>
      {operation.absent && <Button type="button" variant="secondary" onClick={controller.refreshDirectory}>Обновить список отображений</Button>}
      <Button type="button" variant="secondary" onClick={() => controller.reconcile(ref)}>Перечитать отображение</Button>
    </div>}
  </>;
};

export const ViewDeletionRouteAdapter: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const controller = useViewDeletion();
  const { path, navigate } = useWorkspace();
  const accepted = useAcceptedLocation();
  const handled = useRef(0);
  useEffect(() => {
    const event = controller.confirmed;
    if (!event || handled.current === event.id) return;
    handled.current = event.id;
    if (event.ref.campaignId !== campaignId) return;
    const activePath = path(viewPath(event.ref.campaignId, event.ref.viewId));
    if (accepted.pathname.replace(/\/+$/, '') !== activePath.replace(/\/+$/, '')) return;
    navigate(path(viewCollectionPath(event.ref.campaignId)), { replace: true });
  }, [accepted.pathname, campaignId, controller.confirmed, navigate, path]);
  return null;
};
