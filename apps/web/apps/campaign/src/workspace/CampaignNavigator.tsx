import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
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
import type { WorldKind, WorldMaterial } from './types';
import { materialLabels } from './materialLabels';
import styles from './Shell.module.css';

export type CampaignSectionId = 'overview' | 'characters' | 'world' | 'catalog' | 'system' | 'management';
export type CampaignSection = { id: CampaignSectionId; label: string; icon: NavigationIconName };

export const getCampaignSections = (mode: 'gm' | 'player', canWrite: boolean): CampaignSection[] => {
  if (mode === 'player') return [
    { id: 'characters', label: 'Персонажи', icon: 'people' },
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
const worldPath = (campaignId: number, mode: 'gm' | 'player', kind: WorldKind, materialId?: string) =>
  materialPath(campaignId, mode, 'world', kind, materialId);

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
  for (const kind of worldKinds) {
    const root = path(worldPath(campaignId, mode, kind));
    if (pathname === root) return `world-kind:${kind}`;
    if (pathname.startsWith(`${root}/`)) return `world-material:${kind}:${decodeURIComponent(pathname.slice(root.length + 1))}`;
  }
  const sheet = pathname.match(new RegExp(`/${mode}/characters/([^/]+)`));
  return sheet ? `character:${decodeURIComponent(sheet[1])}` : undefined;
};

type RouteState = { material?: WorldMaterial; materialReturnSearch?: string };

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
  const { path, navigate, sessionKey } = useWorkspace();
  const directory = useCharacterDirectory();
  const accepted = useAcceptedLocation();
  const directoryScope = `${sessionKey}:${campaignId}:characters`;
  const worldScope = `${sessionKey}:${campaignId}:${mode}`;
  const [expansions, setExpansions] = useState<{ scope: string; values: Partial<Record<CampaignSectionId, string[]>> }>({
    scope: `${sessionKey}:${campaignId}:${mode}`,
    values: { world: ['world-kind:locations'], characters: ['character-directory'] },
  });
  const [selectedNode, setSelectedNode] = useState('');
  const [activeWorldKind, setActiveWorldKind] = useState<WorldKind>('locations');
  const [worldSearchDrafts, setWorldSearchDrafts] = useState<Partial<Record<WorldKind, string>>>({});
  const [worldSearches, setWorldSearches] = useState<Partial<Record<WorldKind, string>>>({});
  const [refreshKeys, setRefreshKeys] = useState<Partial<Record<WorldKind, string>>>({});
  const [characterCreateOpen, setCharacterCreateOpen] = useState(false);
  const previousAcceptedKey = useRef(accepted.key);
  const expansionScope = `${sessionKey}:${campaignId}:${mode}`;
  const expandedValues = expansions.scope === expansionScope
    ? expansions.values
    : { world: ['world-kind:locations'], characters: ['character-directory'] };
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

  useEffect(() => {
    if (expansions.scope !== expansionScope) {
      setExpansions({ scope: expansionScope, values: { world: ['world-kind:locations'], characters: ['character-directory'] } });
      setSelectedNode('');
      setActiveWorldKind('locations');
      setWorldSearchDrafts({});
      setWorldSearches({});
      setRefreshKeys({});
    }
  }, [expansions.scope, expansionScope]);
  useEffect(() => {
    if (!acceptedWorldKind) return;
    setActiveWorldKind(acceptedWorldKind);
    setExpansions(current => {
      const values = current.scope === expansionScope ? current.values : { world: ['world-kind:locations'], characters: ['character-directory'] };
      const worldExpanded = values.world ?? [];
      const nodeId = `world-kind:${acceptedWorldKind}`;
      return worldExpanded.includes(nodeId)
        ? { scope: expansionScope, values }
        : { scope: expansionScope, values: { ...values, world: [...worldExpanded, nodeId] } };
    });
  }, [acceptedWorldKind, expansionScope]);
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
      setWorldSearchDrafts(current => ({ ...current, [kind]: materialReturnSearch }));
      setWorldSearches(current => ({ ...current, [kind]: materialReturnSearch.trim() }));
    }
  }, [accepted.key, acceptedWorldKind, campaignId, returnedState?.material, returnedState?.materialReturnSearch]);

  const isWorldKindExpanded = (kind: WorldKind) => expandedSet.has(`world-kind:${kind}`);
  const loadWorldKind = (kind: WorldKind) => selectedSection === 'world' && isWorldKindExpanded(kind);
  const worldLists = {
    lore: useWorldMaterialList({ campaignId, kind: 'lore', mode, scope: `${worldScope}:lore`, search: worldSearches.lore ?? '', refreshKey: refreshKeys.lore ?? '', enabled: loadWorldKind('lore') }),
    locations: useWorldMaterialList({ campaignId, kind: 'locations', mode, scope: `${worldScope}:locations`, search: worldSearches.locations ?? '', refreshKey: refreshKeys.locations ?? '', enabled: loadWorldKind('locations') }),
    organizations: useWorldMaterialList({ campaignId, kind: 'organizations', mode, scope: `${worldScope}:organizations`, search: worldSearches.organizations ?? '', refreshKey: refreshKeys.organizations ?? '', enabled: loadWorldKind('organizations') }),
  };
  const worldList = worldLists[activeWorldKind];
  const legacyCharacterListPath = path(`/${campaignId}/${mode}/world/characters`);
  const listingCharactersInWork = accepted.pathname === legacyCharacterListPath;
  const permittedCharacters = directory?.scope === directoryScope
    ? directory.records.filter(record => record.access.status === 'allowed')
    : [];
  const characterNodes: NavigationTreeNode[] = listingCharactersInWork
    ? []
    : permittedCharacters.map(({ character }) => ({
      id: `character:${character.id}`,
      label: character.name,
      icon: <NavigationIcon name="people" />,
      indicator: <Badge>{character.importance}</Badge>,
    }));

  const goTo = (target: string, state?: unknown) => {
    const to = path(target);
    if (`${accepted.pathname}${accepted.search}${accepted.hash}` === to && state === undefined) {
      onShowWork();
      return;
    }
    navigate(to, state === undefined ? undefined : { state });
  };
  const onExpandedChange = (next: string[]) => setExpansions(current => ({
    scope: expansionScope,
    values: { ...(current.scope === expansionScope ? current.values : expandedValues), [selectedSection]: next },
  }));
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
      onClick={() => goTo(`${worldPath(campaignId, 'gm', kind)}/new`, { materialReturnSearch: worldSearches[kind] ?? '' })}
    />
    : undefined;
  const worldChildren = (kind: WorldKind): NavigationTreeNode[] => {
    const resource = worldLists[kind];
    if (!isWorldKindExpanded(kind)) return [{ id: `world-load:${kind}`, label: 'Раскройте группу для загрузки записей', icon: <NavigationIcon name="document" />, disabled: true }];
    if (resource.loading && !resource.data) return [{ id: `world-loading:${kind}`, label: 'Загрузка записей…', icon: <NavigationIcon name="document" />, disabled: true }];
    if (resource.error && !resource.data) return [{ id: `world-error:${kind}`, label: 'Не удалось загрузить записи', icon: <NavigationIcon name="document" />, disabled: true }];
    if (!resource.entries.length) return [{ id: `world-empty:${kind}`, label: worldSearches[kind] ? 'Совпадений нет' : materialLabels[kind].emptyLabel, icon: <NavigationIcon name="document" />, disabled: true }];
    return resource.entries.map(item => ({
      id: `world-material:${kind}:${item.id}`,
      label: item.title,
      icon: <NavigationIcon name="document" />,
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

  const nodes = useMemo<NavigationTreeNode[]>(() => {
    switch (selectedSection) {
      case 'overview':
        return [{ id: 'overview', label: 'Обзор кампании', icon: <NavigationIcon name="home" /> }];
      case 'characters':
        return [{
          id: 'character-directory',
          label: mode === 'gm' ? 'Персонажи кампании' : 'Доступные персонажи',
          icon: <NavigationIcon name="people" />,
          actions: <DropdownMenu
            buttonTitle="Действия с персонажами"
            items={[mode === 'gm'
              ? { label: 'Открыть список персонажей', icon: <NavigationIcon name="people" />, to: legacyCharacterListPath }
              : { label: 'Открыть выбор персонажа', icon: <NavigationIcon name="people" />, to: path(`/${campaignId}/player/characters`) }]}
          />,
          children: characterNodes.length
            ? characterNodes
            : [{ id: 'character-status', label: listingCharactersInWork ? 'Список открыт в рабочей области' : directory?.loading ? 'Загрузка списка персонажей…' : directory?.error ? 'Не удалось загрузить список персонажей' : 'Нет доступных персонажей', icon: <NavigationIcon name="people" />, disabled: true }],
        }];
      case 'world':
        return worldKinds.map(kind => ({
          id: `world-kind:${kind}`,
          label: materialLabels[kind].tabLabel,
          icon: <NavigationIcon name="globe" />,
          actions: createAction(kind),
          children: worldChildren(kind),
        }));
      case 'catalog':
        return [{
          id: 'catalog',
          label: 'Каталог',
          icon: <NavigationIcon name="archive" />,
          children: [
            { id: 'catalog-items', label: 'Предметы', icon: <NavigationIcon name="archive" /> },
            { id: 'catalog-skills', label: 'Навыки', icon: <NavigationIcon name="function" /> },
          ],
        }];
      case 'system':
        return [
          { id: 'system-rules', label: 'Правила', icon: <NavigationIcon name="document" /> },
          ...(mode === 'gm' && canWrite ? [
            { id: 'system-templates', label: 'Шаблон', icon: <NavigationIcon name="layout" /> },
            { id: 'system-formulas', label: 'Формулы', icon: <NavigationIcon name="function" /> },
            { id: 'system-views', label: 'Представления', icon: <NavigationIcon name="layout" /> },
          ] : []),
        ];
      case 'management':
        return [
          { id: 'management-general', label: 'Общее', icon: <NavigationIcon name="settings" /> },
          { id: 'management-members', label: 'Участники', icon: <NavigationIcon name="people" /> },
          { id: 'management-export', label: 'Экспорт', icon: <NavigationIcon name="archive" /> },
        ];
    }
  }, [selectedSection, mode, canWrite, permissionsLoading, characterNodes, listingCharactersInWork, directory?.loading, directory?.error, legacyCharacterListPath, worldSearches, worldLists, activeWorldKind, expandedIds]);

  const openNode = (nodeId: string) => {
    if (nodeId.startsWith('world-kind:')) {
      const kind = nodeId.slice('world-kind:'.length) as WorldKind;
      toggleKind(kind);
      setSelectedNode(nodeId);
      return;
    }
    if (nodeId === 'character-directory') {
      setSelectedNode(nodeId);
      if (!expandedSet.has(nodeId)) onExpandedChange([...expandedIds, nodeId]);
      return;
    }
    if (nodeId === 'catalog') {
      setSelectedNode(nodeId);
      onExpandedChange(expandedSet.has(nodeId)
        ? expandedIds.filter(id => id !== nodeId)
        : [...expandedIds, nodeId]);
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

  const worldSearchChange = (value: string) => {
    setWorldSearchDrafts(current => ({ ...current, [activeWorldKind]: value }));
    if (value === '') setWorldSearches(current => ({ ...current, [activeWorldKind]: '' }));
  };
  const applyWorldSearch = (value = worldSearchDrafts[activeWorldKind] ?? '') =>
    setWorldSearches(current => ({ ...current, [activeWorldKind]: value.trim() }));
  const navigatorFilter = selectedSection === 'world'
    ? <SearchBar
      searchTerm={worldSearchDrafts[activeWorldKind] ?? ''}
      onSearchChange={worldSearchChange}
      onSubmit={applyWorldSearch}
      aria-label={`Поиск: ${materialLabels[activeWorldKind].tabLabel}`}
      placeholder={`Поиск: ${materialLabels[activeWorldKind].tabLabel.toLowerCase()}…`}
      loading={worldList.loading}
    />
    : undefined;
  const navigatorStatus = selectedSection === 'world'
    ? worldList.loading && !worldList.data
      ? <StatePanel kind="loading">Загрузка {materialLabels[activeWorldKind].listLabel}…</StatePanel>
      : worldList.error
        ? <StatePanel kind="error" actions={<Button size="small" variant="secondary" onClick={worldList.reload}>Повторить</Button>}>Не удалось загрузить {materialLabels[activeWorldKind].listLabel}.</StatePanel>
        : undefined
    : selectedSection === 'characters' && directory?.enabled
      ? directory.loading && !directory.characters
        ? <StatePanel kind="loading">Загрузка доступных персонажей…</StatePanel>
        : directory.error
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
            : directory.records.some(record => record.access.status === 'checking')
              ? <StatePanel kind="loading">Проверка доступа к персонажам…</StatePanel>
              : undefined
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

  return <CampaignNavigatorContext.Provider value={true}>
    <div className={styles.workspace}>
      <div className={[styles.desktopNavigator, isMobile && !mobileNavigatorOpen && styles.navigatorHiddenMobile].filter(Boolean).join(' ')}>
        <NavigatorPanel
          title={sections.find(section => section.id === selectedSection)?.label ?? 'Навигатор'}
          actions={selectedSection === 'characters' && mode === 'gm' && canWrite && !permissionsLoading
            ? <IconButton
              icon="add"
              title="Создать персонажа"
              ariaLabel="Создать персонажа"
              size="small"
              variant="ghost"
              onClick={() => setCharacterCreateOpen(true)}
            />
            : undefined}
          width={width}
          collapsed={isMobile ? mobileCollapsed : collapsed}
          onWidthChange={onWidthChange}
          onCollapsedChange={isMobile ? onMobileCollapsedChange : onCollapsedChange}
          compact={isMobile}
          filter={navigatorFilter}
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
              label={`Навигация: ${sections.find(section => section.id === selectedSection)?.label ?? 'кампания'}`}
              nodes={nodes}
              expandedIds={expandedIds}
              selectedId={selectedNode || routeNodeForPath(accepted.pathname, path, campaignId, mode)}
              onExpandedChange={onExpandedChange}
              onSelect={id => {
                if (id === 'character-directory' || id === 'catalog' || id.startsWith('world-kind:')) setSelectedNode(id);
              }}
              onOpen={openNode}
            />
            {navigatorStatus}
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
