import React from 'react';
import { DropdownMenu, Field, Select, UiIcon } from './CampaignSheetUI';
import type { PlayerCharacterOption } from './types';
import styles from './PlayerCharacterChooser.module.css';

export const playerSelectionKey = (sessionKey: string, campaignId: number) => `tdn.player.character.${encodeURIComponent(sessionKey)}.${campaignId}`;

type Props = {
  characterId?: string;
  onChoose?: (characterId: string) => void;
  availableCharacters: PlayerCharacterOption[];
  title?: string;
};

export const PlayerCharacterChooser: React.FC<Props> = ({ characterId = '', onChoose, availableCharacters, title }) => {
  const eligible = availableCharacters;
  const choose = (id: string) => {
    if (!onChoose || !eligible.some(character => character.id === id)) return;
    onChoose(id);
  };
  if (title !== undefined) {
    if (eligible.length < 2 || !onChoose) return <>{title}</>;
    const currentId = eligible.some(character => character.id === characterId) ? characterId : '';
    return <DropdownMenu
      as="span"
      items={eligible.map(character => ({
        label: character.name,
        active: character.id === currentId,
        onClick: () => { if (character.id !== currentId) choose(character.id); },
      }))}
      buttonContent={<><span className={styles.titleText}>{title}</span><span className={styles.chevron} aria-hidden="true"><UiIcon icon="chevron-down" /></span></>}
      buttonTitle={`Персонаж «${title}». Сменить персонажа`}
      align="left"
      className={styles.titleChooser}
      buttonClassName={styles.titleTrigger}
      hideTooltip
    />;
  }
  if (eligible.length < 2) return null;
  const selectedId = eligible.some(character => character.id === characterId) ? characterId : '';
  return <Field label="Персонаж" htmlFor="player-character-chooser"><Select variant="single-line" id="player-character-chooser" value={selectedId} onChange={event => choose(event.target.value)}>
    {eligible.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
  </Select></Field>;
};
