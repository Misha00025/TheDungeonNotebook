import { isWorkspacePageRequestAllowed, workspacePageKey, workspacePageTitle } from './WorkspacePageRequest';
import type { WorkspaceMode, WorkspacePageRequest } from './WorkspacePageRequest';
import type { CatalogKind } from './catalogTypes';
import type { MaterialKind } from './types';
import type { WorkGroupNode, WorkTabsState, WorkTreeNode } from './WorkTabs';

const VERSION = 1;
const materialKinds: readonly MaterialKind[] = ['locations', 'organizations', 'lore', 'rules'];
const catalogKinds: readonly CatalogKind[] = ['Item', 'Skill'];
const own = (value: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const string = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const strictKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every(key => keys.includes(key)) && keys.every(key => own(value, key));
const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every(key => keys.includes(key));

export const workspaceLayoutStorageKey = (sessionKey: string, campaignId: number, mode: WorkspaceMode) =>
  `tdn:campaign-workspace:${VERSION}:${encodeURIComponent(sessionKey)}:${campaignId}:${mode}`;

const parseRequest = (value: unknown, mode: WorkspaceMode): WorkspacePageRequest | undefined => {
  if (!record(value) || !string(value.type)) return undefined;
  let request: WorkspacePageRequest | undefined;
  switch (value.type) {
    case 'overview':
    case 'player-character-entry':
    case 'templates':
    case 'formulas':
    case 'view-create':
    case 'view-assignments':
    case 'settings':
    case 'calendar':
    case 'journal-statuses':
    case 'members':
    case 'export':
      if (strictKeys(value, ['type'])) request = { type: value.type };
      break;
    case 'journal':
      if (hasOnlyKeys(value, ['type', 'characterId', 'characterName', 'recordId', 'returnToCalendar'])
        && (value.characterId === undefined || string(value.characterId))
        && (value.characterName === undefined || typeof value.characterName === 'string')
        && (value.recordId === undefined || string(value.recordId))
        && (value.returnToCalendar === undefined || typeof value.returnToCalendar === 'boolean')
        && (value.returnToCalendar !== true || Boolean(value.characterId && value.recordId))) {
        request = {
          type: 'journal',
          ...(value.characterId === undefined ? {} : { characterId: value.characterId as string }),
          ...(value.characterName === undefined ? {} : { characterName: value.characterName as string }),
          ...(value.recordId === undefined ? {} : { recordId: value.recordId as string }),
          ...(value.returnToCalendar === undefined ? {} : { returnToCalendar: value.returnToCalendar as boolean }),
        };
      }
      break;
    case 'journal-record':
      if (strictKeys(value, ['type', 'recordId']) && string(value.recordId)) request = { type: 'journal-record', recordId: value.recordId };
      break;
    case 'journal-create':
      if (strictKeys(value, ['type', 'kind']) && (value.kind === 'quest' || value.kind === 'promise')) {
        request = { type: 'journal-create', kind: value.kind };
      }
      break;
    case 'characters':
      {
        const list = value.list;
        if (hasOnlyKeys(value, ['type', 'list']) && (list === undefined || list === 'general' || list === 'world')) {
          request = list === undefined ? { type: 'characters' } : { type: 'characters', list };
        }
      }
      break;
    case 'character':
      if (strictKeys(value, ['type', 'characterId']) && string(value.characterId)) request = { type: 'character', characterId: value.characterId };
      break;
    case 'bestiary-creature':
      if (strictKeys(value, ['type', 'creatureId']) && string(value.creatureId)) request = { type: 'bestiary-creature', creatureId: value.creatureId };
      break;
    case 'material':
      if (strictKeys(value, ['type', 'kind', 'materialId']) && materialKinds.includes(value.kind as MaterialKind) && string(value.materialId)) {
        request = { type: 'material', kind: value.kind as MaterialKind, materialId: value.materialId };
      }
      break;
    case 'material-create':
      if (strictKeys(value, ['type', 'kind']) && materialKinds.includes(value.kind as MaterialKind)) request = { type: 'material-create', kind: value.kind as MaterialKind };
      break;
    case 'catalog-entry':
      if (strictKeys(value, ['type', 'kind', 'entryId']) && catalogKinds.includes(value.kind as CatalogKind) && string(value.entryId)) {
        request = { type: 'catalog-entry', kind: value.kind as CatalogKind, entryId: value.entryId };
      }
      break;
    case 'view':
      if (strictKeys(value, ['type', 'viewId']) && string(value.viewId)) request = { type: 'view', viewId: value.viewId };
      break;
  }
  return request && isWorkspacePageRequestAllowed(request, mode) ? request : undefined;
};

const parseNode = (value: unknown, ids: Set<string>): WorkTreeNode | undefined => {
  if (!record(value) || !string(value.id) || ids.has(value.id)) return undefined;
  if (value.type === 'group') {
    if (!strictKeys(value, ['type', 'id', 'keys', 'selectedKey']) || !Array.isArray(value.keys) || !value.keys.every(string) || !string(value.selectedKey)) return undefined;
    ids.add(value.id);
    return { type: 'group', id: value.id, keys: value.keys, selectedKey: value.selectedKey };
  }
  if (value.type === 'split') {
    if (!strictKeys(value, ['type', 'id', 'axis', 'ratio', 'first', 'second']) || (value.axis !== 'vertical' && value.axis !== 'horizontal')
      || typeof value.ratio !== 'number' || !Number.isFinite(value.ratio) || value.ratio < 0.05 || value.ratio > 0.95) return undefined;
    ids.add(value.id);
    const first = parseNode(value.first, ids);
    const second = parseNode(value.second, ids);
    if (!first || !second) return undefined;
    return { type: 'split', id: value.id, axis: value.axis, ratio: value.ratio, first, second };
  }
  return undefined;
};

const groupsInTree = (node: WorkTreeNode | null): WorkGroupNode[] =>
  !node ? [] : node.type === 'group' ? [node] : [...groupsInTree(node.first), ...groupsInTree(node.second)];

const emptyState = <T,>(): WorkTabsState<T> => ({ tabs: [], tree: null, activeGroupId: null, nextNodeId: 1 });

export function restoreWorkspaceLayout(
  sessionKey: string,
  campaignId: number,
  mode: WorkspaceMode,
): { state: WorkTabsState<WorkspacePageRequest>; found: boolean } {
  try {
    const saved = window.localStorage.getItem(workspaceLayoutStorageKey(sessionKey, campaignId, mode));
    if (saved === null) return { state: emptyState(), found: false };
    const snapshot: unknown = JSON.parse(saved);
    if (!record(snapshot) || !strictKeys(snapshot, ['version', 'tabs', 'tree', 'activeGroupId']) || snapshot.version !== VERSION || !Array.isArray(snapshot.tabs)) {
      return { state: emptyState(), found: false };
    }
    const requests = new Map<string, WorkspacePageRequest>();
    const tabs = snapshot.tabs.map(item => {
      if (!record(item) || !strictKeys(item, ['request', 'key'])) return undefined;
      const request = parseRequest(item.request, mode);
      if (!request) return undefined;
      const key = workspacePageKey(campaignId, request);
      if (item.key !== key || requests.has(key)) return undefined;
      requests.set(key, request);
      return { key, title: workspacePageTitle(request), payload: request };
    });
    if (tabs.some(tab => !tab)) return { state: emptyState(), found: false };
    const validTabs = tabs as NonNullable<(typeof tabs)[number]>[];
    const ids = new Set<string>();
    const tree = snapshot.tree === null ? null : parseNode(snapshot.tree, ids) ?? undefined;
    if (tree === undefined) return { state: emptyState(), found: false };
    const groups = groupsInTree(tree);
    const flattened = groups.flatMap(group => group.keys);
    if (validTabs.length !== requests.size || flattened.length !== validTabs.length
      || new Set(flattened).size !== flattened.length
      || flattened.some(key => !requests.has(key))
      || validTabs.some(tab => !flattened.includes(tab.key))
      || groups.some(group => !group.keys.length || !group.keys.includes(group.selectedKey))
      || (validTabs.length === 0) !== (tree === null)
      || (validTabs.length === 0) !== (snapshot.activeGroupId === null)
      || (validTabs.length > 0 && (!string(snapshot.activeGroupId) || !groups.some(group => group.id === snapshot.activeGroupId)))) {
      return { state: emptyState(), found: false };
    }
    const highestId = [...ids].reduce((max, id) => {
      const match = /^(?:group|split)-(\d+)$/.exec(id);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    if ([...ids].some(id => !/^(?:group|split)-\d+$/.test(id))) return { state: emptyState(), found: false };
    return {
      state: {
        tabs: validTabs,
        tree,
        activeGroupId: snapshot.activeGroupId as string | null,
        nextNodeId: highestId + 1,
      },
      found: true,
    };
  } catch {
    return { state: emptyState(), found: false };
  }
}

export function saveWorkspaceLayout(sessionKey: string, campaignId: number, mode: WorkspaceMode, state: WorkTabsState<WorkspacePageRequest>) {
  const snapshot = {
    version: VERSION,
    tabs: state.tabs.flatMap(tab => {
      const source = tab.payload;
      let candidate: unknown;
      switch (source.type) {
        case 'overview':
        case 'player-character-entry':
        case 'templates':
        case 'formulas':
        case 'view-create':
        case 'view-assignments':
        case 'settings':
        case 'calendar':
        case 'journal-statuses':
        case 'members':
        case 'export':
          candidate = { type: source.type };
          break;
        case 'journal':
          candidate = {
            type: source.type,
            ...(source.characterId === undefined ? {} : { characterId: source.characterId }),
            ...(source.characterName === undefined ? {} : { characterName: source.characterName }),
            ...(source.recordId === undefined ? {} : { recordId: source.recordId }),
            ...(source.returnToCalendar === undefined ? {} : { returnToCalendar: source.returnToCalendar }),
          };
          break;
        case 'journal-record':
          candidate = { type: source.type, recordId: source.recordId };
          break;
        case 'journal-create':
          candidate = { type: source.type, kind: source.kind };
          break;
        case 'characters':
          candidate = { type: source.type, ...(source.list ? { list: source.list } : {}) };
          break;
        case 'character':
          candidate = { type: source.type, characterId: source.characterId };
          break;
        case 'bestiary-creature':
          candidate = { type: source.type, creatureId: source.creatureId };
          break;
        case 'material':
          candidate = { type: source.type, kind: source.kind, materialId: source.materialId };
          break;
        case 'material-create':
          candidate = { type: source.type, kind: source.kind };
          break;
        case 'catalog-entry':
          candidate = { type: source.type, kind: source.kind, entryId: source.entryId };
          break;
        case 'view':
          candidate = { type: source.type, viewId: source.viewId };
          break;
      }
      const request = parseRequest(candidate, mode);
      return request ? [{ key: workspacePageKey(campaignId, request), request }] : [];
    }),
    tree: state.tree,
    activeGroupId: state.activeGroupId,
  };
  try {
    const key = workspaceLayoutStorageKey(sessionKey, campaignId, mode);
    const serialized = JSON.stringify(snapshot);
    if (window.localStorage.getItem(key) !== serialized) window.localStorage.setItem(key, serialized);
  } catch {}
}
