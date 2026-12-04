import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BottomNavigation,
  Button,
  DropdownMenu,
  IconButton,
  NavigationIcon,
  NavigationTree,
  NavigatorPanel,
  SearchBar,
  StatePanel,
  useAuth,
} from '@tdn/shared';
import type { BottomNavigationItem, NavigationIconName, NavigationTreeNode } from '@tdn/shared';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import type { CharacterDirectoryRecord } from './CharacterDirectory';
import { CampaignMobileNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useAcceptedLocation, useWorkspace } from './Workspace';
import { materialPath, useWorldMaterialList } from './World';
import CreateCharacter from './CreateCharacter';
import type { CharacterMetadata, MaterialKind, WorldKind, WorldMaterial } from './types';
import { materialLabels } from './materialLabels';
import { catalogEntryPath, CatalogDirectoryActivationContext, useCatalogDirectory } from './CatalogDirectory';
import { buildCatalogBrowseModel } from './catalogBrowseModel';
import type { CatalogBrowseSection } from './catalogBrowseModel';
import type { CatalogKind, CatalogMetadata } from './catalogTypes';
import { useCatalogCreateDialog } from './CatalogCreate';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import { CampaignApiError } from './api';
import { loadPlayerAssignedCharacterIds } from './playerCharacterAssignments';
import { useResource } from './hooks';
import { NavigatorEntryActions } from './NavigatorEntryActions';
import { useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useCatalogDeletion } from './CatalogDeletion';
import { useCharacterDeletion } from './CharacterDeletion';
import CatalogAttributesDialog from './CatalogAttributesDialog';
import CatalogGroupsDialog from './CatalogGroupsDialog';
import { systemSectionEntries } from './SystemSections';
import { campaignManagementEntries } from './CampaignManagement';
import { useActivateViewDirectory, useViewDirectory, viewAssignmentsPath, viewCollectionPath, viewCreatePath, viewPath } from './ViewDirectory';
import { useViewDeletion, ViewDeletionFeedback } from './ViewDeletion';
import styles from './Shell.module.css';

export type CampaignSectionId = 'overview' | 'characters' | 'world' | 'catalog' | 'system' | 'management';
export type CampaignSection = { id: CampaignSectionId; label: string; icon: NavigationIconName };
type ExpansionMap = Partial<Record<CampaignSectionId, string[]>>;
type ExpansionState = { scope: string; values: ExpansionMap };

export const getCampaignSections = (mode: 'gm' | 'player', canWrite: boolean): CampaignSection[] => {
  if (mode === 'player') return [
    { id: 'characters', label: 'Мои персонажи', icon: 'people' },
    { id: 'world', label: 'Мир', icon: 'globe' },
    { id: 'catalog', label: 'Каталог', icon: 'archive' },
    { id: 'system', label: 'Система', icon: 'function' },
  ];
  return canWrite
    ? [
      { id: 'overview', label: 'Обзор', icon: 'home' },
      { id: 'characters', label: 'Персонажи', icon: 'people' },
      { id: 'world', label: 'Мир', icon: 'globe' },
      { id: 'catalog', label: 'Каталог', icon: 'archive' },
      { id: 'system', label: 'Система', icon: 'function' },
      { id: 'management', label: 'Управление', icon: 'settings' },
    ]
    : [
      { id: 'world', label: 'Мир', icon: 'globe' },
      { id: 'system', label: 'Система', icon: 'function' },
    ];
};

const worldKinds: WorldKind[] = ['lore', 'locations', 'organizations'];
const characterImportanceGroups = [
  { importance: 'Key', label: 'Ключевые' },
  { importance: 'Secondary', label: 'Второстепенные' },
  { importance: 'Background', label: 'Фоновые' },
] as const;
const characterGroupId = (importance: CharacterMetadata['importance']) => `character-importance:${importance}`;
const defaultExpandedValues = (): ExpansionMap => ({});
const findNavigationPath = (
  nodes: readonly NavigationTreeNode[],
  targetId: string | undefined,
  fallbackId?: string,
) => {
  let fallback: NavigationTreeNode[] | undefined;
  const visit = (
    candidates: readonly NavigationTreeNode[],
    ancestors: readonly NavigationTreeNode[],
  ): NavigationTreeNode[] | undefined => {
    for (const node of candidates) {
      const currentPath = [...ancestors, node];
      if (node.id === targetId) return currentPath;
      if (node.id === fallbackId) fallback = currentPath;
      if (node.children) {
        const found = visit(node.children, currentPath);
        if (found) return found;
      }
    }
    return undefined;
  };
  return visit(nodes, []) ?? fallback;
};
const filterNavigationNodes = (nodes: readonly NavigationTreeNode[], query: string) => {
  const expandedIds = new Set<string>();
  const visit = (node: NavigationTreeNode): NavigationTreeNode | undefined => {
    if (node.state === 'loading') return node;
    if (node.state === 'empty') return undefined;
    if (node.state === 'info') return node.label.toLocaleLowerCase().includes(query) ? node : undefined;
    if (node.disabled) return undefined;
    if (node.children?.length) {
      const children = node.children.flatMap(child => {
        const result = visit(child);
        return result ? [result] : [];
      });
      if (!children.length) return undefined;
      expandedIds.add(node.id);
      return { ...node, children };
    }
    return node.label.toLocaleLowerCase().includes(query) ? node : undefined;
  };
  return {
    nodes: nodes.flatMap(node => {
      const result = visit(node);
      return result ? [result] : [];
    }),
    expandedIds: [...expandedIds],
  };
};
const worldPath = (campaignId: number, mode: 'gm' | 'player', kind: WorldKind, materialId?: string) =>
  materialPath(campaignId, mode, 'world', kind, materialId);
const catalogKinds: CatalogKind[] = ['Item', 'Skill'];
const catalogKindName = (kind: CatalogKind) => kind === 'Item' ? 'Предметы' : 'Навыки';
const catalogKindNode = (kind: CatalogKind) => `catalog-kind:${kind}`;
const catalogEntryNode = (kind: CatalogKind, sectionKey: string, entryId: string) => `catalog-entry:${kind}:${sectionKey}:${entryId}`;

const sectionForPath = (pathname: string, path: (relative?: string) => string, campaignId: number, mode: 'gm' | 'player'): CampaignSectionId | undefined => {
  const roots: [CampaignSectionId, string][] = [
    ['overview', path(`/${campaignId}/gm/overview`)],
    ['characters', path(`/${campaignId}/${mode}/characters`)],
    ['world', path(`/${campaignId}/${mode}/world`)],
    ['catalog', path(`/${campaignId}/${mode}/catalog`)],
    ['system', path(`/${campaignId}/${mode}/system`)],
    ...(mode === 'gm' ? [['management', path(`/${campaignId}/gm/settings`)] as [CampaignSectionId, string]] : []),
  ];
  return roots.find(([, route]) => pathname === route || pathname.startsWith(`${route}/`))?.[0];
};

const routeNodeForPath = (pathname: string, path: (relative?: string) => string, campaignId: number, mode: 'gm' | 'player') => {
  const currentPath = pathname.replace(/\/+$/, '') || '/';
  const viewsRoot = path(viewCollectionPath(campaignId));
  if (currentPath === viewsRoot) return undefined;
  const routes: [string, string][] = [
    ['overview', path(`/${campaignId}/gm/overview`)],
    ['characters-entry', path(`/${campaignId}/${mode}/characters`)],
    ['world-characters', path(`/${campaignId}/${mode}/world/characters`)],
    ['catalog-items', path(`/${campaignId}/${mode}/catalog/items`)],
    ['catalog-skills', path(`/${campaignId}/${mode}/catalog/skills`)],
    ...systemSectionEntries(mode).map(entry => [entry.id, path(`/${campaignId}/${mode}/system/${entry.path}`)] as [string, string]),
    ...campaignManagementEntries.map(entry => [entry.id, path(`/${campaignId}/gm/settings/${entry.path}`)] as [string, string]),
    ...(mode === 'gm' ? [
      ['system-views', path(viewCreatePath(campaignId))] as [string, string],
      ['system-view-assignments', path(viewAssignmentsPath(campaignId))] as [string, string],
    ] : []),
  ];
  const match = routes.find(([, route]) => currentPath === route);
  if (match) return match[0];
  const rulesRoot = path(`/${campaignId}/${mode}/system/rules`);
  if (currentPath.startsWith(`${rulesRoot}/`)) return `world-material:rules:${decodeURIComponent(currentPath.slice(rulesRoot.length + 1))}`;
  if (currentPath.startsWith(`${viewsRoot}/`)) return `view:${decodeURIComponent(currentPath.slice(viewsRoot.length + 1))}`;
  for (const kind of catalogKinds) {
    const root = path(`/${campaignId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}`);
    if (currentPath.startsWith(`${root}/`)) return `catalog-route:${kind}:${decodeURIComponent(currentPath.slice(root.length + 1))}`;
  }
  for (const kind of worldKinds) {
    const root = path(worldPath(campaignId, mode, kind));
    if (currentPath === root) return `world-kind:${kind}`;
    if (currentPath.startsWith(`${root}/`)) return `world-material:${kind}:${decodeURIComponent(currentPath.slice(root.length + 1))}`;
  }
  const sheet = currentPath.match(new RegExp(`/${mode}/characters/([^/]+)`));
  return sheet ? `character:${decodeURIComponent(sheet[1])}` : undefined;
};

const CatalogCreationHost: React.FC<{ campaignId: number; mode: 'gm' | 'player'; kind: CatalogKind }> = ({ campaignId, mode, kind }) => {
  const create = useCatalogCreateDialog();
  const { sessionKey } = useWorkspace();
  const directory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:${kind}`, campaignId, kind });
  const { permissions, permissionsLoading, reloadPermissions } = useCampaignWorkspace();
  if (!create?.dialog || create.dialog.entryId || create.dialog.initialKind !== kind) return null;
  return <CatalogDefinitionDialog
    campaignId={campaignId}
    initialKind={kind}
    canAdmin={mode === 'gm' && !permissionsLoading && permissions.canWrite}
    audience={mode}
    permissionsPending={permissionsLoading}
    onClose={() => create.setDialog(undefined)}
    onSaved={directory.acceptMetadata}
    onForbidden={reloadPermissions}
  />;
};

type RouteState = { material?: WorldMaterial; materialReturnSearch?: string };
type NavigatorSearchValue = { draft: string; query: string };
type NavigatorSearchState = { scope: string; values: Partial<Record<CampaignSectionId, NavigatorSearchValue>> };

const CampaignNavigatorView: React.FC<{
  campaignId: number;
  mode: 'gm' | 'player';
  canWrite: boolean;
  permissionsLoading: boolean;
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  onSelectSection: (section: CampaignSectionId) => void;
  isMobile: boolean;
  mobileNavigatorOpen: boolean;
  onShowWork: () => void;
  width: number;
  collapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  children: React.ReactNode;
}> = ({
  campaignId, mode, canWrite, permissionsLoading, sections, selectedSection, onSelectSection,
  isMobile, mobileNavigatorOpen, onShowWork, width, collapsed, onWidthChange,
  onCollapsedChange, children,
}) => {
  const { api, path, navigate, sessionKey } = useWorkspace();
  const auth = useAuth();
  const directory = useCharacterDirectory();
  const viewDirectory = useViewDirectory();
  const viewDeletion = useViewDeletion();
  const activateViewDirectory = useActivateViewDirectory();
  const { permissions, reloadPermissions } = useCampaignWorkspace();
  const directoryScope = `${sessionKey}:${campaignId}:characters`;
  const assignmentCharactersReady = Boolean(directory?.records.length)
    && directory!.records.every(record => record.access.status !== 'checking');
  const assignableCharacterIds = directory?.records
    .filter(record => record.access.status === 'allowed' && record.access.permissions.canManageAccess)
    .map(record => record.character.id) ?? [];
  const assignmentCharacterScope = assignableCharacterIds.slice().sort().join(',');
  const assignmentResource = useResource<Set<string>>(
    `${directoryScope}:gm:player-assignments:${assignmentCharacterScope}`,
    () => loadPlayerAssignedCharacterIds(api, campaignId, assignableCharacterIds),
    mode === 'gm'
      && selectedSection === 'characters'
      && !permissionsLoading
      && permissions.canWrite
      && permissions.canManageAccess
      && Boolean(directory?.enabled)
      && assignmentCharactersReady
      && directory!.records.some(record => record.access.status === 'allowed' && record.access.permissions.canManageAccess),
  );
  const catalogCreate = useCatalogCreateDialog();
  const catalogDeletion = useCatalogDeletion();
  const characterDeletion = useCharacterDeletion();
  const [catalogTool, setCatalogTool] = useState<{ kind: CatalogKind; tool: 'attributes' | 'groups' }>();
  const activateCatalogKind = React.useContext(CatalogDirectoryActivationContext);
  const itemDirectory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:Item`, campaignId, kind: 'Item' });
  const skillDirectory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:Skill`, campaignId, kind: 'Skill' });
  const catalogDirectories: Record<CatalogKind, ReturnType<typeof useCatalogDirectory>> = { Item: itemDirectory, Skill: skillDirectory };
  const canDeleteCatalogRef = useRef({ allowed: false, busy: false, blockedKind: undefined as CatalogKind | undefined });
  canDeleteCatalogRef.current = {
    allowed: mode === 'gm' && canWrite && !permissionsLoading,
    busy: catalogDeletion.busy,
    blockedKind: catalogDeletion.blockedKind,
  };
  const canEditCatalogEntry = (entry: CatalogMetadata) => !permissionsLoading
    && (mode === 'gm' && canWrite || entry.creatorUserId !== null && entry.creatorUserId === Number(auth.userId));
  const canDeleteCatalogEntry = (kind: CatalogKind) => canDeleteCatalogRef.current.allowed
    && !canDeleteCatalogRef.current.busy
    && canDeleteCatalogRef.current.blockedKind !== kind;
  const deletePermission = useCallback((kind: CatalogKind) => () => {
    const state = canDeleteCatalogRef.current;
    return state.allowed && !state.busy && state.blockedKind !== kind;
  }, []);
  useEffect(() => {
    if (mode !== 'gm' || !canWrite || permissionsLoading || selectedSection !== 'catalog') setCatalogTool(undefined);
  }, [canWrite, mode, permissionsLoading, selectedSection]);
  const accepted = useAcceptedLocation();
  const worldScope = `${sessionKey}:${campaignId}:${mode}`;
  const expansionScope = `${sessionKey}:${campaignId}:${mode}`;
  const [navigatorSearches, setNavigatorSearches] = useState<NavigatorSearchState>({
    scope: expansionScope,
    values: {},
  });
  const scopedSearchValues = navigatorSearches.scope === expansionScope ? navigatorSearches.values : {};
  const activeSearch = scopedSearchValues[selectedSection] ?? { draft: '', query: '' };
  const searchQuery = activeSearch.query.trim();
  const normalizedSearchQuery = searchQuery.toLocaleLowerCase();
  const worldSearchQuery = selectedSection === 'world' ? searchQuery : '';
  const updateSearchDraft = useCallback((value: string) => setNavigatorSearches(current => {
    const values = current.scope === expansionScope ? current.values : {};
    const currentValue = values[selectedSection] ?? { draft: '', query: '' };
    return {
      scope: expansionScope,
      values: {
        ...values,
        [selectedSection]: { draft: value, query: value.trim() === '' ? '' : currentValue.query },
      },
    };
  }), [expansionScope, selectedSection]);
  const applySearch = useCallback((value: string) => setNavigatorSearches(current => {
    const values = current.scope === expansionScope ? current.values : {};
    return {
      scope: expansionScope,
      values: { ...values, [selectedSection]: { draft: value, query: value.trim() } },
    };
  }), [expansionScope, selectedSection]);
  const [expansions, setExpansions] = useState<ExpansionState>({
    scope: expansionScope,
    values: defaultExpandedValues(),
  });
  const [selectedNode, setSelectedNode] = useState('');
  const [activeWorldKind, setActiveWorldKind] = useState<WorldKind>('locations');
  const [refreshKeys, setRefreshKeys] = useState<Partial<Record<MaterialKind, string>>>({});
  const deletion = useWorldMaterialDeletion();
  const metadataChanges = useMaterialMetadataChanges();
  const processedMetadataChange = useRef('');
  const [characterCreateOpen, setCharacterCreateOpen] = useState(false);
  const previousAcceptedKey = useRef(accepted.key);
  const routeExpansionProgress = useRef<{ key: string; applied: Set<string>; dismissed: boolean }>({
    key: '',
    applied: new Set(),
    dismissed: false,
  });
  const expandedValues: ExpansionMap = expansions.scope === expansionScope
    ? expansions.values
    : defaultExpandedValues();
  const expandedIds = expandedValues[selectedSection] ?? [];
  const expandedSet = new Set(expandedIds);
  const viewBranchRequested = mode === 'gm' && selectedSection === 'system' && (Boolean(searchQuery) || expandedSet.has('system-views'));
  useEffect(() => {
    if (viewBranchRequested) activateViewDirectory();
  }, [activateViewDirectory, viewBranchRequested]);
  const returnedState = accepted.state as RouteState | null;
  useEffect(() => {
    if (previousAcceptedKey.current === accepted.key) return;
    previousAcceptedKey.current = accepted.key;
    setCharacterCreateOpen(false);
  }, [accepted.key]);
  const acceptedWorldKind = worldKinds.find(kind => {
    const route = path(worldPath(campaignId, mode, kind));
    return accepted.pathname === route || accepted.pathname.startsWith(`${route}/`);
  });
  const acceptedWorldListPath = acceptedWorldKind != null
    && accepted.pathname === path(worldPath(campaignId, mode, acceptedWorldKind));
  const acceptedCatalogKind = catalogKinds.find(kind => {
    const root = path(`/${campaignId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}`);
    return accepted.pathname === root || accepted.pathname.startsWith(`${root}/`);
  });
  const activeRouteNode = routeNodeForPath(accepted.pathname, path, campaignId, mode);

  useEffect(() => {
    if (expansions.scope !== expansionScope) {
      setExpansions({ scope: expansionScope, values: defaultExpandedValues() });
      setSelectedNode('');
      setActiveWorldKind('locations');
      setRefreshKeys({});
    }
  }, [expansions.scope, expansionScope]);
  useEffect(() => {
    if (!acceptedWorldKind) return;
    setActiveWorldKind(acceptedWorldKind);
  }, [acceptedWorldKind, expansionScope]);
  useEffect(() => {
    if (!acceptedCatalogKind) return;
    activateCatalogKind(acceptedCatalogKind);
  }, [acceptedCatalogKind, activateCatalogKind]);
  useEffect(() => {
    if (selectedSection !== 'catalog' || !searchQuery) return;
    catalogKinds.forEach(activateCatalogKind);
  }, [selectedSection, searchQuery, activateCatalogKind]);
  useEffect(() => {
    setSelectedNode(routeNodeForPath(accepted.pathname, path, campaignId, mode) ?? '');
  }, [accepted.pathname, path, campaignId, mode]);
  useEffect(() => {
    if (!returnedState) return;
    const created = returnedState.material;
    const kind = acceptedWorldKind;
    const createdKind = created?.campaignId === campaignId
      ? worldKinds.find(worldKind => worldKind === created.kind)
      : undefined;
    if (created && createdKind) {
      setRefreshKeys(current => ({ ...current, [createdKind]: created.id }));
    }
    const materialReturnSearch = returnedState.materialReturnSearch;
    if (typeof materialReturnSearch === 'string') {
      if (!kind) return;
      setNavigatorSearches(current => {
        const values = current.scope === expansionScope ? current.values : {};
        return {
          scope: expansionScope,
          values: { ...values, world: { draft: materialReturnSearch, query: materialReturnSearch.trim() } },
        };
      });
    }
  }, [accepted.key, acceptedWorldKind, campaignId, expansionScope, returnedState?.material, returnedState?.materialReturnSearch]);

  const isWorldKindExpanded = (kind: WorldKind) => expandedSet.has(`world-kind:${kind}`);
  const loadWorldKind = (kind: WorldKind) => selectedSection === 'world'
    && (worldSearchQuery !== '' || isWorldKindExpanded(kind));
  const worldLists = {
    lore: useWorldMaterialList({ campaignId, kind: 'lore', mode, scope: `${worldScope}:lore`, search: worldSearchQuery, refreshKey: refreshKeys.lore ?? '', enabled: loadWorldKind('lore') }),
    locations: useWorldMaterialList({ campaignId, kind: 'locations', mode, scope: `${worldScope}:locations`, search: worldSearchQuery, refreshKey: refreshKeys.locations ?? '', enabled: loadWorldKind('locations') }),
    organizations: useWorldMaterialList({ campaignId, kind: 'organizations', mode, scope: `${worldScope}:organizations`, search: worldSearchQuery, refreshKey: refreshKeys.organizations ?? '', enabled: loadWorldKind('organizations') }),
  };
  const rulesList = useWorldMaterialList({
    campaignId,
    kind: 'rules',
    mode,
    scope: `${worldScope}:rules`,
    search: selectedSection === 'system' ? searchQuery : '',
    refreshKey: refreshKeys.rules ?? '',
    enabled: selectedSection === 'system' && (expandedSet.has('system-rules') || Boolean(searchQuery)),
  });
  useEffect(() => {
    const change = metadataChanges.change;
    if (!change || change.scope !== metadataChanges.scope) return;
    const token = `${change.scope}:${change.id}`;
    if (processedMetadataChange.current === token) return;
    if (change.entity !== 'world' || change.ref.campaignId !== campaignId) {
      processedMetadataChange.current = token;
      return;
    }
    const source = change.ref.kind === 'rules' ? rulesList : worldLists[change.ref.kind];
    if (!source.enabled) {
      processedMetadataChange.current = token;
      return;
    }
    if (!source.data) return;
    processedMetadataChange.current = token;
    const index = source.data.findIndex(item => item.id === change.ref.materialId);
    if (index < 0) {
      source.reload();
      return;
    }
    const currentRevision = String(source.data[index].metadataRevision);
    if (currentRevision === String(change.metadata.metadataRevision)) return;
    if (currentRevision !== String(change.previousRevision)) {
      source.reload();
      return;
    }
    const next = [...source.data];
    next[index] = change.metadata;
    source.setData(next);
  }, [campaignId, metadataChanges.change, metadataChanges.scope, rulesList, worldLists]);
  useEffect(() => {
    const event = deletion.confirmed;
    if (!event || event.ref.campaignId !== campaignId) return;
    setRefreshKeys(current => ({ ...current, [event.ref.kind]: `${event.id}:${event.ref.materialId}` }));
  }, [campaignId, deletion.confirmed]);
  const worldList = worldLists[activeWorldKind];
  const legacyCharacterListPath = path(`/${campaignId}/${mode}/world/characters`);
  const listingCharactersInWork = accepted.pathname === legacyCharacterListPath;
  const permittedCharacters = directory?.scope === directoryScope
    ? directory.records.filter(record => record.access.status === 'allowed')
    : [];
  const characterDeleteAllowedRef = useRef(false);
  characterDeleteAllowedRef.current = mode === 'gm' && canWrite && !permissionsLoading && permissions.canManageAccess;
  const canDeleteCharacter = useCallback(() => characterDeleteAllowedRef.current, []);
  const characterTreeNode = (record: CharacterDirectoryRecord): NavigationTreeNode => {
    const { character, access } = record;
    return {
      id: `character:${character.id}`,
      label: character.name,
      actions: <NavigatorEntryActions
        name={character.name}
        edit={access.status === 'allowed' && access.permissions.canWrite ? {
          label: `Редактировать персонажа ${character.name}`,
          onClick: () => {
            const basePath = path(`/${campaignId}/${mode}/characters/${encodeURIComponent(character.id)}`);
            const isCurrentCharacter = accepted.pathname === basePath || accepted.pathname.startsWith(`${basePath}/`);
            const target = isCurrentCharacter ? `${accepted.pathname}${accepted.search}${accepted.hash}` : basePath;
            const previousState = accepted.state && typeof accepted.state === 'object' && !Array.isArray(accepted.state)
              ? accepted.state as Record<string, unknown>
              : {};
            navigate(target, { state: {
              ...previousState,
              characterEditIntent: { campaignId, characterId: character.id, token: crypto.randomUUID() },
            } });
          },
        } : undefined}
        remove={canDeleteCharacter() ? {
          label: `Удалить персонажа ${character.name}`,
          onClick: () => characterDeletion.request(
            { campaignId, characterId: character.id },
            canDeleteCharacter,
          ),
        } : undefined}
      />,
    };
  };
  const characterPermissionPending = Boolean(directory?.records.some(record => record.access.status === 'checking'));
  const characterSectionEmpty = Boolean(directory?.characters
    && directory.records.every(record => record.access.status !== 'checking')
    && !directory.records.some(record => record.access.status === 'error')
    && !permittedCharacters.length);
  const classifiedCharacterIds = assignmentResource.data ? new Set(assignableCharacterIds) : new Set<string>();
  const groupedCharacterNodes: NavigationTreeNode[] = characterImportanceGroups.map(({ importance, label }) => {
    const characters = permittedCharacters
      .filter(record => !assignmentResource.data || classifiedCharacterIds.has(record.character.id))
      .filter(record => !assignmentResource.data?.has(record.character.id))
      .filter(record => record.character.importance === importance)
      .map(characterTreeNode);
    const statusNode: NavigationTreeNode = {
      id: `character-status:${importance}`,
      label: listingCharactersInWork
        ? 'Список открыт в рабочей области'
        : characterPermissionPending
          ? 'Загрузка...'
          : directory?.error
            ? 'Список недоступен'
            : 'Пусто',
      state: listingCharactersInWork || directory?.error
        ? undefined
        : characterPermissionPending ? 'loading' : 'empty',
      disabled: true,
    };
    const children: NavigationTreeNode[] = characters.length ? characters : [statusNode];
    return {
      id: characterGroupId(importance),
      label,
      children,
    };
  });
  const assignedPlayerCharacters = assignmentResource.data
    ? permittedCharacters.filter(record => assignmentResource.data?.has(record.character.id))
      .map(characterTreeNode)
    : [];
  const playerCharacterNodes: NavigationTreeNode[] = characterSectionEmpty
    ? [{ id: 'characters-empty', label: 'Пусто', state: 'empty', disabled: true }]
    : permittedCharacters.map(characterTreeNode);
  const assignmentStatusNode: NavigationTreeNode = {
    id: 'character-assigned-players:empty',
    label: assignmentResource.data
      ? permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id))
        ? 'Назначения части персонажей не проверены'
        : 'Пусто'
      : 'Назначения пока не подтверждены',
    state: assignmentResource.data
      ? permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id)) ? 'info' : 'empty'
      : 'info',
    disabled: true,
  };
  const assignmentCharacterNodes: NavigationTreeNode[] = assignedPlayerCharacters.length
    ? assignedPlayerCharacters
    : assignmentResource.loading && !assignmentResource.data
      ? [{ id: 'character-assigned-players:loading', label: 'Загрузка...', state: 'loading', disabled: true }]
      : [assignmentStatusNode];
  const unverifiedCharacterGroups: NavigationTreeNode[] = characterImportanceGroups.map(({ importance, label }) => {
    const characters = permittedCharacters
      .filter(record => !classifiedCharacterIds.has(record.character.id) && record.character.importance === importance)
      .map(characterTreeNode);
    const emptyNode: NavigationTreeNode = {
      id: `character-unverified:${importance}:empty`,
      label: 'Пусто',
      state: 'empty',
      disabled: true,
    };
    const children: NavigationTreeNode[] = characters.length ? characters : [emptyNode];
    return { id: `character-unverified:${importance}`, label, children };
  });
  const characterNodes: NavigationTreeNode[] = mode === 'player'
      ? playerCharacterNodes
      : [
      {
        id: 'character-assigned-players',
        label: 'Персонажи игроков',
        children: assignmentCharacterNodes,
      },
      ...groupedCharacterNodes,
      ...(assignmentResource.data && permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id))
        ? [{
          id: 'character-assignment-unverified',
          label: 'По важности — назначения не проверены',
          children: unverifiedCharacterGroups,
        }]
        : []),
    ];
  const visibleCharacterNodes: NavigationTreeNode[] = selectedSection === 'characters'
    && (!directory?.enabled || directory.loading && !directory.characters)
    || characterPermissionPending && !permittedCharacters.length
    ? [{ id: 'characters-loading', label: 'Загрузка...', state: 'loading', disabled: true }]
    : mode === 'gm' && characterSectionEmpty
      ? [{ id: 'characters-empty', label: 'Пусто', state: 'empty', disabled: true }]
      : characterNodes;

  const goTo = (target: string, state?: unknown) => {
    const to = path(target);
    if (accepted.pathname === to && state === undefined) {
      onShowWork();
      return;
    }
    navigate(to, state === undefined ? undefined : { state });
  };
  const createAction = (kind: WorldKind) => mode === 'gm' && canWrite && !permissionsLoading
    ? <IconButton
      icon="add"
      title={`Создать: ${materialLabels[kind].createLabel.toLowerCase()}`}
      ariaLabel={`Создать: ${materialLabels[kind].createLabel.toLowerCase()}`}
      size="small"
      variant="ghost"
      onClick={() => goTo(`${worldPath(campaignId, 'gm', kind)}/new`, { materialReturnSearch: worldSearchQuery })}
    />
    : undefined;
  const materialChildren = (kind: MaterialKind, section: 'world' | 'system'): NavigationTreeNode[] => {
    const resource = kind === 'rules' ? rulesList : worldLists[kind];
    const materialSearch = section === 'world' ? worldSearchQuery : searchQuery;
    const expanded = section === 'world' ? isWorldKindExpanded(kind as WorldKind) : expandedSet.has('system-rules');
    if (!materialSearch && !expanded) return [{ id: `world-load:${kind}`, label: 'Раскройте группу для загрузки записей', disabled: true }];
    if (resource.loading && !resource.data) return [{ id: `world-loading:${kind}`, label: 'Загрузка...', state: 'loading', disabled: true }];
    if (resource.error && !resource.data) return [{ id: `world-error:${kind}`, label: 'Не удалось загрузить записи', disabled: true }];
    if (!resource.entries.length) return [{
      id: `world-empty:${kind}`,
      label: materialSearch ? 'Совпадений нет' : 'Пусто',
      state: 'empty',
      disabled: true,
    }];
    return resource.entries.map(item => ({
      id: `world-material:${kind}:${item.id}`,
      label: item.title,
      actions: <NavigatorEntryActions
        name={item.title}
        edit={mode === 'gm' && canWrite && !permissionsLoading ? {
          label: `Редактировать: ${item.title}`,
          onClick: () => goTo(materialPath(campaignId, 'gm', section, kind, item.id), { materialEditRequested: true, materialId: item.id, materialKind: kind }),
        } : undefined}
        remove={mode === 'gm' && canWrite && !permissionsLoading ? {
          label: `Удалить: ${item.title}`,
          onClick: () => deletion.requestEntry(
            { campaignId, kind, materialId: item.id },
            materialLabels[kind].entityLabel,
            () => mode === 'gm' && canWrite && !permissionsLoading,
          ),
        } : undefined}
      />,
    }));
  };
  const catalogModels = Object.fromEntries(catalogKinds.map(kind => {
    const source = catalogDirectories[kind];
    const forbidden = source.catalog.error instanceof CampaignApiError
      && (source.catalog.error.status === 403 || source.catalog.error.status === 404);
    const groupsForbidden = source.groups.error instanceof CampaignApiError
      && (source.groups.error.status === 403 || source.groups.error.status === 404);
    const model = source.catalog.data && !forbidden
      ? buildCatalogBrowseModel({
        rootCatalog: source.catalog.data,
        groups: groupsForbidden ? [] : source.groups.data?.groups ?? [],
        memberships: source.memberships.data ?? [],
        kind,
        search: selectedSection === 'catalog' ? searchQuery : '',
        summariesReady: Boolean(source.groups.data) && !source.groups.error,
        membershipsReady: Boolean(source.memberships.data) && !source.memberships.error && !source.groups.error,
      })
      : undefined;
    return [kind, { source, model, forbidden, groupsForbidden }];
  })) as Record<CatalogKind, {
    source: typeof itemDirectory;
    model: ReturnType<typeof buildCatalogBrowseModel> | undefined;
    forbidden: boolean;
    groupsForbidden: boolean;
  }>;
  const catalogTargets = new Map<string, { kind: CatalogKind; id: string }>();
  const catalogEntryTreeNode = (kind: CatalogKind, sectionKey: string, entry: CatalogMetadata): NavigationTreeNode => {
    const id = catalogEntryNode(kind, sectionKey, entry.id);
    catalogTargets.set(id, { kind, id: entry.id });
    return {
      id,
      label: entry.name,
      actions: <NavigatorEntryActions
        name={entry.name}
        edit={canEditCatalogEntry(entry) ? {
          label: `Редактировать ${entry.name}`,
          onClick: () => navigate(path(`${catalogEntryPath(campaignId, mode, kind, entry.id)}?edit=1`)),
        } : undefined}
        remove={canDeleteCatalogEntry(kind) ? {
          label: `Удалить ${entry.name}`,
          onClick: () => catalogDeletion.request(
            { campaignId, kind, entryId: entry.id },
            entry.name,
            entry.metadataRevision,
            deletePermission(kind),
          ),
        } : undefined}
      />,
    };
  };
  const catalogSectionNodes = (kind: CatalogKind, section: CatalogBrowseSection): NavigationTreeNode[] => {
    const groupNode = `catalog-section:${kind}:${section.key}`;
    const entryNodes = section.ownEntries.map(entry => catalogEntryTreeNode(kind, section.key, entry));
    const stateNodes = section.state === 'loading'
        ? [{ id: `${groupNode}:loading`, label: 'Загрузка...', state: 'loading', disabled: true }]
      : section.state === 'error'
        ? [{ id: `${groupNode}:error`, label: 'Не удалось загрузить состав группы', disabled: true }]
        : section.diagnostics.length
          ? [{ id: `${groupNode}:diagnostics`, label: 'Есть проблемы с условиями группы', disabled: true }]
          : [];
    return [{
      id: groupNode,
      label: section.title,
      children: [...stateNodes, ...entryNodes, ...section.children.flatMap(child => catalogSectionNodes(kind, child))],
    }];
  };
  const catalogCategoryChildren = (kind: CatalogKind): NavigationTreeNode[] => {
    const { source, model, forbidden, groupsForbidden } = catalogModels[kind];
    if (!expandedSet.has(catalogKindNode(kind)) && !(selectedSection === 'catalog' && searchQuery)) {
      return [{ id: `${catalogKindNode(kind)}:unloaded`, label: 'Раскройте категорию для загрузки записей', disabled: true }];
    }
    if (source.catalog.loading && !source.catalog.data) {
      return [{ id: `${catalogKindNode(kind)}:loading`, label: 'Загрузка...', state: 'loading', disabled: true }];
    }
    if (forbidden) {
      return [{ id: `${catalogKindNode(kind)}:forbidden`, label: 'Категория недоступна', disabled: true }];
    }
    if (source.catalog.error && !source.catalog.data) {
      return [{ id: `${catalogKindNode(kind)}:error`, label: 'Не удалось загрузить записи', disabled: true }];
    }
    if (!model) return [{ id: `${catalogKindNode(kind)}:empty`, label: 'Пусто', state: 'empty', disabled: true }];
    if (source.groups.loading && !source.groups.data) {
      return [{ id: `${catalogKindNode(kind)}:groups-loading`, label: 'Загрузка...', state: 'loading', disabled: true }];
    }
    const groupUnavailable = groupsForbidden
      || Boolean(source.groups.error && !source.groups.data)
      || Boolean(source.memberships.error && !source.memberships.data);
    const sections: NavigationTreeNode[] = groupUnavailable ? [] : model.sections.flatMap(section => section.key === 'ungrouped'
      ? section.ownEntries.map(entry => {
        return catalogEntryTreeNode(kind, 'ungrouped', entry);
      })
      : catalogSectionNodes(kind, section));
    if (model.ungroupedState === 'loading') sections.unshift({ id: `${catalogKindNode(kind)}:membership-loading`, label: 'Загрузка...', state: 'loading', disabled: true });
    if (model.ungroupedState === 'unavailable' || groupUnavailable) sections.unshift({
      id: `${catalogKindNode(kind)}:membership-error`,
      label: 'Состав групп недоступен',
      disabled: true,
    });
    if (model.noMatches && !searchQuery) {
      sections.unshift({ id: `${catalogKindNode(kind)}:empty`, label: 'Пусто', state: 'empty', disabled: true });
    } else if (!sections.length && source.groups.data && model.ungroupedState === 'ready') {
      sections.push({ id: `${catalogKindNode(kind)}:empty`, label: 'Пусто', state: 'empty', disabled: true });
    }
    return sections;
  };

  const nodes: NavigationTreeNode[] = (() => {
    switch (selectedSection) {
      case 'overview':
        return [{ id: 'overview', label: 'Обзор кампании' }];
      case 'characters':
        return visibleCharacterNodes;
      case 'world':
        return worldKinds.map(kind => ({
          id: `world-kind:${kind}`,
          label: materialLabels[kind].tabLabel,
          actions: createAction(kind),
          children: materialChildren(kind, 'world'),
        }));
      case 'catalog':
        return catalogKinds.map(kind => ({
          id: catalogKindNode(kind),
          label: catalogKindName(kind),
          actions: <>
            {mode === 'gm' && canWrite && !permissionsLoading && catalogCreate && <IconButton
              icon="add"
              title={`Создать: ${kind === 'Item' ? 'предмет' : 'навык'}`}
              ariaLabel={`Создать: ${kind === 'Item' ? 'предмет' : 'навык'}`}
              size="small"
              variant="ghost"
              onClick={() => {
                activateCatalogKind(kind);
                catalogCreate.setDialog({ initialKind: kind });
              }}
            />}
            {mode === 'gm' && canWrite && !permissionsLoading && <DropdownMenu
              buttonTitle={`Инструменты: ${catalogKindName(kind).toLowerCase()}`}
              items={[
                {
                  label: 'Атрибуты каталога',
                  icon: <NavigationIcon name="function" />,
                  onClick: () => { activateCatalogKind(kind); setCatalogTool({ kind, tool: 'attributes' }); },
                },
                {
                  label: 'Группы каталога',
                  icon: <NavigationIcon name="archive" />,
                  onClick: () => { activateCatalogKind(kind); setCatalogTool({ kind, tool: 'groups' }); },
                },
              ]}
            />}
          </>,
          children: catalogCategoryChildren(kind),
        }));
      case 'system':
        return systemSectionEntries(mode).filter(entry => entry.id === 'system-rules' || canWrite).map(entry => {
          if (entry.id === 'system-rules') return {
            id: entry.id,
            label: entry.label,
            actions: mode === 'gm' && canWrite && !permissionsLoading
              ? <IconButton
                icon="add"
                title="Создать: правило"
                ariaLabel="Создать: правило"
                size="small"
                variant="ghost"
                onClick={() => goTo(`/${campaignId}/gm/system/rules/new`, { materialReturnSearch: searchQuery })}
              />
              : undefined,
            children: materialChildren('rules', 'system'),
          };
          if (entry.id === 'system-views') {
            const viewEntries: NavigationTreeNode[] = viewDirectory.loading && !viewDirectory.data && !viewDirectory.views.length
              ? [{ id: 'system-views:loading', label: 'Загрузка отображений…', state: 'loading', disabled: true }]
              : viewDirectory.error && !viewDirectory.data && !viewDirectory.views.length
                ? [{ id: 'system-views:error', label: 'Не удалось загрузить отображения', disabled: true }]
                : viewDirectory.views.length
                  ? viewDirectory.views.map(view => {
                    const ref = { campaignId, viewId: view.id, metadataRevision: view.metadataRevision, name: view.name };
                    const canDelete = canWrite && !permissionsLoading && viewDeletion.canRequest(ref);
                    return {
                      id: `view:${view.id}`,
                      label: view.name,
                      actions: mode === 'gm' && canWrite && !permissionsLoading
                        ? <NavigatorEntryActions
                          name={view.name}
                          edit={{
                            label: `Редактировать отображение ${view.name}`,
                            onClick: () => goTo(viewPath(campaignId, view.id)),
                          }}
                          remove={canDelete ? {
                            label: `Удалить отображение ${view.name}`,
                            onClick: () => viewDeletion.request(
                              ref,
                              'navigator',
                              `Удалить сохранённое отображение «${view.name}» вместе с его содержимым и сведениями? Назначения не изменяются. Если отображение выбрано назначением по умолчанию, сервер откажет в удалении. Локальный черновик редактора, если он есть, останется в браузере.`,
                            ),
                          } : undefined}
                        />
                        : undefined,
                    };
                  })
                  : [{ id: 'system-views:empty', label: 'Пусто', state: 'empty', disabled: true }];
            return {
              id: entry.id,
              label: entry.label,
              actions: canWrite && !permissionsLoading
                ? <IconButton
                  icon="add"
                  title="Создать отображение"
                  ariaLabel="Создать отображение"
                  size="small"
                  variant="ghost"
                  onClick={() => goTo(viewCreatePath(campaignId))}
                />
                : undefined,
              children: [
                ...viewEntries,
                { id: 'system-view-assignments', label: 'Назначения отображений' },
              ],
            };
          }
          return { id: entry.id, label: entry.label };
        });
      case 'management':
        return campaignManagementEntries.map(entry => ({ id: entry.id, label: entry.label }));
    }
  })();
  const searchResult = normalizedSearchQuery
    ? filterNavigationNodes(nodes, normalizedSearchQuery)
    : { nodes, expandedIds: [] as string[] };
  const treeNodes = searchResult.nodes;
  const queryExpandedSet = new Set(searchResult.expandedIds);
  const treeExpandedIds = [...new Set([...expandedIds, ...searchResult.expandedIds])];
  const catalogRouteTargetId = activeRouteNode?.startsWith('catalog-route:')
    ? [...catalogTargets].find(([, target]) => `${target.kind}:${target.id}` === activeRouteNode.slice('catalog-route:'.length))?.[0]
    : undefined;
  const routeTargetId = catalogRouteTargetId
    ?? (activeRouteNode === 'catalog-items'
      ? catalogKindNode('Item')
      : activeRouteNode === 'catalog-skills'
        ? catalogKindNode('Skill')
        : activeRouteNode);
  const routeFallbackId = acceptedWorldKind && activeRouteNode?.startsWith('world-material:')
    ? `world-kind:${acceptedWorldKind}`
    : activeRouteNode?.startsWith('world-material:rules:')
      ? 'system-rules'
      : activeRouteNode?.startsWith('view:') || activeRouteNode === 'system-view-assignments'
        ? 'system-views'
    : acceptedCatalogKind && activeRouteNode?.startsWith('catalog-route:')
      ? catalogKindNode(acceptedCatalogKind)
      : undefined;
  const routePathNodes = findNavigationPath(nodes, routeTargetId, routeFallbackId);
  const routeExpansionIds = routePathNodes
    ?.filter(node => node.children !== undefined)
    .map(node => node.id) ?? [];
  const routeExpansionKey = `${expansionScope}:${accepted.key}:${accepted.pathname}:${activeRouteNode ?? ''}`;
  const routeExpansionSignature = routeExpansionIds.join('\u0000');
  useEffect(() => {
    let progress = routeExpansionProgress.current;
    if (progress.key !== routeExpansionKey) {
      progress = { key: routeExpansionKey, applied: new Set(), dismissed: false };
      routeExpansionProgress.current = progress;
    }
    if (progress.dismissed) return;
    const requestedIds = routeExpansionSignature ? routeExpansionSignature.split('\u0000') : [];
    const pendingIds = requestedIds.filter(id => !progress.applied.has(id));
    if (!pendingIds.length) return;
    pendingIds.forEach(id => progress.applied.add(id));
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : defaultExpandedValues();
      const currentIds = values[selectedSection] ?? [];
      const nextIds = [...currentIds, ...pendingIds.filter(id => !currentIds.includes(id))];
      if (nextIds.length === currentIds.length) return current;
      return {
        scope: expansionScope,
        values: { ...values, [selectedSection]: nextIds },
      };
    });
  }, [routeExpansionKey, routeExpansionSignature, expansionScope, selectedSection]);
  const onExpandedChange = (next: string[]) => {
    const manualNext = next.filter(id => !queryExpandedSet.has(id));
    queryExpandedSet.forEach(id => {
      if (expandedSet.has(id) && !manualNext.includes(id)) manualNext.push(id);
    });
    const changedIds = [
      ...expandedIds.filter(id => !manualNext.includes(id)),
      ...manualNext.filter(id => !expandedSet.has(id)),
    ];
    changedIds.forEach(id => {
      if (id.startsWith('catalog-kind:')) {
        const kind = id.slice('catalog-kind:'.length) as CatalogKind;
        if (catalogKinds.includes(kind)) {
          if (manualNext.includes(id)) activateCatalogKind(kind);
        }
      }
    });
    if (changedIds.some(id => routeExpansionIds.includes(id) && expandedSet.has(id) && !manualNext.includes(id))) {
      const progress = routeExpansionProgress.current;
      if (progress.key === routeExpansionKey) progress.dismissed = true;
    }
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : expandedValues;
      return {
        scope: expansionScope,
        values: { ...values, [selectedSection]: manualNext },
      };
    });
  };

  const openNode = (nodeId: string) => {
    const catalogTarget = catalogTargets.get(nodeId);
    if (catalogTarget) {
      const target = path(catalogEntryPath(campaignId, mode, catalogTarget.kind, catalogTarget.id));
      if (accepted.pathname === target) onShowWork();
      else navigate(target);
      return;
    }
    for (const kind of worldKinds) {
      const prefix = `world-material:${kind}:`;
      if (nodeId.startsWith(prefix)) {
        const materialId = nodeId.slice(prefix.length);
        if (materialId) goTo(worldPath(campaignId, mode, kind, materialId));
        return;
      }
    }
    if (nodeId.startsWith('world-material:rules:')) {
      const materialId = nodeId.slice('world-material:rules:'.length);
      if (materialId) goTo(materialPath(campaignId, mode, 'system', 'rules', materialId));
      return;
    }
    if (nodeId.startsWith('character:')) {
      goTo(`/${campaignId}/${mode}/characters/${encodeURIComponent(nodeId.slice('character:'.length))}`);
      return;
    }
    if (nodeId.startsWith('view:')) {
      goTo(viewPath(campaignId, nodeId.slice('view:'.length)));
      return;
    }
    const destinations: Record<string, string> = {
      overview: `/${campaignId}/gm/overview`,
      'characters-entry': `/${campaignId}/${mode}/characters`,
      'world-characters': `/${campaignId}/${mode}/world/characters`,
      'catalog-items': `/${campaignId}/${mode}/catalog/items`,
      'catalog-skills': `/${campaignId}/${mode}/catalog/skills`,
    };
    systemSectionEntries(mode).forEach(entry => {
      destinations[entry.id] = `/${campaignId}/${mode}/system/${entry.path}`;
    });
    destinations['system-view-assignments'] = viewAssignmentsPath(campaignId);
    campaignManagementEntries.forEach(entry => {
      destinations[entry.id] = `/${campaignId}/gm/settings/${entry.path}`;
    });
    const destination = destinations[nodeId];
    if (destination) goTo(destination);
  };

  const worldSearchErrorKinds = worldKinds.filter(kind => Boolean(worldLists[kind].error));
  const worldSearchLoading = worldKinds.some(kind => worldLists[kind].loading && !worldLists[kind].data);
  const activeCatalogStatusKind = selectedSection === 'catalog' && searchQuery
    ? catalogKinds.find(kind => {
      const { source, model, forbidden, groupsForbidden } = catalogModels[kind];
      return forbidden || Boolean(source.catalog.error) || Boolean(source.groups.error) || Boolean(source.memberships.error)
        || !source.enabled || source.catalog.loading || source.groups.loading || source.memberships.loading
        || !source.catalog.data || !source.groups.data || !source.memberships.data
        || groupsForbidden || model?.ungroupedState !== 'ready';
    })
      ?? catalogKinds.find(kind => !catalogModels[kind].source.catalog.data)
    : acceptedCatalogKind
      ?? catalogKinds.find(kind => expandedSet.has(catalogKindNode(kind)));
  const catalogStatus = activeCatalogStatusKind ? catalogModels[activeCatalogStatusKind] : undefined;
  const navigatorSearchLoading = selectedSection === 'world'
    ? worldSearchQuery ? worldSearchLoading : worldList.loading
    : selectedSection === 'characters'
      ? Boolean(directory?.loading || directory?.records.some(record => record.access.status === 'checking') || assignmentResource.loading)
      : selectedSection === 'catalog'
        ? catalogKinds.some(kind => !catalogModels[kind].source.enabled || catalogModels[kind].source.catalog.loading || catalogModels[kind].source.groups.loading || catalogModels[kind].source.memberships.loading)
        : selectedSection === 'system' && searchQuery
          ? rulesList.loading || viewDirectory.loading
          : selectedSection === 'system' && expandedSet.has('system-views')
            ? viewDirectory.loading
          : false;
  const navigatorFilter = selectedSection === 'overview'
    ? undefined
    : <SearchBar
      searchTerm={activeSearch.draft}
      onSearchChange={updateSearchDraft}
      onSearch={applySearch}
      onSubmit={applySearch}
      aria-label={`Поиск: ${sections.find(section => section.id === selectedSection)?.label ?? 'кампания'}`}
      placeholder={`Поиск по ${sections.find(section => section.id === selectedSection)?.label.toLowerCase() ?? 'кампании'}…`}
      loading={navigatorSearchLoading}
      compact
    />;
  const navigatorBaseStatus = selectedSection === 'world'
    ? worldSearchQuery
      ? worldSearchErrorKinds.length
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={() => worldSearchErrorKinds.forEach(kind => worldLists[kind].reload())}>Повторить</Button>}>Не удалось загрузить часть материалов мира.</StatePanel>
        : undefined
      : worldList.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={worldList.reload}>Повторить</Button>}>Не удалось загрузить {materialLabels[activeWorldKind].listLabel}.</StatePanel>
        : undefined
      : selectedSection === 'catalog' && catalogStatus
        ? catalogStatus.forbidden
            ? <StatePanel kind="error">Категория недоступна.</StatePanel>
              : catalogStatus.source.catalog.error
              ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={catalogStatus.source.catalog.reload}>Повторить</Button>}>Не удалось загрузить каталог.</StatePanel>
              : catalogStatus.groupsForbidden
                ? <StatePanel kind="error">Группы каталога недоступны.</StatePanel>
                : catalogStatus.source.groups.error
                  ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={catalogStatus.source.groups.reload}>Повторить</Button>}>Не удалось загрузить группы каталога.</StatePanel>
                : catalogStatus.model?.ungroupedState === 'unavailable'
                      || catalogStatus.source.memberships.data?.some(result => Boolean(result.error))
                      ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={catalogStatus.source.invalidateMemberships}>Повторить загрузку групп</Button>}>Не удалось определить состав групп каталога.</StatePanel>
                      : undefined
      : selectedSection === 'characters' && directory?.enabled
      ? directory.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={directory.retry}>Повторить</Button>}>Не удалось загрузить список персонажей.</StatePanel>
          : directory.records.some(record => record.access.status === 'error')
            ? <StatePanel
              kind="error"
              actions={<Button
                size="small"
                variant="secondary"
                onClick={() => directory.records.forEach(record => {
                  if (record.access.status === 'error') record.access.retry();
                })}
              >Повторить проверку</Button>}
            >Не удалось проверить доступ к части персонажей. Их имена скрыты.</StatePanel>
            : undefined
      : selectedSection === 'system' && (viewDirectory.error && !viewDirectory.data || rulesList.error)
        ? <>
          {viewDirectory.error && !viewDirectory.data && <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={viewDirectory.reload}>Повторить</Button>}>Не удалось загрузить отображения.</StatePanel>}
          {rulesList.error && <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={rulesList.reload}>Повторить</Button>}>Не удалось загрузить правила.</StatePanel>}
        </>
        : undefined;
  const assignmentStatus = selectedSection === 'characters' && mode === 'gm' && assignmentResource.enabled
    ? assignmentResource.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={assignmentResource.reload}>Повторить загрузку назначений</Button>}>Не удалось определить назначения. Пока отображаются группы по важности.</StatePanel>
        : undefined
    : undefined;
  const navigatorStatus = navigatorBaseStatus || assignmentStatus
    ? <>{navigatorBaseStatus}{assignmentStatus}</>
    : undefined;
  const searchEmptyState = normalizedSearchQuery && treeNodes.length === 0 && navigatorStatus === undefined
    ? <StatePanel kind="empty">Совпадений нет.</StatePanel>
    : undefined;
  const locationKey = `${accepted.key}:${accepted.pathname}${accepted.search}${accepted.hash}`;
  const navigatorBodyRef = useRef<HTMLDivElement>(null);
  const workAreaRef = useRef<HTMLElement>(null);
  const scrollPositions = useRef({ navigator: 0, work: 0 });
  const previousMobileMode = useRef(mobileNavigatorOpen);
  const scrollScope = useRef(expansionScope);
  useEffect(() => {
    const body = navigatorBodyRef.current;
    if (!body) return;
    const record = () => { scrollPositions.current.navigator = body.scrollTop; };
    body.addEventListener('scroll', record, { passive: true });
    return () => body.removeEventListener('scroll', record);
  }, []);
  useLayoutEffect(() => {
    if (scrollScope.current !== expansionScope) {
      scrollScope.current = expansionScope;
      scrollPositions.current = { navigator: 0, work: 0 };
    }
    if (previousMobileMode.current === mobileNavigatorOpen) return;
    if (previousMobileMode.current) scrollPositions.current.navigator = navigatorBodyRef.current?.scrollTop ?? scrollPositions.current.navigator;
    else scrollPositions.current.work = workAreaRef.current?.scrollTop ?? scrollPositions.current.work;
    previousMobileMode.current = mobileNavigatorOpen;
    if (mobileNavigatorOpen) {
      if (navigatorBodyRef.current) navigatorBodyRef.current.scrollTop = scrollPositions.current.navigator;
    } else if (workAreaRef.current) {
      workAreaRef.current.scrollTop = scrollPositions.current.work;
    }
  }, [expansionScope, mobileNavigatorOpen]);
  const previousAccepted = useRef(locationKey);
  useEffect(() => {
    if (previousAccepted.current === locationKey) return;
    previousAccepted.current = locationKey;
    if (acceptedWorldListPath) {
      onSelectSection(selectedSection);
      return;
    }
    if (returnedState?.material && acceptedWorldKind && accepted.pathname === path(worldPath(campaignId, mode, acceptedWorldKind))) {
      onSelectSection(selectedSection);
      return;
    }
    onShowWork();
  }, [locationKey, acceptedWorldListPath, onSelectSection, onShowWork, selectedSection, returnedState?.material, acceptedWorldKind, accepted.pathname, path, campaignId, mode]);

  const selectedCatalogCategory = activeRouteNode === 'catalog-items'
    ? catalogKindNode('Item')
    : activeRouteNode === 'catalog-skills' ? catalogKindNode('Skill') : undefined;
  const treeSelectedId = catalogRouteTargetId ?? selectedCatalogCategory ?? (selectedNode || activeRouteNode);

  return <CampaignNavigatorContext.Provider value={true}>
   <CampaignMobileNavigatorContext.Provider value={isMobile}>
    <div className={styles.workspace}>
          <div className={[styles.desktopNavigator, isMobile && !mobileNavigatorOpen && styles.navigatorHiddenMobile].filter(Boolean).join(' ')}>
        <NavigatorPanel
          title={selectedSection === 'characters' && mode === 'player' ? 'Мои персонажи' : sections.find(section => section.id === selectedSection)?.label ?? 'Навигатор'}
          actions={selectedSection === 'characters' ? <>
            <DropdownMenu
              buttonTitle="Действия с персонажами"
              items={[mode === 'gm'
                ? { label: 'Открыть список персонажей', icon: <NavigationIcon name="people" />, to: legacyCharacterListPath }
                : { label: 'Открыть выбор персонажа', icon: <NavigationIcon name="people" />, to: path(`/${campaignId}/player/characters`) }]}
            />
            {mode === 'gm' && canWrite && !permissionsLoading && <IconButton
              icon="add"
              title="Создать персонажа"
              ariaLabel="Создать персонажа"
              size="small"
              variant="ghost"
              onClick={() => setCharacterCreateOpen(true)}
            />}
          </> : undefined}
          width={width}
          collapsed={isMobile ? false : collapsed}
          onWidthChange={onWidthChange}
          onCollapsedChange={onCollapsedChange}
          compact={isMobile}
          collapsibleCompact={false}
          bodyRef={navigatorBodyRef}
          filter={navigatorFilter}
          bodyClassName={styles.navigatorBody}
          suppressTooltips
        >
          <>
              <NavigationTree
              label={`Навигация: ${selectedSection === 'characters' && mode === 'player' ? 'Мои персонажи' : sections.find(section => section.id === selectedSection)?.label ?? 'кампания'}`}
              nodes={treeNodes}
              toggleBranchesOnLabel
              hideTooltips
              className={styles.navigatorTree}
              expandedIds={treeExpandedIds}
              selectedId={treeSelectedId}
              onSelect={setSelectedNode}
              onExpandedChange={onExpandedChange}
              onOpen={openNode}
            />
            <ViewDeletionFeedback origin="navigator" />
            {navigatorStatus ?? searchEmptyState}
          </>
        </NavigatorPanel>
      </div>
      <main ref={workAreaRef} onScroll={event => { scrollPositions.current.work = event.currentTarget.scrollTop; }} className={[styles.workArea, isMobile && mobileNavigatorOpen && styles.hiddenOnMobile].filter(Boolean).join(' ')}>
        {children}
      </main>
    </div>
    {characterCreateOpen && <CreateCharacter
      campaignId={campaignId}
      onClose={() => setCharacterCreateOpen(false)}
      onCreated={() => {
        if (directory?.scope === directoryScope) directory.retry();
      }}
    />}
    <CatalogCreationHost campaignId={campaignId} mode={mode} kind="Item" />
    <CatalogCreationHost campaignId={campaignId} mode={mode} kind="Skill" />
    {catalogTool?.tool === 'attributes' && <CatalogAttributesDialog
      key={`${catalogTool.kind}:attributes`}
      campaignId={campaignId}
      kind={catalogTool.kind}
      canManage={mode === 'gm' && canWrite && !permissionsLoading}
      permissionsPending={permissionsLoading}
      onClose={() => setCatalogTool(undefined)}
      onSaved={catalogDirectories[catalogTool.kind].acceptSchema}
      onForbidden={reloadPermissions}
    />}
    {catalogTool?.tool === 'groups' && <CatalogGroupsDialog
      key={`${catalogTool.kind}:groups`}
      campaignId={campaignId}
      kind={catalogTool.kind}
      canManage={mode === 'gm' && canWrite && !permissionsLoading}
      permissionsPending={permissionsLoading}
      onClose={() => setCatalogTool(undefined)}
      onSaved={result => catalogDirectories[catalogTool.kind].updateGroups(result.data.groups.map(({ id, title, parentId }) => ({ id, title, parentId })), result.contentRevision)}
      onForbidden={reloadPermissions}
    />}
   </CampaignMobileNavigatorContext.Provider>
  </CampaignNavigatorContext.Provider>;
};

export const CampaignMobileNavigation: React.FC<{
  mobileNavigatorOpen: boolean;
  onShowSections: () => void;
  onShowWork: () => void;
}> = ({ mobileNavigatorOpen, onShowSections, onShowWork }) => <BottomNavigation
  aria-label="Рабочее пространство кампании"
  items={[
    { id: 'sections', label: 'Разделы', icon: <NavigationIcon name="layout" />, active: mobileNavigatorOpen, onClick: onShowSections },
    { id: 'work', label: 'Работа', icon: <NavigationIcon name="document" />, active: !mobileNavigatorOpen, onClick: onShowWork },
  ] as BottomNavigationItem[]}
/>;

const CampaignNavigator: React.FC<{
  campaignId: number;
  mode: 'gm' | 'player';
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  onSelectSection: (section: CampaignSectionId) => void;
  isMobile: boolean;
  mobileNavigatorOpen: boolean;
  onShowWork: () => void;
  width: number;
  collapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  children: React.ReactNode;
}> = props => {
  const { sessionKey, path } = useWorkspace();
  const accepted = useAcceptedLocation();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const routeNeedsCharacters = sectionForPath(accepted.pathname, path, props.campaignId, props.mode) === 'characters'
    || accepted.pathname === path(`/${props.campaignId}/${props.mode}/world/characters`);
  const enabled = props.selectedSection === 'characters' || routeNeedsCharacters;
  const scope = `${sessionKey}:${props.campaignId}:characters`;
  const activationScope = `${sessionKey}:${props.campaignId}:${props.mode}`;
  const [activation, setActivation] = useState({ scope: activationScope, enabled });
  const directoryEnabled = activation.scope === activationScope ? activation.enabled || enabled : enabled;
  useEffect(() => {
    if (activation.scope !== activationScope || directoryEnabled && !activation.enabled) {
      setActivation({ scope: activationScope, enabled: directoryEnabled });
    }
  }, [activation.scope, activation.enabled, activationScope, directoryEnabled]);
  return <CharacterDirectoryProvider scope={scope} campaignId={props.campaignId} mode={props.mode} enabled={directoryEnabled}>
    <CampaignNavigatorView
      {...props}
      canWrite={permissions.canWrite}
      permissionsLoading={permissionsLoading ?? false}
    />
  </CharacterDirectoryProvider>;
};

export default CampaignNavigator;
