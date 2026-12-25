import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, StatePanel } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import type { Revision, WorldMaterial } from './types';
import { materialLabels } from './materialLabels';
import { sameWorldMaterialRef } from './WorldMaterialRef';
import type { WorldMaterialRef } from './WorldMaterialRef';

export type ConfirmedWorldMaterialDeletion = {
  id: number;
  scope: string;
  ref: WorldMaterialRef;
};

export type WorldMaterialDeletionStatus = {
  ref: WorldMaterialRef;
  busy: boolean;
  blocked: boolean;
  failure?: unknown;
  checkFailure?: unknown;
  verified: boolean;
  checking: boolean;
  missing: boolean;
};

export type WorldMaterialDeletionRequest = {
  ref: WorldMaterialRef;
  title: string;
  label: string;
  revision: Revision;
  canDelete: () => boolean;
  onConfirmed?: () => void;
  onLatest?: (material: WorldMaterial) => void;
};

type PendingWorldMaterialDeletion = WorldMaterialDeletionRequest & { scope: string };
type WorldMaterialDeletionContextValue = {
  statusFor: (ref: WorldMaterialRef) => WorldMaterialDeletionStatus | undefined;
  request: (request: WorldMaterialDeletionRequest) => void;
  observe: (ref: WorldMaterialRef, onLatest: (material: WorldMaterial) => void) => () => void;
  cancel: (ref: WorldMaterialRef) => void;
  check: (ref: WorldMaterialRef) => void;
  registerOpenRequest: (ref: WorldMaterialRef, callback: () => void) => () => void;
  requestEntry: (ref: WorldMaterialRef, label: string, canDelete: () => boolean) => void;
  confirmed?: ConfirmedWorldMaterialDeletion;
};

const WorldMaterialDeletionContext = createContext<WorldMaterialDeletionContextValue | null>(null);

const refKey = (ref: WorldMaterialRef) => `${ref.campaignId}:${ref.kind}:${ref.materialId}`;

export const isRecoverableWorldMaterialWrite = (error: unknown) => error instanceof CampaignApiError
  && (error.conflict || error.unknownOutcome || error.status === 0);
export const isWorldMaterialNotFound = (error: unknown) => error instanceof CampaignApiError && error.status === 404;

export const WorldMaterialDeletionProvider: React.FC<{
  campaignId: number;
  scope: string;
  reloadPermissions: () => void;
  children: ReactNode;
}> = ({ campaignId, scope, reloadPermissions, children }) => {
  const { api } = useWorkspace();
  const [pending, setPending] = useState<PendingWorldMaterialDeletion | undefined>(undefined);
  const pendingRef = useRef<PendingWorldMaterialDeletion | undefined>(undefined);
  const [status, setStatus] = useState<WorldMaterialDeletionStatus>();
  const [confirmed, setConfirmed] = useState<ConfirmedWorldMaterialDeletion>();
  const confirmedSequence = useRef(0);
  const busyRef = useRef(false);
  const checkBusyRef = useRef(false);
  const callbacksRef = useRef(new Map<string, (material: WorldMaterial) => void>());
  const openRequestsRef = useRef(new Map<string, () => void>());
  const entryReadsRef = useRef(new Set<string>());
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingRef.current = undefined;
      busyRef.current = false;
      checkBusyRef.current = false;
      callbacksRef.current.clear();
      openRequestsRef.current.clear();
      entryReadsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    pendingRef.current = undefined;
    setPending(undefined);
    setStatus(undefined);
    setConfirmed(undefined);
    busyRef.current = false;
    checkBusyRef.current = false;
    callbacksRef.current.clear();
    openRequestsRef.current.clear();
    entryReadsRef.current.clear();
  }, [scope]);

  const statusFor = useCallback((ref: WorldMaterialRef) =>
    status && sameWorldMaterialRef(status.ref, ref) ? status : undefined, [status]);

  const updateStatus = useCallback((ref: WorldMaterialRef, update: Partial<WorldMaterialDeletionStatus>) => {
    setStatus(current => ({
      ref,
      busy: false,
      blocked: false,
      verified: false,
      checking: false,
      missing: false,
      ...(current && sameWorldMaterialRef(current.ref, ref) ? current : {}),
      ...update,
    }));
  }, []);

  const request = useCallback((requestOptions: WorldMaterialDeletionRequest) => {
    if (requestOptions.ref.campaignId !== campaignId || busyRef.current || pendingRef.current || !requestOptions.canDelete()) return;
    if (requestOptions.onLatest) callbacksRef.current.set(refKey(requestOptions.ref), requestOptions.onLatest);
    const intent = { ...requestOptions, scope };
    pendingRef.current = intent;
    setPending(intent);
    updateStatus(requestOptions.ref, {
      busy: false,
      blocked: false,
      failure: undefined,
      checkFailure: undefined,
      verified: false,
      checking: false,
      missing: false,
    });
  }, [campaignId, scope, updateStatus]);

  const observe = useCallback((ref: WorldMaterialRef, onLatest: (material: WorldMaterial) => void) => {
    const key = refKey(ref);
    callbacksRef.current.set(key, onLatest);
    return () => {
      if (callbacksRef.current.get(key) === onLatest) callbacksRef.current.delete(key);
    };
  }, []);

  const registerOpenRequest = useCallback((ref: WorldMaterialRef, callback: () => void) => {
    const key = refKey(ref);
    openRequestsRef.current.set(key, callback);
    return () => {
      if (openRequestsRef.current.get(key) === callback) openRequestsRef.current.delete(key);
    };
  }, []);

  const requestEntry = useCallback((ref: WorldMaterialRef, label: string, canDelete: () => boolean) => {
    const key = refKey(ref);
    if (ref.campaignId !== campaignId || busyRef.current || pendingRef.current || entryReadsRef.current.has(key) || !canDelete()) return;
    const openRequest = openRequestsRef.current.get(refKey(ref));
    if (openRequest) {
      openRequest();
      return;
    }
    entryReadsRef.current.add(key);
    void api.getMaterial(ref.campaignId, ref.kind, ref.materialId).then(material => {
      if (!mountedRef.current || !canDelete()) return;
      request({
        ref,
        title: material.title,
        label,
        revision: material.metadataRevision,
        canDelete,
      });
    }).catch(error => {
      if (!mountedRef.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      updateStatus(ref, {
        blocked: isRecoverableWorldMaterialWrite(error) || isWorldMaterialNotFound(error),
        failure: error,
        missing: isWorldMaterialNotFound(error),
      });
    }).finally(() => entryReadsRef.current.delete(key));
  }, [api, campaignId, reloadPermissions, request, updateStatus]);

  const cancel = useCallback((ref: WorldMaterialRef) => {
    const current = pendingRef.current;
    if (current && sameWorldMaterialRef(current.ref, ref)) {
      pendingRef.current = undefined;
      setPending(undefined);
    }
    callbacksRef.current.delete(refKey(ref));
    openRequestsRef.current.delete(refKey(ref));
  }, []);

  const confirm = useCallback(async () => {
    const intent = pendingRef.current;
    if (!intent || intent.scope !== scope || intent.ref.campaignId !== campaignId || busyRef.current || !intent.canDelete()) {
      pendingRef.current = undefined;
      setPending(undefined);
      return;
    }
    pendingRef.current = undefined;
    setPending(undefined);
    busyRef.current = true;
    updateStatus(intent.ref, { busy: true, failure: undefined, missing: false, verified: false });
    try {
      await api.deleteMaterial(intent.ref.campaignId, intent.ref.kind, intent.ref.materialId, intent.revision);
      if (!mountedRef.current) return;
      intent.onConfirmed?.();
      const event = { id: ++confirmedSequence.current, scope, ref: intent.ref };
      setConfirmed(event);
      updateStatus(intent.ref, { busy: false, blocked: false, failure: undefined, missing: false });
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      updateStatus(intent.ref, {
        busy: false,
        blocked: isRecoverableWorldMaterialWrite(error) || isWorldMaterialNotFound(error),
        failure: error,
        missing: isWorldMaterialNotFound(error),
        verified: false,
      });
    } finally {
      busyRef.current = false;
    }
  }, [api, campaignId, reloadPermissions, scope, updateStatus]);

  const check = useCallback((ref: WorldMaterialRef) => {
    if (ref.campaignId !== campaignId || checkBusyRef.current || !status || !sameWorldMaterialRef(status.ref, ref) || !status.blocked) return;
    checkBusyRef.current = true;
    updateStatus(ref, { checking: true, checkFailure: undefined, missing: false, verified: false });
    void api.getMaterial(ref.campaignId, ref.kind, ref.materialId)
      .then(material => {
        if (!mountedRef.current) return;
        setStatus(current => current && sameWorldMaterialRef(current.ref, ref)
          ? { ...current, blocked: false, failure: undefined, checkFailure: undefined, missing: false, verified: true, checking: false }
          : current);
        callbacksRef.current.get(refKey(ref))?.(material);
      })
      .catch(error => {
        if (!mountedRef.current) return;
        if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
        setStatus(current => current && sameWorldMaterialRef(current.ref, ref)
          ? {
            ...current,
            blocked: isWorldMaterialNotFound(error) ? true : current.blocked,
            checkFailure: isWorldMaterialNotFound(error) ? undefined : error,
            missing: isWorldMaterialNotFound(error),
            checking: false,
          }
          : current);
      })
      .finally(() => { checkBusyRef.current = false; });
  }, [api, campaignId, reloadPermissions, status, updateStatus]);

  const value = React.useMemo<WorldMaterialDeletionContextValue>(() => ({
    statusFor,
    request,
    observe,
    cancel,
    check,
    registerOpenRequest,
    requestEntry,
    confirmed,
  }), [statusFor, request, observe, cancel, check, registerOpenRequest, requestEntry, confirmed]);

  return <WorldMaterialDeletionContext.Provider value={value}>
    <>
      {children}
      {status?.blocked && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={status.checking} onClick={() => check(status.ref)}>Проверить данные</Button>
      </ActionRow>}>
        <>
          Результат удаления не подтверждён. {materialLabels[status.ref.kind].createLabel} не считается удалённым; повторное удаление заблокировано до проверки.
          {status.missing && <StatePanel kind="empty">{materialLabels[status.ref.kind].createLabel} недоступно или не найдено</StatePanel>}
          {status.checkFailure && !isWorldMaterialNotFound(status.checkFailure) && <StatePanel kind="error">Не удалось проверить актуальные данные.</StatePanel>}
        </>
      </StatePanel>}
      {status?.failure && !status.blocked && <StatePanel kind="error">
        Не удалось проверить возможность удаления материала. {status.failure instanceof CampaignApiError && status.failure.status === 403 ? 'Права обновлены; повторите действие после проверки доступа.' : 'Попробуйте ещё раз.'}
      </StatePanel>}
      <ConfirmationDialog
        isOpen={Boolean(pending && pending.scope === scope)}
        decisionIdentity={pending}
        title={`Подтверждение удаления: ${pending?.label ?? ''}`}
        confirmLabel="Удалить"
        disabled={Boolean(status?.busy)}
        onConfirm={() => { void confirm(); }}
        onCancel={() => {
          pendingRef.current = undefined;
          setPending(undefined);
        }}
      >
        Удалить {pending?.label ?? ''} «{pending?.title ?? ''}»?
      </ConfirmationDialog>
    </>
  </WorldMaterialDeletionContext.Provider>;
};

export const useWorldMaterialDeletion = () => {
  const value = useContext(WorldMaterialDeletionContext);
  if (!value) throw new Error('useWorldMaterialDeletion requires WorldMaterialDeletionProvider');
  return value;
};
