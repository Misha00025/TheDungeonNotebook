import React from 'react';
import { Select } from '@tdn/shared';

export default function CampaignModeSwitcher({
  mode,
  disabled,
  busy,
  onChange,
}: {
  mode: 'gm' | 'player';
  disabled: boolean;
  busy: boolean;
  onChange: (mode: 'gm' | 'player') => void;
}) {
  return (
    <Select
      variant="single-line"
      aria-label="Режим пространства"
      value={mode}
      disabled={disabled}
      aria-busy={busy || undefined}
      onChange={event => onChange(event.target.value as 'gm' | 'player')}
    >
      <option value="gm">Пространство мастера</option>
      <option value="player">Пространство игрока</option>
    </Select>
  );
}
