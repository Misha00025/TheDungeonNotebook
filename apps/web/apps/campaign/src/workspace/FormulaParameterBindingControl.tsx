import React, { useState } from 'react';
import type { FormulaParameterBinding, FieldReference } from './types';
import { Input, Select } from './CampaignSheetUI';

type Props = {
  label: string;
  binding?: FormulaParameterBinding;
  options: { reference: FieldReference; label: string }[];
  disabled?: boolean;
  variant?: 'single-line' | 'embedded';
  emptyLabel?: string;
  unknownLabel?: string;
  onChange: (binding?: FormulaParameterBinding) => void;
};

const CONSTANT = 'constant';
const encode = (reference: FieldReference) => `${reference.kind}:${reference.fieldId}`;

export default function FormulaParameterBindingControl({ label, binding, options, disabled = false, variant = 'single-line', emptyLabel = 'Не связан', unknownLabel = 'Недоступное поле', onChange }: Props) {
  const isConstant = binding?.kind === 'Constant';
  const [constantMode, setConstantMode] = useState(isConstant);
  const [draft, setDraft] = useState(isConstant ? String(binding.value) : '');
  const selected = isConstant || constantMode ? CONSTANT : binding ? encode(binding as FieldReference) : '';
  const known = options.some(option => encode(option.reference) === selected);

  const setDraftValue = (value: string) => {
    setDraft(value);
    const number = Number(value);
    onChange(value.trim() !== '' && Number.isFinite(number) ? { kind: 'Constant', value: number } : undefined);
  };

  return <>
    <label>{label}<Select variant={variant} aria-label={variant === 'embedded' ? label : undefined} value={selected} disabled={disabled} onChange={event => {
      if (event.target.value === CONSTANT) {
        setConstantMode(true);
        const nextDraft = isConstant ? String(binding.value) : '';
        setDraft(nextDraft);
        const number = Number(nextDraft);
        onChange(nextDraft.trim() !== '' && Number.isFinite(number) ? { kind: 'Constant', value: number } : undefined);
      } else {
        setConstantMode(false);
        setDraft('');
        onChange(options.find(option => encode(option.reference) === event.target.value)?.reference);
      }
    }}>
      <option value="">{emptyLabel}</option>
      <option value={CONSTANT}>Числовая константа</option>
      {binding && !isConstant && !known && <option value={selected}>{unknownLabel}</option>}
      {(['Base', 'Virtual'] as const).map(kind => <optgroup key={kind} label={kind === 'Base' ? 'Базовые поля' : 'Виртуальные поля'}>
        {options.filter(option => option.reference.kind === kind).map(option => <option key={encode(option.reference)} value={encode(option.reference)}>{option.label}</option>)}
      </optgroup>)}
    </Select></label>
    {constantMode && <label>Значение<Input type="number" step="any" variant={variant} value={draft} disabled={disabled} onChange={event => setDraftValue(event.target.value)} /></label>}
  </>;
}
