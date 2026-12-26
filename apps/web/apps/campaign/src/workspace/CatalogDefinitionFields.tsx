import React, { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Checkbox, Field, FieldSet, Input, Select, SheetCheckbox, SheetInput, SheetSelect, SheetTextarea, Textarea } from './CampaignSheetUI';
import type { CatalogAttributeOccurrence, CatalogKind, QuantityUnit, SkillActivation } from './catalogTypes';
import styles from './CatalogDefinitionFields.module.css';
import SkillActivationEditor from './SkillActivationEditor';

export type CatalogDefinitionDraft = {
  name: string;
  kind: CatalogKind;
  isHidden: boolean;
  quantityUnit: QuantityUnit | null;
  allowNegative: boolean;
  description: string;
  attributes: CatalogAttributeOccurrence[];
  skillActivation: SkillActivation;
};

type SharedFieldsProps = {
  draft: CatalogDefinitionDraft;
  onChange: (draft: CatalogDefinitionDraft) => void;
  readOnly?: boolean;
  disabled?: boolean;
  sheetFocusStyle?: boolean;
};

export function createCatalogDefinitionDraft(kind: CatalogKind = 'Item'): CatalogDefinitionDraft {
  return { name: '', kind, isHidden: false, quantityUnit: kind === 'Item' ? 'Whole' : null, allowNegative: false, description: '', attributes: [], skillActivation: { isSwitchable: false, modifiers: [] } };
}

export const CatalogDefinitionBasics: React.FC<SharedFieldsProps & { autoFocusName?: boolean; onValidityChange?: (invalid: boolean) => void; afterName?: ReactNode }> = ({ draft, onChange, readOnly = false, disabled = false, autoFocusName = false, onValidityChange, afterName, sheetFocusStyle = false }) => {
  const idPrefix = useId();
  const invalidName = !draft.name.trim();
  const callback = useRef(onValidityChange);
  callback.current = onValidityChange;
  useEffect(() => callback.current?.(!readOnly && invalidName), [invalidName, readOnly]);
  const update = (patch: Partial<CatalogDefinitionDraft>) => onChange({ ...draft, ...patch });
  const InputControl = sheetFocusStyle ? SheetInput : Input;
  const TextareaControl = sheetFocusStyle ? SheetTextarea : Textarea;
  return <div className={styles.basics}>
    <Field label="Название" htmlFor={`${idPrefix}-name`} getError={() => !readOnly && invalidName ? 'Введите название.' : undefined}>
      {({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid }) => readOnly ? <p>{draft.name}</p> : <InputControl variant="single-line" id={id} value={draft.name} disabled={disabled} autoFocus={autoFocusName} aria-invalid={invalid} aria-describedby={describedBy} onChange={event => update({ name: event.target.value })} />}
    </Field>
    {afterName}
    <Field label="Описание" htmlFor={`${idPrefix}-description`}>
      {readOnly ? <p className={styles.description}>{draft.description || 'Описание отсутствует.'}</p> : <TextareaControl variant="multiline" id={`${idPrefix}-description`} value={draft.description} disabled={disabled} onChange={event => update({ description: event.target.value })} />}
    </Field>
  </div>;
};

export const CatalogDefinitionSettings: React.FC<SharedFieldsProps & { canPublish: boolean }> = ({ draft, onChange, canPublish, readOnly = false, disabled = false, sheetFocusStyle = false }) => {
  const id = useId();
  const update = (patch: Partial<CatalogDefinitionDraft>) => onChange({ ...draft, ...patch });
  const CheckboxControl = sheetFocusStyle ? SheetCheckbox : Checkbox;
  const SelectControl = sheetFocusStyle ? SheetSelect : Select;
  return <div className={styles.settings}>
    {canPublish && <label><CheckboxControl checked={draft.isHidden} disabled={disabled || readOnly} onChange={event => update({ isHidden: event.target.checked })} />Скрыт</label>}
    {draft.kind === 'Item' && <>
      <Field label="Количество" htmlFor={`${id}-quantity-unit`}>
        {readOnly ? <p>{draft.quantityUnit === 'Whole' ? 'Целое' : draft.quantityUnit === 'Fractional' ? 'Дробное' : 'Единичное'}</p> : <SelectControl variant="single-line" id={`${id}-quantity-unit`} value={draft.quantityUnit ?? 'Whole'} disabled={disabled} onChange={event => update({ quantityUnit: event.target.value as QuantityUnit })}><option value="Whole">Целое</option><option value="Fractional">Дробное</option><option value="Single">Единичное</option></SelectControl>}
      </Field>
      <label><CheckboxControl checked={draft.allowNegative} disabled={disabled || readOnly} onChange={event => update({ allowNegative: event.target.checked })} />Отрицательное</label>
    </>}
  </div>;
};

export const CatalogDefinitionActivation: React.FC<{
  draft: CatalogDefinitionDraft;
  onChange: (draft: CatalogDefinitionDraft) => void;
  campaignId: number;
  disabled?: boolean;
  readOnly?: boolean;
  onValidityChange: (invalid: boolean) => void;
}> = ({ draft, onChange, campaignId, disabled = false, readOnly = false, onValidityChange }) => {
  const activation = draft.skillActivation;
  return <FieldSet legend="Активация навыка">
    <label><Checkbox checked={activation.isSwitchable} disabled={disabled || readOnly} onChange={event => onChange({
      ...draft,
      skillActivation: { isSwitchable: event.target.checked, modifiers: event.target.checked ? activation.modifiers : [] },
    })} />Активируемый</label>
    {activation.isSwitchable && <SkillActivationEditor value={activation} onChange={skillActivation => onChange({ ...draft, skillActivation })} campaignId={campaignId} disabled={disabled || readOnly} onValidityChange={onValidityChange} />}
  </FieldSet>;
};
