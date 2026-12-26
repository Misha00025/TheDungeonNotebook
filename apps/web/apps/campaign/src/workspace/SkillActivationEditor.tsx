import React, { useEffect, useRef, useState } from 'react';
import { useWorkspace } from './Workspace';
import type { DefinitionMetadata, FieldReference, FormulaContent, TemplateContentEnvelope, VirtualFieldsEnvelope } from './types';
import type { SkillActivation, SkillActivationModifier, SkillActivationReference } from './catalogTypes';
import { ApiError } from './Feedback';
import { Button, FieldSet, Select } from './CampaignSheetUI';
import FormulaParameterBindingControl from './FormulaParameterBindingControl';

type RefOption = { value: string; label: string; ref: SkillActivationReference };
type Props = {
  value: SkillActivation;
  onChange: (value: SkillActivation) => void;
  campaignId: number;
  disabled: boolean;
  onValidityChange: (invalid: boolean) => void;
  rowKeys?: string[];
  onModifierAdded?: () => void;
  onModifierRemoved?: (index: number) => void;
};
const encode = (ref: FieldReference) => `${ref.kind}:${ref.fieldId}`;
const parseRef = (value: string): SkillActivationReference | undefined => {
  const [kind, fieldId] = value.split(':');
  return fieldId && (kind === 'Base' || kind === 'Virtual') ? { kind, fieldId } : undefined;
};

const SkillActivationEditor: React.FC<Props> = ({ value, onChange, campaignId, disabled, onValidityChange, rowKeys, onModifierAdded, onModifierRemoved }) => {
  const { api, sessionKey } = useWorkspace();
  const [formulas, setFormulas] = useState<DefinitionMetadata[]>([]);
  const [template, setTemplate] = useState<TemplateContentEnvelope>();
  const [virtuals, setVirtuals] = useState<VirtualFieldsEnvelope>();
  const [loadError, setLoadError] = useState<unknown>();
  const [formulaContents, setFormulaContents] = useState<Record<string, FormulaContent>>({});
  const [formulaError, setFormulaError] = useState<unknown>();
  const [formulaLoading, setFormulaLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const validityRef = useRef(onValidityChange);
  validityRef.current = onValidityChange;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(undefined);
    Promise.all([api.listFormulas(campaignId), api.getTemplateContent(campaignId)])
      .then(async ([nextFormulas, nextTemplate]) => {
        const nextVirtuals = nextTemplate.data.virtualFields.length > 0
          ? { contentRevision: nextTemplate.contentRevision, virtualFields: nextTemplate.data.virtualFields }
          : await api.getTemplateVirtualFields(campaignId);
        if (!active) return;
        setFormulas(nextFormulas);
        setTemplate(nextTemplate);
        setVirtuals(nextVirtuals);
      })
      .catch(error => { if (active) setLoadError(error); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, campaignId, sessionKey]);

  const formulaIds = [...new Set(value.modifiers.map(modifier => modifier.formulaId).filter(Boolean))];
  useEffect(() => {
    let active = true;
    setFormulaContents({});
    setFormulaError(undefined);
    setFormulaLoading(formulaIds.length > 0);
    if (formulaIds.length === 0) return () => { active = false; };
    Promise.all(formulaIds.map(async id => [id, (await api.getFormulaContent(campaignId, id)).data] as const))
      .then(entries => { if (active) setFormulaContents(Object.fromEntries(entries)); }, error => { if (active) setFormulaError(error); })
      .finally(() => { if (active) setFormulaLoading(false); });
    return () => { active = false; };
  }, [api, campaignId, formulaIds.join('|')]);

  const allRefs: RefOption[] = [
    ...(template?.data.baseFields ?? []).map(field => ({ value: `Base:${field.id}`, label: `Базовое поле: ${field.title}`, ref: { kind: 'Base' as const, fieldId: field.id } })),
    ...(virtuals?.virtualFields ?? []).map(field => ({ value: `Virtual:${field.id}`, label: `Виртуальное поле: ${field.title}`, ref: { kind: 'Virtual' as const, fieldId: field.id } })),
  ];
  const refs = allRefs.filter((item, index) => allRefs.findIndex(other => other.value === item.value) === index);
  const targets = refs.filter(item => item.ref.kind === 'Virtual'
    || template?.data.baseFields.some(field => field.id === item.ref.fieldId && (field.valueType === 'Integer' || field.valueType === 'Number')));
  const updateModifier = (index: number, patch: Partial<SkillActivationModifier>) => onChange({
    ...value,
    modifiers: value.modifiers.map((modifier, itemIndex) => itemIndex === index ? { ...modifier, ...patch } : modifier),
  });
  const removeModifier = (index: number) => {
    onChange({ ...value, modifiers: value.modifiers.filter((_, itemIndex) => itemIndex !== index) });
    onModifierRemoved?.(index);
  };
  const addModifier = () => {
    onChange({ ...value, modifiers: [...value.modifiers, { target: { kind: 'Base', fieldId: '' }, operation: 'Add', formulaId: '', bindings: {} }] });
    onModifierAdded?.();
  };

  const invalid = loading || formulaLoading || Boolean(loadError || formulaError) || !template || !virtuals || value.modifiers.some((modifier, index) => {
    const targetValue = encode(modifier.target);
    const targetKnown = targets.some(option => option.value === targetValue);
    const formulaKnown = formulas.some(formula => formula.id === modifier.formulaId);
    const parameters = formulaContents[modifier.formulaId]?.parameters;
    const paramsKnown = parameters !== undefined
      && parameters.every(name => {
        const binding = modifier.bindings[name];
        return binding?.kind === 'Constant'
          ? Number.isFinite(Number(binding.value))
          : Boolean(binding) && refs.some(option => option.value === encode(binding as SkillActivationReference));
      })
      && Object.keys(modifier.bindings).every(name => parameters.includes(name));
    return !targetKnown || !formulaKnown || !paramsKnown;
  });
  useEffect(() => { validityRef.current(invalid); }, [invalid]);

  if (loading) return <p role="status">Загрузка полей и формул…</p>;
  if (loadError) return <><ApiError error={loadError} /><p role="alert">Список полей или опубликованных формул недоступен. Сохранение конфигурации активации невозможно.</p></>;
  return <>
    {formulaLoading && <p role="status">Загрузка параметров формулы…</p>}
    {formulaError && <><ApiError error={formulaError} /><p role="alert">Параметры формулы недоступны. Сохранение конфигурации активации невозможно.</p></>}
    {value.modifiers.map((modifier, index) => {
      const targetValue = modifier.target.fieldId ? encode(modifier.target) : '';
      const formulaParams = formulaContents[modifier.formulaId]?.parameters ?? [];
      const formulaKnown = formulas.some(formula => formula.id === modifier.formulaId);
      const targetKnown = targets.some(option => option.value === targetValue);
      return <FieldSet key={rowKeys?.[index] ?? `${index}:${modifier.formulaId}`} legend={`Модификатор ${index + 1}`}>
        <label>Целевое поле<Select variant="single-line" value={targetValue} disabled={disabled} onChange={event => {
          const next = parseRef(event.target.value);
          if (next) updateModifier(index, { target: next });
        }}><option value="">Выберите числовое поле</option>{targetValue && !targetKnown && <option value={targetValue}>Сохранённое недоступное поле</option>}{targets.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
        <label>Операция<Select variant="single-line" value={modifier.operation} disabled={disabled} onChange={event => updateModifier(index, { operation: event.target.value as 'Add' | 'Multiply' })}><option value="Add">Add</option><option value="Multiply">Multiply</option></Select></label>
        <label>Опубликованная формула<Select variant="single-line" value={formulaKnown ? modifier.formulaId : modifier.formulaId} disabled={disabled} onChange={event => updateModifier(index, { formulaId: event.target.value, bindings: {} })}><option value="">Выберите формулу</option>{modifier.formulaId && !formulaKnown && <option value={modifier.formulaId}>Сохранённая недоступная формула</option>}{formulas.map(formula => <option key={formula.id} value={formula.id}>{formula.name}</option>)}</Select></label>
        {formulaParams.map(name => {
          const binding = modifier.bindings[name];
          return <React.Fragment key={name}><FormulaParameterBindingControl label={`Параметр ${name}`} binding={binding} options={refs.map(option => ({ reference: option.ref, label: option.label }))} disabled={disabled} emptyLabel="Выберите источник" unknownLabel="Сохранённая недоступная связь" onChange={next => {
            const bindings = { ...modifier.bindings };
            if (next) bindings[name] = next; else delete bindings[name];
            updateModifier(index, { bindings });
          }} />
          </React.Fragment>;
        })}
        <Button type="button" disabled={disabled} onClick={() => removeModifier(index)}>Удалить модификатор</Button>
      </FieldSet>;
    })}
    <Button type="button" disabled={disabled} onClick={addModifier}>Добавить модификатор</Button>
    {invalid && !formulaError && <p role="alert">Исправьте недоступные или незаполненные поля, формулы и связи параметров.</p>}
  </>;
};

export default SkillActivationEditor;
