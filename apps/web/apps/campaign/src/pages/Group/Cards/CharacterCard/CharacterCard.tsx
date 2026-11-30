import React from 'react';
import { CharacterShort } from '../../../../types/characters';
import Button from '@tdn/shared/ui/Buttons/Button';
import styles from './CharacterCard.module.css';

interface CharacterCardProps {
  character: CharacterShort;
  onSelect: () => void;
  showAction?: boolean;
  actionLabel?: string;
}

const CharacterCard: React.FC<CharacterCardProps> = ({
  character,
  onSelect,
  showAction = true,
  actionLabel = 'Выбрать'
}) => {
  return (
    <div className={styles.characterCard}>
      <h3 className={styles.characterName}>{character.name}</h3>
      <p className={styles.characterDescription}>{character.description}</p>
      
      {showAction && (
        <Button
          type="button"
          onClick={onSelect}
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
};

export default CharacterCard;
