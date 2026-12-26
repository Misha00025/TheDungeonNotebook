import React from 'react';
import { useParams } from 'react-router-dom';
import { StatePanel } from './CampaignSheetUI';
import { CharacterCatalogProvider } from './CharacterCatalogContext';
import type { CatalogKind } from './catalogTypes';
import { ApiError } from './Feedback';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import { useCampaignWorkspace } from './Shell';
import { usePlayableCharacter } from './usePlayableCharacter';
import OwnedCharacterCatalogCollection from './OwnedCharacterCatalogCollection';

const PlayerCatalogCollection: React.FC<{ characterName: string }> = ({ characterName }) => {
  const linked = usePlayerLinkedDetails();
  return <OwnedCharacterCatalogCollection
    audience="player"
    characterName={characterName}
    onOpen={entry => linked.show({
      type: 'catalog-entry',
      kind: entry.definition.kind,
      entryId: entry.definition.id,
    })}
  />;
};

const SelectedCharacterCatalog: React.FC<{
  campaignId: number;
  characterId: string;
  characterName: string;
  kind: CatalogKind;
  canWrite: boolean;
  onForbidden: () => void;
}> = ({ campaignId, characterId, characterName, kind, canWrite, onForbidden }) => (
  <CharacterCatalogProvider campaignId={campaignId} characterId={characterId} kind={kind} canRead canWrite={canWrite} onForbidden={onForbidden}>
    <PlayerCatalogCollection characterName={characterName} />
  </CharacterCatalogProvider>
);

export default function PlayerCharacterCatalog({ kind }: { kind: CatalogKind }) {
  const { groupId = '' } = useParams();
  const { campaign } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const characters = usePlayableCharacter(campaign.id);
  const { eligible, selected } = characters;

  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  if (eligible.length === 0) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <SelectedCharacterCatalog campaignId={campaignId} characterId={selected.id} characterName={selected.name} kind={kind} canWrite={selected.canWrite} onForbidden={characters.reload} />;
}
