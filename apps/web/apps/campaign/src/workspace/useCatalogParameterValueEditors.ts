import { useEffect, useState } from 'react';
import type { NamedParameterCellModel } from '@tdn/shared';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import type { JsonValue } from './types';
import { catalogAttributeField, catalogAttributeIssue, catalogValueLabel } from './catalogModel';
import { parseFieldValue, validateFieldValue } from './ValueInput';
import { stringifyJson } from './json';

export type CatalogParameterValueRow = {
  key: string;
  row: CatalogAttributeOccurrence;
  definition: CatalogAttributeDefinition;
  allowed: boolean;
  disabled: boolean;
  onChange: (value: JsonValue) => void;
  onMultiChoice: () => void;
  multiChoiceLabel?: string;
};

type NumericDraft = { binding: string; raw: string };

export function useCatalogParameterValueEditors(rows: readonly CatalogParameterValueRow[]) {
  const [numericDrafts, setNumericDrafts] = useState<Record<string, NumericDraft>>({});
  const activeBindings = rows.flatMap(({ key, row, definition, allowed }) => {
    if (!allowed || (definition.typeKey !== 'integer' && definition.typeKey !== 'number')) return [];
    return [[key, stringifyJson([row.attributeId, row.editLevel, definition.typeKey, definition.options, row.value])] as const];
  });
  useEffect(() => {
    setNumericDrafts(current => {
      const active = new Map(activeBindings);
      const next = Object.fromEntries(Object.entries(current).filter(([key, draft]) => active.get(key) === draft.binding));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [activeBindings.map(([key, binding]) => `${key}:${binding}`).join('|')]);

  let hasInvalidInput = false;
  const values = new Map<string, NamedParameterCellModel>();
  for (const { key, row, definition, allowed, disabled, onChange, onMultiChoice, multiChoiceLabel } of rows) {
    const field = catalogAttributeField(definition);
    const issue = catalogAttributeIssue(definition, row);
    if (!allowed || !field) {
      values.set(key, { text: catalogValueLabel(row.value, definition), ...(issue ? { notes: [issue] } : {}) });
      continue;
    }
    if (definition.typeKey === 'multiChoice') {
      values.set(key, { mode: 'command', label: multiChoiceLabel ?? `Выбрать значения: ${definition.title}`, text: catalogValueLabel(row.value, definition) || 'Не выбрано', disabled, run: onMultiChoice });
    } else if (definition.typeKey === 'integer' || definition.typeKey === 'number') {
      const binding = stringifyJson([row.attributeId, row.editLevel, definition.typeKey, definition.options, row.value]);
      const raw = numericDrafts[key]?.binding === binding ? numericDrafts[key].raw : String(row.value);
      const validation = validateFieldValue(field, row.value, raw);
      if (validation) hasInvalidInput = true;
      values.set(key, { mode: 'field', kind: 'number', inputMode: definition.typeKey === 'integer' ? 'numeric' : 'decimal', state: {
        mode: 'edit', label: `Значение: ${definition.title}`, raw, disabled, validation,
        change: nextRaw => {
          const nextIssue = validateFieldValue(field, row.value, nextRaw);
          if (nextIssue) {
            setNumericDrafts(current => ({ ...current, [key]: { binding, raw: nextRaw } }));
            return;
          }
          const nextValue = parseFieldValue(field, nextRaw);
          const nextBinding = stringifyJson([row.attributeId, row.editLevel, definition.typeKey, definition.options, nextValue]);
          setNumericDrafts(current => ({ ...current, [key]: { binding: nextBinding, raw: nextRaw } }));
          onChange(nextValue);
        },
      } });
    } else if (definition.typeKey === 'boolean') {
      values.set(key, { mode: 'field', kind: 'checked', state: { mode: 'edit', label: `Значение: ${definition.title}`, raw: row.value === true, disabled, validation: issue, change: checked => onChange(checked) } });
    } else if (definition.typeKey === 'singleChoice') {
      values.set(key, { mode: 'field', kind: 'choice', state: { mode: 'edit', label: `Значение: ${definition.title}`, raw: typeof row.value === 'string' ? row.value : '', disabled, validation: issue, change: choice => onChange(choice) }, options: definition.options.map(option => ({ key: option.optionKey, label: option.title })) });
    } else {
      values.set(key, { mode: 'field', kind: 'multiline', state: { mode: 'edit', label: `Значение: ${definition.title}`, raw: typeof row.value === 'string' ? row.value : '', disabled, validation: issue, change: text => onChange(text) } });
    }
  }
  return { values, hasInvalidInput };
}
