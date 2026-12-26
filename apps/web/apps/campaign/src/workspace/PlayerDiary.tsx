import React, { useMemo, useState } from 'react';
import type { CollectionEntry, FeedbackModel } from '@tdn/shared';
import { SearchableCardList, TabBar } from './CampaignSheetUI';
import { useParams } from 'react-router-dom';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { useWorkspace } from './Workspace';
import { useWorldMaterialList } from './World';
import type { WorldKind } from './types';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import MaterialSearchLayout from './MaterialSearchLayout';
import { worldMaterialEntry } from './WorldMaterialCollection';
import { characterCollectionEntry, useCharacterDescriptions } from './CharacterCollection';

type WorldTab = WorldKind | 'characters';
const tabs = [
  { id: 'lore', label: 'Лор' },
  { id: 'locations', label: 'Локации' },
  { id: 'organizations', label: 'Организации' },
  { id: 'characters', label: 'Персонажи' },
];
const tabLabels: Record<WorldTab, string> = { lore: 'Лор', locations: 'Локации', organizations: 'Организации', characters: 'Персонажи' };

export default function PlayerWorld({ initialTab = 'lore' }: { initialTab?: WorldTab }) {
  const { groupId = '' } = useParams();
  const { sessionKey } = useWorkspace();
  const campaignId = Number(groupId);
  const scope = `${sessionKey}:${campaignId}:player:world`;

  return <CharacterDirectoryProvider scope={scope} campaignId={campaignId} mode="player">
    <PlayerWorldContent campaignId={campaignId} scope={scope} initialTab={initialTab} />
  </CharacterDirectoryProvider>;
}

function PlayerWorldContent({ campaignId, scope, initialTab }: { campaignId: number; scope: string; initialTab: WorldTab }) {
  const { sessionKey } = useWorkspace();
  const directory = useCharacterDirectory();
  const linked = usePlayerLinkedDetails();
  const [tab, setTab] = useState<WorldTab>(initialTab);
  const [searches, setSearches] = useState<{ scope: string; values: Partial<Record<WorldTab, string>> }>({
    scope,
    values: {},
  });
  const scopedSearches = searches.scope === scope ? searches.values : {};
  const search = scopedSearches[tab] ?? '';
  const query = search.trim();
  const queryByTab = {
    lore: (scopedSearches.lore ?? '').trim(),
    locations: (scopedSearches.locations ?? '').trim(),
    organizations: (scopedSearches.organizations ?? '').trim(),
  };
  const updateSearch = (value: string) => setSearches(current => ({
    scope,
    values: {
      ...(current.scope === scope ? current.values : {}),
      [tab]: value,
    },
  }));
  const world = {
    lore: useWorldMaterialList({ campaignId, kind: 'lore', mode: 'player', scope: `${scope}:lore`, search: queryByTab.lore, enabled: tab === 'lore' }),
    locations: useWorldMaterialList({ campaignId, kind: 'locations', mode: 'player', scope: `${scope}:locations`, search: queryByTab.locations, enabled: tab === 'locations' }),
    organizations: useWorldMaterialList({ campaignId, kind: 'organizations', mode: 'player', scope: `${scope}:organizations`, search: queryByTab.organizations, enabled: tab === 'organizations' }),
  };
  const allowedTargets = useMemo(() => (directory?.records ?? [])
    .flatMap(record => record.access.status === 'allowed'
      ? [{ character: record.character, accessKey: record.access.permissions }]
      : []), [directory?.records]);
  const visibleTargets = useMemo(() => allowedTargets.filter(({ character }) =>
    character.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [allowedTargets, query]);
  const descriptionTargets = tab === 'characters' ? visibleTargets : [];
  const descriptions = useCharacterDescriptions(`${sessionKey}:${campaignId}:player-world-descriptions`, campaignId, allowedTargets, descriptionTargets);

  const materialView = tab === 'characters' ? undefined : world[tab];
  const materialEntries: CollectionEntry[] = tab === 'characters' || !materialView ? [] : materialView.entries.map(material =>
    worldMaterialEntry(material, tab, {
      kind: 'command',
      run: () => linked.show({ type: 'material', kind: tab, materialId: material.id, seedMaterial: material }),
    }));
  const characterEntries = tab === 'characters' ? visibleTargets.map(target => characterCollectionEntry(
    target,
    descriptions.values.get(target.character.id),
    () => linked.show({ type: 'character', characterId: target.character.id }),
    () => descriptions.retry(target),
  )) : [];
  const entries = tab === 'characters' ? characterEntries : materialEntries;
  const checkingPermissions = tab === 'characters' && Boolean(directory?.records.some(record => record.access.status === 'checking'));
  const permissionFailures: FeedbackModel[] = tab === 'characters'
    ? (directory?.records ?? []).flatMap(record => record.access.status === 'error' ? [{
        id: `character-access:${record.character.id}`,
        tone: 'error' as const,
        message: 'Не удалось проверить доступ к одному из персонажей.',
        retry: {
          id: `retry-character-access:${record.character.id}`,
          icon: 'undo' as const,
          label: 'Повторить проверку доступа',
          onClick: record.access.retry,
        },
      }] : [])
    : [];
  const listError = tab === 'characters' ? directory?.error : materialView?.error;
  const listLoading = tab === 'characters'
    ? Boolean(directory?.loading && !directory.characters) || checkingPermissions && entries.length === 0
    : Boolean(materialView?.loading && !materialView.data);
  const loadFailure = listError && (tab === 'characters' ? !directory?.characters : !materialView?.data);
  const collectionState = loadFailure
    ? {
        kind: 'failed' as const,
        failure: {
          id: 'world-list-failure',
          tone: 'error' as const,
          message: tab === 'characters' ? 'Не удалось загрузить список персонажей.' : 'Не удалось загрузить материалы.',
          retry: {
            id: 'retry-world-list',
            icon: 'undo' as const,
            label: 'Повторить загрузку',
            onClick: tab === 'characters' ? directory!.retry : materialView!.reload,
          },
        },
      }
    : listLoading
      ? { kind: 'loading' as const, message: checkingPermissions && entries.length === 0 ? 'Проверка доступа к персонажам…' : `Загрузка ${tabLabels[tab].toLocaleLowerCase()}…` }
      : tab === 'characters' && !directory?.characters && !directory?.error
        ? { kind: 'loading' as const, message: 'Загрузка персонажей…' }
        : tab !== 'characters' && !materialView?.data
          ? { kind: 'loading' as const, message: `Загрузка ${tabLabels[tab].toLocaleLowerCase()}…` }
        : tab === 'characters' && entries.length === 0 && permissionFailures.length > 0
          ? { kind: 'failed' as const, failure: permissionFailures[0] }
          : entries.length === 0
            ? { kind: query ? 'noMatches' as const : 'empty' as const, message: query ? 'Совпадений нет' : 'Раздел пуст', refreshing: tab === 'characters' ? Boolean(directory?.loading || checkingPermissions) : Boolean(materialView?.loading) }
            : { kind: 'ready' as const, refreshing: tab === 'characters' ? Boolean(directory?.loading || checkingPermissions) : Boolean(materialView?.loading) };
  const feedback: FeedbackModel[] = [
    ...(tab === 'characters' ? permissionFailures.slice(entries.length === 0 && permissionFailures.length > 0 ? 1 : 0) : []),
    ...(listError && !loadFailure ? [{
      id: 'world-list-refresh-failure',
      tone: 'error' as const,
      message: 'Не удалось обновить список. Показаны ранее загруженные данные.',
      retry: {
        id: 'retry-world-list-refresh',
        icon: 'undo' as const,
        label: 'Повторить загрузку',
        onClick: tab === 'characters' ? directory!.retry : materialView!.reload,
      },
    }] : []),
  ];
  const title = tabLabels[tab];

  return <MaterialSearchLayout>
    <TabBar aria-label="Мир" tabs={tabs} activeTabId={tab} onSelect={id => setTab(id as WorldTab)} />
    <SearchableCardList collection={{
      id: `player-world:${scope}:${tab}`,
      title,
      search: {
        label: `Поиск по разделу «${title}»`,
        placeholder: tab === 'locations' ? 'Найти локацию' : tab === 'organizations' ? 'Найти организацию' : tab === 'characters' ? 'Найти персонажа' : 'Поиск по лору',
        query: search,
         change: updateSearch,
      },
      tools: [],
      state: collectionState,
      feedback,
      entries,
      groups: [],
    }} />
  </MaterialSearchLayout>;
}
