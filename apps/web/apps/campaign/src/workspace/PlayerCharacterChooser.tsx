import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Field, Select } from '@tdn/shared';
import { useAcceptedLocation, useWorkspace } from './Workspace';
import type { PlayerCharacterOption } from './types';

export const playerSelectionKey = (sessionKey: string, campaignId: number) => `tdn.player.character.${encodeURIComponent(sessionKey)}.${campaignId}`;

type Props = {
  characterId?: string;
  onChoose: (characterId: string) => void;
  availableCharacters: PlayerCharacterOption[];
};

export const PlayerCharacterChooser: React.FC<Props> = ({ characterId = '', onChoose, availableCharacters }) => {
  const eligible = availableCharacters;
  const choose = (id: string) => {
    if (!eligible.some(character => character.id === id)) return;
    onChoose(id);
  };
  if (eligible.length < 2) return null;
  const selectedId = eligible.some(character => character.id === characterId) ? characterId : '';
  return <Field label="Персонаж" htmlFor="player-character-chooser"><Select variant="single-line" id="player-character-chooser" value={selectedId} onChange={event => choose(event.target.value)}>
    {eligible.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
  </Select></Field>;
};

export function useConfirmedPlayerCharacterSelection(campaignId: number, selectionKey: string, onChoose: (id: string) => void) {
  const location = useAcceptedLocation();
  const actualLocation = useLocation();
  const pending = useRef<{ path: string; id: string } | null>(null);
  const { path } = useWorkspace();
  const acceptedPath = `${location.pathname}${location.search}${location.hash}`;
  const actualPath = `${actualLocation.pathname}${actualLocation.search}${actualLocation.hash}`;
  useEffect(() => {
    const target = pending.current;
    if (!target) return;
    if (acceptedPath === target.path) {
      pending.current = null;
      window.localStorage.setItem(selectionKey, target.id);
    } else if (actualPath === acceptedPath) {
      pending.current = null;
    }
  }, [acceptedPath, actualPath, selectionKey]);
  return (id: string) => {
    const target = path(`/${campaignId}/player/characters/${encodeURIComponent(id)}`);
    pending.current = { path: target, id };
    onChoose(id);
  };
}
