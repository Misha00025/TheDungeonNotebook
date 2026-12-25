import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, Notification, StatePanel } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import type { CatalogGroupsEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import type { Revision } from './types';

export type CatalogDeletionRef = { campaignId: number; kind: CatalogKind; entryId: string };
export type ConfirmedCatalogDeletion = { id: number; scope: string; ref: CatalogDeletionRef };
export type ReconciledCatalogDeletion = {
  id: number;
  scope: string;
  kind: CatalogKind;
  entries: CatalogMetadata[];
  groups: CatalogGroupsEnvelope;
};

type PendingDeletion = {
  ref: CatalogDeletionRef;
  name: string;
  revision: Revision;
  canDelete: () => boolean;
  scope: string;
};
type CatalogDeletionValue = {
  scope: string;
  busy: boolean;
  blockedKind?: CatalogKind;
  request: (ref: CatalogDeletionRef, name: string, revision: Revision, canDelete: () => boolean) => void;
  registerOpenGuard: (ref: CatalogDeletionRef, guard: () => boolean) => () => void;
  confirmed?: ConfirmedCatalogDeletion;
  reconciled?: ReconciledCatalogDeletion;
};

const CatalogDeletionContext = createContext<CatalogDeletionValue | null>(null);
const refKey = (ref: CatalogDeletionRef) => `${ref.campaignId}:${ref.kind}:${ref.entryId}`;

export const CatalogDeletionProvider: React.FC<{
  campaignId: number;
  scope: string;
  reloadPermissions: () => void;
  children: ReactNode;
}> = ({ campaignId, scope, reloadPermissions, children }) => {
  const { api } = useWorkspace();
  const [pending, setPending] = useState<PendingDeletion | undefined>(undefined);
  const pendingRef = useRef<PendingDeletion | undefined>(undefined);
  const failedRef = useRef<PendingDeletion | undefined>(undefined);
  const [blockedKind, setBlockedKind] = useState<CatalogKind>();
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const guards = useRef(new Map<string, () => boolean>());
  const mounted = useRef(false);
  const sequence = useRef(0);
  const [confirmed, setConfirmed] = useState<ConfirmedCatalogDeletion>();
  const [reconciled, setReconciled] = useState<ReconciledCatalogDeletion>();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingRef.current = undefined;
      failedRef.current = undefined;
      guards.current.clear();
    };
  }, []);

  useEffect(() => {
    pendingRef.current = undefined;
    failedRef.current = undefined;
    setPending(undefined);
    setBlockedKind(undefined);
    setFailure(undefined);
    guards.current.clear();
  }, [scope]);

  const registerOpenGuard = useCallback((ref: CatalogDeletionRef, guard: () => boolean) => {
    const key = refKey(ref);
    guards.current.set(key, guard);
    return () => {
      if (guards.current.get(key) === guard) guards.current.delete(key);
    };
  }, []);

  const request = useCallback((ref: CatalogDeletionRef, name: string, revision: Revision, canDelete: () => boolean) => {
    if (ref.campaignId !== campaignId || busy || blockedKind === ref.kind || pendingRef.current || !canDelete()) return;
    const guard = guards.current.get(refKey(ref));
    if (guard && !guard()) {
      setFailure(new Error('Сначала завершите сохранение или восстановление открытой записи.'));
      return;
    }
    const intent = { ref, name, revision, canDelete, scope };
    pendingRef.current = intent;
    setPending(intent);
    setFailure(undefined);
  }, [blockedKind, busy, campaignId, scope]);

  const confirm = useCallback(async () => {
    const intent = pendingRef.current;
    if (!intent || intent.scope !== scope || intent.ref.campaignId !== campaignId || busy || !intent.canDelete()) {
      pendingRef.current = undefined;
      setPending(undefined);
      return;
    }
    pendingRef.current = undefined;
    setPending(undefined);
    setBusy(true);
    setFailure(undefined);
    try {
      await api.deleteCatalogDefinition(intent.ref.campaignId, intent.ref.kind, intent.ref.entryId, intent.revision);
      if (!mounted.current) return;
      setBlockedKind(undefined);
      setConfirmed({ id: ++sequence.current, scope, ref: intent.ref });
      failedRef.current = undefined;
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      setBlockedKind(intent.ref.kind);
      setFailure(error);
      failedRef.current = intent;
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [api, busy, campaignId, reloadPermissions, scope]);

  const reconcile = useCallback(async () => {
    const intent = failedRef.current;
    const ref = intent?.ref;
    if (!ref || checking || busy) return;
    setChecking(true);
    try {
      const [entries, groups] = await Promise.all([
        api.listCatalog(ref.campaignId, ref.kind),
        api.getCatalogGroups(ref.campaignId, ref.kind),
      ]);
      if (!mounted.current) return;
      setReconciled({ id: ++sequence.current, scope, kind: ref.kind, entries, groups });
      setBlockedKind(undefined);
      setFailure(undefined);
      failedRef.current = undefined;
    } catch (error) {
      if (mounted.current) {
        if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
        setFailure(error);
      }
    } finally {
      if (mounted.current) setChecking(false);
    }
  }, [api, busy, checking, reloadPermissions, scope]);

  const value = React.useMemo(() => ({ scope, busy, blockedKind, request, registerOpenGuard, confirmed, reconciled }), [scope, busy, blockedKind, request, registerOpenGuard, confirmed, reconciled]);
  return <CatalogDeletionContext.Provider value={value}>
    <>
    {children}
    {blockedKind && <StatePanel kind="info" actions={<ActionRow>
      <Button type="button" size="small" disabled={checking || busy} onClick={() => void reconcile()}>
        {checking ? 'Проверка…' : 'Перечитать каталог и группы'}
      </Button>
    </ActionRow>}>
      <>
      Результат удаления не подтверждён. Каталог может быть устаревшим; проверьте актуальные данные перед продолжением.
      {failure && <Notification kind="error" eventKey={failure}>Не удалось подтвердить удаление или перечитать каталог.</Notification>}
      </>
    </StatePanel>}
    {!blockedKind && failure && <StatePanel kind="error">{failure instanceof CampaignApiError
      ? 'Не удалось удалить определение.'
      : 'Удаление недоступно, пока открытая запись сохраняется или восстанавливается.'}</StatePanel>}
    <ConfirmationDialog
      isOpen={Boolean(pending && pending.scope === scope)}
      decisionIdentity={pending}
      title={`Удалить определение ${pending?.ref.kind === 'Item' ? 'предмет' : 'навык'} «${pending?.name ?? ''}»?`}
      confirmLabel="Удалить"
      disabled={busy}
      onConfirm={() => void confirm()}
      onCancel={() => { pendingRef.current = undefined; setPending(undefined); }}
    >
      Все экземпляры этого определения у персонажей и их локальные значения будут удалены; сами группы сохранятся.
    </ConfirmationDialog>
    </>
  </CatalogDeletionContext.Provider>;
};

export const useCatalogDeletion = () => {
  const value = useContext(CatalogDeletionContext);
  if (!value) throw new Error('useCatalogDeletion requires CatalogDeletionProvider');
  return value;
};

export const useOptionalCatalogDeletion = () => useContext(CatalogDeletionContext);
