import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, StatePanel } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import type { CharacterMetadata, Revision } from './types';

export type CharacterDeletionRef = { campaignId: number; characterId: string };
export type ConfirmedCharacterDeletion = { id: number; scope: string; ref: CharacterDeletionRef };
type OpenCharacterState = { busy: boolean; hasDrafts: boolean };
type OpenCharacterGuard = { read: () => OpenCharacterState; onConfirmed: () => void };
type PendingCharacterDeletion = {
  ref: CharacterDeletionRef;
  name: string;
  revision: Revision;
  canDelete: () => boolean;
  warnedAboutDrafts: boolean;
  scope: string;
};
type CharacterDeletionValue = {
  scope: string;
  busyFor: (ref: CharacterDeletionRef) => boolean;
  blockedRef?: CharacterDeletionRef;
  confirmed?: ConfirmedCharacterDeletion;
  registerOpenGuard: (ref: CharacterDeletionRef, read: () => OpenCharacterState, onConfirmed: () => void) => () => void;
  request: (ref: CharacterDeletionRef, canDelete: () => boolean) => void;
};

const CharacterDeletionContext = createContext<CharacterDeletionValue | null>(null);
const refKey = (ref: CharacterDeletionRef) => `${ref.campaignId}:${ref.characterId}`;
const sameRef = (left: CharacterDeletionRef, right: CharacterDeletionRef) =>
  left.campaignId === right.campaignId && left.characterId === right.characterId;

export const CharacterDeletionProvider: React.FC<{
  campaignId: number;
  scope: string;
  reloadPermissions: () => void;
  children: ReactNode;
}> = ({ campaignId, scope, reloadPermissions, children }) => {
  const { api } = useWorkspace();
  const [pending, setPending] = useState<PendingCharacterDeletion | undefined>(undefined);
  const pendingRef = useRef<PendingCharacterDeletion | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [busyTarget, setBusyTarget] = useState<CharacterDeletionRef | undefined>(undefined);
  const busyTargetRef = useRef<CharacterDeletionRef | undefined>(undefined);
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);
  const [blockedRefState, setBlockedRefState] = useState<CharacterDeletionRef | undefined>(undefined);
  const blockedRef = useRef<CharacterDeletionRef | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>();
  const [status, setStatus] = useState('');
  const [confirmed, setConfirmed] = useState<ConfirmedCharacterDeletion>();
  const sequence = useRef(0);
  const guards = useRef(new Map<string, OpenCharacterGuard>());
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingRef.current = undefined;
      busyRef.current = false;
      busyTargetRef.current = undefined;
      checkingRef.current = false;
      guards.current.clear();
    };
  }, []);

  useEffect(() => {
    pendingRef.current = undefined;
    blockedRef.current = undefined;
    setPending(undefined);
    setBlockedRefState(undefined);
    setFailure(undefined);
    setStatus('');
    guards.current.clear();
  }, [scope]);

  const registerOpenGuard = useCallback((
    ref: CharacterDeletionRef,
    read: () => OpenCharacterState,
    onConfirmed: () => void,
  ) => {
    const key = refKey(ref);
    const guard = { read, onConfirmed };
    guards.current.set(key, guard);
    return () => {
      if (guards.current.get(key) === guard) guards.current.delete(key);
    };
  }, []);

  const request = useCallback((ref: CharacterDeletionRef, canDelete: () => boolean) => {
    if (ref.campaignId !== campaignId || busyRef.current || checkingRef.current || pendingRef.current || !canDelete()) return;
    if (blockedRef.current) return;
    const activeGuard = guards.current.get(refKey(ref));
    if (activeGuard?.read().busy) {
      setFailure(new Error('Дождитесь завершения текущего сохранения или чтения листа.'));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setStatus('Проверяем актуальные данные персонажа…');
    busyTargetRef.current = ref;
    setBusyTarget(ref);
    void api.getCharacter(ref.campaignId, ref.characterId).then(metadata => {
      if (!mounted.current || !canDelete()) return;
      if (metadata.id !== ref.characterId) {
        setFailure(new Error('Не удалось подтвердить идентификатор персонажа.'));
        setStatus('');
        return;
      }
      const currentGuard = guards.current.get(refKey(ref));
      const openState = currentGuard?.read();
      if (openState?.busy) {
        setFailure(new Error('Дождитесь завершения текущего сохранения или чтения листа.'));
        setStatus('');
        return;
      }
      const intent: PendingCharacterDeletion = {
        ref,
        name: metadata.name,
        revision: metadata.metadataRevision,
        canDelete,
        warnedAboutDrafts: Boolean(openState?.hasDrafts),
        scope,
      };
      pendingRef.current = intent;
      setPending(intent);
      setFailure(undefined);
      setStatus('');
    }).catch(error => {
      if (!mounted.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      setFailure(error);
      setStatus(error instanceof CampaignApiError && error.status === 404
        ? 'Персонаж недоступен или не найден. Удаление не подтверждено.'
        : 'Не удалось прочитать актуальные данные персонажа. Удаление не выполнялось.');
    }).finally(() => {
      busyRef.current = false;
      busyTargetRef.current = undefined;
      if (mounted.current) { setBusy(false); setBusyTarget(undefined); }
    });
  }, [api, campaignId, reloadPermissions, scope]);

  const confirm = useCallback(async () => {
    const intent = pendingRef.current;
    if (!intent || intent.scope !== scope || intent.ref.campaignId !== campaignId || busyRef.current || !intent.canDelete()) {
      pendingRef.current = undefined;
      setPending(undefined);
      return;
    }
    const activeGuard = guards.current.get(refKey(intent.ref));
    const openState = activeGuard?.read();
    if (openState?.busy) {
      pendingRef.current = undefined;
      setPending(undefined);
      setFailure(new Error('Дождитесь завершения текущего сохранения или чтения листа.'));
      return;
    }
    if (openState?.hasDrafts && !intent.warnedAboutDrafts) {
      const warnedIntent = { ...intent, warnedAboutDrafts: true };
      pendingRef.current = warnedIntent;
      setPending(warnedIntent);
      return;
    }

    pendingRef.current = undefined;
    setPending(undefined);
    busyRef.current = true;
    setBusy(true);
    busyTargetRef.current = intent.ref;
    setBusyTarget(intent.ref);
    setFailure(undefined);
    setStatus('Удаляем персонажа…');
    try {
      await api.deleteCharacter(intent.ref.campaignId, intent.ref.characterId, intent.revision);
      if (!mounted.current) return;
      guards.current.get(refKey(intent.ref))?.onConfirmed();
      blockedRef.current = undefined;
      setBlockedRefState(undefined);
      setStatus('');
      setConfirmed({ id: ++sequence.current, scope, ref: intent.ref });
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      blockedRef.current = intent.ref;
      setBlockedRefState(intent.ref);
      setFailure(error);
      setStatus(error instanceof CampaignApiError && error.status === 403
        ? 'Недостаточно прав для удаления. Права обновляются; результат удаления не подтверждён.'
        : 'Результат удаления не подтверждён. Проверьте актуальное состояние персонажа перед новым действием.');
    } finally {
      busyRef.current = false;
      busyTargetRef.current = undefined;
      if (mounted.current) { setBusy(false); setBusyTarget(undefined); }
    }
  }, [api, campaignId, reloadPermissions, scope]);

  const reconcile = useCallback(async () => {
    const ref = blockedRef.current;
    if (!ref || checkingRef.current || busyRef.current) return;
    checkingRef.current = true;
    busyTargetRef.current = ref;
    setBusyTarget(ref);
    setChecking(true);
    setFailure(undefined);
    setStatus('Проверяем актуальное состояние персонажа…');
    try {
      const fresh: CharacterMetadata = await api.getCharacter(ref.campaignId, ref.characterId);
      if (!mounted.current) return;
      if (fresh.id !== ref.characterId) throw new Error('Не удалось подтвердить идентификатор персонажа.');
      blockedRef.current = undefined;
      setBlockedRefState(undefined);
      setFailure(undefined);
      setStatus('Персонаж найден; актуальные данные перечитаны. Для удаления потребуется новое подтверждение.');
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
      setFailure(error);
      setStatus(error instanceof CampaignApiError && error.status === 404
        ? 'Персонаж не найден, но результат удаления не считается подтверждённым. Лист и адрес не изменены.'
        : 'Не удалось проверить персонажа. Удаление остаётся заблокированным; повторите только проверку.');
    } finally {
      checkingRef.current = false;
      busyTargetRef.current = undefined;
      if (mounted.current) { setChecking(false); setBusyTarget(undefined); }
    }
  }, [api, reloadPermissions]);

  const busyFor = useCallback((ref: CharacterDeletionRef) => Boolean(busyTargetRef.current && sameRef(busyTargetRef.current, ref)), []);
  const value = React.useMemo(() => ({
    scope,
    busyFor,
    blockedRef: blockedRefState,
    confirmed,
    registerOpenGuard,
    request,
  }), [scope, busyFor, blockedRefState, confirmed, registerOpenGuard, request]);
  return <CharacterDeletionContext.Provider value={value}>
    <>
    {children}
    {(status || failure || blockedRefState) && <StatePanel
      kind={failure ? 'error' : 'info'}
      actions={blockedRefState ? <ActionRow>
        <Button type="button" size="small" disabled={checking || busy} onClick={() => void reconcile()}>
          {checking ? 'Проверка…' : 'Проверить состояние'}
        </Button>
      </ActionRow> : undefined}
    >
      {status || 'Операция с персонажем не подтверждена.'}
    </StatePanel>}
    <ConfirmationDialog
      isOpen={Boolean(pending && pending.scope === scope)}
      decisionIdentity={pending}
      title={`Удалить персонажа «${pending?.name ?? ''}»?`}
      confirmLabel="Удалить персонажа"
      disabled={busy}
      onConfirm={() => void confirm()}
      onCancel={() => { pendingRef.current = undefined; setPending(undefined); }}
    >
      <>
      Удалить лист, личные данные, назначения, экземпляры предметов и навыков и локальные данные? Общие определения и другие персонажи сохранятся.
      {pending?.warnedAboutDrafts && <p>Черновики открытого листа будут потеряны.</p>}
      </>
    </ConfirmationDialog>
    </>
  </CharacterDeletionContext.Provider>;
};

export const useCharacterDeletion = () => {
  const value = useContext(CharacterDeletionContext);
  if (!value) throw new Error('useCharacterDeletion requires CharacterDeletionProvider');
  return value;
};

export const useOptionalCharacterDeletion = () => useContext(CharacterDeletionContext);
