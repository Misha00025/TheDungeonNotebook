import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, NamedParameters } from './CampaignSheetUI';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { catalogAttributeField, catalogAttributeIssue, catalogValueLabel, createCatalogOccurrence, defaultTypedValue } from './catalogModel';
import { catalogAttributeTags } from './catalogAttributeTags';
import { stringifyJson } from './json';
import { useDirtyDraft } from './Workspace';
import { SheetSelect as Select } from './CharacterSheetControls';
import { TypedValueChoiceDialog } from './TypedValueChoiceDialog';
import type { CollectionCardTool, NamedParameterRecord } from '@tdn/shared';
import { useCatalogParameterValueEditors } from './useCatalogParameterValueEditors';
import styles from './CharacterCatalogAttributes.module.css';

export type CharacterCatalogAttributesProps = {
  definitions: CatalogAttributeDefinition[];
  sourceValues: CatalogAttributeOccurrence[];
  values: CatalogAttributeOccurrence[];
  savedValues?: CatalogAttributeOccurrence[];
  effectiveValues?: CatalogAttributeOccurrence[];
  lockedOccurrenceIds?: string[];
  readOnly?: boolean;
  disabled?: boolean;
  onChange: (values: CatalogAttributeOccurrence[]) => void;
  onValidityChange?: (invalid: boolean) => void;
};

type ChoiceDraft = {
  openingId: string;
  row: CatalogAttributeOccurrence;
  source?: CatalogAttributeOccurrence;
  schema: { typeKey: string; options: CatalogAttributeDefinition['options'] };
  value: CatalogAttributeOccurrence['value'];
  error?: string;
};

function formatOccurrence(definitions: CatalogAttributeDefinition[], occurrence: CatalogAttributeOccurrence): string {
  return catalogAttributeTags(definitions, [occurrence])[0]?.values.join('; ') ?? '';
}

export const CharacterCatalogAttributes: React.FC<CharacterCatalogAttributesProps> = ({
  definitions,
  sourceValues,
  values,
  savedValues,
  effectiveValues,
  lockedOccurrenceIds = [],
  readOnly = false,
  disabled = false,
  onChange,
  onValidityChange,
}) => {
  const idPrefix = useId();
  const mountedRef = useRef(false);
  const baselineRef = useRef(savedValues ?? values);
  const [newAttributeId, setNewAttributeId] = useState('');
  const [choiceDraft, setChoiceDraft] = useState<ChoiceDraft>();
  const choiceDraftRef = useRef(choiceDraft);
  choiceDraftRef.current = choiceDraft;
  const validityCallback = useRef(onValidityChange);
  validityCallback.current = onValidityChange;
  const valuesRef = useRef(values);
  const sourceValuesRef = useRef(sourceValues);
  const definitionsRef = useRef(definitions);
  const savedValuesRef = useRef(savedValues);
  const effectiveValuesRef = useRef(effectiveValues);
  const lockedOccurrenceIdsRef = useRef(lockedOccurrenceIds);
  const readOnlyRef = useRef(readOnly);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onChange);
  valuesRef.current = values;
  sourceValuesRef.current = sourceValues;
  definitionsRef.current = definitions;
  savedValuesRef.current = savedValues;
  effectiveValuesRef.current = effectiveValues;
  lockedOccurrenceIdsRef.current = lockedOccurrenceIds;
  readOnlyRef.current = readOnly;
  disabledRef.current = disabled;
  onChangeRef.current = onChange;
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const definitionById = useMemo(() => new Map(definitions.map(definition => [definition.id, definition])), [definitions]);
  const sourceById = useMemo(() => new Map(sourceValues.map(occurrence => [occurrence.id, occurrence])), [sourceValues]);
  const baselineValues = savedValues ?? baselineRef.current;
  const savedById = useMemo(() => new Map(baselineValues.map(occurrence => [occurrence.id, occurrence])), [baselineValues]);
  const valuesById = useMemo(() => new Map(values.map(occurrence => [occurrence.id, occurrence])), [values]);
  const effectiveById = useMemo(() => effectiveValues ? new Map(effectiveValues.map(occurrence => [occurrence.id, occurrence])) : undefined, [effectiveValues]);
  const lockedIds = useMemo(() => new Set(lockedOccurrenceIds), [lockedOccurrenceIds]);
  const orderedIds = useMemo(() => [...new Set([...sourceValues, ...baselineValues, ...(effectiveValues ?? []), ...values].map(occurrence => occurrence.id))], [sourceValues, baselineValues, effectiveValues, values]);
  const supportedDefinitions = useMemo(() => definitions.filter(definition => catalogAttributeField(definition)
    && defaultTypedValue(definition.typeKey, definition.options) !== undefined), [definitions]);

  const fieldFor = (occurrence: CatalogAttributeOccurrence) => catalogAttributeField(definitionById.get(occurrence.attributeId));
  const bindingMatches = (left: CatalogAttributeOccurrence, right: CatalogAttributeOccurrence) => left.attributeId === right.attributeId && left.editLevel === right.editLevel;
  const sourceBindingValid = (occurrence: CatalogAttributeOccurrence) => {
    const source = sourceById.get(occurrence.id);
    return !source || (source.editLevel === 'Character' && source.attributeId === occurrence.attributeId);
  };
  const editableLocal = (occurrence: CatalogAttributeOccurrence) => !readOnly
    && occurrence.editLevel === 'Character' && !lockedIds.has(occurrence.id)
    && sourceBindingValid(occurrence) && Boolean(fieldFor(occurrence));

  const nonEffectiveIds = useMemo(() => {
    if (!effectiveById) return new Set<string>();
    return new Set(baselineValues.filter(local => {
      const effective = effectiveById.get(local.id);
      return !effective || !bindingMatches(local, effective);
    }).map(local => local.id));
  }, [effectiveById, baselineValues]);
  const changedAttributes = values.some(occurrence => {
    const saved = savedById.get(occurrence.id);
    return !saved || stringifyJson(saved) !== stringifyJson(occurrence);
  }) || baselineValues.some(saved => !valuesById.has(saved.id));
  const changedInvalid = values.some(occurrence => {
    const saved = savedById.get(occurrence.id);
    if (saved && stringifyJson(saved) === stringifyJson(occurrence)) return false;
    return !sourceBindingValid(occurrence) || Boolean(catalogAttributeIssue(definitionById.get(occurrence.attributeId), occurrence));
  });
  const invalidDomainState = !readOnly && (changedInvalid || Boolean(effectiveById && changedAttributes && [...nonEffectiveIds].some(id => valuesById.has(id))));
  const choiceDirty = Boolean(choiceDraft && stringifyJson(choiceDraft.value) !== stringifyJson(choiceDraft.row.value));
  useDirtyDraft(`character-catalog-attributes-choice-${idPrefix}`, choiceDirty);

  useEffect(() => {
    if (!newAttributeId && supportedDefinitions.length) setNewAttributeId(supportedDefinitions[0].id);
  }, [newAttributeId, supportedDefinitions]);

  const updateOccurrence = (id: string, occurrence: CatalogAttributeOccurrence) => {
    onChange(values.map(item => item.id === id ? occurrence : item));
  };

  const removeLocal = (id: string) => {
    onChange(values.filter(item => item.id !== id));
  };

  const restoreSaved = (occurrence: CatalogAttributeOccurrence) => {
    if (valuesById.has(occurrence.id)) return;
    const savedIndex = baselineValues.findIndex(item => item.id === occurrence.id);
    let insertionIndex = -1;
    for (let index = savedIndex + 1; index < baselineValues.length; index += 1) {
      const nextIndex = values.findIndex(item => item.id === baselineValues[index].id);
      if (nextIndex >= 0) { insertionIndex = nextIndex; break; }
    }
    if (insertionIndex < 0) {
      for (let index = savedIndex - 1; index >= 0; index -= 1) {
        const previousIndex = values.findIndex(item => item.id === baselineValues[index].id);
        if (previousIndex >= 0) { insertionIndex = previousIndex + 1; break; }
      }
    }
    if (insertionIndex < 0) {
      const firstNewIndex = values.findIndex(item => !savedById.has(item.id));
      insertionIndex = firstNewIndex >= 0 ? firstNewIndex : values.length;
    }
    const next = [...values];
    next.splice(insertionIndex, 0, occurrence);
    onChange(next);
  };

  const addOccurrence = () => {
    const definition = supportedDefinitions.find(item => item.id === newAttributeId);
    if (!definition) return;
    const occurrence = createCatalogOccurrence(definition, 'Character');
    if (!occurrence) return;
    onChange([...values, occurrence]);
  };

  const valueEditors = useCatalogParameterValueEditors(orderedIds.flatMap(id => {
    const local = valuesById.get(id);
    if (!local || !editableLocal(local) || nonEffectiveIds.has(id)) return [];
    const definition = definitionById.get(local.attributeId);
    if (!definition || !catalogAttributeField(definition)) return [];
    return [{
      key: id, row: local, definition, allowed: true, disabled,
      onChange: value => updateOccurrence(id, { ...local, value }),
      onMultiChoice: () => setChoiceDraft({ openingId: crypto.randomUUID(), row: local, source: sourceById.get(id), schema: { typeKey: definition.typeKey, options: definition.options }, value: local.value }),
      multiChoiceLabel: `Выбрать значения: ${definition.title}`,
    }];
  }));
  const hasInvalidInput = invalidDomainState || valueEditors.hasInvalidInput;
  useEffect(() => {
    validityCallback.current?.(hasInvalidInput);
  }, [hasInvalidInput]);
  const fields = [
    { key: 'name', label: 'Характеристика', rowHeader: true as const, sizing: 'editor' as const },
    { key: 'value', label: 'Значение', sizing: 'editor' as const },
  ];
  const records: NamedParameterRecord[] = orderedIds.flatMap(id => {
    const source = sourceById.get(id);
    const saved = savedById.get(id);
    const local = valuesById.get(id);
    const effective = effectiveById?.get(id);
    const savedNotApplied = Boolean(effectiveById && saved && nonEffectiveIds.has(id));
    const localBindingMismatch = Boolean(local && !sourceBindingValid(local));
    const savedPendingRemoval = Boolean(saved && !local);
    const localApplicable = Boolean(local && !savedNotApplied && !localBindingMismatch);
    const primary = readOnly
      ? effectiveById ? effective : source
      : savedPendingRemoval ? saved : localApplicable ? local : effective ?? source ?? saved ?? local;
    const rowOccurrence = primary ?? local ?? saved ?? source;
    if (!rowOccurrence) return [];
    const definition = primary ? definitionById.get(primary.attributeId) : undefined;
    const rowDefinition = definitionById.get(rowOccurrence.attributeId);
    const title = rowDefinition?.title ?? 'Характеристика удалена';
    const localIssue = local ? catalogAttributeIssue(definitionById.get(local.attributeId), local) : undefined;
    const sourceIssue = source ? catalogAttributeIssue(definitionById.get(source.attributeId), source) : undefined;
    const localChanged = Boolean(local && (!saved || stringifyJson(local) !== stringifyJson(saved)));
    const tools: CollectionCardTool[] = [];
    const sourceCanCopy = Boolean(source && !local && !saved && !readOnly && !disabled && source.editLevel === 'Character' && !lockedIds.has(id) && catalogAttributeField(definitionById.get(source.attributeId)));
    if (sourceCanCopy) tools.push({ id: 'copy-source', icon: 'undo' as const, label: `Изменить: ${title}`, disabled, onClick: () => { if (!source || valuesById.has(id)) return; onChange([...values, source]); } });
    const localDefinition = local ? definitionById.get(local.attributeId) : undefined;
    if (local && localIssue && localDefinition && !readOnly && local.editLevel === 'Character' && !lockedIds.has(id)) {
      tools.push({ id: 'replace-invalid', icon: 'undo', label: 'Заменить некорректное значение', disabled, onClick: () => {
        const value = defaultTypedValue(localDefinition.typeKey, localDefinition.options);
        if (value !== undefined) updateOccurrence(id, { ...local, value });
      } });
    }
    if (savedPendingRemoval && !readOnly) tools.push({ id: 'restore', icon: 'undo' as const, label: `Отменить ${source ? 'сброс' : 'удаление'}`, disabled, onClick: () => restoreSaved(saved!) });
    if (local && !savedPendingRemoval && !readOnly) tools.push({ id: 'remove', icon: 'delete' as const, label: source ? `Сбросить к каталогу: ${title}` : `Убрать характеристику: ${title}`, variant: 'danger' as const, disabled, onClick: () => removeLocal(id) });
    const canRebind = Boolean(local && !source && !readOnly && !disabled && local.editLevel === 'Character' && !lockedIds.has(id));
    const name = canRebind && local && rowDefinition
      ? { mode: 'field' as const, kind: 'choice' as const, state: { mode: 'edit' as const, label: `Характеристика: ${title}`, raw: local.attributeId, disabled, change: (attributeId: string) => {
        const nextDefinition = supportedDefinitions.find(item => item.id === attributeId);
        const next = nextDefinition && createCatalogOccurrence(nextDefinition, 'Character');
        if (next) updateOccurrence(id, { ...next, id });
      } }, options: supportedDefinitions.map(item => ({ key: item.id, label: item.title })) }
      : { text: title };
    const allowed = Boolean(local && localApplicable && editableLocal(local));
    const issue = localIssue || sourceIssue;
    const notes = [
      issue ? (definition ? 'Значение не соответствует текущей характеристике.' : 'Характеристика удалена или недоступна.') : undefined,
      savedPendingRemoval ? source ? 'Сброс ожидает сохранения; значение из каталога пока не подтверждено.' : 'Характеристика будет убрана после сохранения.' : undefined,
      localChanged ? saved ? 'Изменено' : 'Добавлено' : undefined,
    ].filter((note): note is string => Boolean(note));
    const value = allowed ? valueEditors.values.get(id) : undefined;
    const readValue = definition ? catalogValueLabel(primary?.value ?? rowOccurrence.value, definition) : '—';
    const display = readOnly && effectiveById && !effective ? 'Не применяется' : readValue || 'Не задано';
    return [{
      key: id,
      values: {
        name,
        value: value ? { ...value, notes } : {
          text: display,
          ...(notes.length ? { notes } : {}),
          ...((savedNotApplied || localBindingMismatch) && local ? { disclosure: { label: 'Собственное значение не применяется', text: formatOccurrence(definitions, local) || 'Не задано' } } : {}),
        },
      },
      ...(tools.length ? { tools } : {}),
    }];
  });

  const renderChoiceModal = () => {
    if (!choiceDraft) return null;
    const currentRow = valuesById.get(choiceDraft.row.id);
    const currentSource = sourceById.get(choiceDraft.row.id);
    const currentDefinition = currentRow ? definitionById.get(currentRow.attributeId) : undefined;
    const currentField = catalogAttributeField(currentDefinition);
    const pageTitle = `Значения: ${currentDefinition?.title ?? 'характеристика'}`;
    const sameBinding = Boolean(currentRow && bindingMatches(currentRow, choiceDraft.row));
    const sourceBindingMatches = Boolean(Boolean(currentSource) === Boolean(choiceDraft.source)
      && (!currentSource || !choiceDraft.source || bindingMatches(currentSource, choiceDraft.source)));
    const schemaCurrent = Boolean(currentDefinition && currentDefinition.typeKey === choiceDraft.schema.typeKey
      && stringifyJson(currentDefinition.options) === stringifyJson(choiceDraft.schema.options) && currentDefinition.typeKey === 'multiChoice');
    const canEditChoice = Boolean(currentRow && !readOnly && !disabled && sameBinding && sourceBindingMatches && schemaCurrent
      && editableLocal(currentRow) && !nonEffectiveIds.has(currentRow.id));
    const valueIssue = currentRow && currentDefinition ? catalogAttributeIssue(currentDefinition, { ...currentRow, value: choiceDraft.value }) : 'Характеристика удалена или недоступна.';
    const canApply = canEditChoice && !valueIssue;
    const targetKey = JSON.stringify([choiceDraft.openingId, choiceDraft.row.id, choiceDraft.row.attributeId, choiceDraft.row.editLevel]);
    const isOpeningCurrent = () => mountedRef.current && choiceDraftRef.current?.openingId === choiceDraft.openingId;
    const isTargetApplicable = () => {
      if (!isOpeningCurrent()) return false;
      if (!mountedRef.current || choiceDraftRef.current?.openingId !== choiceDraft.openingId) return false;
      const liveRow = valuesRef.current.find(item => item.id === choiceDraft.row.id);
      const liveSource = sourceValuesRef.current.find(item => item.id === choiceDraft.row.id);
      const liveDefinition = definitionsRef.current.find(item => item.id === choiceDraft.row.attributeId);
      const liveSaved = (savedValuesRef.current ?? baselineRef.current).find(item => item.id === choiceDraft.row.id);
      const liveEffective = effectiveValuesRef.current?.find(item => item.id === choiceDraft.row.id);
      const localIsEffective = !liveSaved || !effectiveValuesRef.current
        || Boolean(liveEffective && bindingMatches(liveSaved, liveEffective));
      return Boolean(liveRow && stringifyJson(liveRow) === stringifyJson(choiceDraft.row)
        && Boolean(liveSource) === Boolean(choiceDraft.source)
        && (!liveSource || stringifyJson(liveSource) === stringifyJson(choiceDraft.source))
        && liveDefinition?.typeKey === choiceDraft.schema.typeKey
        && stringifyJson(liveDefinition.options) === stringifyJson(choiceDraft.schema.options)
        && liveRow.editLevel === 'Character'
        && !lockedOccurrenceIdsRef.current.includes(liveRow.id)
        && (!liveSource || liveSource.editLevel === 'Character' && liveSource.attributeId === liveRow.attributeId)
        && Boolean(catalogAttributeField(liveDefinition))
        && localIsEffective
        && !readOnlyRef.current && !disabledRef.current);
    };
    const selectedKeys = Array.isArray(choiceDraft.value) ? choiceDraft.value.filter((key): key is string => typeof key === 'string') : [];
    const isResultValid = (keys: readonly string[]) => {
      const liveDefinition = definitionsRef.current.find(item => item.id === choiceDraft.row.attributeId);
      const value = [...keys];
      return isTargetApplicable()
        && stringifyJson(value) === stringifyJson(choiceDraftRef.current?.value)
        && !choiceDraftRef.current?.error
        && Boolean(catalogAttributeField(liveDefinition))
        && !catalogAttributeIssue(liveDefinition, { ...choiceDraft.row, value });
    };
    const choices = choiceDraft.schema.options.map(option => ({ key: option.optionKey, label: option.title, selected: selectedKeys.includes(option.optionKey), disabled: !canEditChoice }));
    return <TypedValueChoiceDialog
      targetKey={targetKey}
      openingKey={choiceDraft.openingId}
      title={pageTitle}
      choices={choices}
      status={!canEditChoice ? 'Характеристика или право редактирования изменились. Черновик выбора сохранён.' : undefined}
      selectedKeys={selectedKeys}
      onChange={(key, checked) => setChoiceDraft(current => current ? {
        ...current,
        value: checked
          ? [...new Set([...(Array.isArray(current.value) ? current.value.filter((item): item is string => typeof item === 'string') : []), key])]
          : (Array.isArray(current.value) ? current.value.filter(item => item !== key) : []),
      } : current)}
      canApply={Boolean(canApply && !choiceDraft.error)}
      isCurrent={isOpeningCurrent}
      isResultValid={isResultValid}
      onCancel={() => {
        choiceDraftRef.current = undefined;
        setChoiceDraft(undefined);
      }}
      onApply={(keys, close) => {
        if (!isResultValid(keys)) return;
        const row = valuesRef.current.find(item => item.id === choiceDraft.row.id);
        const definition = definitionsRef.current.find(item => item.id === choiceDraft.row.attributeId);
        if (!row || stringifyJson(row) !== stringifyJson(choiceDraft.row) || !definition
          || catalogAttributeIssue(definition, { ...row, value: [...keys] })) return;
        onChangeRef.current(valuesRef.current.map(item => item.id === row.id ? { ...row, value: [...keys] } : item));
        void close();
      }}
    />;
  };

  return <div className={styles.root}>
    {records.length === 0 && <p>Характеристик пока нет.</p>}
    {records.length > 0 && <NamedParameters ariaLabel="Характеристики" fields={fields} records={records} sheetFocusStyle />}
    {!readOnly && <ActionRow className={styles.addRow}>
      <Field label="Новая характеристика" htmlFor={`${idPrefix}-new-attribute`}>
        <Select variant="single-line" id={`${idPrefix}-new-attribute`} value={newAttributeId} disabled={disabled || supportedDefinitions.length === 0} onChange={event => setNewAttributeId(event.target.value)}>
          <option value="">Выберите характеристику</option>{supportedDefinitions.map(definition => <option key={definition.id} value={definition.id}>{definition.title}</option>)}
        </Select>
      </Field>
      <Button type="button" size="small" disabled={disabled || !supportedDefinitions.some(definition => definition.id === newAttributeId)} onClick={addOccurrence}>Добавить характеристику</Button>
    </ActionRow>}
    {renderChoiceModal()}
  </div>;
};

export default CharacterCatalogAttributes;
