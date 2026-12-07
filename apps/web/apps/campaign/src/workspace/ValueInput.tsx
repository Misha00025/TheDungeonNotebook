import React, { useEffect, useRef, useState } from 'react';
import { isLosslessNumber, LosslessNumber } from 'lossless-json';
import type { ChoiceOption, JsonValue, ValueType } from './types';
import { displayValue } from './json';
import { Checkbox as BaseCheckbox, FieldFeedback, FieldSet, Input as BaseInput, Select as BaseSelect, SheetCheckbox, SheetInput, SheetSelect, SheetTextarea, Textarea as BaseTextarea } from './CampaignSheetUI';
import type { FormControlVariant } from '@tdn/shared';
import styles from './ValueInput.module.css';

type Field = { valueType: ValueType; options: ChoiceOption[] };
const intPattern = /^-?(?:0|[1-9]\d*)$/;
const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const rawNumber = (value: JsonValue) => typeof value === 'number' || isLosslessNumber(value) ? String(value) : '';
const isIntegerValue = (value: JsonValue) => typeof value === 'number' ? Number.isInteger(value) : isLosslessNumber(value) && intPattern.test(String(value));
const toExactInteger = (token: string): bigint | undefined => {
  if (!intPattern.test(token)) return undefined;
  const negative = token.startsWith('-');
  const digits = token.replace(/^-/, '').replace(/^0+(?=\d)/, '');
  return BigInt(`${negative ? '-' : ''}${digits}`);
};
export function parseFieldValue(field: Field, raw: string): JsonValue {
  if (field.valueType === 'String') return raw;
  if (field.valueType === 'Boolean') return raw === 'true';
  if (field.valueType === 'SingleChoice') return raw;
  if (field.valueType === 'MultiChoice') return raw ? raw.split('\u001f') : [];
  if (field.valueType === 'Integer' || field.valueType === 'Number') return new LosslessNumber(raw);
  return null;
}
export function validateFieldValue(field: Field, value: JsonValue, raw?: string): string | undefined {
  switch (field.valueType) {
    case 'Integer': {
      const token = raw ?? rawNumber(value);
      if (!intPattern.test(token)) return 'Введите целое число.';
      const integer = toExactInteger(token);
      if (integer === undefined) return 'Введите целое число.';
      if (integer < -9223372036854775808n || integer > 9223372036854775807n) return 'Значение вне диапазона int64.';
      return isIntegerValue(value) ? undefined : 'Введите целое число.';
    }
    case 'Number': {
      const token = raw ?? rawNumber(value);
      return numberPattern.test(token) && Number.isFinite(Number(token)) && (typeof value === 'number' || isLosslessNumber(value)) ? undefined : 'Введите конечное число.';
    }
    case 'String': return typeof value === 'string' ? undefined : 'Ожидается строка.';
    case 'Boolean': return typeof value === 'boolean' ? undefined : 'Ожидается логическое значение.';
    case 'SingleChoice': return typeof value === 'string' && field.options.some(option => option.optionKey === value) ? undefined : 'Выберите существующий вариант.';
    case 'MultiChoice': return Array.isArray(value) && value.every(item => typeof item === 'string' && field.options.some(option => option.optionKey === item)) && new Set(value).size === value.length ? undefined : 'Выберите существующие варианты без повторов.';
  }
}

export const ValueInput: React.FC<{ field: Field; value: JsonValue; onChange: (value: JsonValue) => void; onValidityChange?: (error: string | undefined) => void; disabled?: boolean; label?: string; compact?: boolean; inline?: boolean; controlledNumericDraft?: string; onRawChange?: (raw: string) => void; variant?: FormControlVariant; inlineNumeric?: boolean; numericPrefix?: string; onInlineNumericBlur?: () => void; inlineString?: boolean; onInlineStringBlur?: () => void; textMode?: 'single-line' | 'multiline'; validationPresentation?: 'default' | 'accessible'; validationMessage?: string; focusClassName?: string }> = ({ field, value, onChange, onValidityChange, disabled = false, label, compact = false, inline = false, controlledNumericDraft, onRawChange, variant, inlineNumeric = false, numericPrefix = '', onInlineNumericBlur, inlineString = false, onInlineStringBlur, textMode, validationPresentation = 'default', validationMessage, focusClassName }) => {
  const numeric = field.valueType === 'Integer' || field.valueType === 'Number';
  const Input = focusClassName ? SheetInput : BaseInput;
  const Select = focusClassName ? SheetSelect : BaseSelect;
  const Textarea = focusClassName ? SheetTextarea : BaseTextarea;
  const Checkbox = focusClassName ? SheetCheckbox : BaseCheckbox;
  const [inlineEditing, setInlineEditing] = useState(false);
  const cancelInlineCommit = useRef(false);
  const cancelStringCommit = useRef(false);
  const [localDraft, setLocalDraft] = useState(() => numeric ? rawNumber(value) : '');
  const draft = controlledNumericDraft ?? localDraft;
  const validityCallback = useRef(onValidityChange);
  validityCallback.current = onValidityChange;
  useEffect(() => { if (numeric && controlledNumericDraft === undefined) setLocalDraft(rawNumber(value)); }, [numeric, value, controlledNumericDraft]);
  const error = validateFieldValue(field, value, numeric ? draft : undefined);
  const accessibleError = validationPresentation === 'accessible' ? validationMessage : undefined;
  const feedbackError = validationPresentation === 'accessible' ? validationMessage : validationMessage ?? error;
  useEffect(() => { validityCallback.current?.(error); }, [error]);
  if (disabled && !inlineNumeric && !inlineString) return <FieldFeedback getError={() => feedbackError}>{feedback => <output ref={feedback.ref} className={textMode === 'single-line' && typeof value === 'string' && /[\r\n]/.test(value) ? styles.multilineValue : undefined} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']}>{displayValue(value)}</output>}</FieldFeedback>;
    if (field.valueType === 'String') {
      if (textMode) {
        const text = typeof value === 'string' ? value : '';
        if (textMode === 'single-line' && /[\r\n]/.test(text)) return <FieldFeedback getError={() => feedbackError}>{feedback => <output ref={feedback.ref} className={styles.multilineValue} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']}>{text}</output>}</FieldFeedback>;
          if (textMode === 'single-line') return <FieldFeedback getError={() => feedbackError}>{feedback => <Input ref={feedback.ref} type="text" variant={inlineString && focusClassName ? 'embedded' : variant} className={[focusClassName, accessibleError && !focusClassName ? styles.invalidControl : undefined].filter(Boolean).join(' ') || undefined} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} readOnly={inlineString && !inlineEditing} value={text} onFocus={() => { if (inlineString) setInlineEditing(true); }} onChange={event => onChange(event.target.value)} onKeyDown={event => {
          if (inlineString && !inline && event.key === 'Escape') { event.preventDefault(); cancelStringCommit.current = true; setInlineEditing(false); event.currentTarget.blur(); }
        }} onBlur={() => {
          if (!inlineString || inline) return;
          setInlineEditing(false);
          if (cancelStringCommit.current) cancelStringCommit.current = false;
          else onInlineStringBlur?.();
        }} />}</FieldFeedback>;
        return <FieldFeedback getError={() => feedbackError}>{feedback => <Textarea ref={feedback.ref} variant="multiline" rows={4} className={[focusClassName, accessibleError && !focusClassName ? styles.invalidControl : undefined].filter(Boolean).join(' ') || undefined} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} readOnly={inlineString && !inlineEditing} value={text} onFocus={() => { if (inlineString) setInlineEditing(true); }} onChange={event => onChange(event.target.value)} onKeyDown={event => {
          if (inlineString && !inline && event.key === 'Escape') { event.preventDefault(); cancelStringCommit.current = true; setInlineEditing(false); event.currentTarget.blur(); }
        }} onBlur={() => {
          if (!inlineString || inline) return;
          setInlineEditing(false);
          if (cancelStringCommit.current) cancelStringCommit.current = false;
          else onInlineStringBlur?.();
        }} />}</FieldFeedback>;
      }
      const textarea = <FieldFeedback getError={() => feedbackError}>{feedback => <Textarea ref={feedback.ref} variant={variant} className={[inline ? styles.inlineTextarea : undefined, inlineString ? styles.inlineControl : undefined, focusClassName, accessibleError && !focusClassName ? styles.invalidControl : undefined].filter(Boolean).join(' ')} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} rows={compact ? 1 : undefined} readOnly={inlineString && !inlineEditing} disabled={disabled} value={typeof value === 'string' ? value : ''} onFocus={() => { if (inlineString) setInlineEditing(true); }} onChange={event => onChange(event.target.value)} onKeyDown={event => {
        if (inlineString && !inline && event.key === 'Escape') { event.preventDefault(); cancelStringCommit.current = true; setInlineEditing(false); event.currentTarget.blur(); }
       }} onBlur={() => {
         if (!inlineString || inline) return;
         setInlineEditing(false);
         if (cancelStringCommit.current) cancelStringCommit.current = false;
         else onInlineStringBlur?.();
       }} />}</FieldFeedback>;
      return inlineString ? <div className={styles.inlineStringContainer}>{textarea}</div> : textarea;
    }
      if (field.valueType === 'Boolean') return <FieldFeedback getError={() => feedbackError}>{feedback => <Checkbox ref={feedback.ref} className={focusClassName} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} checked={value === true} onChange={event => onChange(event.target.checked)} />}</FieldFeedback>;
       if (field.valueType === 'SingleChoice') return <FieldFeedback getError={() => feedbackError}>{feedback => <Select ref={feedback.ref} className={[styles.choiceControl, inline ? styles.inlineChoice : '', focusClassName, accessibleError && !focusClassName ? styles.invalidControl : ''].filter(Boolean).join(' ')} variant={variant} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} value={typeof value === 'string' ? value : ''} onChange={event => onChange(event.target.value)}><option value="">{validationPresentation === 'accessible' ? '' : 'Выберите вариант'}</option>{field.options.map(option => <option key={option.optionKey} value={option.optionKey}>{option.title}</option>)}</Select>}</FieldFeedback>;
   if (field.valueType === 'MultiChoice') {
     const selected = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
        return <FieldFeedback getError={() => feedbackError}>{feedback => <FieldSet ref={feedback.ref} legend={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} className={inline ? styles.compactChoices : undefined}>{field.options.map(option => <label key={option.optionKey}><Checkbox checked={selected.includes(option.optionKey)} onChange={event => onChange(event.target.checked ? [...new Set([...selected, option.optionKey])] : selected.filter(item => item !== option.optionKey))} />{option.title}</label>)}</FieldSet>}</FieldFeedback>;
   }
     const shownNumeric = inlineNumeric && !inlineEditing ? rawNumber(value) : draft;
      return <div className={inline ? styles.compactNumeric : undefined}>{inlineNumeric && numericPrefix && !shownNumeric.startsWith('-') && <span className={styles.numericPrefix} aria-hidden="true">{numericPrefix}</span>}<FieldFeedback getError={() => feedbackError}>{feedback => <Input ref={feedback.ref} className={[inlineNumeric ? styles.inlineControl : '', focusClassName, accessibleError && !focusClassName ? styles.invalidControl : ''].filter(Boolean).join(' ')} variant={variant} aria-label={label} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} inputMode="decimal" disabled={disabled} readOnly={inlineNumeric && !inlineEditing} value={shownNumeric} onFocus={() => {
      if (!inlineNumeric || inlineEditing) return;
      setInlineEditing(true);
    }} onChange={event => { const next = event.target.value; if (controlledNumericDraft === undefined) setLocalDraft(next); onRawChange?.(next); try { const parsed = parseFieldValue(field, next); const issue = validateFieldValue(field, parsed, next); validityCallback.current?.(issue); if (!issue) onChange(parsed); } catch { validityCallback.current?.(field.valueType === 'Integer' ? 'Введите целое число.' : 'Введите конечное число.'); } }} onKeyDown={event => {
      if (inlineNumeric && !inline && event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
      if (inlineNumeric && !inline && event.key === 'Escape') { event.preventDefault(); cancelInlineCommit.current = true; setInlineEditing(false); event.currentTarget.blur(); }
     }} onBlur={() => {
      if (!inlineNumeric || inline) return;
      setInlineEditing(false);
      if (cancelInlineCommit.current) cancelInlineCommit.current = false;
       else onInlineNumericBlur?.();
       }} />}</FieldFeedback></div>;
};
