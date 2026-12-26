import { useEffect, useState } from 'react';
import type { NamedParameterCellModel } from '@tdn/shared';
import type { JsonValue } from './types';
import type { ValueInputField } from './ValueInput';
import { parseFieldValue, validateFieldValue } from './ValueInput';
import { stringifyJson } from './json';
import { catalogAttributeField, catalogValueLabel } from './catalogModel';

type NumericDraft = { binding: string; raw: string };

export type PreparedParameterValue = {
  key: string;
  field: ValueInputField;
  value: JsonValue;
  binding: string;
  label: string;
  disabled: boolean;
  onChange: (value: JsonValue) => void;
  onMultiChoice?: () => void;
  onInteraction?: () => void;
  multiChoiceLabel?: string;
  text: string;
  notes?: readonly string[];
};

export function usePreparedParameterValueEditors(rows: readonly PreparedParameterValue[]) {
  const [numericDrafts, setNumericDrafts] = useState<Record<string, NumericDraft>>({});
  const activeBindings = rows.map(row => [row.key, stringifyJson([row.binding, row.value])] as const);
  useEffect(() => {
    setNumericDrafts(current => {
      const active = new Map(activeBindings);
      const next = Object.fromEntries(Object.entries(current).filter(([key, draft]) => active.get(key) === draft.binding));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [activeBindings.map(([key, binding]) => `${key}:${binding}`).join('|')]);

  let hasInvalidInput = false;
  const values = new Map<string, NamedParameterCellModel>();
  for (const row of rows) {
    const { key, field, value, binding, label, disabled, onChange } = row;
    const valueBinding = stringifyJson([binding, value]);
    const validation = validateFieldValue(field, value);
    if (field.valueType === 'MultiChoice' && row.onMultiChoice) {
      values.set(key, { mode: 'command', label: row.multiChoiceLabel ?? label, text: row.text || 'Не выбрано', disabled, run: row.onMultiChoice, ...(row.notes ? { notes: row.notes } : {}) });
    } else if (field.valueType === 'Integer' || field.valueType === 'Number') {
      const raw = numericDrafts[key]?.binding === valueBinding ? numericDrafts[key].raw : String(value);
      const issue = validateFieldValue(field, value, raw);
      if (issue) hasInvalidInput = true;
      values.set(key, { mode: 'field', kind: 'number', inputMode: field.valueType === 'Integer' ? 'numeric' : 'decimal', state: {
        mode: 'edit', label, raw, disabled, validation: issue,
        change: nextRaw => {
          row.onInteraction?.();
          const nextIssue = validateFieldValue(field, value, nextRaw);
          if (nextIssue) {
            setNumericDrafts(current => ({ ...current, [key]: { binding: valueBinding, raw: nextRaw } }));
            return;
          }
          const nextValue = parseFieldValue(field, nextRaw);
          setNumericDrafts(current => ({ ...current, [key]: { binding: stringifyJson([binding, nextValue]), raw: nextRaw } }));
          onChange(nextValue);
        },
      } });
    } else if (field.valueType === 'Boolean') {
      values.set(key, { mode: 'field', kind: 'checked', state: { mode: 'edit', label, raw: value === true, disabled, validation, change: checked => onChange(checked) } });
    } else if (field.valueType === 'SingleChoice') {
      values.set(key, { mode: 'field', kind: 'choice', state: { mode: 'edit', label, raw: typeof value === 'string' ? value : '', disabled, validation, change: choice => onChange(choice) }, options: field.options.map(option => ({ key: option.optionKey, label: option.title })) });
    } else {
      values.set(key, { mode: 'field', kind: 'multiline', state: { mode: 'edit', label, raw: typeof value === 'string' ? value : '', disabled, validation, change: text => onChange(text) } });
    }
  }
  return { values, hasInvalidInput };
}

export type CatalogParameterValueRow = {
  key: string;
  row: import('./catalogTypes').CatalogAttributeOccurrence;
  definition: import('./catalogTypes').CatalogAttributeDefinition;
  allowed: boolean;
  disabled: boolean;
  onChange: (value: JsonValue) => void;
  onMultiChoice: () => void;
  multiChoiceLabel?: string;
};

export function useCatalogParameterValueEditors(rows: readonly CatalogParameterValueRow[]) {
  const prepared = usePreparedParameterValueEditors(rows.flatMap(({ key, row, definition, allowed, disabled, onChange, onMultiChoice, multiChoiceLabel }) => {
    const field = catalogAttributeField(definition);
    if (!allowed || !field) return [];
    return [{
      key, field, value: row.value, binding: stringifyJson([row.attributeId, row.editLevel, definition.typeKey, definition.options]),
      label: `Значение: ${definition.title}`, disabled, onChange, onMultiChoice, multiChoiceLabel,
      text: catalogValueLabel(row.value, definition),
    }];
  }));
  return prepared;
}
