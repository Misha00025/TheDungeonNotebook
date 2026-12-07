import React from 'react';
import { Field, Select } from './CampaignSheetUI';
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
