import React from 'react';
import { useParams } from 'react-router-dom';
import { DisclosureListItem, List, StatePanel } from './CampaignSheetUI';
import { CharacterCatalogProvider, useCharacterCatalog } from './CharacterCatalogContext';
import type { CatalogAttributeDefinition, CatalogKind, CharacterCatalogEntryEnvelope } from './catalogTypes';
import { catalogAttributeTags } from './catalogAttributeTags';
import CharacterCatalogQuantity from './CharacterCatalogQuantity';
import { ApiError } from './Feedback';
import { playerSelectionKey } from './PlayerCharacterChooser';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { PlayerCharactersResponse } from './types';
import { useCampaignWorkspace } from './Shell';

const noop = () => {};

const EntryCard: React.FC<{ entry: CharacterCatalogEntryEnvelope; definitions: CatalogAttributeDefinition[] }> = ({ entry, definitions }) => {
  const linked = usePlayerLinkedDetails();
  const tags = catalogAttributeTags(definitions, entry.effectiveAttributes);
  return <DisclosureListItem
    title={entry.definition.name}
    actions={entry.definition.kind === 'Item' ? <CharacterCatalogQuantity entry={entry} presentation="card" onStateChange={noop} /> : undefined}
    description={entry.definitionDescription}
    tags={tags.map(tag => ({ key: tag.attributeId, label: `${tag.title}: ${tag.values.join('; ')}` }))}
    expanded={false}
    onExpandedChange={() => linked.show({ type: 'catalog-entry', kind: entry.definition.kind, entryId: entry.definition.id })}
  />;
};

const CatalogEntries: React.FC<{ kind: CatalogKind }> = ({ kind }) => {
  const catalog = useCharacterCatalog();
  const definitions = catalog.definitions ?? [];
  const entries = (catalog.entries ?? []).filter(entry => entry.definition.kind === kind);
  if (catalog.entriesError) return <ApiError error={catalog.entriesError} onRetry={catalog.reload} />;
  if (catalog.schemaError) return <ApiError error={catalog.schemaError} onRetry={catalog.reload} />;
  if (!catalog.canRead && !catalog.permissionsPending) return <StatePanel kind="error">Доступ к записям этого персонажа не подтверждён.</StatePanel>;
  if (catalog.loading && !catalog.entries) return <StatePanel kind="loading">Загрузка записей персонажа…</StatePanel>;
  if (catalog.schemaLoading && !catalog.definitions) return <StatePanel kind="loading">Загрузка характеристик…</StatePanel>;
  if (!entries.length) return <StatePanel kind="empty">{kind === 'Item' ? 'У персонажа пока нет предметов.' : 'У персонажа пока нет навыков.'}</StatePanel>;
  return <List aria-label={kind === 'Item' ? 'Инвентарь' : 'Навыки'} layout="vertical" gap="small" stretch style={{ width: '100%', minWidth: 0 }}>
    {entries.map(entry => <EntryCard key={entry.record.id} entry={entry} definitions={definitions} />)}
  </List>;
};

const SelectedCharacterCatalog: React.FC<{ campaignId: number; characterId: string; kind: CatalogKind; canWrite: boolean; onForbidden: () => void }> = ({ campaignId, characterId, kind, canWrite, onForbidden }) => (
  <CharacterCatalogProvider campaignId={campaignId} characterId={characterId} kind={kind} canRead canWrite={canWrite} onForbidden={onForbidden}>
    <CatalogEntries kind={kind} />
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
  return <SelectedCharacterCatalog campaignId={campaignId} characterId={selected.id} kind={kind} canWrite={selected.canWrite} onForbidden={characters.reload} />;
}
