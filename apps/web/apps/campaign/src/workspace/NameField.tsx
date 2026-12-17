import React from 'react';
import { Field, Input } from './CampaignSheetUI';
import { SheetInput } from './CharacterSheetControls';

type Props = {
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  sheet?: boolean;
  onChange: (value: string) => void;
};

const NameField: React.FC<Props> = ({ id, label, value, disabled = false, autoFocus = false, required = false, sheet = false, onChange }) => (
  <Field label={label} htmlFor={id}>
    {sheet
      ? <SheetInput variant="single-line" id={id} autoFocus={autoFocus} required={required} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
      : <Input variant="single-line" id={id} autoFocus={autoFocus} required={required} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />}
  </Field>
);

export default NameField;
