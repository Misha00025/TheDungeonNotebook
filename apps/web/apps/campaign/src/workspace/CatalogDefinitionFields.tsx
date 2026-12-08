import React, { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Checkbox, Field, FieldSet, Input, Select, SheetCheckbox, SheetInput, SheetSelect, SheetTextarea, Textarea } from './CampaignSheetUI';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence, CatalogKind, QuantityUnit, SkillActivation } from './catalogTypes';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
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

export type CatalogDefinitionFieldsProps = {
  draft: CatalogDefinitionDraft;
  onChange: (draft: CatalogDefinitionDraft) => void;
  definitions: CatalogAttributeDefinition[];
  canPublish: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  savedAttributes?: CatalogAttributeOccurrence[];
  onValidityChange?: (invalid: boolean) => void;
  sheetFocusStyle?: boolean;
  campaignId?: number;
};

type SharedFieldsProps = Pick<CatalogDefinitionFieldsProps, 'draft' | 'onChange' | 'readOnly' | 'disabled'> & { autoFocusName?: boolean; sheetFocusStyle?: boolean };

export function createCatalogDefinitionDraft(kind: CatalogKind = 'Item'): CatalogDefinitionDraft {
  return { name: '', kind, isHidden: false, quantityUnit: kind === 'Item' ? 'Whole' : null, allowNegative: false, description: '', attributes: [], skillActivation: { isSwitchable: false, modifiers: [] } };
}

export const CatalogDefinitionBasics: React.FC<SharedFieldsProps & { onValidityChange?: (invalid: boolean) => void; afterName?: ReactNode }> = ({ draft, onChange, readOnly = false, disabled = false, autoFocusName = false, onValidityChange, afterName, sheetFocusStyle = false }) => {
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

export type CatalogDefinitionSettingsReadoutProps = Pick<CatalogDefinitionDraft, 'kind' | 'isHidden' | 'quantityUnit' | 'allowNegative'> & {
  showVisibility: boolean;
};

export const CatalogDefinitionSettingsReadout: React.FC<CatalogDefinitionSettingsReadoutProps> = ({ kind, isHidden, quantityUnit, allowNegative, showVisibility }) => <section className={styles.settingsReadout} aria-label="Настройки каталога">
  <h3>Настройки каталога</h3>
  <div className={styles.settingsSummary}>
    {showVisibility && <label className={styles.summaryCheck}><span>Скрыт</span><Checkbox checked={isHidden} disabled aria-label="Скрыт" className={styles.readonlyCheckbox} /></label>}
    {kind === 'Item' && <>
      <span><span>Количество:</span> {quantityUnit === 'Whole' ? 'Целое' : quantityUnit === 'Fractional' ? 'Дробное' : 'Единичное'}</span>
      <label className={styles.summaryCheck}><span>Отрицательное</span><Checkbox checked={allowNegative} disabled aria-label="Отрицательное" className={styles.readonlyCheckbox} /></label>
    </>}
  </div>
</section>;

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

export const CatalogDefinitionFields: React.FC<CatalogDefinitionFieldsProps & { autoFocusName?: boolean }> = ({ draft, onChange, definitions, canPublish, readOnly = false, disabled = false, savedAttributes, onValidityChange, autoFocusName = false, sheetFocusStyle = false, campaignId }) => {
  const [invalidAttributes, setInvalidAttributes] = useState(false);
  const [invalidActivation, setInvalidActivation] = useState(false);
  const invalidName = !draft.name.trim();
  const invalid = !readOnly && (invalidName || invalidAttributes || draft.skillActivation.isSwitchable && invalidActivation);
  const callback = useRef(onValidityChange);
  callback.current = onValidityChange;
  useEffect(() => callback.current?.(invalid), [invalid]);
  const update = (patch: Partial<CatalogDefinitionDraft>) => onChange({ ...draft, ...patch });
  return <div className={styles.editor}>
    <CatalogDefinitionBasics draft={draft} onChange={onChange} readOnly={readOnly} disabled={disabled} autoFocusName={autoFocusName} sheetFocusStyle={sheetFocusStyle} afterName={<><CatalogDefinitionSettings draft={draft} onChange={onChange} canPublish={canPublish} readOnly={readOnly} disabled={disabled} sheetFocusStyle={sheetFocusStyle} />{draft.kind === 'Skill' && campaignId !== undefined && <CatalogDefinitionActivation draft={draft} onChange={onChange} campaignId={campaignId} disabled={disabled} readOnly={readOnly} onValidityChange={setInvalidActivation} />}</>} />
    <FieldSet className={styles.attributes} legend="Характеристики">
      <CatalogAttributeValuesEditor definitions={definitions} values={draft.attributes} savedValues={savedAttributes} onChange={attributes => update({ attributes })} onValidityChange={setInvalidAttributes} disabled={disabled} readOnly={readOnly} sheetFocusStyle={sheetFocusStyle} />
    </FieldSet>
    {invalid && <p role="alert">Проверьте название и значения атрибутов.</p>}
  </div>;
};

export default CatalogDefinitionFields;
