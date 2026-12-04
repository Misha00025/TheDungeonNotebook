import React, { useCallback, useEffect, useRef, useState } from 'react';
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
} from '@tdn/shared';
import type { BottomNavigationItem, NavigationIconName, NavigationTreeNode } from '@tdn/shared';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useAcceptedLocation, useWorkspace } from './Workspace';
import { materialPath, useWorldMaterialList } from './World';
import CreateCharacter from './CreateCharacter';
import type { CharacterMetadata, WorldKind, WorldMaterial } from './types';
import { materialLabels } from './materialLabels';
import { catalogEntryPath, CatalogDirectoryActivationContext, useCatalogDirectory } from './CatalogDirectory';
import { buildCatalogBrowseModel } from './catalogBrowseModel';
import type { CatalogBrowseSection } from './catalogBrowseModel';
import type { CatalogKind } from './catalogTypes';
import { useCatalogCreateDialog } from './CatalogCreate';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import { CampaignApiError } from './api';
import { loadPlayerAssignedCharacterIds } from './playerCharacterAssignments';
import { useResource } from './hooks';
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
const defaultExpandedValues = (): ExpansionMap => ({
  world: ['world-kind:locations'],
  characters: characterImportanceGroups.map(group => characterGroupId(group.importance)),
});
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
  const routes: [string, string][] = [
    ['overview', path(`/${campaignId}/gm/overview`)],
    ['characters-entry', path(`/${campaignId}/${mode}/characters`)],
    ['world-characters', path(`/${campaignId}/${mode}/world/characters`)],
    ['catalog-items', path(`/${campaignId}/${mode}/catalog/items`)],
    ['catalog-skills', path(`/${campaignId}/${mode}/catalog/skills`)],
    ['system-rules', path(`/${campaignId}/${mode}/system/rules`)],
    ['system-templates', path(`/${campaignId}/gm/system/templates`)],
    ['system-formulas', path(`/${campaignId}/gm/system/formulas`)],
    ['system-views', path(`/${campaignId}/gm/system/views`)],
    ['management-general', path(`/${campaignId}/gm/settings`)],
    ['management-members', path(`/${campaignId}/gm/settings/members`)],
    ['management-export', path(`/${campaignId}/gm/settings/export`)],
  ];
  const match = routes.find(([, route]) => pathname === route);
  if (match) return match[0];
  for (const kind of catalogKinds) {
    const root = path(`/${campaignId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}`);
    if (pathname.startsWith(`${root}/`)) return `catalog-route:${kind}:${decodeURIComponent(pathname.slice(root.length + 1))}`;
  }
  for (const kind of worldKinds) {
    const root = path(worldPath(campaignId, mode, kind));
    if (pathname === root) return `world-kind:${kind}`;
    if (pathname.startsWith(`${root}/`)) return `world-material:${kind}:${decodeURIComponent(pathname.slice(root.length + 1))}`;
  }
  const sheet = pathname.match(new RegExp(`/${mode}/characters/([^/]+)`));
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
  mobileCollapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  onMobileCollapsedChange: (value: boolean) => void;
  children: React.ReactNode;
}> = ({
  campaignId, mode, canWrite, permissionsLoading, sections, selectedSection, onSelectSection,
  isMobile, mobileNavigatorOpen, onShowWork, width, collapsed, mobileCollapsed, onWidthChange,
  onCollapsedChange, onMobileCollapsedChange, children,
}) => {
  const { api, path, navigate, sessionKey } = useWorkspace();
  const directory = useCharacterDirectory();
  const { permissions } = useCampaignWorkspace();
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
  const activateCatalogKind = React.useContext(CatalogDirectoryActivationContext);
  const itemDirectory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:Item`, campaignId, kind: 'Item' });
  const skillDirectory = useCatalogDirectory({ scope: `${sessionKey}:${campaignId}:${mode}:Skill`, campaignId, kind: 'Skill' });
  const catalogDirectories: Record<CatalogKind, ReturnType<typeof useCatalogDirectory>> = { Item: itemDirectory, Skill: skillDirectory };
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
  const [activeCatalogKind, setActiveCatalogKind] = useState<CatalogKind>('Item');
  const [refreshKeys, setRefreshKeys] = useState<Partial<Record<WorldKind, string>>>({});
  const [characterCreateOpen, setCharacterCreateOpen] = useState(false);
  const previousAcceptedKey = useRef(accepted.key);
  const autoExpandedCharacterRoute = useRef('');
  const expandedValues: ExpansionMap = expansions.scope === expansionScope
    ? expansions.values
    : defaultExpandedValues();
  const expandedIds = expandedValues[selectedSection] ?? [];
  const expandedSet = new Set(expandedIds);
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
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : defaultExpandedValues();
      const worldExpanded = values.world ?? [];
      const nodeId = `world-kind:${acceptedWorldKind}`;
      return worldExpanded.includes(nodeId)
        ? { scope: expansionScope, values }
        : { scope: expansionScope, values: { ...values, world: [...worldExpanded, nodeId] } };
    });
  }, [acceptedWorldKind, expansionScope]);
  useEffect(() => {
    if (!acceptedCatalogKind) return;
    activateCatalogKind(acceptedCatalogKind);
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : defaultExpandedValues();
      const catalogExpanded = values.catalog ?? [];
      const category = catalogKindNode(acceptedCatalogKind);
      return {
        scope: expansionScope,
        values: {
          ...values,
          catalog: [...new Set([...catalogExpanded, category])],
        },
      };
    });
  }, [acceptedCatalogKind, activateCatalogKind, expansionScope]);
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
  const worldList = worldLists[activeWorldKind];
  const legacyCharacterListPath = path(`/${campaignId}/${mode}/world/characters`);
  const listingCharactersInWork = accepted.pathname === legacyCharacterListPath;
  const permittedCharacters = directory?.scope === directoryScope
    ? directory.records.filter(record => record.access.status === 'allowed')
    : [];
  const characterPermissionPending = Boolean(directory?.records.some(record => record.access.status === 'checking'));
  const characterSectionEmpty = Boolean(directory?.characters
    && directory.records.every(record => record.access.status !== 'checking')
    && !directory.records.some(record => record.access.status === 'error')
    && !permittedCharacters.length);
  const characterRouteNode = routeNodeForPath(accepted.pathname, path, campaignId, mode);
  const routedCharacterId = characterRouteNode?.startsWith('character:')
    ? characterRouteNode.slice('character:'.length)
    : undefined;
  const routedCharacter = permittedCharacters.find(({ character }) => character.id === routedCharacterId)?.character;
  useEffect(() => {
    if (selectedSection !== 'characters' || !routedCharacter) return;
    const routeKey = `${accepted.key}:${routedCharacter.id}`;
    if (autoExpandedCharacterRoute.current === routeKey) return;
    autoExpandedCharacterRoute.current = routeKey;
    const groupId = characterGroupId(routedCharacter.importance);
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : defaultExpandedValues();
      const characterExpansion = values.characters ?? [];
      if (characterExpansion.includes(groupId)) return current;
      return {
        scope: expansionScope,
        values: { ...values, characters: [...characterExpansion, groupId] },
      };
    });
  }, [selectedSection, accepted.key, routedCharacter?.id, routedCharacter?.importance, expansionScope]);
  const classifiedCharacterIds = assignmentResource.data ? new Set(assignableCharacterIds) : new Set<string>();
  const groupedCharacterNodes: NavigationTreeNode[] = characterImportanceGroups.map(({ importance, label }) => {
    const characters = permittedCharacters
      .filter(record => !assignmentResource.data || classifiedCharacterIds.has(record.character.id))
      .filter(record => !assignmentResource.data?.has(record.character.id))
      .filter(record => record.character.importance === importance)
      .map(({ character }) => ({
        id: `character:${character.id}`,
        label: character.name,
      }));
    return {
      id: characterGroupId(importance),
      label,
      children: characters.length
        ? characters
        : [{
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
        }],
    };
  });
  const assignedPlayerCharacters = assignmentResource.data
    ? permittedCharacters.filter(record => assignmentResource.data?.has(record.character.id))
      .map(({ character }) => ({ id: `character:${character.id}`, label: character.name }))
    : [];
  const characterNodes: NavigationTreeNode[] = mode === 'player'
    ? characterSectionEmpty
      ? [{ id: 'characters-empty', label: 'Пусто', state: 'empty', disabled: true }]
      : permittedCharacters.map(({ character }) => ({ id: `character:${character.id}`, label: character.name }))
      : [
      {
        id: 'character-assigned-players',
        label: 'Персонажи игроков',
        children: assignedPlayerCharacters.length
          ? assignedPlayerCharacters
          : assignmentResource.loading && !assignmentResource.data
            ? [{ id: 'character-assigned-players:loading', label: 'Загрузка...', state: 'loading', disabled: true }]
            : [{ id: 'character-assigned-players:empty', label: assignmentResource.data
              ? permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id))
                ? 'Назначения части персонажей не проверены'
                : 'Пусто'
              : 'Назначения пока не подтверждены',
            state: assignmentResource.data
              ? permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id)) ? 'info' : 'empty'
              : 'info',
            disabled: true }],
      },
      ...groupedCharacterNodes,
      ...(assignmentResource.data && permittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id))
        ? [{
          id: 'character-assignment-unverified',
          label: 'По важности — назначения не проверены',
          children: characterImportanceGroups.map(({ importance, label }) => {
            const characters = permittedCharacters
              .filter(record => !classifiedCharacterIds.has(record.character.id) && record.character.importance === importance)
              .map(({ character }) => ({ id: `character:${character.id}`, label: character.name }));
            return {
              id: `character-unverified:${importance}`,
              label,
              children: characters.length ? characters : [{ id: `character-unverified:${importance}:empty`, label: 'Пусто', state: 'empty', disabled: true }],
            };
          }),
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
    if (`${accepted.pathname}${accepted.search}${accepted.hash}` === to && state === undefined) {
      onShowWork();
      return;
    }
    navigate(to, state === undefined ? undefined : { state });
  };
  const onExpandedChange = (next: string[]) => setExpansions(current => {
    const values: ExpansionMap = current.scope === expansionScope ? current.values : expandedValues;
    return {
      scope: expansionScope,
      values: { ...values, [selectedSection]: next },
    };
  });
  const toggleKind = (kind: WorldKind) => {
    setActiveWorldKind(kind);
    if (!isWorldKindExpanded(kind)) onExpandedChange([...expandedIds, `world-kind:${kind}`]);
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
  const worldChildren = (kind: WorldKind): NavigationTreeNode[] => {
    const resource = worldLists[kind];
    if (worldSearchQuery === '' && !isWorldKindExpanded(kind)) return [{ id: `world-load:${kind}`, label: 'Раскройте группу для загрузки записей', disabled: true }];
    if (resource.loading && !resource.data) return [{ id: `world-loading:${kind}`, label: 'Загрузка...', state: 'loading', disabled: true }];
    if (resource.error && !resource.data) return [{ id: `world-error:${kind}`, label: 'Не удалось загрузить записи', disabled: true }];
    if (!resource.entries.length) return [{
      id: `world-empty:${kind}`,
      label: worldSearchQuery ? 'Совпадений нет' : 'Пусто',
      state: 'empty',
      disabled: true,
    }];
    return resource.entries.map(item => ({
      id: `world-material:${kind}:${item.id}`,
      label: item.title,
      actions: mode === 'gm' && canWrite && !permissionsLoading ? <DropdownMenu
        buttonTitle={`Действия: ${item.title}`}
        items={[{
          label: `Редактировать: ${item.title}`,
          icon: <NavigationIcon name="function" />,
          onClick: () => goTo(worldPath(campaignId, 'gm', kind, item.id), { materialEditRequested: true, materialId: item.id, materialKind: kind }),
        }]}
      /> : undefined,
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
  const catalogSectionNodes = (kind: CatalogKind, section: CatalogBrowseSection): NavigationTreeNode[] => {
    const groupNode = `catalog-section:${kind}:${section.key}`;
    const entryNodes = section.ownEntries.map(entry => {
      const id = catalogEntryNode(kind, section.key, entry.id);
      catalogTargets.set(id, { kind, id: entry.id });
      return { id, label: entry.name };
    });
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
        const id = catalogEntryNode(kind, 'ungrouped', entry.id);
        catalogTargets.set(id, { kind, id: entry.id });
        return { id, label: entry.name };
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
          children: worldChildren(kind),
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
            <DropdownMenu
              buttonTitle={`Инструменты: ${catalogKindName(kind).toLowerCase()}`}
              items={[{
                label: `Открыть список: ${catalogKindName(kind).toLowerCase()}`,
                icon: <NavigationIcon name="archive" />,
                to: path(`/${campaignId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}`),
              }]}
            />
          </>,
          children: catalogCategoryChildren(kind),
        }));
      case 'system':
        return [
          { id: 'system-rules', label: 'Правила' },
          ...(mode === 'gm' && canWrite ? [
            { id: 'system-templates', label: 'Шаблон' },
            { id: 'system-formulas', label: 'Формулы' },
            { id: 'system-views', label: 'Представления' },
          ] : []),
        ];
      case 'management':
        return [
          { id: 'management-general', label: 'Общее' },
          { id: 'management-members', label: 'Участники' },
          { id: 'management-export', label: 'Экспорт' },
        ];
    }
  })();
  const searchResult = normalizedSearchQuery
    ? filterNavigationNodes(nodes, normalizedSearchQuery)
    : { nodes, expandedIds: [] as string[] };
  const treeNodes = searchResult.nodes;
  const queryExpandedSet = new Set(searchResult.expandedIds);
  const treeExpandedIds = [...new Set([...expandedIds, ...searchResult.expandedIds])];

  const openNode = (nodeId: string) => {
    if (nodeId.startsWith('world-kind:')) {
      const kind = nodeId.slice('world-kind:'.length) as WorldKind;
      if (normalizedSearchQuery && queryExpandedSet.has(nodeId)) {
        setActiveWorldKind(kind);
        setSelectedNode(nodeId);
        return;
      }
      toggleKind(kind);
      setSelectedNode(nodeId);
      return;
    }
    if (nodeId.startsWith('character-importance:')) {
      setSelectedNode(nodeId);
      if (queryExpandedSet.has(nodeId)) return;
      onExpandedChange(expandedSet.has(nodeId)
        ? expandedIds.filter(id => id !== nodeId)
        : [...expandedIds, nodeId]);
      return;
    }
    if (nodeId.startsWith('catalog-kind:')) {
      const kind = nodeId.slice('catalog-kind:'.length) as CatalogKind;
      const categoryId = catalogKindNode(kind);
      setActiveCatalogKind(kind);
      if (normalizedSearchQuery && queryExpandedSet.has(categoryId)) return;
      if (expandedSet.has(categoryId)) onExpandedChange(expandedIds.filter(id => id !== categoryId));
      else {
        activateCatalogKind(kind);
        onExpandedChange([...expandedIds, categoryId]);
      }
      return;
    }
    if (nodeId.startsWith('catalog-section:')) {
      if (normalizedSearchQuery && queryExpandedSet.has(nodeId)) return;
      onExpandedChange(expandedSet.has(nodeId)
        ? expandedIds.filter(id => id !== nodeId)
        : [...expandedIds, nodeId]);
      return;
    }
    const catalogTarget = catalogTargets.get(nodeId);
    if (catalogTarget) {
      const target = path(catalogEntryPath(campaignId, mode, catalogTarget.kind, catalogTarget.id));
      if (`${accepted.pathname}${accepted.search}${accepted.hash}` === target) onShowWork();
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
    if (nodeId.startsWith('character:')) {
      goTo(`/${campaignId}/${mode}/characters/${encodeURIComponent(nodeId.slice('character:'.length))}`);
      return;
    }
    const destinations: Record<string, string> = {
      overview: `/${campaignId}/gm/overview`,
      'characters-entry': `/${campaignId}/${mode}/characters`,
      'world-characters': `/${campaignId}/${mode}/world/characters`,
      'catalog-items': `/${campaignId}/${mode}/catalog/items`,
      'catalog-skills': `/${campaignId}/${mode}/catalog/skills`,
      'system-rules': `/${campaignId}/${mode}/system/rules`,
      'system-templates': `/${campaignId}/gm/system/templates`,
      'system-formulas': `/${campaignId}/gm/system/formulas`,
      'system-views': `/${campaignId}/gm/system/views`,
      'management-general': `/${campaignId}/gm/settings`,
      'management-members': `/${campaignId}/gm/settings/members`,
      'management-export': `/${campaignId}/gm/settings/export`,
    };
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
      ?? (expandedSet.has(catalogKindNode(activeCatalogKind)) ? activeCatalogKind : undefined)
      ?? catalogKinds.find(kind => expandedSet.has(catalogKindNode(kind)));
  const catalogStatus = activeCatalogStatusKind ? catalogModels[activeCatalogStatusKind] : undefined;
  const navigatorSearchLoading = selectedSection === 'world'
    ? worldSearchQuery ? worldSearchLoading : worldList.loading
    : selectedSection === 'characters'
      ? Boolean(directory?.loading || directory?.records.some(record => record.access.status === 'checking') || assignmentResource.loading)
      : selectedSection === 'catalog'
        ? catalogKinds.some(kind => !catalogModels[kind].source.enabled || catalogModels[kind].source.catalog.loading || catalogModels[kind].source.groups.loading || catalogModels[kind].source.memberships.loading)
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

  const activeRouteNode = routeNodeForPath(accepted.pathname, path, campaignId, mode);
  const selectedCatalogEntryNode = activeRouteNode?.startsWith('catalog-route:')
    ? [...catalogTargets].find(([, target]) => `${target.kind}:${target.id}` === activeRouteNode.slice('catalog-route:'.length))?.[0]
    : undefined;
  const selectedCatalogCategory = activeRouteNode === 'catalog-items'
    ? catalogKindNode('Item')
    : activeRouteNode === 'catalog-skills' ? catalogKindNode('Skill') : undefined;
  const treeSelectedId = selectedCatalogEntryNode ?? selectedCatalogCategory ?? (selectedNode || activeRouteNode);

  return <CampaignNavigatorContext.Provider value={true}>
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
          collapsed={isMobile ? mobileCollapsed : collapsed}
          onWidthChange={onWidthChange}
          onCollapsedChange={isMobile ? onMobileCollapsedChange : onCollapsedChange}
          compact={isMobile}
          filter={navigatorFilter}
          bodyClassName={styles.navigatorBody}
          suppressTooltips
        >
          <>
            {isMobile && <nav aria-label="Разделы кампании" className={styles.mobileSections}>
              {sections.map(section => <Button
                key={section.id}
                variant="ghost"
                className={styles.mobileSectionButton}
                aria-pressed={selectedSection === section.id}
                onClick={() => onSelectSection(section.id)}
              >
                <NavigationIcon name={section.icon} />
                <span>{section.label}</span>
              </Button>)}
            </nav>}
            <NavigationTree
              label={`Навигация: ${selectedSection === 'characters' && mode === 'player' ? 'Мои персонажи' : sections.find(section => section.id === selectedSection)?.label ?? 'кампания'}`}
              nodes={treeNodes}
              hideTooltips
              className={styles.navigatorTree}
              expandedIds={treeExpandedIds}
              selectedId={treeSelectedId}
              onSelect={id => {
                if (id.startsWith('character-importance:') || id.startsWith('world-kind:')) setSelectedNode(id);
              }}
              onExpandedChange={next => {
                const manualNext = next.filter(id => !queryExpandedSet.has(id));
                queryExpandedSet.forEach(id => {
                  if (expandedSet.has(id) && !manualNext.includes(id)) manualNext.push(id);
                });
                manualNext.forEach(id => {
                  if (expandedSet.has(id) || !id.startsWith('catalog-kind:')) return;
                  const kind = id.slice('catalog-kind:'.length) as CatalogKind;
                  if (catalogKinds.includes(kind)) {
                    setActiveCatalogKind(kind);
                    activateCatalogKind(kind);
                  }
                });
                onExpandedChange(manualNext);
              }}
              onOpen={openNode}
            />
            {navigatorStatus ?? searchEmptyState}
          </>
        </NavigatorPanel>
      </div>
      <main className={[styles.workArea, isMobile && mobileNavigatorOpen && styles.hiddenOnMobile].filter(Boolean).join(' ')}>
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
  mobileCollapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  onMobileCollapsedChange: (value: boolean) => void;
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
