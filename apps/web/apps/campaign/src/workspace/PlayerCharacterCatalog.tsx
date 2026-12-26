import React, { createContext, useContext, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { StatePanel } from './CampaignSheetUI';
import { CharacterCatalogProvider, useCharacterCatalog } from './CharacterCatalogContext';
import type { CatalogKind } from './catalogTypes';
import { ApiError } from './Feedback';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import { useCampaignWorkspace } from './Shell';
import { usePlayableCharacter } from './usePlayableCharacter';
import OwnedCharacterCatalogCollection from './OwnedCharacterCatalogCollection';

const PlayerCatalogOwnerContext = createContext<{ characterId: string; characterName: string } | null>(null);

export function PlayerCharacterCatalogScope({ kind, children }: React.PropsWithChildren<{ kind: CatalogKind }>) {
  const { groupId = '' } = useParams();
  const { campaign } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const characters = usePlayableCharacter(campaign.id);
  const { eligible, selected } = characters;
  const linked = usePlayerLinkedDetails();
  useEffect(() => {
    const request = linked.current;
    const detail = linked.details[linked.details.length - 1];
    if (!selected && request?.type === 'owned-catalog-entry' && detail) {
      void linked.requestExit(request, detail.instance, 'close');
    }
  }, [eligible.length, linked, selected]);

  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  if (eligible.length === 0) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;

  return <CharacterCatalogProvider campaignId={campaignId} characterId={selected.id} kind={kind} canRead canWrite={selected.canWrite} onForbidden={characters.reload}>
    <PlayerCatalogOwnerContext.Provider value={{ characterId: selected.id, characterName: selected.name }}>
      {children}
    </PlayerCatalogOwnerContext.Provider>
  </CharacterCatalogProvider>;
}

export function BoundPlayerCharacterCatalog() {
  const owner = useContext(PlayerCatalogOwnerContext);
  if (!owner) throw new Error('BoundPlayerCharacterCatalog requires PlayerCharacterCatalogScope');
  const linked = usePlayerLinkedDetails();
  const catalog = useCharacterCatalog();
  return <OwnedCharacterCatalogCollection
    audience="player"
    characterName={owner.characterName}
    onOpen={entry => {
      if (!catalog.canRead || entry.record.characterId !== owner.characterId || entry.definition.kind !== catalog.kind
        || !catalog.entries?.some(current => current.record.id === entry.record.id
          && current.record.characterId === owner.characterId && current.definition.kind === catalog.kind)) return;
      linked.show({
        type: 'owned-catalog-entry',
        characterId: owner.characterId,
        kind: catalog.kind,
        recordId: entry.record.id,
        title: entry.definition.name,
      });
    }}
  />;
}

export default function PlayerCharacterCatalog({ kind }: { kind: CatalogKind }) {
  return <PlayerCharacterCatalogScope kind={kind}><BoundPlayerCharacterCatalog /></PlayerCharacterCatalogScope>;
}
