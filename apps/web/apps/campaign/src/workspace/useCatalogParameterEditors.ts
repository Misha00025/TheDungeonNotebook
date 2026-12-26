import { useMemo } from 'react';
import type { CollectionCardTool, NamedParameterCellModel, NamedParameterField, NamedParameterRecord } from '@tdn/shared';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { catalogAttributeField, catalogAttributeIssue, catalogValueLabel, createCatalogOccurrence } from './catalogModel';
import { stringifyJson } from './json';
import { useCatalogParameterValueEditors } from './useCatalogParameterValueEditors';

type Props = {
  definitions: readonly CatalogAttributeDefinition[];
  sourceValues: readonly CatalogAttributeOccurrence[];
  values: readonly CatalogAttributeOccurrence[];
  baselineValues: readonly CatalogAttributeOccurrence[];
  mode: 'definition' | 'character';
  disabled: boolean;
  readOnly: boolean;
  immutableBindingIds: readonly string[];
  lockedOccurrenceIds: readonly string[];
  onChange: (values: CatalogAttributeOccurrence[]) => void;
  onReplaceInvalid: (row: CatalogAttributeOccurrence) => void;
  onRemove: (row: CatalogAttributeOccurrence) => void;
  onMultiChoice: (row: CatalogAttributeOccurrence, definition: CatalogAttributeDefinition) => void;
};

const rowKey = (source: boolean, row: CatalogAttributeOccurrence) => `${source ? 'source' : 'own'}:${row.id}`;

export function useCatalogParameterEditors(props: Props): { fields: NamedParameterField[]; records: NamedParameterRecord[]; hasInvalidInput: boolean } {
  const definitions = useMemo(() => new Map(props.definitions.map(definition => [definition.id, definition])), [props.definitions]);
  const baseline = useMemo(() => new Map(props.baselineValues.map(row => [row.id, row])), [props.baselineValues]);
  const immutable = useMemo(() => new Set(props.immutableBindingIds), [props.immutableBindingIds]);
  const locked = useMemo(() => new Set(props.lockedOccurrenceIds), [props.lockedOccurrenceIds]);
  const fields: NamedParameterField[] = [
    { key: 'attribute', label: 'Характеристика', rowHeader: true, sizing: 'editor' },
    { key: 'value', label: 'Значение', sizing: 'editor' },
    { key: 'editLevel', label: 'Можно менять у персонажа', sizing: 'editor' },
  ];
  const valueEditors = useCatalogParameterValueEditors(props.values.flatMap(row => {
    const definition = definitions.get(row.attributeId);
    const field = catalogAttributeField(definition);
    const key = rowKey(false, row);
    if (!definition || !field) return [];
    const characterLocked = props.mode === 'character' && (row.editLevel !== 'Character' || locked.has(row.id));
    const allowed = !props.readOnly && !characterLocked;
    return [{
      key, row, definition, allowed, disabled: props.disabled,
      onChange: value => props.onChange(props.values.map(item => item.id === row.id ? { ...item, value } : item)),
      onMultiChoice: () => props.onMultiChoice(row, definition),
      ...(props.mode === 'definition' ? { multiChoiceLabel: 'Выбрать значения' } : {}),
    }];
  }));
  let hasInvalidInput = props.values.some(row => {
    const original = baseline.get(row.id);
    if (original && stringifyJson(row) === stringifyJson(original)) return false;
    const editable = props.mode === 'definition' || row.editLevel === 'Character';
      return editable && Boolean(catalogAttributeIssue(definitions.get(row.attributeId), row));
  }) || valueEditors.hasInvalidInput;
  const projectRow = (row: CatalogAttributeOccurrence, source: boolean): NamedParameterRecord => {
    const key = rowKey(source, row);
    const definition = definitions.get(row.attributeId);
    const field = catalogAttributeField(definition);
    const issue = catalogAttributeIssue(definition, row);
    const characterLocked = props.mode === 'character' && (row.editLevel !== 'Character' || locked.has(row.id));
    const rowReadOnly = props.readOnly || source || props.disabled || characterLocked;
    const canEdit = !rowReadOnly && Boolean(definition && field);
    const canRemove = !rowReadOnly && (props.mode === 'character' || !immutable.has(row.id));
    const tools: CollectionCardTool[] = [];
    if (issue && definition && canEdit) tools.push({ id: 'replace-invalid', icon: 'undo', label: 'Заменить некорректное значение', disabled: props.disabled, onClick: () => props.onReplaceInvalid(row) });
    if (canRemove) tools.push({ id: 'remove', icon: 'delete', label: 'Убрать', variant: 'danger', disabled: props.disabled, onClick: () => props.onRemove(row) });
    if (!definition && !source && !props.readOnly) tools.push({ id: 'remove-draft', icon: 'delete', label: 'Удалить черновик', disabled: props.disabled, onClick: () => props.onRemove(row) });
    let attribute: NamedParameterCellModel = { text: definition?.title ?? 'Характеристика удалена' };
    if (canRemove && definition && !immutable.has(row.id)) {
      attribute = {
        mode: 'field', kind: 'choice',
        state: {
          mode: 'edit', label: `Атрибут: ${definition.title}`, raw: row.attributeId, disabled: props.disabled,
          change: value => {
            const nextDefinition = definitions.get(value);
            const nextField = catalogAttributeField(nextDefinition);
            if (!nextDefinition || !nextField) return;
            const next = createCatalogOccurrence(nextDefinition, row.editLevel);
            if (!next) return;
            const current = props.values.map(item => item.id === row.id ? { ...next, id: row.id } : item);
            props.onChange(current);
          },
        },
        options: props.definitions.map(item => ({ key: item.id, label: item.title })),
      };
    }
    let value: NamedParameterCellModel = { text: definition ? catalogValueLabel(row.value, definition) : '—', ...(issue ? { notes: [definition ? 'Значение не соответствует текущей характеристике.' : 'Характеристика удалена.'] } : {}) };
    if (valueEditors.values.has(key)) value = valueEditors.values.get(key)!;
    const editLevel: NamedParameterCellModel = props.mode === 'definition' && !rowReadOnly && definition && field
      ? { mode: 'field', kind: 'choice', state: { mode: 'edit', label: `Где разрешено менять: ${definition.title}`, raw: row.editLevel, disabled: props.disabled, change: next => props.onChange(props.values.map(item => item.id === row.id ? { ...item, editLevel: next as CatalogAttributeOccurrence['editLevel'] } : item)) }, options: [{ key: 'Definition', label: 'Только в каталоге' }, { key: 'Character', label: 'Можно менять у персонажа' }] }
      : { text: row.editLevel === 'Character' ? 'Можно менять у персонажа' : 'Только в каталоге' };
    return { key, values: { attribute, value, editLevel }, tools };
  };
  const records = [...props.sourceValues.map(row => projectRow(row, true)), ...props.values.map(row => projectRow(row, false))];
  return { fields, records, hasInvalidInput };
}
