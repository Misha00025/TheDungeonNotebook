import React from 'react';
import { Select } from '@tdn/shared';
import styles from './CampaignModeSwitcher.module.css';

export default function CampaignModeSwitcher({
  mode,
  disabled,
  busy,
  compact = false,
  onChange,
}: {
  mode: 'gm' | 'player';
  disabled: boolean;
  busy: boolean;
  compact?: boolean;
  onChange: (mode: 'gm' | 'player') => void;
}) {
  return (
    <Select
      variant="single-line"
      aria-label="Режим пространства"
      className={compact ? styles.compact : undefined}
      value={mode}
      disabled={disabled}
      aria-busy={busy || undefined}
      onChange={event => onChange(event.target.value as 'gm' | 'player')}
    >
      <option value="gm">{compact ? 'Мастер' : 'Пространство мастера'}</option>
      <option value="player">{compact ? 'Игрок' : 'Пространство игрока'}</option>
    </Select>
  );
}
