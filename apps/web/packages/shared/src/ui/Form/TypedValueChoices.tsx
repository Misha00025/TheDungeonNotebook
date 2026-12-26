import React from 'react';
import ActionRow from '../Composition/ActionRow';
import Button from '../Buttons/Button';
import Checkbox from './Checkbox';
import FieldSet from './FieldSet';

export type TypedValueChoice = {
  readonly key: string;
  readonly label: string;
  readonly selected: boolean;
  readonly disabled?: boolean;
};

export type TypedValueChoicesProps = {
  readonly legend: string;
  readonly choices: readonly TypedValueChoice[];
  readonly status?: string;
  readonly onToggle: (key: string, checked: boolean) => void;
  readonly canApply: boolean;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

export default function TypedValueChoices({
  legend,
  choices,
  status,
  onToggle,
  canApply,
  onApply,
  onCancel,
}: TypedValueChoicesProps) {
  return <>
    {status && <p role="status">{status}</p>}
    <FieldSet legend={legend}>
      {choices.map(choice => <Checkbox
        key={choice.key}
        label={choice.label}
        checked={choice.selected}
        disabled={choice.disabled}
        onChange={event => onToggle(choice.key, event.currentTarget.checked)}
      />)}
    </FieldSet>
    <ActionRow justify="end">
      <Button type="button" variant="secondary" onClick={onCancel}>Отмена</Button>
      <Button type="button" disabled={!canApply} onClick={onApply}>Применить</Button>
    </ActionRow>
  </>;
}
