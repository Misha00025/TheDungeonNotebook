import React, { useId, useRef, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableCell, IconButton, Input, List, Textarea } from '@tdn/shared';
import type { ChoiceOption, FormulaParameterBinding, JsonValue, ValueType, VirtualFieldInput } from './types';
import { stringifyJson } from './json';
import { useWorkspace, useDirtyDraft } from './Workspace';
import { ApiError } from './Feedback';
import { ValueInput, validateFieldValue } from './ValueInput';
import { useResource } from './hooks';
import FormulaParameterBindingControl from './FormulaParameterBindingControl';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

type DialogProps = { label: string; disabled: boolean; onClose: () => void; targetKey?: string };
type DescriptionProps = DialogProps & { value: string; onApply: (value: string) => void };
type OptionsProps = DialogProps & { options: ChoiceOption[]; onApply: (options: ChoiceOption[]) => void };
type ChoiceField = { valueType: ValueType; options: ChoiceOption[] };
type ChoiceProps = DialogProps & { field: ChoiceField; value: JsonValue; onApply: (value: JsonValue) => void };
type TemplateFieldSource = { id: string; title: string; kind: 'Base' | 'Virtual' };
type VirtualLinksUpdate = Pick<VirtualFieldInput, 'bindings'>;
type VirtualLinksResult = { readonly formulaId: string; readonly update: VirtualLinksUpdate };
type LinksProps = DialogProps & {
  campaignId: number;
  field: VirtualFieldInput;
  sources: TemplateFieldSource[];
  onApply: (update: VirtualLinksUpdate) => void;
};

const differs = (left: unknown, right: unknown) => stringifyJson(left) !== stringifyJson(right);

function useTemplateDialogTarget(kind: string, requestedKey?: string) {
  const generatedKey = useId();
  const targetKey = requestedKey ?? JSON.stringify(['template-field-dialog', kind, generatedKey]);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const openingKey = useState(() => crypto.randomUUID())[0];
  return { targetKey, openingKey, isCurrent: () => currentTarget.current === targetKey };
}

function useDialogDirty(ownerPrefix: string, draft: unknown, initial: unknown) {
  const id = useId();
  useDirtyDraft(`${ownerPrefix}-${id}`, differs(draft, initial));
}

function DialogActions({ disabled, onApply, onClose }: { disabled: boolean; onApply: () => void; onClose: () => void }) {
  return <ActionRow style={{ gap: '0.5rem' }}><Button type="button" disabled={disabled} onClick={onApply}>Применить</Button><Button type="button" onClick={onClose}>Отмена</Button></ActionRow>;
}

export function TemplateDescriptionDialog({ label, value, disabled, onClose, onApply, targetKey: requestedTargetKey }: DescriptionProps) {
  const target = useTemplateDialogTarget('description', requestedTargetKey);
  const [draft, setDraft] = useState(value);
  useDialogDirty('template-description-dialog', draft, value);
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!target.isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const page = {
    descriptor: { key: target.targetKey, title: `Описание поля ${label}` },
    state: { label, value, draft, disabled },
    commands: { requestExit, onApply },
    requestExit,
    isCurrent: target.isCurrent,
    isResultValid: (result: string) => target.isCurrent() && !disabled && result === draft,
    resultless: false as const,
    body: (reportResult: (result: string) => void) => <>
      <Textarea variant="multiline" aria-label="Описание поля" rows={6} value={draft} disabled={disabled} onChange={event => setDraft(event.target.value)} />
      <DialogActions disabled={disabled} onApply={() => reportResult(draft)} onClose={() => { void requestExit('cancel'); }} />
    </>,
    continuation: onApply,
  };
  return <CampaignModalPage page={page} isOpen openingKey={`${target.targetKey}:${target.openingKey}`} title={`Описание поля ${label}`} />;
}

export function TemplateOptionsDialog({ label, options, disabled, onClose, onApply, targetKey: requestedTargetKey }: OptionsProps) {
  const target = useTemplateDialogTarget('options', requestedTargetKey);
  const [draft, setDraft] = useState(() => options.map(option => ({ ...option })));
  useDialogDirty('template-options-dialog', draft, options);
  const update = (index: number, patch: Partial<ChoiceOption>) => setDraft(current => current.map((option, itemIndex) => itemIndex === index ? { ...option, ...patch } : option));
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!target.isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const page = {
    descriptor: { key: target.targetKey, title: `Варианты поля ${label}` },
    state: { label, options, draft, disabled },
    commands: { requestExit, onApply },
    requestExit,
    isCurrent: target.isCurrent,
    isResultValid: (result: ChoiceOption[]) => target.isCurrent() && !disabled && stringifyJson(result) === stringifyJson(draft),
    resultless: false as const,
    body: (reportResult: (result: ChoiceOption[]) => void) => <>
      <DataTable aria-label={`Варианты поля ${label}`}>
        <thead><tr><DataTableCell as="th" scope="col" sizing="editor">Ключ</DataTableCell><DataTableCell as="th" scope="col" sizing="editor">Название</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
        <tbody>{draft.map((option, index) => <tr key={index}>
          <DataTableCell sizing="editor"><Input variant="embedded" aria-label={`Ключ варианта ${index + 1}`} value={option.optionKey} disabled={disabled} onChange={event => update(index, { optionKey: event.target.value })} /></DataTableCell>
          <DataTableCell sizing="editor"><Input variant="embedded" aria-label={`Название варианта ${index + 1}`} value={option.title} disabled={disabled} onChange={event => update(index, { title: event.target.value })} /></DataTableCell>
          <DataTableCell sizing="control"><IconButton size="small" icon="delete" variant="danger" title={`Удалить вариант ${index + 1}`} disabled={disabled} onClick={() => setDraft(current => current.filter((_, itemIndex) => itemIndex !== index))} /></DataTableCell>
        </tr>)}</tbody>
      </DataTable>
      <ActionRow style={{ gap: '0.5rem' }}><Button type="button" disabled={disabled} onClick={() => setDraft(current => [...current, { optionKey: '', title: '' }])}>Добавить вариант</Button></ActionRow>
      <DialogActions disabled={disabled} onApply={() => reportResult(draft.map(option => ({ ...option })))} onClose={() => { void requestExit('cancel'); }} />
    </>,
    continuation: onApply,
  };
  return <CampaignModalPage page={page} isOpen openingKey={`${target.targetKey}:${target.openingKey}`} title={`Варианты поля ${label}`} size="wide" />;
}

export function TemplateChoiceValueDialog({ label, field, value, disabled, onClose, onApply, targetKey: requestedTargetKey }: ChoiceProps) {
  const target = useTemplateDialogTarget('choice', requestedTargetKey);
  const [draft, setDraft] = useState(value);
  const [validationError, setValidationError] = useState(() => validateFieldValue(field, value));
  useDialogDirty('template-choice-value-dialog', draft, value);
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!target.isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const page = {
    descriptor: { key: target.targetKey, title: `Значения поля ${label}` },
    state: { label, field, value, draft, disabled, validationError },
    commands: { requestExit, onApply },
    requestExit,
    isCurrent: target.isCurrent,
    isResultValid: (result: JsonValue) => target.isCurrent() && !disabled && validateFieldValue(field, result) === undefined
      && stringifyJson(result) === stringifyJson(draft),
    resultless: false as const,
    body: (reportResult: (result: JsonValue) => void) => <>
      <ValueInput
        variant="single-line"
        field={field}
        value={draft}
        disabled={disabled}
        onChange={setDraft}
        onValidityChange={setValidationError}
        label={label}
      />
      <DialogActions disabled={disabled || Boolean(validationError)} onApply={() => reportResult(draft)} onClose={() => { void requestExit('cancel'); }} />
    </>,
    continuation: onApply,
  };
  return <CampaignModalPage page={page} isOpen openingKey={`${target.targetKey}:${target.openingKey}`} title={`Значения поля ${label}`} />;
}

export function TemplateVirtualLinksDialog({ label, campaignId, field, sources, disabled, onClose, onApply, targetKey: requestedTargetKey }: LinksProps) {
  const target = useTemplateDialogTarget('bindings', requestedTargetKey);
  const { api, sessionKey } = useWorkspace();
  const formulaId = field.formulaId;
  const resourceKey = `${sessionKey}:${campaignId}:${formulaId}:template-formula-bindings`;
  const formula = useResource(resourceKey, () => api.getFormulaContent(campaignId, formulaId), Boolean(formulaId));
  const [draft, setDraft] = useState<{ scope: string; bindings: VirtualFieldInput['bindings'] }>(() => ({ scope: resourceKey, bindings: { ...field.bindings } }));
  const currentBindings = draft.scope === resourceKey ? draft.bindings : field.bindings;
  const parameters = formula.data?.data?.parameters;
  useDialogDirty('template-virtual-links-dialog', currentBindings, field.bindings);

  const options = sources.map(source => ({ reference: { kind: source.kind, fieldId: source.id }, label: source.title }));
  const patchBinding = (name: string, reference?: FormulaParameterBinding) => setDraft(current => {
    const bindings = { ...(current.scope === resourceKey ? current.bindings : field.bindings) };
    if (reference) Object.defineProperty(bindings, name, { configurable: true, enumerable: true, writable: true, value: reference });
    else delete bindings[name];
    return { scope: resourceKey, bindings };
  });
  const ready = Boolean(formulaId) && !formula.loading && !formula.error && parameters !== undefined;
  const extras = ready ? Object.keys(currentBindings).some(name => !parameters.includes(name)) : false;
  const candidate = (): VirtualLinksUpdate | undefined => {
    if (!ready || !parameters) return;
    const bindings = Object.fromEntries(parameters.flatMap(name => Object.prototype.hasOwnProperty.call(currentBindings, name) ? [[name, currentBindings[name]]] : []));
    return { bindings };
  };
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!target.isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const page = {
    descriptor: { key: target.targetKey, title: `Связи поля ${label}` },
    state: { label, campaignId, field, sources, bindings: currentBindings, ready, disabled },
    commands: { requestExit, onApply },
    requestExit,
    isCurrent: target.isCurrent,
    isResultValid: (result: VirtualLinksResult) => target.isCurrent()
      && !disabled
      && ready
      && result.formulaId === formulaId
      && Object.keys(result.update.bindings).every(name => parameters?.includes(name)),
    resultless: false as const,
    body: (reportResult: (result: VirtualLinksResult) => void) => <>
      <List layout="vertical" stretch gap="small">
      {!formulaId && <p>Сначала выберите формулу в строке поля.</p>}
      {formula.loading && <p>Загрузка параметров формулы…</p>}
      {Boolean(formula.error) && <ApiError error={formula.error} onRetry={formula.reload} />}
      {ready && parameters?.length === 0 && <p>Формула не требует входных полей.</p>}
      {ready && extras && <p>Связи с параметрами, которых нет в формуле, будут убраны при применении.</p>}
      {ready && parameters && parameters.length > 0 && <DataTable aria-label="Привязки параметров">
        <thead><tr><DataTableCell as="th" scope="col" sizing="content">Параметр</DataTableCell><DataTableCell as="th" scope="col" sizing="editor">Источник</DataTableCell></tr></thead>
        <tbody>{parameters.map(name => {
          const reference = Object.prototype.hasOwnProperty.call(currentBindings, name) ? currentBindings[name] : undefined;
          return <tr key={name}>
            <DataTableCell as="th" scope="row" sizing="content">{name}</DataTableCell>
            <DataTableCell sizing="editor"><FormulaParameterBindingControl key={`${formulaId}:${name}`} label={`Параметр ${name}`} binding={reference} options={options} disabled={disabled} variant="embedded" emptyLabel="Не связан" unknownLabel="Недоступное поле" onChange={binding => patchBinding(name, binding)} /></DataTableCell>
          </tr>;
        })}</tbody>
      </DataTable>}
      <DialogActions disabled={disabled || !ready} onApply={() => {
        const update = candidate();
        if (update) reportResult({ formulaId, update });
      }} onClose={() => { void requestExit('cancel'); }} />
      </List>
    </>,
    continuation: (result: VirtualLinksResult) => onApply(result.update),
  };
  return <CampaignModalPage page={page} isOpen openingKey={`${target.targetKey}:${target.openingKey}`} title={`Связи поля ${label}`} size="compact" />;
}

export type { ChoiceField, DescriptionProps as TemplateDescriptionDialogProps, OptionsProps as TemplateOptionsDialogProps, ChoiceProps as TemplateChoiceValueDialogProps, LinksProps as TemplateVirtualLinksDialogProps, TemplateFieldSource, VirtualLinksUpdate };
