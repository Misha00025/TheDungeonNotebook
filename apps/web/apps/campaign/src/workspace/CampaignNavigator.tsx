import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BottomNavigation,
  Button,
  DropdownMenu,
  IconButton,
  NavigationIcon,
  NavigationTree,
  NavigatorPanel,
  SearchableTree,
  SearchBar,
  StatePanel,
  useAuth,
} from '@tdn/shared';
import type { BottomNavigationItem, CollectionCardTool, CollectionEntry, CollectionViewModel, CollectionViewState, FeedbackModel, NavigationIconName, NavigationTreeNode, SearchModel } from '@tdn/shared';
import { CharacterDirectoryProvider, useActivateCharacterDirectory, useCharacterDirectory } from './CharacterDirectory';
import type { CharacterDirectoryAccess, CharacterDirectoryRecord } from './CharacterDirectory';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { CampaignMobileNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import { useWorldMaterialList } from './World';
import CreateCharacter from './CreateCharacter';
import CreateBestiaryCreature from './CreateBestiaryCreature';
import type { CharacterMetadata, MaterialKind, WorldKind } from './types';
import { materialLabels } from './materialLabels';
import { CatalogDirectoryActivationContext, useCatalogDirectory } from './CatalogDirectory';
import { buildCatalogBrowseModel } from './catalogBrowseModel';
import type { CatalogBrowseSection } from './catalogBrowseModel';
import { catalogGroupFeedback, catalogGroupState } from './catalogBrowsePresentation';
import type { CatalogKind, CatalogMetadata } from './catalogTypes';
import { useCatalogCreateDialog } from './CatalogCreate';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import { loadPlayerAssignedCharacterIds } from './playerCharacterAssignments';
import { useResource } from './hooks';
import { NavigatorEntryActions } from './NavigatorEntryActions';
import { useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useCatalogDeletion } from './CatalogDeletion';
import { useCharacterDeletion } from './CharacterDeletion';
import { journalChangedEvent } from './journalEvents';
import type { JournalKind, JournalRecordSummary } from './types';
import { JournalStatusesDialog } from './JournalStatuses';
import CatalogAttributesDialog from './CatalogAttributesDialog';
import CatalogGroupsDialog from './CatalogGroupsDialog';
import { systemSectionEntries } from './SystemSections';
import { campaignManagementEntries } from './CampaignManagement';
import { useActivateViewDirectory, useViewDirectory } from './ViewDirectory';
import { useViewDeletion, ViewDeletionFeedback } from './ViewDeletion';
import { useWorkspaceShow } from './WorkspaceShowContext';
import { workspacePageKey } from './WorkspacePageRequest';
import type { WorkspacePageRequest } from './WorkspacePageRequest';
import { useWorkspaceDisplay } from './WorkspaceDisplay';
import { useConfirmation } from './useConfirmation';
import styles from './Shell.module.css';
import { patchCampaignNavigation } from './CampaignNavigationStorage';
import type { CampaignNavigationSnapshot } from './CampaignNavigationStorage';

export type CampaignSectionId = 'overview' | 'characters' | 'bestiary' | 'world' | 'calendar' | 'catalog' | 'system' | 'management' | 'adventure' | 'diary' | 'journal' | 'reference' | 'inventory' | 'skills';
export type CampaignSection = { id: CampaignSectionId; label: string; icon: NavigationIconName };
type ExpansionMap = Partial<Record<CampaignSectionId, string[]>>;
type ExpansionState = { scope: string; values: ExpansionMap };
type AllowedCharacterDirectoryRecord = Omit<CharacterDirectoryRecord, 'access'> & {
  access: Extract<CharacterDirectoryAccess, { status: 'allowed' }>;
};

export const getCampaignSections = (mode: 'gm' | 'player', canWrite: boolean, bestiaryAllowed: boolean): CampaignSection[] => {
  if (mode === 'player') return [
    { id: 'characters', label: 'Персонаж', icon: 'people' },
    { id: 'inventory', label: 'Инвентарь', icon: 'archive' },
    { id: 'skills', label: 'Навыки', icon: 'function' },
    { id: 'world', label: 'Мир', icon: 'globe' },
    { id: 'calendar', label: 'Календарь', icon: 'calendar' },
    { id: 'journal', label: 'Задания и обещания', icon: 'quest' },
    { id: 'reference', label: 'Справочник', icon: 'document' },
  ];
  return canWrite
    ? [
      { id: 'overview', label: 'Обзор', icon: 'home' },
      { id: 'characters', label: 'Персонажи', icon: 'people' },
      ...(bestiaryAllowed ? [{ id: 'bestiary' as const, label: 'Бестиарий', icon: 'dragon' as const }] : []),
      { id: 'world', label: 'Мир', icon: 'globe' },
      { id: 'journal', label: 'Приключение', icon: 'quest' },
      { id: 'catalog', label: 'Каталог', icon: 'archive' },
      { id: 'system', label: 'Система', icon: 'function' },
      { id: 'management', label: 'Управление', icon: 'settings' },
    ]
    : [
      { id: 'world', label: 'Мир', icon: 'globe' },
      { id: 'journal', label: 'Приключение', icon: 'quest' },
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
const catalogKinds: CatalogKind[] = ['Item', 'Skill'];
const catalogKindName = (kind: CatalogKind) => kind === 'Item' ? 'Предметы' : 'Навыки';
const catalogKindNode = (kind: CatalogKind) => `catalog-kind:${kind}`;
const catalogEntryNode = (kind: CatalogKind, sectionKey: string, entryId: string) => `catalog-entry:${kind}:${sectionKey}:${entryId}`;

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
  navigationSnapshot: CampaignNavigationSnapshot;
  isMobile: boolean;
  mobileNavigatorOpen: boolean;
  mobileModeSwitcher?: React.ReactNode;
  onShowWork: () => void;
  width: number;
  collapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  children: React.ReactNode;
}> = ({
  campaignId, mode, canWrite, permissionsLoading, sections, selectedSection, navigationSnapshot,
  isMobile, mobileNavigatorOpen, mobileModeSwitcher, width, collapsed, onWidthChange,
  onCollapsedChange, children,
}) => {
  const { api, sessionKey } = useWorkspace();
  const show = useWorkspaceShow();
  const display = useWorkspaceDisplay();
  const auth = useAuth();
  const directory = useCharacterDirectory();
  const activateCharacterDirectory = useActivateCharacterDirectory();
  const bestiaryDirectory = useBestiaryDirectory();
  const bestiaryConfirmation = useConfirmation();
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
  const [journalStatusesOpen, setJournalStatusesOpen] = useState(false);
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
  const navigatorSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateSearchDraft = useCallback((value: string) => {
    if (value.trim() === '' && navigatorSearchTimer.current !== null) {
      clearTimeout(navigatorSearchTimer.current);
      navigatorSearchTimer.current = null;
    }
    setNavigatorSearches(current => {
      const values = current.scope === expansionScope ? current.values : {};
      const currentValue = values[selectedSection] ?? { draft: '', query: '' };
      return {
        scope: expansionScope,
        values: {
          ...values,
          [selectedSection]: value.trim() === ''
            ? { draft: value, query: '' }
            : { draft: value, query: currentValue.query },
        },
      };
    });
  }, [expansionScope, selectedSection]);
  const applySearch = useCallback((value: string) => setNavigatorSearches(current => {
    const values = current.scope === expansionScope ? current.values : {};
    return {
      scope: expansionScope,
      values: { ...values, [selectedSection]: { draft: value, query: value.trim() } },
    };
  }), [expansionScope, selectedSection]);
  const submitNavigatorSearch = useCallback((value: string) => {
    if (navigatorSearchTimer.current !== null) {
      clearTimeout(navigatorSearchTimer.current);
      navigatorSearchTimer.current = null;
    }
    applySearch(value);
  }, [applySearch]);
  useEffect(() => {
    if (mode !== 'gm'
      || (selectedSection !== 'world' && selectedSection !== 'journal' && selectedSection !== 'characters' && selectedSection !== 'catalog' && selectedSection !== 'system')
      || activeSearch.draft.trim() === '') return;
    navigatorSearchTimer.current = setTimeout(() => {
      navigatorSearchTimer.current = null;
      applySearch(activeSearch.draft);
    }, 250);
    return () => {
      if (navigatorSearchTimer.current !== null) {
        clearTimeout(navigatorSearchTimer.current);
        navigatorSearchTimer.current = null;
      }
    };
  }, [activeSearch.draft, applySearch, expansionScope, mode, selectedSection]);
  const [expansions, setExpansions] = useState<ExpansionState>({
    scope: expansionScope,
    values: navigationSnapshot.expansions,
  });
  const [selectedNode, setSelectedNode] = useState('');
  const [activeWorldKind, setActiveWorldKind] = useState<WorldKind>('locations');
  const [refreshKeys, setRefreshKeys] = useState<Partial<Record<MaterialKind, string>>>({});
  const deletion = useWorldMaterialDeletion();
  const metadataChanges = useMaterialMetadataChanges();
  const processedMetadataChange = useRef('');
  const processedMaterialCreated = useRef(metadataChanges.created
    ? `${metadataChanges.created.scope}:${metadataChanges.created.id}`
    : '');
  const [characterCreateOpen, setCharacterCreateOpen] = useState(false);
  const [bestiaryCreateOpen, setBestiaryCreateOpen] = useState(false);
  const [createFromCreatureId, setCreateFromCreatureId] = useState<string>();
  const [bestiaryDeleteError, setBestiaryDeleteError] = useState<{ creatureId: string; error: unknown }>();
  const expandedValues: ExpansionMap = expansions.scope === expansionScope
    ? expansions.values
    : defaultExpandedValues();
  const expandedIds = expandedValues[selectedSection] ?? [];
  const expandedSet = new Set(expandedIds);
  const viewBranchRequested = mode === 'gm' && selectedSection === 'system' && (Boolean(searchQuery) || expandedSet.has('system-views'));
  useEffect(() => {
    if (viewBranchRequested) activateViewDirectory();
  }, [activateViewDirectory, viewBranchRequested]);
  useEffect(() => {
    if (expansions.scope !== expansionScope) {
      setExpansions({ scope: expansionScope, values: navigationSnapshot.expansions });
      setSelectedNode('');
      setActiveWorldKind('locations');
      setRefreshKeys({});
    }
  }, [expansions.scope, expansionScope, navigationSnapshot.expansions]);
  useEffect(() => {
    if (selectedSection !== 'catalog' || !searchQuery) return;
    catalogKinds.forEach(activateCatalogKind);
  }, [selectedSection, searchQuery, activateCatalogKind]);
  useEffect(() => {
    if (selectedSection === 'catalog' && (expandedValues.catalog ?? []).some(id => id.startsWith('catalog-kind:'))) {
      catalogKinds.forEach(activateCatalogKind);
    }
  }, [selectedSection, expansionScope, expandedValues, activateCatalogKind]);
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
  const journalEnabled = mode === 'gm' && selectedSection === 'journal'
    && !permissionsLoading && (permissions.canRead || permissions.canWrite);
  const questRecords = useResource<JournalRecordSummary[]>(
    `${sessionKey}:${campaignId}:gm:journal:quest`,
    () => api.listJournalRecords(campaignId, undefined, { kind: 'quest' }),
    journalEnabled,
  );
  const promiseRecords = useResource<JournalRecordSummary[]>(
    `${sessionKey}:${campaignId}:gm:journal:promise`,
    () => api.listJournalRecords(campaignId, undefined, { kind: 'promise' }),
    journalEnabled,
  );
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== `${sessionKey}:${campaignId}`) return;
      questRecords.reload();
      promiseRecords.reload();
    };
    window.addEventListener(journalChangedEvent, changed);
    return () => window.removeEventListener(journalChangedEvent, changed);
  }, [campaignId, promiseRecords.reload, questRecords.reload, sessionKey]);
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
  useEffect(() => {
    const event = metadataChanges.created;
    if (!event || event.scope !== metadataChanges.scope || event.ref.campaignId !== campaignId) return;
    const token = `${event.scope}:${event.id}`;
    if (processedMaterialCreated.current === token) return;
    processedMaterialCreated.current = token;
    if (!['lore', 'locations', 'organizations', 'rules'].includes(event.ref.kind)) return;
    setRefreshKeys(current => ({ ...current, [event.ref.kind]: token }));
  }, [campaignId, metadataChanges.created, metadataChanges.scope]);
  const worldList = worldLists[activeWorldKind];
  const workspaceRequests = new Map<string, WorkspacePageRequest>();
  workspaceRequests.set('characters-entry', mode === 'player'
    ? { type: 'player-character-entry' }
    : { type: 'characters', list: 'general' });
  workspaceRequests.set('world-characters', { type: 'characters', list: 'world' });
  const currentCharacterDirectory = directory?.scope === directoryScope ? directory : undefined;
  const characterRecords = currentCharacterDirectory?.records ?? [];
  const permittedCharacters = characterRecords
    .filter((record): record is AllowedCharacterDirectoryRecord => record.access.status === 'allowed');
  const characterSearchQuery = mode === 'gm' && selectedSection === 'characters' ? searchQuery.toLocaleLowerCase() : '';
  const matchingPermittedCharacters = characterSearchQuery
    ? permittedCharacters.filter(record => record.character.name.toLocaleLowerCase().includes(characterSearchQuery))
    : permittedCharacters;
  const characterDeleteAllowedRef = useRef(false);
  characterDeleteAllowedRef.current = mode === 'gm' && canWrite && !permissionsLoading && permissions.canManageAccess;
  const canDeleteCharacter = useCallback(() => characterDeleteAllowedRef.current, []);
  const characterTreeNode = (record: CharacterDirectoryRecord): NavigationTreeNode => {
    const { character, access } = record;
    const nodeId = `character:${character.id}`;
    workspaceRequests.set(nodeId, { type: 'character', characterId: character.id, title: character.name });
    return {
      id: nodeId,
      label: character.name,
      actions: <NavigatorEntryActions
        name={character.name}
        edit={access.status === 'allowed' && access.permissions.canWrite ? {
          label: `Редактировать персонажа ${character.name}`,
          onClick: () => {
            setSelectedNode(nodeId);
            show({
              type: 'character',
              characterId: character.id,
              title: character.name,
              editIntent: { token: crypto.randomUUID() },
            });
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
  const characterPermissionPending = characterRecords.some(record => record.access.status === 'checking');
  const characterSectionEmpty = Boolean(currentCharacterDirectory?.characters
    && characterRecords.every(record => record.access.status !== 'checking')
    && !characterRecords.some(record => record.access.status === 'error')
    && !permittedCharacters.length);
  const playerCharacterNodes: NavigationTreeNode[] = mode === 'player'
    ? characterSectionEmpty
      ? [{ id: 'characters-empty', label: 'Пусто', state: 'empty', disabled: true }]
      : permittedCharacters.map(characterTreeNode)
    : [];
  const visibleCharacterNodes: NavigationTreeNode[] = mode === 'player'
    ? selectedSection === 'characters'
      && (!directory?.enabled || directory.loading && !directory.characters)
      || characterPermissionPending && !permittedCharacters.length
      ? [{ id: 'characters-loading', label: 'Загрузка...', state: 'loading', disabled: true }]
      : playerCharacterNodes
    : [];
  const bestiaryEnabled = mode === 'gm' && canWrite && !permissionsLoading;
  const bestiaryNodes: NavigationTreeNode[] = !bestiaryEnabled
    ? []
    : bestiaryDirectory?.loading && !bestiaryDirectory.creatures
      ? [{ id: 'bestiary:loading', label: 'Загрузка...', state: 'loading', disabled: true }]
      : bestiaryDirectory?.error && !bestiaryDirectory.creatures
        ? [{ id: 'bestiary:error', label: 'Список недоступен', disabled: true }]
        : bestiaryDirectory?.creatures?.length
          ? bestiaryDirectory.creatures.map(creature => {
            const nodeId = `bestiary-creature:${creature.id}`;
            workspaceRequests.set(nodeId, { type: 'bestiary-creature', creatureId: creature.id, title: creature.name });
            const editor = bestiaryDirectory?.getEditor(creature.id);
            return {
              id: nodeId,
              label: creature.name,
              actions: <DropdownMenu
                buttonTitle={`Действия: ${creature.name}`}
                items={[
                  {
                    label: 'Создать персонажа',
                    onClick: () => {
                      setCreateFromCreatureId(creature.id);
                      setCharacterCreateOpen(true);
                    },
                  },
                  {
                    label: 'Удалить существо',
                    variant: 'danger',
                    separatorBefore: true,
                    disabled: Boolean(editor?.hasDraft()),
                    onClick: () => bestiaryConfirmation.confirm({
                      title: 'Удалить существо?',
                      message: `Удалить «${creature.name}» из бестиария?`,
                      confirmLabel: 'Удалить существо',
                      confirmVariant: 'danger',
                      onConfirm: async () => {
                        const currentEditor = bestiaryDirectory?.getEditor(creature.id);
                        if (currentEditor && (!await currentEditor.waitForIdle() || currentEditor.hasDraft())) return;
                        try {
                          await api.deleteBestiaryCreature(campaignId, creature.id, creature.metadataRevision);
                          bestiaryDirectory?.reload();
                          display.requestClose(workspacePageKey(campaignId, {
                            type: 'bestiary-creature',
                            creatureId: creature.id,
                          }));
                        } catch (error) {
                          if (error instanceof CampaignApiError && error.status === 403) reloadPermissions();
                          if (error instanceof CampaignApiError && error.status === 404) {
                            bestiaryDirectory?.reload();
                            display.requestClose(workspacePageKey(campaignId, {
                              type: 'bestiary-creature',
                              creatureId: creature.id,
                            }));
                          } else setBestiaryDeleteError({ creatureId: creature.id, error });
                        }
                      },
                    }),
                  },
                ]}
              />
            };
          })
          : [{ id: 'bestiary:empty', label: 'Пусто', state: 'empty', disabled: true }];

  const createAction = (kind: WorldKind) => mode === 'gm' && canWrite && !permissionsLoading
    ? <IconButton
      icon="add"
      title={`Создать: ${materialLabels[kind].createLabel.toLowerCase()}`}
      ariaLabel={`Создать: ${materialLabels[kind].createLabel.toLowerCase()}`}
      size="small"
      variant="ghost"
      onClick={() => {
        setSelectedNode(`world-kind:${kind}`);
        setActiveWorldKind(kind);
        show({ type: 'material-create', kind, title: materialLabels[kind].createTitle });
      }}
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
    return resource.entries.map(item => {
      const id = `world-material:${kind}:${item.id}`;
      workspaceRequests.set(id, { type: 'material', kind, materialId: item.id, title: item.title });
      return {
        id,
        label: item.title,
        actions: <NavigatorEntryActions
          name={item.title}
          edit={mode === 'gm' && canWrite && !permissionsLoading ? {
            label: `Редактировать: ${item.title}`,
            onClick: () => {
              setSelectedNode(id);
              if (kind !== 'rules') setActiveWorldKind(kind);
              show({ type: 'material', kind, materialId: item.id, title: item.title, editIntent: { token: crypto.randomUUID() } });
            },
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
      };
    });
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
        search: mode === 'gm' && selectedSection === 'catalog' ? searchQuery : '',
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
  const nodes: NavigationTreeNode[] = (() => {
    switch (selectedSection) {
      case 'overview':
        workspaceRequests.set('overview', { type: 'overview' });
        return [{ id: 'overview', label: 'Обзор кампании' }];
      case 'characters':
        return visibleCharacterNodes;
      case 'bestiary':
        return bestiaryNodes;
      case 'world':
        if (mode === 'gm') return [];
        return [
          ...worldKinds.map(kind => ({
            id: `world-kind:${kind}`,
            label: materialLabels[kind].tabLabel,
            actions: createAction(kind),
            children: materialChildren(kind, 'world'),
          })),
        ];
      case 'calendar':
        workspaceRequests.set('campaign-calendar', { type: 'calendar' });
        return [{ id: 'campaign-calendar', label: 'Календарь' }];
      case 'journal':
        {
          if (mode === 'gm') return [];
          workspaceRequests.set('campaign-journal', { type: 'journal' });
          return [{ id: 'campaign-journal', label: 'Задания и обещания' }];
        }
      case 'catalog':
        return [];
      case 'system':
        return systemSectionEntries(mode)
          .filter(entry => mode === 'gm'
            ? entry.id !== 'system-rules' && canWrite
            : entry.id === 'system-rules')
          .map(entry => {
            if (entry.id === 'system-rules') return {
              id: entry.id,
              label: entry.label,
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
                      const nodeId = `view:${view.id}`;
                      workspaceRequests.set(nodeId, { type: 'view', viewId: view.id, title: view.name });
                      return {
                        id: nodeId,
                        label: view.name,
                        actions: mode === 'gm' && canWrite && !permissionsLoading
                          ? <NavigatorEntryActions
                            name={view.name}
                            edit={{
                              label: `Редактировать отображение ${view.name}`,
                              onClick: () => {
                                setSelectedNode(nodeId);
                                show({ type: 'view', viewId: view.id, title: view.name });
                              },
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
                    onClick={() => {
                      setSelectedNode('system-views');
                      show({ type: 'view-create' });
                    }}
                  />
                  : undefined,
                children: [
                  ...viewEntries,
                  (() => {
                    const request = { type: 'view-assignments', title: 'Назначения отображений' } as const;
                    workspaceRequests.set('system-view-assignments', request);
                    return { id: 'system-view-assignments', label: request.title };
                  })(),
                ],
              };
            }
            if (entry.id === 'system-templates') workspaceRequests.set(entry.id, { type: 'templates', title: entry.label });
            if (entry.id === 'system-formulas') workspaceRequests.set(entry.id, { type: 'formulas', title: entry.label });
            return { id: entry.id, label: entry.label };
          });
      case 'management':
        return campaignManagementEntries.map(entry => {
          const request: WorkspacePageRequest = entry.id === 'management-general'
            ? { type: 'settings', title: entry.label }
            : entry.id === 'management-members'
              ? { type: 'members', title: entry.label }
              : { type: 'export', title: entry.label };
          workspaceRequests.set(entry.id, request);
          return { id: entry.id, label: entry.label };
        });
      case 'adventure':
      case 'reference':
      case 'inventory':
      case 'skills':
        return [];
      default:
        return [];
    }
  })();
  const searchResult = mode === 'gm' && selectedSection === 'catalog'
    ? { nodes, expandedIds: [] as string[] }
    : normalizedSearchQuery
    ? filterNavigationNodes(nodes, normalizedSearchQuery)
    : { nodes, expandedIds: [] as string[] };
  const treeNodes = searchResult.nodes;
  const queryExpandedSet = new Set(searchResult.expandedIds);
  const treeExpandedIds = [...new Set([...expandedIds, ...searchResult.expandedIds])];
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
        if (catalogKinds.includes(kind) && manualNext.includes(id)) activateCatalogKind(kind);
      }
      if (id.startsWith('world-kind:') && manualNext.includes(id)) {
        const kind = id.slice('world-kind:'.length);
        if (kind === 'characters') {
          if (!permissionsLoading && (permissions.canRead || permissions.canWrite)) activateCharacterDirectory();
        } else if (worldKinds.includes(kind as WorldKind)) setActiveWorldKind(kind as WorldKind);
      }
    });
    setExpansions(current => {
      const values: ExpansionMap = current.scope === expansionScope ? current.values : expandedValues;
      return { scope: expansionScope, values: { ...values, [selectedSection]: manualNext } };
    });
    patchCampaignNavigation(sessionKey, campaignId, mode, { expansions: { [selectedSection]: manualNext } });
  };
  const systemSearchQuery = mode === 'gm' && selectedSection === 'system' ? searchQuery : '';
  const systemCollection: CollectionViewModel | undefined = mode === 'gm' && selectedSection === 'system'
    ? (() => {
      const search = {
        label: 'Поиск по системе',
        placeholder: 'Поиск по системе',
        query: activeSearch.draft,
        change: updateSearchDraft,
        submit: {
          id: 'apply-system-search',
          icon: 'search' as const,
          label: 'Применить поиск',
          onClick: () => submitNavigatorSearch(activeSearch.draft),
        },
      };
      const entries = rulesList.entries.map(item => materialCollectionEntry('rules', item));
      const retryRules = {
        id: 'system-rules-retry',
        icon: 'undo' as const,
        label: 'Повторить загрузку правил',
        onClick: rulesList.reload,
      };
      const rulesFeedback: FeedbackModel[] = rulesList.error && rulesList.data !== undefined ? [{
        id: 'system-rules-refresh-failure',
        tone: 'error',
        message: 'Не удалось обновить правила. Показаны последние доступные записи.',
        retry: retryRules,
      }] : [];
      const rulesState: CollectionViewState = !rulesList.enabled
        ? {
          kind: 'unloaded',
          load: () => onExpandedChange([...new Set([...expandedIds, 'system-rules'])]),
        }
        : rulesList.loading && rulesList.data === undefined
          ? { kind: 'loading', message: 'Загрузка правил…' }
          : rulesList.error && rulesList.data === undefined
            ? {
              kind: 'failed',
              failure: {
                id: 'system-rules-failure',
                tone: 'error',
                message: 'Не удалось загрузить правила.',
                retry: retryRules,
              },
            }
            : !entries.length && !systemSearchQuery
              ? { kind: 'empty', message: 'Пусто.', refreshing: rulesList.loading }
              : { kind: 'ready', refreshing: rulesList.loading };
      const rulesGroupTools: CollectionCardTool[] = [];
      if (canWrite && !permissionsLoading) rulesGroupTools.push({
        id: 'system-rules-create',
        icon: 'add',
        label: 'Создать: правило',
        onClick: () => {
          setSelectedNode('system-rules');
          show({ type: 'material-create', kind: 'rules' });
        },
      });
      const rulesGroup: CollectionViewModel = {
        id: 'system-rules',
        title: 'Правила',
        search,
        tools: rulesGroupTools,
        state: rulesState,
        feedback: rulesFeedback,
        entries,
        groups: [],
      };
      const trailingKnown = !canWrite
        || viewDirectory.data !== undefined && !viewDirectory.loading && !viewDirectory.error;
      const noMatches = Boolean(systemSearchQuery)
        && !permissionsLoading
        && rulesList.data !== undefined
        && !rulesList.loading
        && !rulesList.error
        && !entries.length
        && trailingKnown
        && treeNodes.length === 0;
      return {
        id: 'campaign-system',
        title: 'Система',
        search,
        tools: [],
        state: noMatches
          ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
          : { kind: 'ready', refreshing: rulesList.loading || viewDirectory.loading },
        feedback: viewDirectory.error && viewDirectory.data === undefined ? [{
          id: 'system-views-failure',
          tone: 'error',
          message: 'Не удалось загрузить отображения.',
          retry: {
            id: 'system-views-retry',
            icon: 'undo',
            label: 'Повторить загрузку отображений',
            onClick: viewDirectory.reload,
          },
        }] : [],
        entries: [],
        groups: [rulesGroup],
      };
    })()
    : undefined;
  const openJournalStatuses = () => setJournalStatusesOpen(true);
  const openNode = (nodeId: string) => {
    setSelectedNode(nodeId);
    if (nodeId.startsWith('world-kind:')) {
      const kind = nodeId.slice('world-kind:'.length) as WorldKind;
      if (worldKinds.includes(kind)) setActiveWorldKind(kind);
    }
    if (nodeId.startsWith('catalog-kind:')) {
      const kind = nodeId.slice('catalog-kind:'.length) as CatalogKind;
      if (catalogKinds.includes(kind)) activateCatalogKind(kind);
    }
    const request = workspaceRequests.get(nodeId);
    if (!request) return;
    if (request.type === 'journal-statuses') {
      openJournalStatuses();
      return;
    }
    if (request.type === 'material' && request.kind !== 'rules') setActiveWorldKind(request.kind);
    if (request.type === 'catalog-entry') activateCatalogKind(catalogTargets.get(nodeId)?.kind ?? request.kind);
    show(request);
  };
  const materialCollectionEntry = (
    kind: MaterialKind,
    item: (typeof rulesList.entries)[number],
  ): CollectionEntry => {
    const id = `world-material:${kind}:${item.id}`;
    workspaceRequests.set(id, { type: 'material', kind, materialId: item.id, title: item.title });
    const tools: CollectionCardTool[] = [];
    if (canWrite && !permissionsLoading) {
      tools.push({
        id: `edit-${id}`,
        icon: 'edit',
        label: `Редактировать: ${item.title}`,
        onClick: () => {
          setSelectedNode(id);
          if (kind !== 'rules') setActiveWorldKind(kind);
          show({ type: 'material', kind, materialId: item.id, title: item.title, editIntent: { token: crypto.randomUUID() } });
        },
      }, {
        id: `delete-${id}`,
        icon: 'delete',
        label: `Удалить: ${item.title}`,
        variant: 'danger',
        onClick: () => deletion.requestEntry(
          { campaignId, kind, materialId: item.id },
          materialLabels[kind].entityLabel,
          () => mode === 'gm' && canWrite && !permissionsLoading,
        ),
      });
    }
    return {
      id,
      summary: { title: item.title, tools },
      open: { kind: 'command', run: () => openNode(id) },
    };
  };
  const characterCollectionEntry = (record: AllowedCharacterDirectoryRecord): CollectionEntry => {
    const { character, access } = record;
    const id = `character:${character.id}`;
    workspaceRequests.set(id, { type: 'character', characterId: character.id, title: character.name });
    const tools: CollectionCardTool[] = [];
    if (access.permissions.canWrite) tools.push({
      id: `edit-${id}`,
      icon: 'edit',
      label: `Редактировать персонажа ${character.name}`,
      onClick: () => {
        setSelectedNode(id);
        show({
          type: 'character',
          characterId: character.id,
          title: character.name,
          editIntent: { token: crypto.randomUUID() },
        });
      },
    });
    if (canDeleteCharacter()) tools.push({
      id: `delete-${id}`,
      icon: 'delete',
      label: `Удалить персонажа ${character.name}`,
      variant: 'danger',
      onClick: () => characterDeletion.request(
        { campaignId, characterId: character.id },
        canDeleteCharacter,
      ),
    });
    return {
      id,
      summary: { title: character.name, tools },
      open: { kind: 'command', run: () => openNode(id) },
    };
  };

  const worldCollection: CollectionViewModel | undefined = mode === 'gm' ? ((): CollectionViewModel => {
    const search: SearchModel = {
      label: 'Поиск по миру',
      placeholder: 'Поиск по миру',
      query: activeSearch.draft,
      change: updateSearchDraft,
      submit: {
        id: 'apply-world-search',
        icon: 'search',
        label: 'Применить поиск',
        onClick: () => submitNavigatorSearch(activeSearch.draft),
      },
    };
    const materialGroup = (kind: WorldKind): CollectionViewModel => {
      const source = worldLists[kind];
      const groupId = `world-kind:${kind}`;
      const tools: CollectionCardTool[] = [];
      if (canWrite && !permissionsLoading) tools.push({
        id: `create-${kind}`,
        icon: 'add',
        label: `Создать: ${materialLabels[kind].createLabel.toLowerCase()}`,
        onClick: () => {
          setSelectedNode(groupId);
          setActiveWorldKind(kind);
          show({ type: 'material-create', kind, title: materialLabels[kind].createTitle });
        },
      });
      const entries = source.entries.map(item => materialCollectionEntry(kind, item));
      const feedback = source.error ? [{
        id: `world-error:${kind}`,
        tone: 'error' as const,
        message: `Не удалось загрузить ${materialLabels[kind].listLabel}.`,
        retry: {
          id: `world-retry:${kind}`,
          icon: 'undo' as const,
          label: 'Повторить',
          onClick: source.reload,
        },
      }] : [];
      const state = !source.enabled
        ? { kind: 'unloaded' as const, load: () => {
          if (!worldSearchQuery) onExpandedChange([...new Set([...expandedIds, groupId])]);
        } }
        : source.loading && !source.data
          ? { kind: 'loading' as const, message: 'Загрузка материалов…' }
          : source.error && !source.data
            ? { kind: 'failed' as const, failure: {
              id: `world-error:${kind}`,
              tone: 'error' as const,
              message: `Не удалось загрузить ${materialLabels[kind].listLabel}.`,
            } }
            : !entries.length
              ? searchQuery
                ? { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: source.loading }
                : { kind: 'empty' as const, message: 'Пусто.', refreshing: source.loading }
              : { kind: 'ready' as const, refreshing: source.loading };
      return {
        id: groupId,
        title: materialLabels[kind].tabLabel,
        search,
        tools,
        state,
        feedback,
        entries,
        groups: [],
      };
    };
    const characterGroupId = 'world-kind:characters';
    const characterPermitted = !permissionsLoading && (permissions.canRead || permissions.canWrite);
    const characterChecking = characterRecords.some(record => record.access.status === 'checking');
    const characterErrors = characterRecords.filter(record => record.access.status === 'error');
    const characterEntries = characterPermitted
      ? permittedCharacters
        .filter(record => !normalizedSearchQuery || record.character.name.toLocaleLowerCase().includes(normalizedSearchQuery))
        .map(characterCollectionEntry)
      : [];
    const characterFeedback = characterErrors.length || directory && directory.error ? [{
      id: 'world-characters-permission-error',
      tone: 'error' as const,
      message: directory && directory.error && !directory.characters
        ? 'Не удалось загрузить список персонажей.'
        : 'Не удалось проверить доступ к части персонажей. Их имена скрыты.',
      retry: {
        id: 'world-characters-retry',
        icon: 'undo' as const,
        label: directory && directory.error && !directory.characters ? 'Повторить' : 'Повторить проверку',
        onClick: directory && directory.error && !directory.characters
          ? directory.retry
          : () => characterErrors.forEach(record => {
            if (record.access.status === 'error') record.access.retry();
          }),
      },
    }] : [];
    const characterState = !characterPermitted
      ? { kind: 'failed' as const, failure: { id: 'world-characters-denied', tone: 'error' as const, message: 'Персонажи кампании недоступны.' } }
      : !directory?.enabled
        ? { kind: 'unloaded' as const, load: activateCharacterDirectory }
        : directory.loading && !directory.characters
          ? { kind: 'loading' as const, message: 'Загрузка персонажей…' }
          : directory.error && !directory.characters
              ? { kind: 'failed' as const, failure: {
                id: 'world-characters-error',
                tone: 'error' as const,
                message: 'Не удалось загрузить список персонажей.',
              } }
            : characterChecking
              ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
              : characterErrors.length && !characterEntries.length
                ? { kind: 'failed' as const, failure: {
                  id: 'world-characters-permission-error',
                  tone: 'error' as const,
                  message: 'Не удалось проверить доступ к персонажам.',
                } }
                : !characterEntries.length
                  ? searchQuery
                    ? { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: Boolean(directory.loading) }
                    : { kind: 'empty' as const, message: 'Пусто.', refreshing: Boolean(directory.loading) }
                  : { kind: 'ready' as const, refreshing: Boolean(directory.loading) };
    const calendarEntry = !searchQuery || 'Календарь'.toLocaleLowerCase().includes(normalizedSearchQuery)
      ? [{
        id: 'campaign-calendar',
        summary: { title: 'Календарь', tools: [] },
        open: { kind: 'command' as const, run: () => openNode('campaign-calendar') },
      }]
      : [];
    workspaceRequests.set('campaign-calendar', { type: 'calendar' });
    const groups = [
      ...worldKinds.map(materialGroup),
      {
        id: characterGroupId,
        title: 'Персонажи',
        search,
        tools: [],
        state: characterState,
        feedback: characterFeedback,
        entries: characterEntries,
        groups: [],
      },
    ];
    const noMatches = Boolean(searchQuery)
      && !calendarEntry.length
      && groups.every(group => group.state.kind === 'empty' || group.state.kind === 'noMatches')
      && groups.every(group => group.feedback.length === 0);
    return {
      id: 'campaign-world',
      title: 'Мир',
      search,
      tools: [],
      state: noMatches
        ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
        : { kind: 'ready', refreshing: false },
      feedback: [],
      entries: calendarEntry,
      groups,
    };
  })() : undefined;
  const journalSearchQuery = selectedSection === 'journal' ? searchQuery : '';
  const journalCollection: CollectionViewModel | undefined = mode === 'gm'
    && selectedSection === 'journal'
    && !permissionsLoading
    && (permissions.canRead || permissions.canWrite)
    ? (() => {
      const search = {
        label: 'Поиск по журналу',
        placeholder: 'Поиск по журналу',
        query: activeSearch.draft,
        change: updateSearchDraft,
        submit: {
          id: 'apply-journal-search',
          icon: 'search' as const,
          label: 'Применить поиск',
          onClick: () => submitNavigatorSearch(activeSearch.draft),
        },
      };
      const calendarEntry = !journalSearchQuery
        || 'Календарь'.toLocaleLowerCase().includes(journalSearchQuery.toLocaleLowerCase())
        ? [{
          id: 'campaign-calendar',
          summary: { title: 'Календарь', tools: [] },
          open: { kind: 'command' as const, run: () => openNode('campaign-calendar') },
        }]
        : [];
      workspaceRequests.set('campaign-calendar', { type: 'calendar' });
      const branch = (kind: JournalKind, title: string, resource: typeof questRecords): CollectionViewModel => {
        const id = `campaign-journal:${kind}`;
        const retry = {
          id: `${id}:retry`,
          icon: 'undo' as const,
          label: `Повторить загрузку: ${title.toLocaleLowerCase()}`,
          onClick: resource.reload,
        };
        const records = resource.data?.filter(record => !journalSearchQuery
          || record.title.toLocaleLowerCase().includes(journalSearchQuery.toLocaleLowerCase())) ?? [];
        const tools = mode === 'gm' && canWrite && !permissionsLoading ? [{
          id: `${id}:create`,
          icon: 'add' as const,
          label: `Создать: ${kind === 'quest' ? 'задание' : 'обещание'}`,
          onClick: () => {
            setSelectedNode(id);
            show({ type: 'journal-create', kind });
          },
        }] : [];
        const entries = records.map(record => {
          const entryId = `journal-record:${record.id}`;
          workspaceRequests.set(entryId, { type: 'journal-record', recordId: record.id, title: record.title });
          return {
            id: entryId,
            summary: { title: record.title, tools: [] },
            open: { kind: 'command' as const, run: () => openNode(entryId) },
          };
        });
        const feedback = resource.error && resource.data !== undefined ? [{
          id: `${id}:read-error`,
          tone: 'error' as const,
          message: `Не удалось обновить список: ${title.toLocaleLowerCase()}. Показаны последние загруженные записи.`,
          retry,
        }] : [];
        const state = resource.data === undefined
          ? resource.error
            ? { kind: 'failed' as const, failure: {
              id: `${id}:failed`,
              tone: 'error' as const,
              message: `Не удалось загрузить список: ${title.toLocaleLowerCase()}.`,
              retry,
            } }
            : { kind: 'loading' as const, message: `Загрузка: ${title.toLocaleLowerCase()}…` }
          : entries.length
            ? { kind: 'ready' as const, refreshing: resource.loading }
            : journalSearchQuery
              ? { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: resource.loading }
              : { kind: 'empty' as const, message: 'Пусто.', refreshing: resource.loading };
        return { id, title, search, tools, state, feedback, entries, groups: [] };
      };
      const groups = [
        branch('quest', 'Задания', questRecords),
        branch('promise', 'Обещания', promiseRecords),
      ];
      const noMatches = Boolean(journalSearchQuery)
        && !calendarEntry.length
        && questRecords.data !== undefined
        && promiseRecords.data !== undefined
        && !questRecords.loading
        && !promiseRecords.loading
        && !questRecords.error
        && !promiseRecords.error
        && groups.every(group => group.entries.length === 0);
      return {
        id: 'campaign-journal',
        title: 'Журнал кампании',
        search,
        tools: [],
        state: noMatches
          ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
          : { kind: 'ready', refreshing: false },
        feedback: [],
        entries: calendarEntry,
        groups,
      };
    })()
    : undefined;
  const catalogSearchQuery = mode === 'gm' && selectedSection === 'catalog' ? searchQuery : '';
  const catalogCollection: CollectionViewModel | undefined = mode === 'gm' && selectedSection === 'catalog'
    ? (() => {
      const search = {
        label: 'Поиск по каталогу',
        placeholder: 'Поиск по каталогу',
        query: activeSearch.draft,
        change: updateSearchDraft,
        submit: {
          id: 'apply-catalog-search',
          icon: 'search' as const,
          label: 'Применить поиск',
          onClick: () => submitNavigatorSearch(activeSearch.draft),
        },
      };
      const entry = (kind: CatalogKind, sectionKey: string, metadata: CatalogMetadata): CollectionEntry => {
        const id = catalogEntryNode(kind, sectionKey, metadata.id);
        catalogTargets.set(id, { kind, id: metadata.id });
        workspaceRequests.set(id, {
          type: 'catalog-entry',
          kind,
          entryId: metadata.id,
          title: metadata.name,
        });
        const tools: CollectionCardTool[] = [];
        if (canEditCatalogEntry(metadata)) tools.push({
          id: `edit-${id}`,
          icon: 'edit',
          label: `Редактировать ${metadata.name}`,
          onClick: () => {
            setSelectedNode(id);
            activateCatalogKind(kind);
            show({
              type: 'catalog-entry',
              kind,
              entryId: metadata.id,
              editIntent: { token: crypto.randomUUID() },
              title: metadata.name,
            });
          },
        });
        if (canDeleteCatalogEntry(kind)) tools.push({
          id: `delete-${id}`,
          icon: 'delete',
          label: `Удалить ${metadata.name}`,
          variant: 'danger',
          onClick: () => catalogDeletion.request(
            { campaignId, kind, entryId: metadata.id },
            metadata.name,
            metadata.metadataRevision,
            deletePermission(kind),
          ),
        });
        return {
          id,
          summary: { title: metadata.name, tools },
          open: { kind: 'command', run: () => openNode(id) },
        };
      };
      const section = (kind: CatalogKind, modelSection: CatalogBrowseSection): CollectionViewModel => ({
        id: `catalog-section:${kind}:${modelSection.key}`,
        title: modelSection.title,
        search,
        tools: [],
        state: catalogGroupState(modelSection, () => catalogModels[kind].source.invalidateMemberships()),
        feedback: catalogGroupFeedback(modelSection),
        entries: modelSection.ownEntries.map(metadata => entry(kind, modelSection.key, metadata)),
        groups: modelSection.children.map(child => section(kind, child)),
      });
      const groups = catalogKinds.map(kind => {
        const { source, model, forbidden, groupsForbidden } = catalogModels[kind];
        const tools: CollectionCardTool[] = [];
        if (canWrite && !permissionsLoading && catalogCreate) tools.push({
          id: `create-${kind}`,
          icon: 'add',
          label: `Создать: ${kind === 'Item' ? 'предмет' : 'навык'}`,
          onClick: () => {
            activateCatalogKind(kind);
            setSelectedNode(catalogKindNode(kind));
            catalogCreate.setDialog({ initialKind: kind });
          },
        });
        if (canWrite && !permissionsLoading) {
          tools.push(
            {
              id: `catalog-attributes-${kind}`,
              icon: 'edit',
              label: 'Атрибуты каталога',
              onClick: () => {
                activateCatalogKind(kind);
                setSelectedNode(catalogKindNode(kind));
                setCatalogTool({ kind, tool: 'attributes' });
              },
            },
            {
              id: `catalog-groups-${kind}`,
              icon: 'sort',
              label: 'Группы каталога',
              onClick: () => {
                activateCatalogKind(kind);
                setSelectedNode(catalogKindNode(kind));
                setCatalogTool({ kind, tool: 'groups' });
              },
            },
          );
        }
        let state: CollectionViewState;
        if (!source.enabled) {
          state = { kind: 'unloaded', load: () => activateCatalogKind(kind) };
        } else if (source.catalog.loading && !source.catalog.data) {
          state = { kind: 'loading', message: 'Загрузка каталога…' };
        } else if (forbidden) {
          state = {
            kind: 'failed',
            failure: { id: `catalog-root-denied:${kind}`, tone: 'error', message: 'Категория недоступна.' },
          };
        } else if (source.catalog.error && !source.catalog.data) {
          state = {
            kind: 'failed',
            failure: {
              id: `catalog-root-failed:${kind}`,
              tone: 'error',
              message: 'Не удалось загрузить каталог.',
              retry: {
                id: `retry-catalog-root:${kind}`,
                icon: 'undo',
                label: 'Повторить загрузку каталога',
                onClick: source.catalog.reload,
              },
            },
          };
        } else if (!source.catalog.data) {
          state = { kind: 'loading', message: 'Загрузка каталога…' };
        } else if (groupsForbidden) {
          state = {
            kind: 'failed',
            failure: { id: `catalog-groups-denied:${kind}`, tone: 'error', message: 'Группы каталога недоступны.' },
          };
        } else if (source.groups.error && !source.groups.data) {
          state = {
            kind: 'failed',
            failure: {
              id: `catalog-groups-failed:${kind}`,
              tone: 'error',
              message: 'Не удалось загрузить группы каталога.',
              retry: {
                id: `retry-catalog-groups:${kind}`,
                icon: 'undo',
                label: 'Повторить загрузку групп',
                onClick: source.groups.reload,
              },
            },
          };
        } else if (model?.ungroupedState === 'loading' && model.sections.length === 0) {
          state = { kind: 'loading', message: 'Проверка принадлежности записей к группам…' };
        } else if (catalogSearchQuery && model?.noMatches) {
          state = { kind: 'ready', refreshing: false };
        } else if (model?.ungroupedState === 'ready' && !model.sections.length && !model.ungroupedEntries.length) {
          state = { kind: 'empty', message: 'Каталог пуст.', refreshing: source.catalog.loading || source.groups.loading || source.memberships.loading };
        } else {
          state = { kind: 'ready', refreshing: source.catalog.loading || source.groups.loading || source.memberships.loading };
        }
        const feedback: FeedbackModel[] = [
          ...(source.catalog.error && source.catalog.data && !forbidden ? [{
            id: `catalog-root-refresh-failure:${kind}`,
            tone: 'error' as const,
            message: 'Не удалось обновить каталог. Показаны ранее загруженные данные.',
            retry: {
              id: `retry-catalog-root:${kind}`,
              icon: 'undo' as const,
              label: 'Повторить загрузку каталога',
              onClick: source.catalog.reload,
            },
          }] : []),
          ...(source.groups.error && source.groups.data && !groupsForbidden ? [{
            id: `catalog-groups-refresh-failure:${kind}`,
            tone: 'error' as const,
            message: 'Не удалось обновить группы каталога. Показаны ранее загруженные данные.',
            retry: {
              id: `retry-catalog-groups:${kind}`,
              icon: 'undo' as const,
              label: 'Повторить загрузку групп',
              onClick: source.groups.reload,
            },
          }] : []),
          ...(model?.ungroupedState === 'loading' && model.sections.length > 0 ? [{
            id: `catalog-memberships-loading:${kind}`,
            tone: 'info' as const,
            message: 'Проверяется принадлежность записей к группам.',
          }] : []),
          ...(model?.ungroupedState === 'unavailable' && source.memberships.data?.some(result => Boolean(result.error)) ? [{
            id: `catalog-memberships-unavailable:${kind}`,
            tone: 'error' as const,
            message: 'Не удалось определить, какие записи не входят в группы.',
            retry: {
              id: `retry-catalog-memberships:${kind}`,
              icon: 'undo' as const,
              label: 'Повторить загрузку групп',
              onClick: source.invalidateMemberships,
            },
          }] : []),
        ];
        return {
          id: catalogKindNode(kind),
          title: catalogKindName(kind),
          search,
          tools,
          state,
          feedback,
          entries: !groupsForbidden && model?.ungroupedState === 'ready'
            ? model.ungroupedEntries.map(metadata => entry(kind, 'ungrouped', metadata))
            : [],
          groups: !groupsForbidden && model
            ? model.sections.filter(item => item.key !== 'ungrouped').map(item => section(kind, item))
            : [],
        };
      });
      const completeResultsKnown = catalogKinds.every(kind => catalogModels[kind].model?.noMatches);
      return {
        id: 'campaign-catalog',
        title: 'Каталог',
        search,
        tools: [],
        state: catalogSearchQuery && completeResultsKnown
          ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
          : { kind: 'ready', refreshing: groups.some(group => group.state.kind === 'loading' || group.state.kind === 'ready' && group.state.refreshing) },
        feedback: [],
        entries: [],
        groups,
      };
    })()
    : undefined;
  const characterCollection: CollectionViewModel | undefined = mode === 'gm' && selectedSection === 'characters'
    ? (() => {
      const search = {
        label: 'Поиск персонажей',
        placeholder: 'Поиск персонажей',
        query: activeSearch.draft,
        change: updateSearchDraft,
        submit: {
          id: 'apply-character-search',
          icon: 'search' as const,
          label: 'Применить поиск',
          onClick: () => submitNavigatorSearch(activeSearch.draft),
        },
      };
      const characterAccessErrors = characterRecords.filter(record => record.access.status === 'error');
      const assignmentClassificationReady = assignmentResource.enabled
        && assignmentResource.data !== undefined
        && !assignmentResource.error;
      const classifiedCharacterIds = new Set(assignableCharacterIds);
      const assignedRecords = assignmentClassificationReady
        ? matchingPermittedCharacters.filter(record => assignmentResource.data!.has(record.character.id))
        : [];
      const importanceRecords = matchingPermittedCharacters.filter(record => !assignmentClassificationReady
        || classifiedCharacterIds.has(record.character.id) && !assignmentResource.data!.has(record.character.id));
      const unverifiedRecords = assignmentClassificationReady
        ? matchingPermittedCharacters.filter(record => !classifiedCharacterIds.has(record.character.id))
        : [];
      const hasUnverifiedRecords = assignmentClassificationReady
        && matchingPermittedCharacters.some(record => !classifiedCharacterIds.has(record.character.id));
      const characterDirectoryKnown = currentCharacterDirectory?.characters !== undefined
        && !currentCharacterDirectory.error
        && !characterPermissionPending
        && characterAccessErrors.length === 0;
      const assignmentsKnown = !assignmentResource.error && (!assignmentResource.enabled
        || assignmentClassificationReady && !assignmentResource.loading);
      const noMatches = Boolean(characterSearchQuery)
        && characterDirectoryKnown
        && assignmentsKnown
        && matchingPermittedCharacters.length === 0;
      const feedback: FeedbackModel[] = [
        ...(currentCharacterDirectory?.error && currentCharacterDirectory.characters !== undefined ? [{
          id: 'campaign-characters-refresh-failure',
          tone: 'error' as const,
          message: 'Не удалось обновить список персонажей. Показаны последние доступные записи.',
          retry: {
            id: 'campaign-characters-retry',
            icon: 'undo' as const,
            label: 'Повторить загрузку персонажей',
            onClick: currentCharacterDirectory.retry,
          },
        }] : []),
        ...(characterAccessErrors.length ? [{
          id: 'campaign-characters-permission-failure',
          tone: 'error' as const,
          message: 'Не удалось проверить доступ к части персонажей. Их имена скрыты.',
          retry: {
            id: 'campaign-characters-permission-retry',
            icon: 'undo' as const,
            label: 'Повторить проверку доступа',
            onClick: () => characterAccessErrors.forEach(record => {
              if (record.access.status === 'error') record.access.retry();
            }),
          },
        }] : []),
        ...(assignmentResource.error ? [{
          id: 'campaign-character-assignment-fallback',
          tone: 'error' as const,
          message: 'Не удалось определить назначения. Доступные персонажи показаны по важности.',
          retry: {
            id: 'character-assigned-players-retry',
            icon: 'undo' as const,
            label: 'Повторить загрузку назначений',
            onClick: assignmentResource.reload,
          },
        }] : []),
      ];
      const makeGroup = (
        id: string,
        title: string,
        entries: CollectionEntry[],
        state: CollectionViewState,
        groupFeedback: FeedbackModel[] = [],
        groups: CollectionViewModel[] = [],
      ): CollectionViewModel => ({ id, title, search, tools: [], state, feedback: groupFeedback, entries, groups });
      const assignmentEntries = assignedRecords.map(characterCollectionEntry);
      const assignmentState: CollectionViewState = assignmentResource.error
        ? {
          kind: 'failed',
          failure: {
            id: 'character-assigned-players-failed',
            tone: 'error',
            message: 'Не удалось определить назначения.',
          },
        }
        : assignmentResource.enabled && assignmentResource.data === undefined
          ? { kind: 'loading', message: 'Загрузка назначений…' }
          : assignmentClassificationReady
            ? assignmentEntries.length
              ? { kind: 'ready', refreshing: assignmentResource.loading }
              : { kind: 'empty', message: 'Пусто.', refreshing: assignmentResource.loading }
            : { kind: 'empty', message: 'Назначения пока не подтверждены.', refreshing: false };
      const assignmentGroup = makeGroup(
        'character-assigned-players',
        'Персонажи игроков',
        assignmentEntries,
        assignmentState,
      );
      const importanceGroups = characterImportanceGroups.map(({ importance, label }) => {
        const entries = importanceRecords
          .filter(record => record.character.importance === importance)
          .map(characterCollectionEntry);
        const state: CollectionViewState = entries.length
          ? { kind: 'ready', refreshing: Boolean(currentCharacterDirectory?.loading || characterPermissionPending) }
          : characterPermissionPending
              ? { kind: 'loading', message: 'Проверка доступа к персонажам…' }
              : characterSearchQuery
                ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
                : { kind: 'empty', message: 'Пусто.', refreshing: false };
        return makeGroup(characterGroupId(importance), label, entries, state);
      });
      const unverifiedGroups = characterImportanceGroups.map(({ importance, label }) => {
        const entries = unverifiedRecords
          .filter(record => record.character.importance === importance)
          .map(characterCollectionEntry);
        const state: CollectionViewState = entries.length
          ? { kind: 'ready', refreshing: false }
          : characterSearchQuery
            ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
            : { kind: 'empty', message: 'Пусто.', refreshing: false };
        return makeGroup(`character-unverified:${importance}`, label, entries, state);
      });
      const groups = [
        assignmentGroup,
        ...importanceGroups,
        ...(hasUnverifiedRecords ? [
          makeGroup(
            'character-assignment-unverified',
            'По важности — назначения не проверены',
            [],
            { kind: 'ready', refreshing: false },
            [],
            unverifiedGroups,
          ),
        ] : []),
      ];
      const state: CollectionViewState = !currentCharacterDirectory?.enabled
        ? { kind: 'unloaded', load: activateCharacterDirectory }
        : currentCharacterDirectory.characters === undefined
          ? currentCharacterDirectory.error
            ? {
              kind: 'failed',
              failure: {
                id: 'campaign-characters-failed',
                tone: 'error',
                message: 'Не удалось загрузить список персонажей.',
                retry: {
                  id: 'campaign-characters-retry',
                  icon: 'undo',
                  label: 'Повторить загрузку персонажей',
                  onClick: currentCharacterDirectory.retry,
                },
              },
            }
            : { kind: 'loading', message: 'Загрузка персонажей…' }
          : characterPermissionPending && matchingPermittedCharacters.length === 0
            ? { kind: 'loading', message: 'Проверка доступа к персонажам…' }
            : noMatches
              ? { kind: 'noMatches', message: 'Совпадений нет.', refreshing: false }
              : !characterSearchQuery && characterDirectoryKnown && matchingPermittedCharacters.length === 0
                ? { kind: 'empty', message: 'Нет доступных персонажей.', refreshing: false }
                : {
                  kind: 'ready',
                  refreshing: Boolean(currentCharacterDirectory.loading || characterPermissionPending),
                };
      return {
        id: 'campaign-characters',
        title: 'Персонажи',
        search,
        tools: [],
        state,
        feedback,
        entries: [],
        groups,
      };
    })()
    : undefined;
  useEffect(() => {
    if (mode === 'gm' && selectedSection === 'world' && searchQuery && !permissionsLoading
      && (permissions.canRead || permissions.canWrite)) activateCharacterDirectory();
  }, [activateCharacterDirectory, mode, permissions.canRead, permissions.canWrite, permissionsLoading, searchQuery, selectedSection]);

  const worldSearchErrorKinds = worldKinds.filter(kind => Boolean(worldLists[kind].error));
  const worldSearchLoading = worldKinds.some(kind => worldLists[kind].loading && !worldLists[kind].data);
  const navigatorSearchLoading = selectedSection === 'world'
    ? worldSearchQuery ? worldSearchLoading : worldList.loading
                : selectedSection === 'characters'
        ? Boolean(directory?.loading || directory?.records.some(record => record.access.status === 'checking') || assignmentResource.loading)
      : selectedSection === 'bestiary'
          ? Boolean(bestiaryEnabled && bestiaryDirectory?.loading)
      : selectedSection === 'system' && searchQuery
          ? rulesList.loading || viewDirectory.loading
          : selectedSection === 'system' && expandedSet.has('system-views')
            ? viewDirectory.loading
          : false;
  const sdkSearchTreeSection = mode === 'gm'
    && (selectedSection === 'world' || selectedSection === 'journal' || selectedSection === 'characters' || selectedSection === 'catalog' || selectedSection === 'system');
  const navigatorFilter = selectedSection === 'overview' || sdkSearchTreeSection
    ? undefined
    : <SearchBar
      searchTerm={activeSearch.draft}
      onSearchChange={updateSearchDraft}
      onSearch={applySearch}
      onSubmit={applySearch}
      aria-label={`Поиск: ${sections.find(section => section.id === selectedSection)?.label ?? 'кампания'}`}
       placeholder={selectedSection === 'journal' ? 'Поиск…'
         : selectedSection === 'characters' ? 'Найти персонажа'
           : selectedSection === 'bestiary' ? 'Найти существо'
             : selectedSection === 'world' ? 'Поиск по миру'
               : selectedSection === 'catalog' ? 'Поиск по каталогу'
                 : selectedSection === 'system' ? 'Поиск по системе'
                   : 'Поиск по управлению'}
      loading={navigatorSearchLoading}
      compact
    />;
  const navigatorBaseStatus = selectedSection === 'world' && mode === 'player'
    ? worldSearchQuery
      ? worldSearchErrorKinds.length
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={() => worldSearchErrorKinds.forEach(kind => worldLists[kind].reload())}>Повторить</Button>}>Не удалось загрузить часть материалов мира.</StatePanel>
        : undefined
      : worldList.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={worldList.reload}>Повторить</Button>}>Не удалось загрузить {materialLabels[activeWorldKind].listLabel}.</StatePanel>
        : undefined
      : selectedSection === 'journal' && mode === 'gm'
        ? !permissionsLoading && !permissions.canRead && !permissions.canWrite
          ? <StatePanel kind="error">Журнал кампании недоступен.</StatePanel>
          : undefined
      : selectedSection === 'characters' && mode === 'player' && directory?.enabled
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
      : selectedSection === 'bestiary' && bestiaryDirectory?.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={() => bestiaryDirectory?.reload()}>Повторить</Button>}>Не удалось загрузить список существ.</StatePanel>
      : selectedSection === 'system' && mode === 'player' && (viewDirectory.error && !viewDirectory.data || rulesList.error)
        ? <>
          {viewDirectory.error && !viewDirectory.data && <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={viewDirectory.reload}>Повторить</Button>}>Не удалось загрузить отображения.</StatePanel>}
          {rulesList.error && <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={rulesList.reload}>Повторить</Button>}>Не удалось загрузить правила.</StatePanel>}
        </>
        : undefined;
  const navigatorStatus = navigatorBaseStatus;
  const searchEmptyState = normalizedSearchQuery && treeNodes.length === 0 && navigatorStatus === undefined
    ? <StatePanel kind="empty">Совпадений нет.</StatePanel>
    : undefined;
  const navigatorBodyRef = useRef<HTMLDivElement>(null);
  const workAreaRef = useRef<HTMLElement>(null);
  const scrollPositions = useRef({ work: 0 });
  const previousMobileMode = useRef(mobileNavigatorOpen);
  const scrollScope = useRef(expansionScope);
  const navigatorScroll = useRef<{ scope: string; values: Partial<Record<CampaignSectionId, number>> }>({
    scope: expansionScope,
    values: { ...navigationSnapshot.scroll },
  });
  if (navigatorScroll.current.scope !== expansionScope) {
    navigatorScroll.current = { scope: expansionScope, values: { ...navigationSnapshot.scroll } };
  }
  const pendingNavigatorRestore = useRef<{ scope: string; section: CampaignSectionId; offset: number } | null>(null);
  const navigatorUserIntent = useRef(false);
  const navigatorProgrammaticOffset = useRef<number | null>(null);
  const navigatorPendingCancelled = useRef<{ scope: string; section: CampaignSectionId } | null>(null);
  const savedSectionScroll = navigationSnapshot.scroll[selectedSection] ?? 0;
  const navigatorVisible = isMobile ? mobileNavigatorOpen : !collapsed;
  const expandedWorldKinds = worldKinds.filter(kind => expandedSet.has(`world-kind:${kind}`));
  const expandedCatalogKinds = catalogKinds.filter(kind => expandedSet.has(catalogKindNode(kind)));
  const navigatorSourcesLoading = selectedSection === 'world'
    ? expandedWorldKinds.some(kind => worldLists[kind].enabled && !worldLists[kind].data && !worldLists[kind].error)
    : selectedSection === 'catalog'
      ? expandedCatalogKinds.some(kind => {
        const source = catalogModels[kind].source;
        return !source.enabled
          || !source.catalog.data && !source.catalog.error
          || !source.groups.data && !source.groups.error
          || Boolean(source.groups.data && !catalogModels[kind].groupsForbidden
            && !source.memberships.data && !source.memberships.error);
      })
      : selectedSection === 'characters'
        ? Boolean(directory?.enabled && (!directory.characters && !directory.error || directory.records.some(record => record.access.status === 'checking'))
          || assignmentResource.enabled && !assignmentResource.data && !assignmentResource.error)
        : selectedSection === 'system'
          ? Boolean(expandedSet.has('system-rules') && (!rulesList.enabled || !rulesList.data && !rulesList.error)
            || expandedSet.has('system-views') && !viewDirectory.data && !viewDirectory.error)
          : false;
  const navigatorContentReady = !navigatorSourcesLoading;
  const tryRestoreNavigatorScroll = useCallback(() => {
    const body = navigatorBodyRef.current;
    const pending = pendingNavigatorRestore.current;
    if (!body || !pending || pending.scope !== expansionScope || pending.section !== selectedSection
      || !navigatorVisible || searchQuery || !navigatorContentReady) return;
    const max = Math.max(0, body.scrollHeight - body.clientHeight);
    if (pending.offset <= max) {
      navigatorProgrammaticOffset.current = pending.offset;
      body.scrollTop = pending.offset;
      if (body.scrollTop === pending.offset) pendingNavigatorRestore.current = null;
      navigatorScroll.current.values[selectedSection] = pending.offset;
      return;
    }
    if (navigatorContentReady) {
      const clamped = max;
      navigatorProgrammaticOffset.current = clamped;
      body.scrollTop = clamped;
      navigatorScroll.current.values[selectedSection] = clamped;
      patchCampaignNavigation(sessionKey, campaignId, mode, { scroll: { [selectedSection]: clamped } });
      pendingNavigatorRestore.current = null;
    }
  }, [expansionScope, selectedSection, navigatorVisible, searchQuery, navigatorContentReady, sessionKey, campaignId, mode]);
  useEffect(() => {
    const body = navigatorBodyRef.current;
    if (!body) return;
    const record = () => {
      if (body.getClientRects().length === 0) return;
      if (navigatorProgrammaticOffset.current !== null && body.scrollTop === navigatorProgrammaticOffset.current) {
        navigatorProgrammaticOffset.current = null;
        return;
      }
      if (pendingNavigatorRestore.current) {
        if (!navigatorUserIntent.current) return;
        pendingNavigatorRestore.current = null;
        navigatorPendingCancelled.current = { scope: expansionScope, section: selectedSection };
      }
      if (searchQuery) return;
      navigatorScroll.current.values[selectedSection] = body.scrollTop;
      if (Number.isFinite(body.scrollTop) && body.scrollTop >= 0) {
        patchCampaignNavigation(sessionKey, campaignId, mode, { scroll: { [selectedSection]: body.scrollTop } });
      }
      navigatorUserIntent.current = false;
    };
    const markIntent = () => { navigatorUserIntent.current = true; };
    body.addEventListener('scroll', record, { passive: true });
    body.addEventListener('wheel', markIntent, { passive: true });
    body.addEventListener('touchstart', markIntent, { passive: true });
    body.addEventListener('pointerdown', markIntent);
    body.addEventListener('keydown', markIntent);
    return () => {
      body.removeEventListener('scroll', record);
      body.removeEventListener('wheel', markIntent);
      body.removeEventListener('touchstart', markIntent);
      body.removeEventListener('pointerdown', markIntent);
      body.removeEventListener('keydown', markIntent);
    };
  }, [sessionKey, campaignId, mode, selectedSection, searchQuery, expansionScope]);
  useLayoutEffect(() => {
    const body = navigatorBodyRef.current;
    if (!body) return;
    if (navigatorPendingCancelled.current
      && (navigatorPendingCancelled.current.scope !== expansionScope || navigatorPendingCancelled.current.section !== selectedSection)) {
      navigatorPendingCancelled.current = null;
    }
    if (navigatorPendingCancelled.current?.scope === expansionScope
      && navigatorPendingCancelled.current.section === selectedSection) return;
    const value = navigatorScroll.current.values[selectedSection] ?? savedSectionScroll;
    if (pendingNavigatorRestore.current?.scope !== expansionScope
      || pendingNavigatorRestore.current.section !== selectedSection) {
      pendingNavigatorRestore.current = { scope: expansionScope, section: selectedSection, offset: value };
    }
    tryRestoreNavigatorScroll();
  }, [expansionScope, selectedSection, savedSectionScroll, navigatorVisible, tryRestoreNavigatorScroll]);
  useLayoutEffect(() => {
    const body = navigatorBodyRef.current;
    if (!body || !navigatorVisible) return;
    tryRestoreNavigatorScroll();
    const observer = new ResizeObserver(tryRestoreNavigatorScroll);
    observer.observe(body);
    for (const child of Array.from(body.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [tryRestoreNavigatorScroll, navigatorVisible, treeNodes, treeExpandedIds]);
  useLayoutEffect(() => {
    if (searchQuery) return;
    pendingNavigatorRestore.current = {
      scope: expansionScope,
      section: selectedSection,
      offset: navigatorScroll.current.values[selectedSection] ?? savedSectionScroll,
    };
    tryRestoreNavigatorScroll();
  }, [searchQuery, expansionScope, selectedSection, savedSectionScroll, tryRestoreNavigatorScroll]);
  useLayoutEffect(() => {
    if (scrollScope.current !== expansionScope) {
      scrollScope.current = expansionScope;
      scrollPositions.current = { work: 0 };
    }
    if (previousMobileMode.current === mobileNavigatorOpen) return;
    if (!previousMobileMode.current) scrollPositions.current.work = workAreaRef.current?.scrollTop ?? scrollPositions.current.work;
    previousMobileMode.current = mobileNavigatorOpen;
    if (!mobileNavigatorOpen && workAreaRef.current) {
      workAreaRef.current.scrollTop = scrollPositions.current.work;
    }
  }, [expansionScope, mobileNavigatorOpen]);
  const treeSelectedId = selectedNode;

  return <CampaignNavigatorContext.Provider value={true}>
   <CampaignMobileNavigatorContext.Provider value={isMobile}>
    <div className={styles.workspace}>
          <div className={[styles.desktopNavigator, isMobile && !mobileNavigatorOpen && styles.navigatorHiddenMobile].filter(Boolean).join(' ')}>
        <NavigatorPanel
          title={selectedSection === 'characters' && mode === 'player' ? 'Мои персонажи' : sections.find(section => section.id === selectedSection)?.label ?? 'Навигатор'}
          actions={isMobile && mobileModeSwitcher || selectedSection === 'characters' || selectedSection === 'bestiary' || selectedSection === 'journal' && mode === 'gm' && canWrite && !permissionsLoading ? <>
            {isMobile && mobileModeSwitcher}
            {selectedSection === 'characters' ? <>
             <DropdownMenu
              buttonTitle="Действия с персонажами"
              items={[mode === 'gm'
                ? {
                  label: 'Открыть список персонажей',
                  icon: <NavigationIcon name="people" />,
                  onClick: () => {
                    setSelectedNode('characters-entry');
                    show({ type: 'characters', list: 'general' });
                  },
                }
                : {
                  label: 'Открыть выбор персонажа',
                  icon: <NavigationIcon name="people" />,
                  onClick: () => {
                    setSelectedNode('characters-entry');
                    show({ type: 'player-character-entry' });
                  },
                }]}
            />
            {mode === 'gm' && canWrite && !permissionsLoading && <IconButton
              icon="add"
              title="Создать персонажа"
              ariaLabel="Создать персонажа"
              size="small"
              variant="ghost"
              onClick={() => setCharacterCreateOpen(true)}
            />}
            </> : null}
            {mode === 'gm' && selectedSection === 'bestiary' && canWrite && !permissionsLoading && <IconButton
              icon="add"
              title="Создать существо"
              ariaLabel="Создать существо"
              size="small"
              variant="ghost"
              onClick={() => setBestiaryCreateOpen(true)}
            />}
            {mode === 'gm' && selectedSection === 'journal' && canWrite && !permissionsLoading && <DropdownMenu
              buttonTitle="Действия с журналом"
              items={[{
                label: 'Управление статусами',
                icon: <NavigationIcon name="settings" />,
                onClick: openJournalStatuses,
              }]}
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
              {selectedSection === 'world' && mode === 'gm' && worldCollection
                ? <SearchableTree
                  key={`${expansionScope}:world`}
                  collection={worldCollection}
                  appliedQuery={worldSearchQuery}
                  expandedIds={expandedIds}
                  selectedId={treeSelectedId}
                  onSelect={setSelectedNode}
                  onExpandedChange={onExpandedChange}
                  hideTooltips
                  className={styles.navigatorTree}
                />
                : selectedSection === 'journal' && mode === 'gm' && journalCollection
                  ? <SearchableTree
                    key={`${expansionScope}:journal`}
                    collection={journalCollection}
                    appliedQuery={journalSearchQuery}
                    expandedIds={expandedIds}
                    selectedId={treeSelectedId}
                    onSelect={setSelectedNode}
                    onExpandedChange={onExpandedChange}
                    hideTooltips
                    className={styles.navigatorTree}
                  />
                  : selectedSection === 'catalog' && mode === 'gm' && catalogCollection
                    ? <SearchableTree
                      key={`${expansionScope}:catalog`}
                      collection={catalogCollection}
                      appliedQuery={catalogSearchQuery}
                      expandedIds={expandedIds}
                      selectedId={treeSelectedId}
                      onSelect={setSelectedNode}
                      onExpandedChange={onExpandedChange}
                      hideTooltips
                      className={styles.navigatorTree}
                    />
                    : selectedSection === 'system' && mode === 'gm' && systemCollection
                      ? <SearchableTree
                        key={`${expansionScope}:system`}
                        collection={systemCollection}
                        appliedQuery={systemSearchQuery}
                        trailingNavigationNodes={treeNodes}
                        trailingSearchExpandedIds={searchResult.expandedIds}
                        expandedIds={expandedIds}
                        selectedId={treeSelectedId}
                        onSelect={setSelectedNode}
                        onExpandedChange={onExpandedChange}
                        onOpen={openNode}
                        hideTooltips
                        className={styles.navigatorTree}
                      />
                  : selectedSection === 'characters' && mode === 'gm' && characterCollection
                    ? <SearchableTree
                      key={`${expansionScope}:characters`}
                      collection={characterCollection}
                      appliedQuery={characterSearchQuery}
                      expandedIds={expandedIds}
                      selectedId={treeSelectedId}
                      onSelect={setSelectedNode}
                      onExpandedChange={onExpandedChange}
                      hideTooltips
                      className={styles.navigatorTree}
                    />
                : <NavigationTree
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
              />}
            <ViewDeletionFeedback origin="navigator" />
            {!sdkSearchTreeSection && (navigatorStatus ?? searchEmptyState)}
          </>
        </NavigatorPanel>
      </div>
      <main ref={workAreaRef} onScroll={event => { scrollPositions.current.work = event.currentTarget.scrollTop; }} className={[styles.workArea, mode === 'gm' && !isMobile && styles.gmWorkArea, isMobile && mobileNavigatorOpen && styles.hiddenOnMobile].filter(Boolean).join(' ')}>
        {children}
      </main>
    </div>
    {characterCreateOpen && <CreateCharacter
      campaignId={campaignId}
      initialCreatureId={createFromCreatureId}
      onClose={() => { setCharacterCreateOpen(false); setCreateFromCreatureId(undefined); }}
      onCreated={(characterId, title) => {
        if (directory?.scope === directoryScope) directory.retry();
        show({ type: 'character', characterId, title });
      }}
    />}
    {bestiaryCreateOpen && <CreateBestiaryCreature
      campaignId={campaignId}
      onClose={() => setBestiaryCreateOpen(false)}
      onCreated={(creatureId, title) => {
        bestiaryDirectory?.reload();
        setBestiaryCreateOpen(false);
        const request = { type: 'bestiary-creature' as const, creatureId, title };
        workspaceRequests.set(`bestiary-creature:${creatureId}`, request);
        setSelectedNode(`bestiary-creature:${creatureId}`);
        show(request);
      }}
    />}
    <CatalogCreationHost campaignId={campaignId} mode={mode} kind="Item" />
    <CatalogCreationHost campaignId={campaignId} mode={mode} kind="Skill" />
    {bestiaryDeleteError && <ApiError error={bestiaryDeleteError.error} onRetry={() => {
      const { creatureId } = bestiaryDeleteError;
      void api.getBestiaryCreature(campaignId, creatureId).then(() => setBestiaryDeleteError(undefined)).catch(error => {
        if (error instanceof CampaignApiError && error.status === 404) {
          bestiaryDirectory?.reload();
          display.requestClose(workspacePageKey(campaignId, { type: 'bestiary-creature', creatureId }));
          setBestiaryDeleteError(undefined);
        } else setBestiaryDeleteError({ creatureId, error });
      });
    }} />}
    {bestiaryConfirmation.dialog}
    {journalStatusesOpen && <JournalStatusesDialog
      campaignId={campaignId}
      canManage={mode === 'gm' && canWrite}
      permissionsLoading={permissionsLoading}
      onClose={() => setJournalStatusesOpen(false)}
      onForbidden={reloadPermissions}
    />}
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
  mobileNavigationMode: 'sections' | 'work' | 'open';
  onShowSections: () => void;
  onShowWork: () => void;
  onShowOpen: () => void;
}> = ({ mobileNavigationMode, onShowSections, onShowWork, onShowOpen }) => <BottomNavigation
  aria-label="Рабочее пространство кампании"
  items={[
    { id: 'sections', label: 'Разделы', icon: <NavigationIcon name="layout" />, active: mobileNavigationMode === 'sections', onClick: onShowSections },
    { id: 'work', label: 'Работа', icon: <NavigationIcon name="document" />, active: mobileNavigationMode === 'work', onClick: onShowWork },
    { id: 'open', label: 'Открыто', icon: <NavigationIcon name="archive" />, active: mobileNavigationMode === 'open', onClick: onShowOpen },
  ] as BottomNavigationItem[]}
/>;

const CampaignNavigator: React.FC<{
  campaignId: number;
  mode: 'gm' | 'player';
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  onSelectSection: (section: CampaignSectionId) => void;
  navigationSnapshot: CampaignNavigationSnapshot;
  isMobile: boolean;
  mobileNavigatorOpen: boolean;
  mobileModeSwitcher?: React.ReactNode;
  onShowWork: () => void;
  width: number;
  collapsed: boolean;
  onWidthChange: (value: number) => void;
  onCollapsedChange: (value: boolean) => void;
  children: React.ReactNode;
}> = props => {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const enabled = props.selectedSection === 'characters';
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
