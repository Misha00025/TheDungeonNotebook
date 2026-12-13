import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { DisclosureListItem, IconButton, List, StatePanel } from './CampaignSheetUI';
import { CharacterCatalogProvider, useCharacterCatalog } from './CharacterCatalogContext';
import type { CatalogAttributeDefinition, CatalogKind, CharacterCatalogEntryEnvelope } from './catalogTypes';
import { catalogAttributeTags } from './catalogAttributeTags';
import CharacterCatalogQuantity from './CharacterCatalogQuantity';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import CharacterCatalogAddDialog from './CharacterCatalogAddDialog';
import { ApiError } from './Feedback';
import { playerSelectionKey } from './PlayerCharacterChooser';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { PlayerCharactersResponse } from './types';
import { useCampaignWorkspace } from './Shell';
import CharacterSkillActivation from './CharacterSkillActivation';

const noop = () => {};

const EntryCard: React.FC<{ entry: CharacterCatalogEntryEnvelope; definitions: CatalogAttributeDefinition[] }> = ({ entry, definitions }) => {
  const linked = usePlayerLinkedDetails();
  const tags = catalogAttributeTags(definitions, entry.effectiveAttributes);
  return <DisclosureListItem
    title={entry.definition.name}
    actions={entry.definition.kind === 'Item'
      ? <CharacterCatalogQuantity entry={entry} presentation="card" onStateChange={noop} />
      : entry.definition.isHidden ? undefined : <CharacterSkillActivation entry={entry} audience="player" />}
    description={entry.definitionDescription}
    tags={tags.map(tag => ({ key: tag.attributeId, label: `${tag.title}: ${tag.values.join('; ')}` }))}
    expanded={false}
    onExpandedChange={() => linked.show({ type: 'catalog-entry', kind: entry.definition.kind, entryId: entry.definition.id })}
  />;
};

const CatalogEntries: React.FC<{ kind: CatalogKind; characterName: string }> = ({ kind, characterName }) => {
  const catalog = useCharacterCatalog();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const definitions = catalog.definitions ?? [];
  const assignedEntries = (catalog.entries ?? []).filter(entry => entry.definition.kind === kind);
  const entries = assignedEntries
    .filter(entry => entry.definition.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((left, right) => left.definition.name.localeCompare(right.definition.name));
  const addAction = catalog.canWrite && !catalog.permissionsPending && <IconButton
    icon="add"
    title={kind === 'Item' ? 'Добавить предмет' : 'Добавить навык'}
    ariaLabel={kind === 'Item' ? 'Добавить предмет' : 'Добавить навык'}
    size="medium"
    variant="primary"
    onClick={() => setAdding(true)}
  />;
  if (catalog.entriesError) return <ApiError error={catalog.entriesError} onRetry={catalog.reload} />;
  if (catalog.schemaError) return <ApiError error={catalog.schemaError} onRetry={catalog.reload} />;
  if (!catalog.canRead && !catalog.permissionsPending) return <StatePanel kind="error">Доступ к записям этого персонажа не подтверждён.</StatePanel>;
  if (catalog.loading && !catalog.entries) return <StatePanel kind="loading">Загрузка записей персонажа…</StatePanel>;
  if (catalog.schemaLoading && !catalog.definitions) return <StatePanel kind="loading">Загрузка характеристик…</StatePanel>;
  return <>
    <CampaignSearchToolbar
      variant="presentation"
      search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': 'Поиск по названию' }}
       actions={assignedEntries.length > 0 ? addAction : undefined}
    />
    {!entries.length
      ? assignedEntries.length > 0
        ? <p role="status">Ничего не найдено</p>
        : <StatePanel kind="empty" actions={addAction}>{kind === 'Item' ? 'У персонажа пока нет предметов.' : 'У персонажа пока нет навыков.'}</StatePanel>
      : <List aria-label={kind === 'Item' ? 'Инвентарь' : 'Навыки'} layout="vertical" gap="small" stretch style={{ width: '100%', minWidth: 0 }}>
        {entries.map(entry => <EntryCard key={entry.record.id} entry={entry} definitions={definitions} />)}
      </List>}
    {adding && <CharacterCatalogAddDialog kind={kind} audience="player" characterName={characterName} onClose={() => setAdding(false)} />}
  </>;
};

const SelectedCharacterCatalog: React.FC<{ campaignId: number; characterId: string; characterName: string; kind: CatalogKind; canWrite: boolean; onForbidden: () => void }> = ({ campaignId, characterId, characterName, kind, canWrite, onForbidden }) => (
  <CharacterCatalogProvider campaignId={campaignId} characterId={characterId} kind={kind} canRead canWrite={canWrite} onForbidden={onForbidden}>
    <CatalogEntries kind={kind} characterName={characterName} />
  </CharacterCatalogProvider>
);

export default function PlayerCharacterCatalog({ kind }: { kind: CatalogKind }) {
  const { groupId = '' } = useParams();
  const { api, sessionKey } = useWorkspace();
  const { campaign } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const characters = useResource<PlayerCharactersResponse>(
    `${sessionKey}:${campaign.id}:player-entry`,
    () => api.listPlayerScreenCharacters(campaignId),
  );
  const eligible = characters.data?.characters ?? [];
  const storedId = window.localStorage.getItem(playerSelectionKey(sessionKey, campaign.id));
  const selected = eligible.find(character => character.id === storedId) ?? (eligible.length === 1 ? eligible[0] : undefined);

  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  if (eligible.length === 0) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <SelectedCharacterCatalog campaignId={campaignId} characterId={selected.id} characterName={selected.name} kind={kind} canWrite={selected.canWrite} onForbidden={characters.reload} />;
}
