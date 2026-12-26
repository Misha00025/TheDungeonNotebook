import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { createPortal } from 'react-dom';
import { IconButton, NavigationIcon, OpenMaterialsList, PageHeader } from '@tdn/shared';
import type { DockPlacement } from '@tdn/shared';
import { WorkTabs } from './WorkTabs';
import type { WorkTabsCommand, WorkTabsState } from './WorkTabs';
import { workTabsActiveKey } from './WorkTabs';
import { reduceWorkTabs } from './WorkTabs';
import { DirtyScopeProvider, useAcceptedLocation, useDirtyScopeLookup, useWorkspace } from './Workspace';
import { useConfirmation } from './useConfirmation';
import { requestGuardedPageExit } from './CampaignPageExit';
import { WorkspacePage } from './WorkspacePage';
import { PlayerMaterialDetailFrame } from './PlayerMaterialDetailFrame';
import { useCampaignHostFocus, useCampaignPortalTarget } from './CampaignPortalTarget';
import type { MaterialDetailHost } from './MaterialDetailPage';
import { hasWorkspaceEditIntent, isWorkspaceEditablePageRequest, workspacePageKey, workspacePageTitle, isWorkspacePageRequestAllowed } from './WorkspacePageRequest';
import type { WorkspaceEditIntentRequest, WorkspaceMode, WorkspacePageRequest } from './WorkspacePageRequest';
import { WorkspaceShowProvider } from './WorkspaceShowContext';
import { createCampaignPageInstance } from './CampaignPage';
import type { CampaignPageExitReason, CampaignPageInstance } from './CampaignPage';
import { isLiveCampaignPageInstance } from './CampaignPageBinding';
import { CampaignModalChrome } from './CampaignModalPage';
import { useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { useCatalogDeletion } from './CatalogDeletion';
import { useCharacterDeletion } from './CharacterDeletion';
import { useViewDeletion } from './ViewDeletion';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useViewDirectory } from './ViewDirectory';
import { restoreWorkspaceLayout, saveWorkspaceLayout } from './WorkspaceLayoutStorage';
import { isResourceLinkHandoff, parseResourceLink, resourceLinkRequest } from '../ResourceLink';
import type { OpenMaterialItem } from '@tdn/shared';
import styles from './WorkspaceDisplay.module.css';

type DisplayState = WorkTabsState<WorkspacePageRequest>;
type PlayerDetail = {
  key: string;
  request: WorkspacePageRequest;
  instance: CampaignPageInstance;
  returnFocus?: HTMLElement | null;
  contentReturnFocus?: HTMLElement | null;
  returnSurface?: HTMLElement | null;
  returnScroll?: LinkedScrollSnapshot;
  contentReturnSurface?: HTMLElement | null;
  contentReturnScroll?: LinkedScrollSnapshot;
};
type LinkedScrollSnapshot = { element: HTMLElement; top: number; left: number };
type FocusRestore = { target: HTMLElement | null; fallback?: HTMLElement | null; scroll?: LinkedScrollSnapshot };
type PlayerLinkedDetailsValue = {
  show: (request: WorkspacePageRequest) => void;
  requestExit: (request: WorkspacePageRequest, instance: CampaignPageInstance, reason: CampaignPageExitReason, canLeave?: () => boolean) => Promise<'stayed' | 'left'>;
  isCurrent: (request: WorkspacePageRequest, instance: CampaignPageInstance) => boolean;
  setReturnSurface: (element: HTMLElement | null) => void;
  resolveTitle: (key: string, title: string) => void;
  current: WorkspacePageRequest | null;
  details: PlayerDetail[];
  hasDetail: boolean;
  section: string;
  reset: (section: string) => void;
};
const PlayerLinkedDetailsContext = createContext<PlayerLinkedDetailsValue | null>(null);

export function usePlayerLinkedDetails() {
  const value = useContext(PlayerLinkedDetailsContext);
  if (!value) throw new Error('usePlayerLinkedDetails requires WorkspaceDisplayProvider');
  return value;
}
export function useWorkspaceDisplay() {
  const value = useContext(WorkspaceDisplayContext);
  if (!value) throw new Error('useWorkspaceDisplay requires WorkspaceDisplayProvider');
  return value;
}

type WorkspaceDisplayContextValue = {
  campaignId: number;
  mode: WorkspaceMode;
  sessionKey: string;
  leaveCampaign: () => void;
  state: DisplayState;
  playerMainRequest: WorkspacePageRequest | null;
  show: (request: WorkspacePageRequest) => void;
  resolveTitle: (key: string, title: string) => void;
  activate: (key: string) => void;
  activateGroup: (groupId: string) => void;
  place: (key: string, targetGroupId: string, placement: DockPlacement, anchor?: { key: string; position: 'before' | 'after' }) => void;
  resize: (splitId: string, ratio: number) => void;
  requestClose: (key: string) => void;
  getPageInstance: (key: string) => CampaignPageInstance | undefined;
  requestPageExit: (key: string, instance: CampaignPageInstance, reason: CampaignPageExitReason) => Promise<'stayed' | 'left'>;
  isPageInstanceCurrent: (key: string, instance: CampaignPageInstance) => boolean;
  isDirty: (key: string) => boolean;
  requestCloseAll: () => void;
  restoredKeys: Set<string>;
  consumeWorkspaceEditIntent: (request: WorkspaceEditIntentRequest) => void;
};

const WorkspaceDisplayContext = createContext<WorkspaceDisplayContextValue | null>(null);

export type WorkspaceDisplayProviderProps = PropsWithChildren<{
  campaignId: number;
  mode: WorkspaceMode;
  leaveCampaign: () => void;
  onShowWork?: () => void;
  sessionKey?: string;
  resourceHandoff?: unknown;
  onResourceSection?: (section: 'world' | 'reference') => void;
  selectedPlayerSection?: string;
}>;

const emptyState: DisplayState = { tabs: [], tree: null, activeGroupId: null, nextNodeId: 1 };

function openMaterialDescriptor(tab: DisplayState['tabs'][number]): OpenMaterialItem {
  const request = tab.payload;
  switch (request.type) {
    case 'material':
      return {
        id: tab.key,
        title: tab.title,
        context: { locations: 'Локация', organizations: 'Организация', lore: 'Лор', rules: 'Правило' }[request.kind],
        icon: <NavigationIcon name={request.kind === 'rules' || request.kind === 'lore' ? 'document' : 'globe'} />,
      };
    case 'catalog-entry':
      return {
        id: tab.key,
        title: tab.title,
        context: request.kind === 'Item' ? 'Предмет' : 'Навык',
        icon: <NavigationIcon name="archive" />,
      };
    case 'character':
      return { id: tab.key, title: tab.title, context: 'Персонаж', icon: <NavigationIcon name="people" /> };
    case 'bestiary-creature':
      return { id: tab.key, title: tab.title, context: 'Существо', icon: <NavigationIcon name="dragon" /> };
    case 'view':
      return { id: tab.key, title: tab.title, context: 'Отображение', icon: <NavigationIcon name="layout" /> };
    case 'characters':
    case 'player-character-entry':
    case 'members':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="people" /> };
    case 'overview':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="home" /> };
    case 'templates':
    case 'export':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="archive" /> };
    case 'formulas':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="function" /> };
    case 'view-create':
    case 'view-assignments':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="layout" /> };
    case 'settings':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name="settings" /> };
    case 'calendar':
      return { id: tab.key, title: tab.title, context: 'Календарь', icon: <NavigationIcon name="calendar" /> };
    case 'journal':
      return { id: tab.key, title: tab.title, context: 'Задания и обещания', icon: <NavigationIcon name="quest" /> };
    case 'journal-create':
      return { id: tab.key, title: tab.title, context: request.kind === 'quest' ? 'Задание' : 'Обещание', icon: <NavigationIcon name="document" /> };
    case 'journal-record':
      return { id: tab.key, title: tab.title, context: 'Запись журнала', icon: <NavigationIcon name="document" /> };
    case 'journal-statuses':
      return { id: tab.key, title: tab.title, context: 'Управление статусами', icon: <NavigationIcon name="document" /> };
    case 'material-create':
      return { id: tab.key, title: tab.title, icon: <NavigationIcon name={request.kind === 'rules' || request.kind === 'lore' ? 'document' : 'globe'} /> };
  }
}

const tabDirtyScope = (sessionKey: string, campaignId: number, mode: WorkspaceMode, key: string) =>
  ['campaign-workspace', sessionKey, String(campaignId), mode, 'tab', key] as const;

const WorkspaceDisplayController: React.FC<WorkspaceDisplayProviderProps & { resolvedSessionKey: string }> = ({
  campaignId,
  mode,
  leaveCampaign,
  onShowWork,
  children,
  resolvedSessionKey,
  resourceHandoff,
  onResourceSection,
  selectedPlayerSection,
}) => {
  const restoredKeys = useRef<Set<string>>(new Set());
  const [state, setState] = useState<DisplayState>(() => {
    if (mode === 'player') return emptyState;
    const restored = restoreWorkspaceLayout(resolvedSessionKey, campaignId, mode);
    if (restored.found) {
      restoredKeys.current = new Set(restored.state.tabs.map(tab => tab.key));
      return restored.state;
    }
    const landing: WorkspacePageRequest = { type: 'overview' };
    return reduceWorkTabs(emptyState, {
      type: 'open',
      tab: { key: workspacePageKey(campaignId, landing), title: workspacePageTitle(landing), payload: landing },
    });
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [pageInstances] = useState(() => new Map(
    state.tabs.map(tab => [tab.key, createCampaignPageInstance()] as const),
  ));
  const hostLive = useRef(false);
  useLayoutEffect(() => {
    hostLive.current = true;
    stateRef.current.tabs.forEach(tab => {
      if (!pageInstances.has(tab.key)) pageInstances.set(tab.key, createCampaignPageInstance());
    });
    return () => {
      hostLive.current = false;
    };
  }, [pageInstances]);
  const [playerMainRequest, setPlayerMainRequest] = useState<WorkspacePageRequest | null>(() =>
    mode === 'player' ? { type: 'player-character-entry' } : null);
  const playerMainRef = useRef(playerMainRequest);
  playerMainRef.current = playerMainRequest;
  const [playerDetails, setPlayerDetails] = useState<PlayerDetail[]>([]);
  const [playerSection, setPlayerSection] = useState('');
  const playerDetailsRef = useRef(playerDetails);
  playerDetailsRef.current = playerDetails;
  const focusRestoreRef = useRef<FocusRestore | null>(null);
  const returnSurfaceRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const restore = focusRestoreRef.current;
    if (!restore) return;
    focusRestoreRef.current = null;
    if (restore?.scroll?.element.isConnected) {
      restore.scroll.element.scrollTop = restore.scroll.top;
      restore.scroll.element.scrollLeft = restore.scroll.left;
    }
    const usable = (element: HTMLElement | null | undefined) =>
      element?.isConnected && !element.closest('[hidden]') ? element : null;
    (usable(restore?.target) ?? usable(restore?.fallback) ?? usable(returnSurfaceRef.current))
      ?.focus({ preventScroll: true });
  }, [playerDetails]);
  const apply = useCallback((command: WorkTabsCommand<WorkspacePageRequest>) => {
    const next = reduceWorkTabs(stateRef.current, command);
    stateRef.current = next;
    saveWorkspaceLayout(resolvedSessionKey, campaignId, mode, next);
    setState(next);
  }, [campaignId, mode, resolvedSessionKey]);
  const resolveTitle = useCallback((key: string, title: string) => {
    if (!title) return;
    if (mode === 'player') {
      const request = playerMainRef.current;
      if (request && workspacePageKey(campaignId, request) === key) {
        const next = { ...request, title } as WorkspacePageRequest;
        playerMainRef.current = next;
        setPlayerMainRequest(next);
      }
      return;
    }
    const tab = stateRef.current.tabs.find(item => item.key === key);
    if (!tab || tab.title === title) return;
    apply({ type: 'update', tab: { ...tab, title } });
  }, [apply, campaignId, mode]);
  const closeKey = useCallback((key: string) => {
    restoredKeys.current.delete(key);
    pageInstances.delete(key);
    apply({ type: 'close', key });
  }, [apply]);
  const confirmation = useConfirmation();
  const worldDeletion = useWorldMaterialDeletion();
  const catalogDeletion = useCatalogDeletion();
  const characterDeletion = useCharacterDeletion();
  const viewDeletion = useViewDeletion();
  const metadataChanges = useMaterialMetadataChanges();
  const viewDirectory = useViewDirectory();
  const seenWorldDeletion = useRef(worldDeletion.confirmed);
  const seenCatalogDeletion = useRef(catalogDeletion.confirmed);
  const seenCharacterDeletion = useRef(characterDeletion.confirmed);
  const seenViewDeletion = useRef(viewDeletion.confirmed);
  const seenMetadataChange = useRef(metadataChanges.change);

  const closeConfirmedRef = useCallback((key: string) => {
    if (stateRef.current.tabs.some(tab => tab.key === key)) closeKey(key);
  }, [closeKey]);

  useEffect(() => {
    const event = worldDeletion.confirmed;
    if (!event || event === seenWorldDeletion.current) return;
    seenWorldDeletion.current = event;
    if (event.scope !== `${resolvedSessionKey}:${campaignId}` || event.ref.campaignId !== campaignId) return;
    closeConfirmedRef(workspacePageKey(campaignId, {
      type: 'material',
      kind: event.ref.kind,
      materialId: event.ref.materialId,
    }));
  }, [campaignId, closeConfirmedRef, resolvedSessionKey, worldDeletion.confirmed]);

  useEffect(() => {
    const event = catalogDeletion.confirmed;
    if (!event || event === seenCatalogDeletion.current) return;
    seenCatalogDeletion.current = event;
    if (event.scope !== `${resolvedSessionKey}:${campaignId}:${mode}` || event.ref.campaignId !== campaignId) return;
    closeConfirmedRef(workspacePageKey(campaignId, {
      type: 'catalog-entry',
      kind: event.ref.kind,
      entryId: event.ref.entryId,
    }));
  }, [campaignId, catalogDeletion.confirmed, closeConfirmedRef, mode, resolvedSessionKey]);

  useEffect(() => {
    const event = characterDeletion.confirmed;
    if (!event || event === seenCharacterDeletion.current) return;
    seenCharacterDeletion.current = event;
    if (event.scope !== `${resolvedSessionKey}:${campaignId}:${mode}` || event.ref.campaignId !== campaignId) return;
    closeConfirmedRef(workspacePageKey(campaignId, { type: 'character', characterId: event.ref.characterId }));
  }, [campaignId, characterDeletion.confirmed, closeConfirmedRef, mode, resolvedSessionKey]);

  useEffect(() => {
    const event = viewDeletion.confirmed;
    if (!event || event === seenViewDeletion.current) return;
    seenViewDeletion.current = event;
    if (event.ref.campaignId !== campaignId) return;
    closeConfirmedRef(workspacePageKey(campaignId, { type: 'view', viewId: event.ref.viewId }));
  }, [campaignId, closeConfirmedRef, viewDeletion.confirmed]);

  useEffect(() => {
    const event = metadataChanges.change;
    if (!event || event === seenMetadataChange.current) return;
    seenMetadataChange.current = event;
    if (event.scope !== metadataChanges.scope || event.ref.campaignId !== campaignId) return;
    let key: string;
    let title: string;
    if (event.entity === 'world') {
      key = workspacePageKey(campaignId, { type: 'material', kind: event.ref.kind, materialId: event.ref.materialId });
      title = event.metadata.title;
    } else if (event.entity === 'character') {
      key = workspacePageKey(campaignId, { type: 'character', characterId: event.ref.characterId });
      title = event.metadata.name;
    } else {
      key = workspacePageKey(campaignId, { type: 'catalog-entry', kind: event.ref.kind, entryId: event.ref.entryId });
      title = event.metadata.name;
    }
    const tab = stateRef.current.tabs.find(item => item.key === key);
    if (tab && tab.title !== title) apply({ type: 'update', tab: { ...tab, title } });
  }, [apply, campaignId, metadataChanges.change, metadataChanges.scope]);

  useEffect(() => {
    for (const view of viewDirectory.views) {
      const key = workspacePageKey(campaignId, { type: 'view', viewId: view.id });
      const tab = stateRef.current.tabs.find(item => item.key === key);
      if (tab && tab.title !== view.name) apply({ type: 'update', tab: { ...tab, title: view.name } });
    }
  }, [apply, campaignId, viewDirectory.views]);
  const scopeForTab = useCallback(
    (key: string) => tabDirtyScope(resolvedSessionKey, campaignId, mode, key),
    [resolvedSessionKey, campaignId, mode],
  );
  const isDirty = useDirtyScopeLookup(scopeForTab);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const showWorkPage = useCallback((request: WorkspacePageRequest) => {
    if (!isWorkspacePageRequestAllowed(request, mode)) return;
    if (mode === 'player') {
      playerMainRef.current = request;
      setPlayerMainRequest(request);
      return;
    }
    const key = workspacePageKey(campaignId, request);
    const existing = stateRef.current.tabs.find(tab => tab.key === key);
    if (existing) {
      let merged: WorkspacePageRequest | undefined;
      if (hasWorkspaceEditIntent(request) && request.type === 'view-assignments'
        && existing.payload.type === 'view-assignments'
        && existing.payload.editIntent?.token !== request.editIntent.token) {
        merged = { ...existing.payload, editIntent: request.editIntent };
      } else if (hasWorkspaceEditIntent(request) && request.type !== 'view-assignments'
        && isWorkspaceEditablePageRequest(existing.payload) && existing.payload.type === request.type
        && existing.payload.editIntent?.token !== request.editIntent.token) {
        merged = { ...existing.payload, editIntent: request.editIntent };
      }
      if (merged) {
        apply({ type: 'update', tab: { ...existing, payload: merged } });
      }
      apply({ type: 'activate', key });
    } else {
      pageInstances.set(key, createCampaignPageInstance());
      apply({
        type: 'open',
        tab: { key, title: workspacePageTitle(request), payload: request },
      });
    }
    onShowWork?.();
  }, [apply, campaignId, mode, onShowWork]);

  const showPlayerDetail = useCallback((request: WorkspacePageRequest) => {
    if (mode !== 'player' || (request.type !== 'material' && request.type !== 'catalog-entry' && request.type !== 'character' && request.type !== 'journal')
      || !isWorkspacePageRequestAllowed(request, mode)) return;
    const key = workspacePageKey(campaignId, request);
    const stack = playerDetailsRef.current;
    const current = stack[stack.length - 1];
    if (current?.key === key) {
      const opensJournalRecord = current.request.type === 'journal' && !current.request.recordId
        && request.type === 'journal' && Boolean(request.recordId);
      const returnsToJournalList = current.request.type === 'journal' && Boolean(current.request.recordId)
        && request.type === 'journal' && !request.recordId;
      if (returnsToJournalList) {
        focusRestoreRef.current = {
          target: current.contentReturnFocus ?? null,
          fallback: current.contentReturnSurface,
          scroll: current.contentReturnScroll,
        };
      }
      const activeElement = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
      const next = [...stack.slice(0, -1), {
        ...current,
        request,
        contentReturnFocus: opensJournalRecord && document.activeElement instanceof HTMLElement
          && document.activeElement !== document.body
          ? document.activeElement
          : returnsToJournalList ? undefined : current.contentReturnFocus,
        contentReturnSurface: opensJournalRecord
          ? activeElement?.closest<HTMLElement>('[data-player-linked-surface]') ?? null
          : returnsToJournalList ? undefined : current.contentReturnSurface,
        contentReturnScroll: opensJournalRecord ? captureLinkedScroll(activeElement)
          : returnsToJournalList ? undefined : current.contentReturnScroll,
      }];
      playerDetailsRef.current = next;
      setPlayerDetails(next);
      return;
    }
    const activeElement = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
    const originSurface = activeElement?.closest<HTMLElement>('[data-player-linked-surface]') ?? returnSurfaceRef.current;
    const nextDetail: PlayerDetail = {
      key,
      request,
      instance: createCampaignPageInstance(),
      returnFocus: activeElement,
      returnSurface: originSurface,
      returnScroll: captureLinkedScroll(activeElement),
    };
    const next = request.type === 'journal' && request.characterId && current?.request.type === 'character'
      ? [...stack, nextDetail]
      : [nextDetail];
    playerDetailsRef.current = next;
    setPlayerDetails(next);
  }, [campaignId, mode]);
  const show = useCallback((request: WorkspacePageRequest) => {
    if (mode === 'player' && (request.type === 'material' || request.type === 'catalog-entry'
      || request.type === 'journal' && (request.characterId !== undefined || request.recordId !== undefined))) showPlayerDetail(request);
    else showWorkPage(request);
  }, [mode, showPlayerDetail, showWorkPage]);
  const resetPlayerSection = useCallback((section: string) => {
    if (section === playerSection) return;
    setPlayerSection(section);
    playerDetailsRef.current = [];
    setPlayerDetails([]);
    if (playerSection === 'characters' || section === 'characters') {
      const landing: WorkspacePageRequest = { type: 'player-character-entry' };
      playerMainRef.current = landing;
      setPlayerMainRequest(landing);
    }
  }, [playerSection]);
  const isPlayerDetailCurrent = useCallback((request: WorkspacePageRequest, instance: CampaignPageInstance) => {
    const top = playerDetailsRef.current[playerDetailsRef.current.length - 1];
    return hostLive.current && Boolean(top && top.instance === instance
      && samePlayerDetailTarget(campaignId, top.request, request));
  }, [campaignId]);
  const requestPlayerDetailExit = useCallback((
    request: WorkspacePageRequest,
    instance: CampaignPageInstance,
    _reason: CampaignPageExitReason,
    canLeave?: () => boolean,
  ) => requestGuardedPageExit(confirmation, {
    isCurrent: () => isPlayerDetailCurrent(request, instance),
    isDirty: () => isDirtyRef.current(workspacePageKey(campaignId, request)),
    canLeave,
    leave: () => {
      if (!isPlayerDetailCurrent(request, instance)) return false;
      const stack = playerDetailsRef.current;
      const top = stack[stack.length - 1];
      if (!top) return false;
      if (request.type === 'journal' && request.recordId && request.characterId && !request.returnToCalendar) {
        focusRestoreRef.current = {
          target: top.contentReturnFocus ?? null,
          fallback: top.contentReturnSurface,
          scroll: top.contentReturnScroll,
        };
        const listRequest: WorkspacePageRequest = {
          type: 'journal',
          characterId: request.characterId,
          ...(request.characterName === undefined ? {} : { characterName: request.characterName }),
        };
        const next = [...stack.slice(0, -1), {
          ...top,
          request: listRequest,
          contentReturnFocus: undefined,
          contentReturnSurface: undefined,
          contentReturnScroll: undefined,
        }];
        playerDetailsRef.current = next;
        setPlayerDetails(next);
      } else {
        focusRestoreRef.current = { target: top.returnFocus ?? null, fallback: top.returnSurface, scroll: top.returnScroll };
        const next = stack.slice(0, -1);
        playerDetailsRef.current = next;
        setPlayerDetails(next);
      }
      return true;
    },
    decision: {
      title: 'Закрыть страницу?',
      message: 'Есть несохранённые изменения. Закрыть эту страницу?',
      confirmLabel: 'Закрыть страницу',
      confirmVariant: 'danger',
    },
  }), [campaignId, confirmation, isPlayerDetailCurrent]);
  const setReturnSurface = useCallback((element: HTMLElement | null) => {
    returnSurfaceRef.current = element;
  }, []);

  const activate = useCallback((key: string) => apply({ type: 'activate', key }), [apply]);
  const activateGroup = useCallback((groupId: string) => apply({ type: 'activate-group', groupId }), [apply]);
  const place = useCallback((key: string, targetGroupId: string, placement: DockPlacement, anchor?: { key: string; position: 'before' | 'after' }) => {
    apply({ type: 'place', key, targetGroupId, placement, anchor });
  }, [apply]);
  const resize = useCallback((splitId: string, ratio: number) => apply({ type: 'resize', splitId, ratio }), [apply]);
  const isPageInstanceCurrent = useCallback((key: string, instance: CampaignPageInstance) =>
    hostLive.current
      && isLiveCampaignPageInstance(instance, pageInstances.get(key))
      && stateRef.current.tabs.some(tab => tab.key === key),
  []);
  const requestPageExit = useCallback((key: string, instance: CampaignPageInstance, _reason: CampaignPageExitReason) =>
    requestGuardedPageExit(confirmation, {
      isCurrent: () => isPageInstanceCurrent(key, instance),
      isDirty: () => isDirtyRef.current(key),
      leave: () => {
        if (!isPageInstanceCurrent(key, instance)) return false;
        closeKey(key);
        return true;
      },
      decision: {
        title: 'Закрыть вкладку?',
        message: 'Есть несохранённые изменения. Закрыть эту вкладку?',
        confirmLabel: 'Закрыть вкладку',
        confirmVariant: 'danger',
      },
    }), [closeKey, confirmation, isPageInstanceCurrent]);
  const requestClose = useCallback((key: string) => {
    const instance = pageInstances.get(key);
    if (instance) void requestPageExit(key, instance, 'close');
  }, [requestPageExit]);

  const requestCloseAll = useCallback(() => {
    const requestedTabs = stateRef.current.tabs.map(tab => ({ key: tab.key, payload: tab.payload, instance: pageInstances.get(tab.key) }));
    if (!requestedTabs.length) return;
    const isSnapshotCurrent = () => {
      const currentTabs = stateRef.current.tabs;
      return hostLive.current && requestedTabs.every(requested => requested.instance
        && isPageInstanceCurrent(requested.key, requested.instance))
        && !(
        currentTabs.length !== requestedTabs.length
        || requestedTabs.some(requested => {
          const current = currentTabs.find(tab => tab.key === requested.key);
          return !current || current.payload !== requested.payload;
        })
      );
    };
    void requestGuardedPageExit(confirmation, {
      isCurrent: isSnapshotCurrent,
      isDirty: () => requestedTabs.some(tab => isDirtyRef.current(tab.key)),
      leave: () => {
        if (!isSnapshotCurrent()) return false;
        requestedTabs.forEach(tab => restoredKeys.current.delete(tab.key));
        requestedTabs.forEach(tab => pageInstances.delete(tab.key));
        apply({ type: 'close-all' });
        return true;
      },
      decision: {
        title: 'Закрыть все страницы?',
        message: 'Есть несохранённые изменения. Они будут отброшены только на открытых страницах. Закрыть все страницы?',
        confirmLabel: 'Закрыть всё',
        confirmVariant: 'danger',
      },
    });
  }, [apply, confirmation, isPageInstanceCurrent, pageInstances]);

  const consumeWorkspaceEditIntent = useCallback((consumed: WorkspaceEditIntentRequest) => {
    if (!hasWorkspaceEditIntent(consumed)) return;
    const key = workspacePageKey(campaignId, consumed);
    const current = stateRef.current.tabs.find(tab => tab.key === key);
    const stack = playerDetailsRef.current;
    const detail = stack[stack.length - 1];
    if (detail?.key === key && hasWorkspaceEditIntent(detail.request)
      && detail.request.type === consumed.type
      && detail.request.editIntent?.token === consumed.editIntent.token) {
      const { editIntent: _consumedIntent, ...remainingRequest } = detail.request;
      setPlayerDetails([...stack.slice(0, -1), { ...detail, request: remainingRequest }]);
      return;
    }
    const mainRequest = playerMainRef.current;
    if (mode === 'player' && mainRequest && workspacePageKey(campaignId, mainRequest) === key
       && hasWorkspaceEditIntent(mainRequest) && mainRequest.type === consumed.type
      && mainRequest.editIntent?.token === consumed.editIntent.token) {
      const { editIntent: _consumedIntent, ...remainingRequest } = mainRequest;
      playerMainRef.current = remainingRequest;
      setPlayerMainRequest(remainingRequest);
      return;
    }
    if (
      !current
      || !hasWorkspaceEditIntent(current.payload)
      || current.payload.type !== consumed.type
      || current.payload.editIntent?.token !== consumed.editIntent.token
    ) return;
    const { editIntent: _consumedIntent, ...remainingRequest } = current.payload;
    apply({
      type: 'update',
      tab: { ...current, payload: remainingRequest },
    });
  }, [apply, campaignId, mode]);

  const resolvePlayerDetailTitle = useCallback((key: string, title: string) => {
    setPlayerDetails(items => {
      const current = items[items.length - 1];
      if (!current || current.key !== key || !title || current.request.title === title) return items;
      return [...items.slice(0, -1), { ...current, request: { ...current.request, title } }];
    });
  }, []);
  const playerLinkedDetails: PlayerLinkedDetailsValue = {
    show: showPlayerDetail,
    requestExit: requestPlayerDetailExit,
    isCurrent: isPlayerDetailCurrent,
    setReturnSurface,
    resolveTitle: resolvePlayerDetailTitle,
    current: playerDetails[playerDetails.length - 1]?.request ?? null,
    details: playerDetails,
    hasDetail: playerDetails.length > 0,
    section: playerSection,
    reset: resetPlayerSection,
  };
  const value: WorkspaceDisplayContextValue = {
    campaignId,
    mode,
    sessionKey: resolvedSessionKey,
    leaveCampaign,
    state,
    playerMainRequest,
    show,
    resolveTitle,
    activate,
    activateGroup,
    place,
    resize,
    requestClose,
    getPageInstance: key => pageInstances.get(key),
    requestPageExit,
    isPageInstanceCurrent,
    isDirty,
    requestCloseAll,
    restoredKeys: restoredKeys.current,
    consumeWorkspaceEditIntent,
  };

  return (
    <WorkspaceDisplayContext.Provider value={value}>
      <PlayerLinkedDetailsContext.Provider value={playerLinkedDetails}>
        <ResourceLinkHandoff
          value={resourceHandoff}
          campaignId={campaignId}
          sessionKey={resolvedSessionKey}
          mode={mode}
          selectedPlayerSection={selectedPlayerSection}
          onResourceSection={onResourceSection}
        />
        <WorkspaceShowProvider show={show}>{children}</WorkspaceShowProvider>
      </PlayerLinkedDetailsContext.Provider>
      {confirmation.dialog}
    </WorkspaceDisplayContext.Provider>
  );
};

const ResourceLinkHandoff: React.FC<{
  value: unknown;
  campaignId: number;
  sessionKey: string;
  mode: WorkspaceMode;
  selectedPlayerSection?: string;
  onResourceSection?: (section: 'world' | 'reference') => void;
}> = ({ value, campaignId, sessionKey, mode, selectedPlayerSection, onResourceSection }) => {
  const display = useContext(WorkspaceDisplayContext);
  const linked = usePlayerLinkedDetails();
  const location = useAcceptedLocation();
  const { navigate } = useWorkspace();
  const linkState = isResourceLinkHandoff(value, campaignId, sessionKey) ? value.resourceLinkHandoff : null;
  const resourceLink = linkState ? parseResourceLink(`?type=${encodeURIComponent(linkState.type)}&id=${encodeURIComponent(linkState.id)}`) : null;
  const request = resourceLink ? resourceLinkRequest(resourceLink) : null;
  const targetSection = resourceLink ? (['rule', 'item', 'skill'].includes(resourceLink.type) ? 'reference' : 'world') : null;
  const handledLocationKey = useRef<string | null>(null);
  const sectionRequestedFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!request || mode !== 'player' || !targetSection || !linkState) return;
    if (sectionRequestedFor.current === location.key) return;
    sectionRequestedFor.current = location.key;
    onResourceSection?.(targetSection);
  }, [linkState, location.key, mode, onResourceSection, request, targetSection]);
  useEffect(() => {
    if (!request || !linkState || (mode === 'player'
      && (selectedPlayerSection !== targetSection || linked.section !== targetSection))) return;
    if (handledLocationKey.current === location.key) return;
    handledLocationKey.current = location.key;
    if (mode === 'player') linked.show(request);
    else display?.show(request);
    const state = location.state && typeof location.state === 'object' && !Array.isArray(location.state)
      ? Object.fromEntries(Object.entries(location.state).filter(([key]) => key !== 'resourceLinkHandoff'))
      : null;
    navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state });
  }, [display, linkState, linked, location, mode, navigate, request, selectedPlayerSection, targetSection]);
  return null;
};

export function WorkspaceDisplayProvider(props: WorkspaceDisplayProviderProps) {
  const workspace = useWorkspace();
  const resolvedSessionKey = props.sessionKey ?? workspace.sessionKey;
  const controllerScopeKey = JSON.stringify([resolvedSessionKey, props.campaignId, props.mode]);
  return (
    <WorkspaceDisplayController
      key={controllerScopeKey}
      {...props}
      resolvedSessionKey={resolvedSessionKey}
    />
  );
}

export function WorkspaceDisplaySurface({
  isMobile,
  mobileNavigationMode,
  onShowWork,
  onShowSections,
  modeSwitcher,
}: {
  isMobile: boolean;
  mobileNavigationMode: 'sections' | 'work' | 'open';
  onShowWork: () => void;
  onShowSections: () => void;
  modeSwitcher?: React.ReactNode;
}) {
  const display = useContext(WorkspaceDisplayContext);
  if (!display) throw new Error('WorkspaceDisplaySurface requires WorkspaceDisplayProvider');

  return (
    <>
      <WorkTabs
        compact={isMobile}
        workVisible={!isMobile || mobileNavigationMode !== 'open'}
        state={display.state}
        onActivate={display.activate}
        onActivateGroup={display.activateGroup}
        onRequestClose={display.requestClose}
        onPlace={display.place}
        onResize={display.resize}
        onCloseAll={display.requestCloseAll}
        showCloseAll={!isMobile}
        modeSwitcher={!isMobile ? modeSwitcher : null}
        isDirty={display.isDirty}
        renderPage={tab => {
          const instance = display.getPageInstance(tab.key);
          if (!instance) return null;
          return (
            <DirtyScopeProvider scope={tabDirtyScope(display.sessionKey, display.campaignId, display.mode, tab.key)}>
              <WorkspacePage
                campaignId={display.campaignId}
                mode={display.mode}
                request={tab.payload}
                title={tab.title}
                instance={instance}
                requestExit={reason => display.requestPageExit(tab.key, instance, reason)}
                isCurrent={() => display.isPageInstanceCurrent(tab.key, instance)}
                onTitleResolved={title => display.resolveTitle(tab.key, title)}
                disableMountAutoSelection={display.restoredKeys.has(tab.key)}
                openPage={display.show}
                leaveCampaign={display.leaveCampaign}
                onEditIntentConsumed={display.consumeWorkspaceEditIntent}
              />
            </DirtyScopeProvider>
          );
        }}
      />
      {isMobile && mobileNavigationMode === 'open' && (
        <div className={styles.openMaterials}>
          <OpenMaterialsList
            items={display.state.tabs.map(tab => ({
              ...openMaterialDescriptor(tab),
              dirty: display.isDirty(tab.key),
            }))}
            activeId={workTabsActiveKey(display.state)}
            onActivate={key => {
              display.activate(key);
              onShowWork();
            }}
            onRequestClose={display.requestClose}
            onAdd={onShowSections}
          />
        </div>
      )}
    </>
  );
}

export function WorkspacePlayerSurface({ selectedSection }: { selectedSection: string }) {
  const display = useContext(WorkspaceDisplayContext);
  if (!display) throw new Error('WorkspacePlayerSurface requires WorkspaceDisplayProvider');

  const request = selectedSection === 'calendar' ? { type: 'calendar' as const } : display.playerMainRequest;
  const key = request ? workspacePageKey(display.campaignId, request) : null;
  return (
    <div className={styles.playerPages}>
      {request && key && (selectedSection === 'characters' || selectedSection === 'calendar') && (
        <section key={key} aria-label={workspacePageTitle(request)}>
          <DirtyScopeProvider scope={tabDirtyScope(display.sessionKey, display.campaignId, display.mode, key)}>
            <WorkspacePage
              campaignId={display.campaignId}
              mode={display.mode}
              request={request}
              onTitleResolved={title => display.resolveTitle(key, title)}
              disableMountAutoSelection={false}
              openPage={display.show}
              leaveCampaign={display.leaveCampaign}
              onEditIntentConsumed={display.consumeWorkspaceEditIntent}
              playerMainSheet={display.mode === 'player'}
            />
          </DirtyScopeProvider>
        </section>
      )}
    </div>
  );
}

export function WorkspacePlayerLinkedDetail({ isMobile }: { isMobile: boolean }) {
  const display = useContext(WorkspaceDisplayContext);
  const linked = usePlayerLinkedDetails();
  const contentRef = useRef<HTMLDivElement>(null);
  const { target: portalTarget, attach: attachTarget } = useCampaignPortalTarget(styles.playerDetailHost, true, contentRef);
  const desktopCloseRef = useRef<HTMLButtonElement>(null);
  const desktopHostRef = useRef<HTMLElement>(null);
  const mobileHostRef = useRef<HTMLDivElement>(null);
  const getContent = useCallback(() => contentRef.current, []);
  const topRequest = linked.details[linked.details.length - 1]?.request;
  const isMaterialDetail = topRequest?.type === 'material' || topRequest?.type === 'catalog-entry';
  useCampaignHostFocus({
    active: !isMaterialDetail,
    mobile: isMobile,
    desktopHost: desktopHostRef,
    mobileHost: mobileHostRef,
    getContent,
    desktopFallback: desktopCloseRef,
  });
  if (!display) throw new Error('WorkspacePlayerLinkedDetail requires WorkspaceDisplayProvider');
  const detail = linked.details[linked.details.length - 1];
  if (!detail || detail.request !== linked.current) return null;
  const requestDetailExit = (reason: CampaignPageExitReason, canLeave?: () => boolean) =>
    linked.requestExit(detail.request, detail.instance, reason, canLeave);
  const closeDetail = () => { void requestDetailExit('close'); };
  const pages = linked.details.map((item, index) => {
    const active = index === linked.details.length - 1;
    const itemKey = workspacePageKey(display.campaignId, item.request);
    const renderMaterialHost: MaterialDetailHost | undefined = item.request.type === 'material' || item.request.type === 'catalog-entry'
      ? parts => <PlayerMaterialDetailFrame
          title={parts.title}
          typeLabel={parts.typeLabel}
          titleAside={parts.titleAside}
          mobile={isMobile}
          requestExit={(reason, canLeave) => linked.requestExit(item.request, item.instance, reason, canLeave)}
          closeDisabled={parts.closeDisabled}
          editAction={parts.actions}
          active={active}
        >{parts.children}</PlayerMaterialDetailFrame>
      : undefined;
    return <div
      key={item.key}
      className={!isMobile ? styles.playerDetailPage : undefined}
      hidden={!active}
      data-player-linked-surface
      tabIndex={-1}
    >
      <DirtyScopeProvider scope={tabDirtyScope(display.sessionKey, display.campaignId, display.mode, itemKey)}>
        <WorkspacePage
          campaignId={display.campaignId}
          mode="player"
          request={item.request}
          instance={item.instance}
          requestExit={reason => linked.requestExit(item.request, item.instance, reason)}
          isCurrent={() => linked.isCurrent(item.request, item.instance)}
          openPage={linked.show}
          leaveCampaign={display.leaveCampaign}
          onTitleResolved={title => linked.resolveTitle(itemKey, title)}
          onEditIntentConsumed={display.consumeWorkspaceEditIntent}
          hidePageBack
          renderMaterialHost={renderMaterialHost}
        />
      </DirtyScopeProvider>
    </div>;
  });
  if (isMaterialDetail) return <aside className={styles.playerDetail}>{pages}</aside>;
  const content = createPortal(
    <div ref={contentRef} tabIndex={-1} data-player-linked-scroll className={styles.playerDetailContent} aria-label={workspacePageTitle(detail.request)}>{pages}</div>,
    portalTarget,
  );
  const attachment = <div ref={attachTarget} className={styles.playerDetailAttachment} />;
  const host = isMobile
    ? <CampaignModalChrome isOpen requestExit={requestDetailExit} title={workspacePageTitle(detail.request)}
        showTitle={detail.request.type === 'journal'} mobilePresentation="fullscreen">
        <div ref={mobileHostRef} className={styles.playerDetailAttachment}>{attachment}</div>
      </CampaignModalChrome>
    : <aside ref={desktopHostRef} className={styles.playerDetail}>
        {detail.request.type === 'journal'
          ? <PageHeader title={workspacePageTitle(detail.request)} headingLevel={2} inset="none"
              actions={<IconButton buttonRef={desktopCloseRef} icon="close" title="Закрыть" ariaLabel="Закрыть" onClick={closeDetail} />}
          />
          : <header><IconButton buttonRef={desktopCloseRef} icon="close" title="Закрыть" ariaLabel="Закрыть" onClick={closeDetail} /></header>}
        {attachment}
      </aside>;
  return <>{host}{content}</>;
}

function samePlayerDetailTarget(campaignId: number, current: WorkspacePageRequest, requested: WorkspacePageRequest) {
  if (current.type !== requested.type) return false;
  if (current.type === 'journal' && requested.type === 'journal') {
    return workspacePageKey(campaignId, current) === workspacePageKey(campaignId, requested)
      && current.recordId === requested.recordId
      && current.returnToCalendar === requested.returnToCalendar;
  }
  return workspacePageKey(campaignId, current) === workspacePageKey(campaignId, requested);
}

function captureLinkedScroll(from: HTMLElement | null): LinkedScrollSnapshot | undefined {
  const element = from?.closest<HTMLElement>('[data-player-linked-scroll]');
  return element ? { element, top: element.scrollTop, left: element.scrollLeft } : undefined;
}
