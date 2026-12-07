import React from 'react';
import { Field, Select } from '@tdn/shared';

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
  const id = React.useId();
  return (
    <Field label="Окружение" htmlFor={id}>
      <Select
        variant="single-line"
        id={id}
        value={mode}
        disabled={disabled}
        aria-busy={busy || undefined}
        onChange={event => onChange(event.target.value as 'gm' | 'player')}
      >
        <option value="gm">Пространство мастера</option>
        <option value="player">Пространство игрока</option>
      </Select>
    </Field>
  );
}
