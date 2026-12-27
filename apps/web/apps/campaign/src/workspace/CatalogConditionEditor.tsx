import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HierarchicalParameters } from '@tdn/shared';
import type { HierarchicalParameterNode, NamedParameterCellModel, NamedParameterField, NamedParameterRecord, RecordMoveModel } from '@tdn/shared';
import type { CatalogAttributeDefinition, CatalogGroupCondition } from './catalogTypes';
import type { JsonValue } from './types';
import { catalogAttributeField, catalogValueLabel, createConditionLeaf } from './catalogModel';
import { stringifyJson } from './json';
import { validateFieldValue } from './ValueInput';
import { usePreparedParameterValueEditors } from './useCatalogParameterValueEditors';
import { fromCondition, toCondition, findConditionDraftNode, findConditionDraftParent, replaceConditionDraftNode, appendConditionDraftChild, removeConditionDraftChild, moveConditionBranch, canMoveConditionBranch } from './catalogConditionDraft';
import type { ConditionDraftNode } from './catalogConditionDraft';
import { TypedValueChoiceDialog } from './TypedValueChoiceDialog';
import { useDirtyDraft } from './Workspace';

type Operator = CatalogGroupCondition['operator'];
type LeafOperator = Extract<Operator, 'exists' | 'eq' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte'>;
const labels: Record<Operator | 'none', string> = {
  none: 'Без условия', all: 'Все условия', any: 'Любое условие', not: 'Не соответствует условию',
  exists: 'Атрибут существует', eq: 'Равно', contains: 'Содержит', gt: 'Больше', gte: 'Больше или равно', lt: 'Меньше', lte: 'Меньше или равно',
};
const leafOperators: LeafOperator[] = ['exists', 'eq', 'contains', 'gt', 'gte', 'lt', 'lte'];
const numericOperators = new Set<Operator>(['gt', 'gte', 'lt', 'lte']);
const compound = (operator: Operator) => operator === 'all' || operator === 'any' || operator === 'not';
const same = (left: CatalogGroupCondition | null, right: CatalogGroupCondition | null) => stringifyJson(left) === stringifyJson(right);
const makeNode = (operator: Operator, definition?: CatalogAttributeDefinition): CatalogGroupCondition =>
  compound(operator) ? { operator, children: [createConditionLeaf('eq')] } : createConditionLeaf(operator as LeafOperator, definition);
const keysFor = (node: ConditionDraftNode | null): Set<string> => {
  const keys = new Set<string>();
  const visit = (item?: ConditionDraftNode) => {
    if (!item) return;
    keys.add(item.key);
    item.children?.forEach(visit);
  };
  visit(node ?? undefined);
  return keys;
};

export type CatalogConditionEditorProps = {
  definitions: CatalogAttributeDefinition[];
  condition: CatalogGroupCondition | null;
  onChange: (condition: CatalogGroupCondition | null) => void;
  disabled?: boolean;
  onValidityChange?: (invalid: boolean) => void;
  onInteraction?: () => void;
};

type Choice = { key: string; openingKey: string; value: JsonValue; initial: JsonValue; attributeId: string; operator: Operator; typeKey: string; options: CatalogAttributeDefinition['options']; title: string };

export function useConditionEditorViewModel({
  definitions, condition, onChange, disabled = false, onValidityChange, onInteraction,
}: CatalogConditionEditorProps) {
  const [draft, setDraft] = useState<ConditionDraftNode | null>(() => condition ? fromCondition(condition, () => crypto.randomUUID()) : null);
  const [expanded, setExpanded] = useState<Set<string>>(() => keysFor(draft));
  const [choice, setChoice] = useState<Choice>();
  const draftRef = useRef(draft);
  const disabledRef = useRef(disabled);
  const choiceRef = useRef(choice);
  const emitted = useRef<string | undefined>(undefined);
  const validityCallback = useRef(onValidityChange);
  const interactionCallback = useRef(onInteraction);
  draftRef.current = draft;
  disabledRef.current = disabled;
  choiceRef.current = choice;
  validityCallback.current = onValidityChange;
  interactionCallback.current = onInteraction;
  const incoming = condition;
  const incomingSnapshot = stringifyJson(incoming);
  if (emitted.current !== undefined && emitted.current === incomingSnapshot) {
    emitted.current = undefined;
  } else if (draft && !same(toCondition(draft), incoming)) {
    const next = incoming ? fromCondition(incoming, () => crypto.randomUUID()) : null;
    draftRef.current = next;
    setDraft(next);
    setExpanded(keysFor(next));
    setChoice(undefined);
  } else if (!draft && incoming) {
    const next = fromCondition(incoming, () => crypto.randomUUID());
    draftRef.current = next;
    setDraft(next);
    setExpanded(keysFor(next));
  }
  const definitionById = useMemo(() => new Map(definitions.map(item => [item.id, item])), [definitions]);
  const report = (next: ConditionDraftNode | null) => {
    if (disabledRef.current) return;
    interactionCallback.current?.();
    draftRef.current = next;
    setDraft(next);
    const result = next ? toCondition(next) : null;
    emitted.current = stringifyJson(result);
    onChange(result);
  };
  const update = (key: string, value: CatalogGroupCondition) => {
    const current = draftRef.current;
    if (!current || disabledRef.current || !findConditionDraftNode(current, key)) return;
    if (compound(value.operator)) setExpanded(keys => new Set([...keys, key]));
    report(replaceConditionDraftNode(current, key, value, () => crypto.randomUUID()));
  };
  const invalidFor = (node: ConditionDraftNode): boolean => {
    const value = node.condition;
    if (compound(value.operator)) {
      const count = node.children?.length ?? 0;
      return (value.operator === 'not' ? count !== 1 : count < 1) || (node.children ?? []).some(invalidFor);
    }
    const definition = value.attributeId ? definitionById.get(value.attributeId) : undefined;
    const field = value.operator === 'contains' && definition?.typeKey === 'multiChoice'
      ? { valueType: 'SingleChoice' as const, options: definition.options }
      : catalogAttributeField(definition);
    const stale = !definition || (value.operator !== 'exists' && (!field || value.value === undefined || validateFieldValue(field, value.value) !== undefined))
      || (numericOperators.has(value.operator) && definition?.typeKey !== 'integer' && definition?.typeKey !== 'number');
    if (node.baseline && stringifyJson(value) === stringifyJson(node.baseline) && stale) return false;
    if (!definition) return true;
    if (value.operator === 'exists') return false;
    return !field || value.value === undefined || validateFieldValue(field, value.value) !== undefined
      || (numericOperators.has(value.operator) && definition.typeKey !== 'integer' && definition.typeKey !== 'number');
  };
  let invalid = Boolean(draft && invalidFor(draft));

  const all: ConditionDraftNode[] = [];
  const collect = (node?: ConditionDraftNode) => {
    if (!node) return;
    all.push(node);
    node.children?.forEach(collect);
  };
  collect(draft ?? undefined);
  const records = new Map<string, NamedParameterRecord>();
  const prepared = usePreparedParameterValueEditors(all.flatMap(node => {
    const value = node.condition;
    const definition = value.attributeId ? definitionById.get(value.attributeId) : undefined;
    if (compound(value.operator) || value.operator === 'exists' || !definition) return [];
    const field = value.operator === 'contains' && definition.typeKey === 'multiChoice'
      ? { valueType: 'SingleChoice' as const, options: definition.options }
      : catalogAttributeField(definition);
    if (!field || value.value === undefined || validateFieldValue(field, value.value) !== undefined) return [];
    const displayedValue = value.value ?? '';
    const binding = stringifyJson([node.key, value.operator, value.attributeId, definition.typeKey, definition.options]);
    const multi = value.operator !== 'contains' && definition.typeKey === 'multiChoice';
    return [{
      key: node.key, field, value: displayedValue, binding, label: `Значение: ${definition.title}`, disabled,
      text: catalogValueLabel(displayedValue, definition),
      onChange: (next: JsonValue) => {
        const latest = draftRef.current && findConditionDraftNode(draftRef.current, node.key);
        const latestDefinition = latest?.condition.attributeId ? definitionById.get(latest.condition.attributeId) : undefined;
        if (!latest || disabledRef.current || latest.condition.operator !== value.operator || latest.condition.attributeId !== value.attributeId
          || stringifyJson(latest.condition.value) !== stringifyJson(displayedValue)
          || latestDefinition?.typeKey !== definition.typeKey || stringifyJson(latestDefinition?.options) !== stringifyJson(definition.options)) return;
        update(node.key, { operator: value.operator, attributeId: definition.id, value: next });
      },
      ...(multi ? { onMultiChoice: () => {
        const latest = draftRef.current && findConditionDraftNode(draftRef.current, node.key);
        if (!latest || disabledRef.current || latest.condition.operator !== value.operator || latest.condition.attributeId !== value.attributeId) return;
        const currentValue = latest.condition.value ?? [];
         const next: Choice = { key: node.key, openingKey: crypto.randomUUID(), value: currentValue, initial: currentValue, attributeId: definition.id, operator: value.operator, typeKey: definition.typeKey, options: definition.options, title: definition.title };
        choiceRef.current = next;
        setChoice(next);
      }, onInteraction: () => interactionCallback.current?.(), multiChoiceLabel: 'Выбрать значения' } : { onInteraction: () => interactionCallback.current?.() }),
    }];
  }));
  invalid ||= prepared.hasInvalidInput;
  useEffect(() => { validityCallback.current?.(invalid); }, [invalid]);
  for (const node of all) {
    const value = node.condition;
    const definition = value.attributeId ? definitionById.get(value.attributeId) : undefined;
    const isGroup = compound(value.operator);
    const attributeChoices = value.operator === 'contains'
      ? definitions.filter(item => item.typeKey === 'string' || item.typeKey === 'multiChoice' || item.id === value.attributeId)
      : definitions;
    const eligible = attributeChoices.filter(item => !numericOperators.has(value.operator) || item.typeKey === 'integer' || item.typeKey === 'number' || item.id === value.attributeId);
    const ownInvalid = invalidFor(node);
    const conditionField = definition && (value.operator === 'contains' && definition.typeKey === 'multiChoice'
      ? { valueType: 'SingleChoice' as const, options: definition.options }
      : catalogAttributeField(definition));
    const stale = !isGroup && (!definition || (value.operator !== 'exists' && (!conditionField || value.value === undefined || validateFieldValue(conditionField, value.value) !== undefined))
      || (numericOperators.has(value.operator) && definition?.typeKey !== 'integer' && definition?.typeKey !== 'number'));
    const operator: NamedParameterCellModel = {
      mode: 'field', kind: 'choice',
      state: { mode: 'edit', label: node.key === draft?.key ? 'Условие включения' : 'Тип условия', raw: value.operator, disabled, change: next => {
        if (node.key === draft?.key && next === 'none') report(null);
        else update(node.key, makeNode(next as Operator, definition));
      } },
      options: [...(node.key === draft?.key ? [{ key: 'none', label: labels.none }] : []), ...leafOperators.map(op => ({ key: op, label: labels[op] })), ...(['all', 'any', 'not'] as Operator[]).map(op => ({ key: op, label: labels[op] }))],
    };
    const attribute: NamedParameterCellModel = isGroup ? { text: '—' } : {
      mode: 'field', kind: 'choice',
      state: { mode: 'edit', label: 'Атрибут', raw: value.attributeId ?? '', disabled, change: id => {
        const current = draftRef.current && findConditionDraftNode(draftRef.current, node.key);
        if (!current || disabledRef.current || current.condition.operator !== value.operator) return;
        if (!id) {
          update(node.key, { operator: value.operator });
          return;
        }
        const selected = definitionById.get(id);
        if (!selected || (value.operator === 'contains' && !['string', 'multiChoice'].includes(selected.typeKey)) || (numericOperators.has(value.operator) && !['integer', 'number'].includes(selected.typeKey))) return;
        update(node.key, createConditionLeaf(value.operator as LeafOperator, selected));
      } },
      options: [{ key: '', label: 'Выберите атрибут' }, ...eligible.map(item => ({ key: item.id, label: item.title }))],
    };
    const fieldKey = node.key;
    let cell: NamedParameterCellModel = isGroup ? { text: ownInvalid ? 'Добавьте условия.' : '—', ...(ownInvalid ? { notes: ['Добавьте условие.'] } : {}) } : value.operator === 'exists' ? { text: ownInvalid ? 'Выберите атрибут.' : '—', ...(ownInvalid ? { notes: ['Выберите атрибут.'] } : {}) } : prepared.values.get(fieldKey) ?? { text: value.value === undefined ? '—' : catalogValueLabel(value.value, definition), ...(ownInvalid ? { notes: ['Выберите атрибут и корректное значение условия.'] } : {}) };
    if (stale && node.baseline && stringifyJson(value) === stringifyJson(node.baseline)) {
      cell = { text: value.operator === 'exists' ? '—' : catalogValueLabel(value.value ?? '', definition), notes: ['Условие использует устаревшую или недоступную схему и сохранено без преобразования.'] };
    }
    const tools = [];
    if (isGroup && (value.operator !== 'not' || !(node.children?.length))) tools.push({ id: 'add', icon: 'add' as const, label: 'Добавить условие', disabled, onClick: () => {
      const latest = draftRef.current && findConditionDraftNode(draftRef.current, node.key);
      if (latest && !disabledRef.current && compound(latest.condition.operator) && (latest.condition.operator !== 'not' || !(latest.children?.length))) {
        setExpanded(keys => new Set([...keys, node.key]));
        report(appendConditionDraftChild(draftRef.current!, node.key, createConditionLeaf('eq'), () => crypto.randomUUID()));
      }
    } });
    if (node !== draft && findConditionDraftParent(draft!, node.key)) tools.push({ id: 'remove', icon: 'delete' as const, label: 'Удалить условие', variant: 'danger' as const, disabled: disabled || (findConditionDraftParent(draft!, node.key)?.condition.operator === 'not' && (findConditionDraftParent(draft!, node.key)?.children?.length ?? 0) <= 1), onClick: () => {
      const current = draftRef.current;
      if (current && !disabledRef.current && findConditionDraftParent(current, node.key)) report(removeConditionDraftChild(current, node.key));
    } });
    if (stale && definition && !disabled) tools.push({ id: 'refresh', icon: 'undo' as const, label: 'Обновить условие по текущей схеме', onClick: () => {
      const current = draftRef.current && findConditionDraftNode(draftRef.current, node.key);
      const latestDefinition = current?.condition.attributeId ? definitions.find(item => item.id === current.condition.attributeId) : undefined;
      if (current && latestDefinition && !disabledRef.current && current.condition.operator === value.operator && current.condition.attributeId === definition.id) update(node.key, createConditionLeaf(value.operator as LeafOperator, latestDefinition));
    } });
    records.set(node.key, { key: node.key, values: { operator, attribute, value: cell }, tools: tools.length ? tools : undefined });
  }

  const hierarchy = (node: ConditionDraftNode): HierarchicalParameterNode => ({
    record: records.get(node.key)!,
    children: node.children?.map(hierarchy),
    expansionLabel: 'группу',
  });
  const positionByKey = new Map<string, string>();
  const indexPositions = (node: ConditionDraftNode, position: string) => {
    positionByKey.set(node.key, position);
    node.children?.forEach((child, index) => indexPositions(child, position ? `${position}.${index + 1}` : `${index + 1}`));
  };
  if (draft) indexPositions(draft, '');
  const destinationLabel = (node: ConditionDraftNode) => {
    const position = positionByKey.get(node.key);
    const context = position ? `ветвь ${position}` : 'корень';
    const attribute = node.condition.attributeId ? `: ${definitionById.get(node.condition.attributeId)?.title ?? 'атрибут'}` : '';
    return `${labels[node.condition.operator]} — ${context}${attribute}`;
  };
  const moveRows = all.flatMap(source => {
    const targets = all.filter(target => canMoveConditionBranch(draft!, source.key, target.key)).map(target => ({ key: target.key, label: destinationLabel(target) }));
    return targets.length ? [{ key: source.key, handleLabel: `Переместить ${labels[source.condition.operator]}`, targets }] : [];
  });
  const move: RecordMoveModel = { rows: moveRows, disabled, move: (sourceKey, targetKey) => {
    const current = draftRef.current;
    if (!current || disabledRef.current || !canMoveConditionBranch(current, sourceKey, targetKey)) return;
    const next = moveConditionBranch(current, sourceKey, targetKey);
    if (next === current) return;
    const targetPath: string[] = [];
    const pathTo = (node: ConditionDraftNode, key: string, path: string[]): boolean => {
      if (node.key === key) { targetPath.push(...path); return true; }
      for (const child of node.children ?? []) if (pathTo(child, key, [...path, node.key])) return true;
      return false;
    };
    pathTo(next, targetKey, []);
    setExpanded(currentKeys => new Set([...currentKeys, ...targetPath, targetKey]));
    report(next);
  } };
  const toggle = (key: string) => setExpanded(current => {
    const next = new Set(current);
    next.has(key) ? next.delete(key) : next.add(key);
    return next;
  });
  const choiceCanApply = (openingKey: string) => {
    const opening = choiceRef.current;
    const current = opening && draftRef.current && findConditionDraftNode(draftRef.current, opening.key);
    const liveDefinition = current?.condition.attributeId ? definitionById.get(current.condition.attributeId) : undefined;
    return Boolean(opening?.openingKey === openingKey && !disabledRef.current && current
      && current.condition.operator === opening.operator && current.condition.attributeId === opening.attributeId
      && stringifyJson(current.condition.value) === stringifyJson(opening.initial)
      && liveDefinition?.typeKey === opening.typeKey && stringifyJson(liveDefinition.options) === stringifyJson(opening.options));
  };
  const choiceField = choice ? { valueType: 'MultiChoice' as const, options: choice.options } : undefined;
  const canApplyChoice = Boolean(choice && choiceField && choiceCanApply(choice.openingKey) && !validateFieldValue(choiceField, choice.value));
  useDirtyDraft(`catalog-condition-choice-${choice?.openingKey ?? 'closed'}`, Boolean(choice && stringifyJson(choice.value) !== stringifyJson(choice.initial)));
  const choiceDialog = choice ? <TypedValueChoiceDialog
    targetKey={`condition:${choice.key}`}
    openingKey={choice.openingKey}
    title={`Значения: ${choice.title}`}
    status={choiceCanApply(choice.openingKey) ? undefined : 'Схема атрибута изменилась или редактирование больше недоступно. Закройте диалог.'}
    choices={choice.options.map(option => ({ key: option.optionKey, label: option.title, selected: Array.isArray(choice.value) && choice.value.includes(option.optionKey), disabled: !choiceCanApply(choice.openingKey) }))}
    selectedKeys={Array.isArray(choice.value) ? choice.value.filter((key): key is string => typeof key === 'string') : []}
    canApply={canApplyChoice}
    isCurrent={() => choiceRef.current?.openingKey === choice.openingKey}
    isResultValid={keys => Boolean(choiceCanApply(choice.openingKey) && choiceField && !validateFieldValue(choiceField, keys as unknown as JsonValue))}
    onChange={(key, checked) => {
      if (!choiceCanApply(choice.openingKey)) return;
      setChoice(current => current?.openingKey === choice.openingKey ? { ...current, value: checked
      ? [...new Set([...(Array.isArray(current.value) ? current.value : []), key])]
      : (Array.isArray(current.value) ? current.value.filter(item => item !== key) : []) } : current);
    }}
    onApply={keys => {
      const current = draftRef.current && findConditionDraftNode(draftRef.current, choice.key);
      if (choiceCanApply(choice.openingKey) && choiceField && !validateFieldValue(choiceField, keys as unknown as JsonValue) && current) {
        update(choice.key, { operator: choice.operator, attributeId: choice.attributeId, value: [...keys] });
      }
      choiceRef.current = undefined;
      setChoice(undefined);
    }}
    onCancel={() => { choiceRef.current = undefined; setChoice(undefined); }}
  /> : null;
  return {
    invalid,
    view: draft ? <HierarchicalParameters
      ariaLabel="Условия группы"
      fields={[
        { key: 'operator', label: 'Условие', sizing: 'editor' },
        { key: 'attribute', label: 'Атрибут', sizing: 'editor' },
        { key: 'value', label: 'Значение', sizing: 'editor' },
      ] satisfies NamedParameterField[]}
      nodes={[hierarchy(draft)]}
      expandedKeys={expanded}
      onToggle={toggle}
      move={move}
    /> : <HierarchicalParameters
      ariaLabel="Условия группы"
      fields={[
        { key: 'operator', label: 'Условие', sizing: 'editor' },
        { key: 'attribute', label: 'Атрибут', sizing: 'editor' },
        { key: 'value', label: 'Значение', sizing: 'editor' },
      ]}
      nodes={[{ record: { key: 'empty', values: {
        operator: { mode: 'field', kind: 'choice', state: { mode: 'edit', label: 'Условие включения', raw: 'none', disabled, change: value => {
          if (value !== 'none') report(fromCondition(makeNode(value as Operator), () => crypto.randomUUID(), false));
        } }, options: [{ key: 'none', label: labels.none }, ...leafOperators.map(op => ({ key: op, label: labels[op] })), ...(['all', 'any', 'not'] as Operator[]).map(op => ({ key: op, label: labels[op] }))] },
        attribute: { text: '—' }, value: { text: '—' },
      } } }]}
      expandedKeys={expanded}
      onToggle={toggle}
    />,
    choiceDialog,
  };
}

export const CatalogConditionEditor: React.FC<CatalogConditionEditorProps> = props => {
  const model = useConditionEditorViewModel(props);
  return <>{model.view}{model.choiceDialog}</>;
};

export default CatalogConditionEditor;
