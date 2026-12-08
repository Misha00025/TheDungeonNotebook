import React, { useState } from 'react';
import { List, ListItem, StatePanel } from '@tdn/shared';
import { useParams } from 'react-router-dom';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { ApiError } from './Feedback';
import { useWorkspace } from './Workspace';
import { useWorldMaterialList } from './World';
import type { WorldKind } from './types';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';

const worldKinds: WorldKind[] = ['lore', 'locations', 'organizations'];

export default function PlayerWorld() {
  const { groupId = '' } = useParams();
  const { sessionKey } = useWorkspace();
  const campaignId = Number(groupId);
  const scope = `${sessionKey}:${campaignId}:player:world`;

  return <CharacterDirectoryProvider scope={scope} campaignId={campaignId} mode="player">
    <PlayerWorldContent campaignId={campaignId} scope={scope} />
  </CharacterDirectoryProvider>;
}

function PlayerWorldContent({ campaignId, scope }: { campaignId: number; scope: string }) {
  const { sessionKey } = useWorkspace();
  const directory = useCharacterDirectory();
  const linkedDetails = usePlayerLinkedDetails();
  const [search, setSearch] = useState('');
  const query = search.trim();
  const world = {
    lore: useWorldMaterialList({ campaignId, kind: 'lore', mode: 'player', scope: `${scope}:lore`, search: query }),
    locations: useWorldMaterialList({ campaignId, kind: 'locations', mode: 'player', scope: `${scope}:locations`, search: query }),
    organizations: useWorldMaterialList({ campaignId, kind: 'organizations', mode: 'player', scope: `${scope}:organizations`, search: query }),
  };
  const characters = (directory?.records ?? [])
    .filter(record => record.access.status === 'allowed')
    .filter(record => record.character.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .map(({ character }) => ({
      key: `character:${character.id}`,
      title: character.name,
      kind: 'Персонаж',
      onOpen: () => linkedDetails.show({ type: 'character', characterId: character.id, title: character.name }),
    }));
  const materials = worldKinds.flatMap(kind => world[kind].entries.map(material => ({
    key: `${kind}:${material.id}`,
    title: material.title,
    kind: { lore: 'Лор', locations: 'Место', organizations: 'Организация' }[kind],
    onOpen: () => linkedDetails.show({ type: 'material', kind, materialId: material.id, title: material.title }),
  })));
  const entries = [...characters, ...materials];
  const checkingPermissions = Boolean(directory?.records.some(record => record.access.status === 'checking'));
  const loading = Boolean(directory?.loading && !directory.characters)
    || worldKinds.some(kind => world[kind].loading && !world[kind].data)
    || checkingPermissions;
  const errors = directory?.records.filter(record => record.access.status === 'error') ?? [];
  const allLoaded = Boolean(directory?.characters)
    && worldKinds.every(kind => world[kind].data)
    && !checkingPermissions
    && !directory?.error
    && errors.length === 0
    && worldKinds.every(kind => !world[kind].error);

  return <>
    <CampaignSearchToolbar search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': 'Поиск по миру: материалы и персонажи' }} />
    {directory?.error && !directory.characters && <ApiError error={directory.error} onRetry={directory.retry} />}
    {errors.map(({ character, access }) => access.status === 'error'
      ? <ApiError key={character.id} error={access.error} onRetry={access.retry} />
      : null)}
    {worldKinds.map(kind => world[kind].error && <ApiError
      key={kind}
      error={world[kind].error}
      onRetry={world[kind].reload}
    />)}
    {loading && <StatePanel kind="loading">Загрузка материалов и персонажей…</StatePanel>}
    {allLoaded && entries.length === 0 && <StatePanel kind="empty">{query ? 'Материалы и персонажи не найдены.' : 'В мире пока нет доступных материалов и персонажей.'}</StatePanel>}
    {entries.length > 0 && <List aria-label="Материалы и персонажи мира" layout="vertical" gap="small" stretch>
      {entries.map(entry => <ListItem
        key={entry.key}
        density="compact"
        clickable
        onClick={entry.onOpen}
        meta={entry.kind}
      >
        {entry.title}
      </ListItem>)}
    </List>}
  </>;
}
