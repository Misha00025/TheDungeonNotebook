import { useEffect, useRef, useState } from 'react';
import { EditableField } from '@tdn/shared';
import type { DocumentServiceField } from '@tdn/shared';
import { Button } from './CampaignSheetUI';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import type { CalendarDate, CalendarState } from './types';
import styles from './Calendar.module.css';

export type DateDraft = { year: string; month: string; day: string };
export type CalendarDateSelection = { date: DateDraft; choicesRevision: string; choicesKey: string };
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
export const calendarDateSelectionKey = (
  date: DateDraft,
  revision: CalendarState['revision'],
  parsedDate: CalendarDate | undefined = toDate(date),
): string | undefined => parsedDate ? `${parsedDate.year}:${parsedDate.month}:${String(revision)}` : undefined;

export function prepareCalendarDateFields(value: DateDraft, onChange: (date: DateDraft) => void, options?: {
  disabled?: boolean;
  showErrors?: boolean;
  months?: readonly string[];
  monthsLoading?: boolean;
}): Array<Extract<DocumentServiceField, { kind: 'number' | 'choice' }>> {
  const { disabled = false, showErrors = false, months, monthsLoading = false } = options ?? {};
  const parsedMonth = positiveInt(value.month);
  const monthExists = Boolean(parsedMonth && months?.[parsedMonth - 1]);
  const numberField = (key: keyof DateDraft, label: string, error: string) => ({
    key,
    kind: 'number' as const,
    label,
    inputMode: 'numeric' as const,
    value: {
      mode: 'edit' as const,
      label,
      raw: value[key],
      disabled,
      validation: showErrors && !positiveInt(value[key]) ? error : undefined,
      change: (raw: string) => onChange({ ...value, [key]: raw }),
    },
  });
  return [
    numberField('year', 'Год', 'Введите положительный год до 2 147 483 647.'),
    months
      ? {
          key: 'month',
          kind: 'choice' as const,
          label: 'Месяц',
          value: {
            mode: 'edit' as const,
            label: 'Месяц',
            raw: monthExists ? String(parsedMonth) : value.month,
            disabled: disabled || !months.length,
            validation: showErrors && (!parsedMonth || (months.length > 0 && !monthExists))
              ? 'Укажите существующий положительный номер месяца для выбранного года.'
              : undefined,
            change: (raw: string) => onChange({ ...value, month: raw }),
          },
          options: [
            ...(!months.length ? [{ key: value.month, label: monthsLoading ? 'Загрузка месяцев…' : 'Месяцы недоступны' }] : []),
            ...(months.length > 0 && !monthExists ? [{ key: value.month, label: `№ ${value.month} — отсутствует в году` }] : []),
            ...months.map((name, index) => ({ key: String(index + 1), label: name })),
          ],
        }
      : numberField('month', 'Месяц', 'Укажите положительный номер месяца.'),
    numberField('day', 'День', 'Введите положительный день до 2 147 483 647.'),
  ];
}

export function CalendarDatePicker({ value, onChange, campaignId, revision, choices = false, showErrors = false, disabled, onRevisionMismatch, onSelection, onForbidden }: {
  value: DateDraft;
  onChange: (date: DateDraft) => void;
  campaignId?: number;
  revision?: CalendarState['revision'];
  choices?: boolean;
  showErrors?: boolean;
  disabled?: boolean;
  onRevisionMismatch?: () => void;
  onSelection?: (selection: CalendarDateSelection | undefined) => void;
  onForbidden?: () => void;
}) {
  const { api } = useWorkspace();
  const [loadedMonths, setLoadedMonths] = useState<{ key: string; months: string[] }>();
  const [monthAttempt, setMonthAttempt] = useState(0);
  const mismatchRef = useRef(onRevisionMismatch);
  const selectionRef = useRef(onSelection);
  const forbiddenRef = useRef(onForbidden);
  mismatchRef.current = onRevisionMismatch;
  selectionRef.current = onSelection;
  forbiddenRef.current = onForbidden;
  const year = positiveInt(value.year);
  const queryKey = `${campaignId}:${year}:${String(revision)}:${monthAttempt}`;
  useEffect(() => {
    if (!choices || !campaignId || !year) return;
    let active = true;
    void api.getCalendarMonth(campaignId, year, 1).then(result => {
      if (!active) return;
      if (revision !== undefined && String(result.revision) !== String(revision)) {
        setLoadedMonths({ key: queryKey, months: [] });
        mismatchRef.current?.();
        return;
      }
      setLoadedMonths({ key: queryKey, months: result.months });
    }).catch(reason => {
      if (!active) return;
      setLoadedMonths({ key: queryKey, months: [] });
      if (reason instanceof CampaignApiError && reason.status === 403) forbiddenRef.current?.();
    });
    return () => { active = false; };
  }, [api, campaignId, choices, monthAttempt, queryKey, revision, year]);
  const rootRef = useRef<HTMLDivElement>(null);
  const monthNames = loadedMonths?.key === queryKey ? loadedMonths.months : undefined;
  const fields = prepareCalendarDateFields(value, onChange, {
    disabled,
    showErrors,
    months: choices ? monthNames ?? [] : undefined,
    monthsLoading: choices && monthNames === undefined,
  });
  const selected = toDate(value);
  const choicesKey = selected && revision !== undefined ? calendarDateSelectionKey(value, revision, selected) : undefined;
  const validSelection = choices && selected && revision !== undefined && choicesKey && monthNames?.[selected.month - 1]
    ? { date: value, choicesRevision: String(revision), choicesKey }
    : undefined;
  useEffect(() => { selectionRef.current?.(validSelection); }, [validSelection?.choicesKey, validSelection?.date.year, validSelection?.date.month, validSelection?.date.day]);
  useEffect(() => {
    if (showErrors) rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [showErrors]);
  return <div ref={rootRef} className={styles.datePicker}>
    {fields.map(field => field.kind === 'choice'
      ? <EditableField key={field.key} kind="choice" state={field.value} options={field.options} />
      : <EditableField key={field.key} kind="number" state={field.value} inputMode={field.inputMode} />)}
    {choices && monthNames?.length === 0 && <Button type="button" variant="secondary" disabled={disabled} onClick={() => setMonthAttempt(attempt => attempt + 1)}>Повторить загрузку месяцев</Button>}
  </div>;
}
