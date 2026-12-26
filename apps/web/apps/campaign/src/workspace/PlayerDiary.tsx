import React, { useState } from 'react';
import { CollectionCard, List, StatePanel, TabBar } from './CampaignSheetUI';
import { useParams } from 'react-router-dom';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { ApiError } from './Feedback';
import { useWorkspace } from './Workspace';
import { useWorldMaterialList } from './World';
import { useResource } from './hooks';
import type { CharacterMetadata, WorldKind, WorldMaterial } from './types';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import MaterialSearchLayout from './MaterialSearchLayout';

type WorldTab = WorldKind | 'characters';
const tabs = [
  { id: 'lore', label: 'Лор' },
  { id: 'locations', label: 'Локации' },
  { id: 'organizations', label: 'Организации' },
  { id: 'characters', label: 'Персонажи' },
];
const tabLabels: Record<WorldTab, string> = { lore: 'Лор', locations: 'Локации', organizations: 'Организации', characters: 'Персонажи' };
const importanceLabel: Record<CharacterMetadata['importance'], string> = { Background: 'Фоновый', Secondary: 'Второстепенный', Key: 'Ключевой' };

const PlayerWorldCharacter: React.FC<{ character: CharacterMetadata; campaignId: number; sessionKey: string }> = ({ character, campaignId, sessionKey }) => {
  const { api } = useWorkspace();
  const linked = usePlayerLinkedDetails();
  const description = useResource(`${sessionKey}:${campaignId}:player-world-character:${character.id}`, async () => (await api.getSheet(campaignId, character.id)).description);
  return <CollectionCard id={`character:${character.id}`} summary={{
    title: character.name,
    description: description.data === undefined
      ? undefined
      : { mode: 'read', text: description.data.trim() },
    tags: { mode: 'read', items: [{ key: 'importance', label: importanceLabel[character.importance] ?? character.importance }] },
    tools: [],
  }} open={{ kind: 'command', run: () => linked.show({ type: 'character', characterId: character.id }) }}
  descriptionFallback={description.error ? 'Описание недоступно.' : description.loading ? 'Загрузка описания…' : undefined}
  ariaBusy={description.loading || undefined} />;
};

const PlayerWorldMaterial: React.FC<{ material: WorldMaterial; kind: WorldKind }> = ({ material, kind }) => {
  const linked = usePlayerLinkedDetails();
  return <CollectionCard id={`${kind}:${material.id}`} summary={{
    title: material.title,
    description: { mode: 'read', text: material.description },
    tags: { mode: 'read', items: material.tags.map((label, index) => ({ key: `${index}:${label}`, label })) },
    tools: [],
  }} open={{ kind: 'command', run: () => linked.show({ type: 'material', kind, materialId: material.id, seedMaterial: material }) }} />;
};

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
  const [tab, setTab] = useState<WorldTab>(initialTab);
  const [search, setSearch] = useState('');
  const query = search.trim();
  const world = {
    lore: useWorldMaterialList({ campaignId, kind: 'lore', mode: 'player', scope: `${scope}:lore`, search: query, enabled: tab === 'lore' }),
    locations: useWorldMaterialList({ campaignId, kind: 'locations', mode: 'player', scope: `${scope}:locations`, search: query, enabled: tab === 'locations' }),
    organizations: useWorldMaterialList({ campaignId, kind: 'organizations', mode: 'player', scope: `${scope}:organizations`, search: query, enabled: tab === 'organizations' }),
  };
  const characters = (directory?.records ?? [])
    .filter(record => record.access.status === 'allowed')
    .filter(record => record.character.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .map(({ character }) => ({
      key: `character:${character.id}`,
      character,
    }));
  const materials = tab !== 'characters' ? world[tab].entries.map(material => ({
    key: `${tab}:${material.id}`,
    material,
    kind: tab,
  })) : [];
  const entries = tab === 'characters' ? characters : materials;
  const activeWorld = tab === 'characters' ? undefined : world[tab];
  const checkingPermissions = tab === 'characters' && Boolean(directory?.records.some(record => record.access.status === 'checking'));
  const errors = tab === 'characters' ? directory?.records.filter(record => record.access.status === 'error') ?? [] : [];
  const loading = tab === 'characters'
    ? Boolean(directory?.loading && !directory.characters) || checkingPermissions
    : Boolean(activeWorld?.loading && !activeWorld.data);
  const listError = tab === 'characters' ? directory?.error : activeWorld?.error;
  const allLoaded = tab === 'characters'
    ? Boolean(directory?.characters) && !checkingPermissions && !directory?.error && errors.length === 0
    : Boolean(activeWorld?.data);

  return <MaterialSearchLayout>
    <TabBar aria-label="Мир" tabs={tabs} activeTabId={tab} onSelect={id => setTab(id as WorldTab)} />
    <CampaignSearchToolbar variant="presentation" search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': `Поиск по разделу «${tabLabels[tab]}»`, placeholder: tab === 'locations' ? 'Найти локацию' : tab === 'organizations' ? 'Найти организацию' : tab === 'characters' ? 'Найти персонажа' : 'Поиск по лору' }} />
    {Boolean(listError) && <ApiError error={listError} onRetry={tab === 'characters' ? directory?.retry : activeWorld?.reload} />}
    {errors.map(({ character, access }) => access.status === 'error'
      ? <ApiError key={character.id} error={access.error} onRetry={access.retry} />
      : null)}
    {loading && <StatePanel kind="loading">Загрузка {tabLabels[tab].toLocaleLowerCase()}…</StatePanel>}
    {allLoaded && entries.length === 0 && <StatePanel kind="empty">{query ? 'Совпадений нет' : 'Раздел пуст'}</StatePanel>}
    {entries.length > 0 && <List aria-label={tabLabels[tab]} layout="vertical" gap="small" stretch>
      {entries.map(entry => 'character' in entry
        ? <PlayerWorldCharacter key={entry.key} character={entry.character} campaignId={campaignId} sessionKey={sessionKey} />
        : <PlayerWorldMaterial key={entry.key} material={entry.material} kind={entry.kind} />)}
    </List>}
  </MaterialSearchLayout>;
}
