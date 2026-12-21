import { useEffect, useId, useRef, useState } from 'react';
import { NumberInput } from '@tdn/shared';
import { Button, Field, Input, Select } from './CampaignSheetUI';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import type { CalendarDate, CalendarState } from './types';
import styles from './Calendar.module.css';

export type DateDraft = { year: string; month: string; day: string };
export const dateDraft = (date: CalendarDate): DateDraft => ({ year: String(date.year), month: String(date.month), day: String(date.day) });
export const positiveInt = (value: string): number | undefined => {
  if (!/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= 2_147_483_647 ? number : undefined;
};
export const toDate = (date: DateDraft): CalendarDate | undefined => {
  const year = positiveInt(date.year);
  const month = positiveInt(date.month);
  const day = positiveInt(date.day);
  return year && month && day ? { year, month, day } : undefined;
};

export function CalendarDatePicker({ value, onChange, campaignId, revision, choices = false, showErrors = false, disabled, onRevisionMismatch, onChoicesReady, onForbidden }: {
  value: DateDraft;
  onChange: (date: DateDraft) => void;
  campaignId?: number;
  revision?: CalendarState['revision'];
  choices?: boolean;
  showErrors?: boolean;
  disabled?: boolean;
  onRevisionMismatch?: () => void;
  onChoicesReady?: (ready: boolean, selectedMonthValid: boolean, revision?: string) => void;
  onForbidden?: () => void;
}) {
  const id = useId();
  const { api } = useWorkspace();
  const [monthNames, setMonthNames] = useState<string[] | undefined>(undefined);
  const [monthAttempt, setMonthAttempt] = useState(0);
  const mismatchRef = useRef(onRevisionMismatch);
  const readyRef = useRef(onChoicesReady);
  const forbiddenRef = useRef(onForbidden);
  mismatchRef.current = onRevisionMismatch;
  readyRef.current = onChoicesReady;
  forbiddenRef.current = onForbidden;
  const year = positiveInt(value.year);
  useEffect(() => {
    if (!choices || !campaignId || !year) { setMonthNames(undefined); return; }
    let active = true;
    setMonthNames(undefined);
    void api.getCalendarMonth(campaignId, year, 1).then(result => {
      if (!active) return;
      if (revision !== undefined && String(result.revision) !== String(revision)) {
        setMonthNames([]);
        mismatchRef.current?.();
        return;
      }
      setMonthNames(result.months);
    }).catch(reason => {
      if (!active) return;
      setMonthNames([]);
      if (reason instanceof CampaignApiError && reason.status === 403) forbiddenRef.current?.();
    });
    return () => { active = false; };
  }, [api, campaignId, choices, monthAttempt, revision, year]);
  const set = (key: keyof DateDraft, next: string) => onChange({ ...value, [key]: next });
  const rootRef = useRef<HTMLDivElement>(null);
  const yearError = showErrors && !positiveInt(value.year) ? 'Введите положительный год до 2 147 483 647.' : undefined;
  const parsedMonth = positiveInt(value.month);
  const monthError = showErrors && (!parsedMonth || Boolean(choices && monthNames?.length && (!monthNames[parsedMonth - 1]))) ? 'Укажите существующий положительный номер месяца для выбранного года.' : undefined;
  const dayError = showErrors && !positiveInt(value.day) ? 'Введите положительный день до 2 147 483 647.' : undefined;
  const monthOptions = (monthNames ?? []).map((name, index) => ({ value: String(index + 1), name }));
  const currentMonthExists = Boolean(parsedMonth && monthNames?.[parsedMonth - 1]);
  useEffect(() => {
    const ready = !choices || Boolean(monthNames?.length);
    readyRef.current?.(ready, !choices || Boolean(parsedMonth && monthNames?.[parsedMonth - 1]), choices && ready ? String(revision) : undefined);
  }, [choices, monthNames, parsedMonth, revision]);
  useEffect(() => {
    if (showErrors) rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [showErrors]);
  return <div ref={rootRef} className={styles.datePicker}>
    <Field label="Год" htmlFor={`${id}-year`} error={yearError}>{field => <NumberInput {...field} value={value.year} onValueChange={v => set('year', v)} disabled={disabled} />}</Field>
    {choices ? <Field label="Месяц" htmlFor={`${id}-month`} error={monthError}>
      {field => <Select {...field} value={value.month} onChange={e => set('month', e.target.value)} disabled={disabled || !monthNames?.length}>
        {!monthNames?.length && <option value={value.month}>{monthNames ? 'Месяцы недоступны' : 'Загрузка месяцев…'}</option>}
        {Boolean(monthNames?.length) && !currentMonthExists && <option value={value.month}>№ {value.month} — отсутствует в году</option>}
        {monthOptions.map(option => <option key={option.value} value={Number(option.value) === parsedMonth ? value.month : option.value}>{option.name}</option>)}
      </Select>}
    </Field> : <Field label="Месяц" htmlFor={`${id}-month`} error={monthError}>
      {field => <NumberInput {...field} value={value.month} onValueChange={v => set('month', v)} disabled={disabled} />}
    </Field>}
    {choices && monthNames?.length === 0 && <Button type="button" variant="secondary" disabled={disabled} onClick={() => setMonthAttempt(attempt => attempt + 1)}>Повторить загрузку месяцев</Button>}
    <Field label="День" htmlFor={`${id}-day`} error={dayError}>{field => <NumberInput {...field} value={value.day} onValueChange={v => set('day', v)} disabled={disabled} />}</Field>
  </div>;
}
