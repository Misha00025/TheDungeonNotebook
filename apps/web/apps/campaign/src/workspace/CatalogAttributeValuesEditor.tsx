import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, NamedParameters, Select } from './CampaignSheetUI';
import { useDirtyDraft } from './Workspace';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { catalogAttributeField, catalogAttributeIssue, createCatalogOccurrence, defaultTypedValue } from './catalogModel';
import { stringifyJson } from './json';
import { SheetSelect } from './CharacterSheetControls';
import CatalogAttributeReadout from './CatalogAttributeReadout';
import styles from './CatalogDefinitionFields.module.css';
import { TypedValueChoiceDialog } from './TypedValueChoiceDialog';
import { useCatalogParameterEditors } from './useCatalogParameterEditors';

export type CatalogAttributeValuesEditorProps = {
  definitions: CatalogAttributeDefinition[];
  values: CatalogAttributeOccurrence[];
  onChange: (values: CatalogAttributeOccurrence[]) => void;
  onValidityChange?: (invalid: boolean) => void;
  disabled?: boolean;
  readOnly?: boolean;
  mode?: 'definition' | 'character';
  sourceValues?: CatalogAttributeOccurrence[];
  savedValues?: CatalogAttributeOccurrence[];
  immutableBindingIds?: string[];
  lockedOccurrenceIds?: string[];
  sheetFocusStyle?: boolean;
};

export const CatalogAttributeValuesEditor: React.FC<CatalogAttributeValuesEditorProps> = ({
  definitions,
  values,
  onChange,
  onValidityChange,
  disabled = false,
  readOnly = false,
  mode = 'definition',
  sourceValues = [],
  savedValues,
  immutableBindingIds = [],
  lockedOccurrenceIds = [],
  sheetFocusStyle = false,
}) => {
  const idPrefix = useId();
  const baselineRef = useRef(savedValues ?? values);
  const [newAttributeId, setNewAttributeId] = useState('');
  const [choiceDraft, setChoiceDraft] = useState<{ openingKey: string; row: CatalogAttributeOccurrence; value: CatalogAttributeOccurrence['value']; definition: { typeKey: string; options: CatalogAttributeDefinition['options'] }; error?: string }>();
  const choiceDraftRef = useRef(choiceDraft);
  const valuesRef = useRef(values);
  const definitionByIdRef = useRef(new Map<string, CatalogAttributeDefinition>());
  const disabledRef = useRef(disabled);
  const readOnlyRef = useRef(readOnly);
  const modeRef = useRef(mode);
  const immutableBindingIdsRef = useRef(immutableBindingIds);
  const lockedOccurrenceIdsRef = useRef(lockedOccurrenceIds);
  choiceDraftRef.current = choiceDraft;
  valuesRef.current = values;
  disabledRef.current = disabled;
  readOnlyRef.current = readOnly;
  modeRef.current = mode;
  immutableBindingIdsRef.current = immutableBindingIds;
  lockedOccurrenceIdsRef.current = lockedOccurrenceIds;
  const validityCallback = useRef(onValidityChange);
  validityCallback.current = onValidityChange;

  const definitionById = useMemo(() => new Map(definitions.map(item => [item.id, item])), [definitions]);
  definitionByIdRef.current = definitionById;
  const baselineById = useMemo(() => new Map((savedValues ?? baselineRef.current).map(row => [row.id, row])), [savedValues]);
  const immutableBindings = useMemo(() => new Set(immutableBindingIds), [immutableBindingIds]);
  const lockedOccurrences = useMemo(() => new Set(lockedOccurrenceIds), [lockedOccurrenceIds]);
  const SelectControl = sheetFocusStyle ? SheetSelect : Select;
  const editor = useCatalogParameterEditors({
    definitions, sourceValues, values, baselineValues: savedValues ?? baselineRef.current, mode, disabled, readOnly,
    immutableBindingIds, lockedOccurrenceIds, onChange,
    onReplaceInvalid: row => {
      const definition = definitionById.get(row.attributeId);
      if (!definition) return;
      const value = defaultTypedValue(definition.typeKey, definition.options);
      if (value !== undefined) updateRow(row.id, { ...row, value });
    },
    onRemove: row => removeRow(row.id),
    onMultiChoice: (row, definition) => {
      const openingKey = crypto.randomUUID();
      const nextDraft = { openingKey, row, value: row.value, definition: { typeKey: definition.typeKey, options: definition.options }, error: catalogAttributeIssue(definition, row) };
      choiceDraftRef.current = nextDraft;
      setChoiceDraft(nextDraft);
    },
  });
  const hasInvalidInput = !readOnly && editor.hasInvalidInput;
  const choiceDraftDirty = Boolean(choiceDraft && stringifyJson(choiceDraft.value) !== stringifyJson(choiceDraft.row.value));
  useDirtyDraft(`catalog-attribute-choice-${idPrefix}`, choiceDraftDirty);

  useEffect(() => {
    validityCallback.current?.(hasInvalidInput);
  }, [hasInvalidInput]);

  useEffect(() => {
    if (!newAttributeId && definitions.length) setNewAttributeId(definitions[0].id);
  }, [definitions, newAttributeId]);

  const updateRow = (rowId: string, next: CatalogAttributeOccurrence) => {
    onChange(values.map(row => row.id === rowId ? next : row));
  };

  const removeRow = (rowId: string) => {
    onChange(values.filter(row => row.id !== rowId));
  };

  const addOccurrence = () => {
    const definition = definitionById.get(newAttributeId) ?? definitions[0];
    if (!definition) return;
    const row = createCatalogOccurrence(definition, mode === 'character' ? 'Character' : 'Definition');
    if (row) {
      onChange([...values, row]);
    }
  };

  if (readOnly) return <CatalogAttributeReadout definitions={definitions} values={[...sourceValues, ...values]} showEditRules={mode === 'definition'} />;

  return <section>
    <NamedParameters ariaLabel="Характеристики" fields={editor.fields} records={editor.records} sheetFocusStyle={sheetFocusStyle} />
    {!disabled && <ActionRow className={styles.addAttributeRow}>
      <Field label="Новая характеристика" htmlFor={`${idPrefix}-catalog-new-attribute`}>
        <SelectControl variant="single-line" id={`${idPrefix}-catalog-new-attribute`} value={newAttributeId} onChange={event => setNewAttributeId(event.target.value)}>
          <option value="">Выберите характеристику</option>
          {definitions.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </SelectControl>
      </Field>
      <Button type="button" onClick={addOccurrence} disabled={!definitions.length}>Добавить характеристику</Button>
    </ActionRow>}
    {choiceDraft && (() => {
      const currentRow = values.find(row => row.id === choiceDraft.row.id);
      const currentDefinition = currentRow ? definitionById.get(currentRow.attributeId) : undefined;
      const currentField = catalogAttributeField(currentDefinition);
      const sameBinding = Boolean(currentRow && currentRow.attributeId === choiceDraft.row.attributeId && currentRow.editLevel === choiceDraft.row.editLevel);
      const schemaCurrent = Boolean(currentDefinition && currentDefinition.typeKey === choiceDraft.definition.typeKey && stringifyJson(currentDefinition.options) === stringifyJson(choiceDraft.definition.options) && currentDefinition.typeKey === 'multiChoice');
      const editable = Boolean(currentRow && !disabled && !readOnly && sameBinding && schemaCurrent && currentRow.editLevel === choiceDraft.row.editLevel && !lockedOccurrences.has(currentRow.id) && !immutableBindings.has(currentRow.id));
      const error = currentField ? undefined : 'Схема характеристики недоступна.';
      const validValue = currentField && currentRow ? !catalogAttributeIssue(currentDefinition, { ...currentRow, value: choiceDraft.value }) : false;
      const canApply = Boolean(editable && validValue && !error);
      const openingKey = choiceDraft.openingKey;
      const targetKey = JSON.stringify([idPrefix, choiceDraft.row.id]);
      const isOpeningCurrent = () => choiceDraftRef.current?.openingKey === openingKey;
      const isTargetApplicable = () => {
        const latestDraft = choiceDraftRef.current;
        const latestRow = latestDraft && valuesRef.current.find(row => row.id === latestDraft.row.id);
        const latestDefinition = latestRow ? definitionByIdRef.current.get(latestRow.attributeId) : undefined;
        return Boolean(isOpeningCurrent() && latestRow
          && latestRow.attributeId === latestDraft.row.attributeId
          && latestRow.editLevel === latestDraft.row.editLevel
          && latestDefinition?.typeKey === latestDraft.definition.typeKey
          && stringifyJson(latestDefinition.options) === stringifyJson(latestDraft.definition.options));
      };
       const selectedKeys = Array.isArray(choiceDraft.value) ? choiceDraft.value.filter((key): key is string => typeof key === 'string') : [];
       const isResultValid = (keys: readonly string[]) => {
         const latestDraft = choiceDraftRef.current;
         const latestRow = latestDraft && valuesRef.current.find(row => row.id === latestDraft.row.id);
         const latestDefinition = latestRow ? definitionByIdRef.current.get(latestRow.attributeId) : undefined;
         const value = [...keys];
         return isTargetApplicable()
           && Boolean(latestDraft && latestRow && latestDefinition
            && !disabledRef.current
            && !readOnlyRef.current
            && (modeRef.current === 'definition' || latestRow.editLevel === 'Character')
            && !lockedOccurrenceIdsRef.current.includes(latestRow.id)
            && !immutableBindingIdsRef.current.includes(latestRow.id)
            && latestDefinition.typeKey === latestDraft.definition.typeKey
            && stringifyJson(latestDefinition.options) === stringifyJson(latestDraft.definition.options)
             && !catalogAttributeIssue(latestDefinition, { ...latestRow, value })
             && stringifyJson(value) === stringifyJson(latestDraft.value)
             && !latestDraft.error);
       };
       const choices = choiceDraft.definition.options.map(option => ({ key: option.optionKey, label: option.title, selected: selectedKeys.includes(option.optionKey), disabled: !editable }));
       return <TypedValueChoiceDialog
         targetKey={targetKey}
         openingKey={openingKey}
         title={`Значения: ${currentDefinition?.title ?? 'характеристика'}`}
         choices={choices}
         status={!editable ? 'Характеристика или право редактирования изменились. Черновик выбора сохранён.' : undefined}
         selectedKeys={selectedKeys}
         onChange={(key, checked) => setChoiceDraft(current => current ? {
           ...current,
           value: checked
             ? [...new Set([...(Array.isArray(current.value) ? current.value.filter((item): item is string => typeof item === 'string') : []), key])]
             : (Array.isArray(current.value) ? current.value.filter(item => item !== key) : []),
         } : current)}
         canApply={canApply && !choiceDraft.error}
         isCurrent={isOpeningCurrent}
         isResultValid={isResultValid}
         onCancel={() => {
           choiceDraftRef.current = undefined;
           setChoiceDraft(undefined);
         }}
         onApply={(keys, close) => {
           const result = { targetKey, openingKey, keys };
           if (!isResultValid(result.keys)) return;
           const current = valuesRef.current.find(row => row.id === choiceDraft.row.id);
           if (!current) return;
           updateRow(current.id, { ...current, value: [...keys] });
           void close();
         }}
       />;
    })()}
  </section>;
};

export default CatalogAttributeValuesEditor;
