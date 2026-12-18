import { playerSelectionKey } from './PlayerCharacterChooser';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { PlayerCharactersResponse } from './types';

export function usePlayableCharacter(campaignId: number) {
  const { api, sessionKey } = useWorkspace();
  const resource = useResource<PlayerCharactersResponse>(
    `${sessionKey}:${campaignId}:player-entry`,
    () => api.listPlayerScreenCharacters(campaignId),
  );
  const eligible = resource.data?.characters ?? [];
  const storedId = window.localStorage.getItem(playerSelectionKey(sessionKey, campaignId));
  const selected = eligible.find(character => character.id === storedId) ?? (eligible.length === 1 ? eligible[0] : undefined);
  return { ...resource, eligible, selected };
}
