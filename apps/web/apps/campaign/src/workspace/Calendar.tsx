import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, Checkbox, ConfirmationDialog, DragHandle, Field, Input, NumberInput, Select, StatePanel } from '@tdn/shared';
import { CampaignApiError } from './api';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useConfirmation } from './useConfirmation';
import type { CalendarDate, CalendarMonthView, CalendarRules, CalendarState } from './types';
import type { WorkspaceMode } from './WorkspacePageRequest';
import styles from './Calendar.module.css';

type Props = { campaignId: number; mode: WorkspaceMode; canWrite: boolean; permissionsLoading: boolean; onForbidden: () => void };
const sameRevision = (a: CalendarState, b: CalendarMonthView) => String(a.revision) === String(b.revision);
const dateText = (date: CalendarDate) => `${date.day}.${date.month}.${date.year}`;
type DateDraft = { year: string; month: string; day: string };
type MonthDraft = { name: string; ordinaryDays: string; leapDays: string; leapOnly: boolean };
type RulesDraft = {
  weekdays: string[];
  months: MonthDraft[];
  cycleEnabled: boolean;
  leapCycle: { firstYear: string; interval: string };
  anchor: { date: DateDraft; weekday: string };
};
const dateDraft = (date: CalendarDate): DateDraft => ({ year: String(date.year), month: String(date.month), day: String(date.day) });
const toDate = (date: DateDraft): CalendarDate | undefined => {
  const year = positiveInt(date.year);
  const month = positiveInt(date.month);
  const day = positiveInt(date.day);
  return year && month && day ? { year, month, day } : undefined;
};
const positiveInt = (value: string): number | undefined => {
  if (!/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= 2_147_483_647 ? number : undefined;
};
const signedInt32 = (value: string): number | undefined => {
  if (!/^[+-]?\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isInteger(number) && number >= -2_147_483_648 && number <= 2_147_483_647 ? number : undefined;
};
const reorder = <T,>(items: readonly T[], from: number, to: number): T[] => {
  const result = [...items];
  if (from < 0 || from >= result.length || to < 0 || to >= result.length) return result;
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
};
const parseDragPayload = (raw: string): { list: 'weekdays' | 'months'; index: number } | undefined => {
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return undefined; }
  if (!payload || typeof payload !== 'object' || !('list' in payload) || !('index' in payload)) return undefined;
  const { list, index } = payload;
  if ((list !== 'weekdays' && list !== 'months') || typeof index !== 'number' || !Number.isInteger(index)) return undefined;
  return { list, index };
};
const toRulesDraft = (rules: CalendarRules): RulesDraft => ({
  weekdays: [...rules.weekdays],
  months: rules.months.map(month => ({
    name: month.name,
    ordinaryDays: month.ordinaryDays === null ? '' : String(month.ordinaryDays),
    leapDays: month.leapDays === null ? '' : String(month.leapDays),
    leapOnly: month.ordinaryDays === null,
  })),
  cycleEnabled: Boolean(rules.leapCycle),
  leapCycle: rules.leapCycle ? { firstYear: String(rules.leapCycle.firstYear), interval: String(rules.leapCycle.interval) } : { firstYear: '', interval: '' },
  anchor: { date: dateDraft(rules.anchor.date), weekday: String(rules.anchor.weekday) },
});
const toRules = (draft: RulesDraft): CalendarRules | undefined => {
  const anchorDate = toDate(draft.anchor.date);
  const weekday = positiveInt(draft.anchor.weekday);
  const months: CalendarRules['months'] = [];
  for (const month of draft.months) {
    const leapDays = month.leapDays === '' ? null : positiveInt(month.leapDays);
    const ordinaryDays = month.leapOnly ? null : month.ordinaryDays === '' ? undefined : positiveInt(month.ordinaryDays);
    if (!month.name.trim() || leapDays === undefined || ordinaryDays === undefined
      || (month.leapOnly && !draft.cycleEnabled) || (leapDays !== null && !draft.cycleEnabled)) return undefined;
    if (month.leapOnly && leapDays === null) return undefined;
    months.push({ name: month.name.trim(), ordinaryDays, leapDays });
  }
  if (!anchorDate || !weekday || weekday > draft.weekdays.length || !draft.weekdays.length
    || draft.weekdays.some(day => !day.trim())
    || !months.length || !months.some(month => month.ordinaryDays !== null)) return undefined;
  let leapCycle: CalendarRules['leapCycle'] = null;
  if (draft.cycleEnabled) {
    const firstYear = positiveInt(draft.leapCycle.firstYear);
    const interval = positiveInt(draft.leapCycle.interval);
    if (!firstYear || !interval) return undefined;
    leapCycle = { firstYear, interval };
  }
  return {
    weekdays: draft.weekdays.map(day => day.trim()),
    months,
    leapCycle,
    anchor: { date: anchorDate, weekday },
  };
};
const emptyRules = (): CalendarRules => ({
  weekdays: ['День недели'],
  months: [{ name: 'Месяц', ordinaryDays: 30, leapDays: null }],
  leapCycle: null,
  anchor: { date: { year: 1, month: 1, day: 1 }, weekday: 1 },
});

export function CalendarPage({ campaignId, mode, canWrite, permissionsLoading, onForbidden }: Props) {
  const { api, sessionKey } = useWorkspace();
  const [state, setState] = useState<CalendarState | null | undefined>(undefined);
  const [viewed, setViewed] = useState<{ year: number; month: number } | undefined>(undefined);
  const [view, setView] = useState<CalendarMonthView | undefined>(undefined);
  const [monthAttempt, setMonthAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(undefined);
  const [editor, setEditor] = useState(false);
  const [draft, setDraft] = useState<RulesDraft | undefined>(undefined);
  const [initial, setInitial] = useState<DateDraft>({ year: '1', month: '1', day: '1' });
  const [exact, setExact] = useState<DateDraft | undefined>(undefined);
  const [exactSubmitted, setExactSubmitted] = useState(false);
  const [editorSubmitted, setEditorSubmitted] = useState(false);
  const [exactMonthsReady, setExactMonthsReady] = useState(false);
  const [exactMonthValid, setExactMonthValid] = useState(false);
  const [exactChoicesRevision, setExactChoicesRevision] = useState<string | undefined>(undefined);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftStart, setShiftStart] = useState<CalendarState | undefined>(undefined);
  const [shiftDays, setShiftDays] = useState('');
  const [shiftSubmitted, setShiftSubmitted] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reconcile, setReconcile] = useState(false);
  const [reconcileKind, setReconcileKind] = useState<'conflict' | 'unknown' | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [writeCode, setWriteCode] = useState('');
  const confirmation = useConfirmation();
  const draftBaseline = useRef('');
  const exactBaseline = useRef<string | undefined>(undefined);
  const shiftLock = useRef(false);
  const shiftBaseline = useRef('');
  const pendingScrollRevision = useRef<string | undefined>(undefined);
  const todayCellRef = useRef<HTMLDivElement | null>(null);
  const campaignRef = useRef(campaignId);
  campaignRef.current = campaignId;
  const requestId = useRef(0);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; requestId.current++; }; }, []);

  const load = async (targetCampaign = campaignId, preserveView = false, retry = 0): Promise<boolean> => {
    const id = ++requestId.current;
    setLoading(true); setError(undefined);
    try {
      const result = await api.getCalendar(targetCampaign);
      const saved = result.calendar;
      let nextView = saved ? { year: saved.currentDate.year, month: saved.currentDate.month } : undefined;
      if (saved && preserveView && viewed) {
        const choices = await api.getCalendarMonth(targetCampaign, viewed.year, 1);
        if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
        if (!sameRevision(saved, choices)) {
          if (retry < 2) return await load(targetCampaign, true, retry + 1);
          setError(new Error('Calendar changed while it was being reread.'));
          setLoading(false);
          return false;
        }
        nextView = {
          year: viewed.year,
          month: viewed.month <= choices.months.length ? viewed.month : 1,
        };
      }
      if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
      setState(saved);
      setView(undefined);
      setViewed(nextView);
      if (saved && (!exact || JSON.stringify(exact) === exactBaseline.current)) {
        const savedDateDraft = dateDraft(saved.currentDate);
        setExact(savedDateDraft);
        exactBaseline.current = JSON.stringify(savedDateDraft);
        setExactSubmitted(false);
      } else if (!saved) {
        exactBaseline.current = undefined;
      }
      setLoading(false);
      return true;
    } catch (reason) {
      if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
      setError(reason); setLoading(false);
      if (reason instanceof CampaignApiError && reason.status === 403) onForbidden();
      return false;
    }
  };
  useEffect(() => {
    setState(undefined); setViewed(undefined); setView(undefined); setError(undefined); exactBaseline.current = undefined;
    setEditor(false); setDraft(undefined); setExact(undefined);
    void load();
  }, [campaignId, sessionKey]);
  useEffect(() => {
    if (!state || !viewed) { setView(undefined); return; }
    const id = ++requestId.current;
    const campaign = campaignId;
    const coordinates = viewed;
    setView(undefined);
    setError(undefined);
    void api.getCalendarMonth(campaign, coordinates.year, coordinates.month).then(result => {
      if (!active.current || requestId.current !== id || campaign !== campaignRef.current) return;
      setView(result);
      setLoading(false);
      if (state && !sameRevision(state, result)) void load(campaign, true);
    }).catch(reason => {
      if (!active.current || requestId.current !== id || campaign !== campaignRef.current) return;
      setError(reason); setLoading(false);
      if (reason instanceof CampaignApiError && reason.status === 403) onForbidden();
    });
  }, [api, campaignId, monthAttempt, onForbidden, state, viewed]);
  useEffect(() => {
    if (shiftOpen) setShiftStart(state ?? undefined);
  }, [shiftOpen, state]);
  useEffect(() => {
    if (!pendingScrollRevision.current || !state || !view || !viewed
      || !sameRevision(state, view) || view.year !== viewed.year || view.month !== viewed.month
      || String(state.revision) !== pendingScrollRevision.current
      || state.currentDate.year !== view.year || state.currentDate.month !== view.month) return;
    todayCellRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    pendingScrollRevision.current = undefined;
  }, [state, view, viewed]);
  const draftDirty = editor && Boolean(draft) && JSON.stringify({ draft, initial }) !== draftBaseline.current;
  const exactDraftDirty = Boolean(state && exact && exactBaseline.current && JSON.stringify(exact) !== exactBaseline.current);
  const shiftDraftDirty = shiftOpen && shiftDays !== shiftBaseline.current;
  const clearDirty = useDirtyDraft(`calendar-${sessionKey}:${campaignId}`, draftDirty || exactDraftDirty || shiftDraftDirty);

  const refreshAfterWrite = (saved: CalendarState, scrollToday = false) => {
    setState(saved); setEditor(false); setDraft(undefined); setReconcile(false); setReconcileKind(undefined); setWriteCode(''); clearDirty();
    setShiftOpen(false); setShiftStart(undefined); setShiftDays(''); setShiftSubmitted(false); shiftBaseline.current = '';
    const savedDateDraft = dateDraft(saved.currentDate);
    setExact(savedDateDraft); exactBaseline.current = JSON.stringify(savedDateDraft); setExactSubmitted(false);
    setViewed({ year: saved.currentDate.year, month: saved.currentDate.month });
    if (scrollToday) pendingScrollRevision.current = String(saved.revision);
  };
  const writeError = (reason: unknown) => {
    const e = reason instanceof CampaignApiError ? reason : undefined;
    setWriteCode(e?.problem.code ?? '');
    if (e?.status === 403) onForbidden();
    if (e?.status === 409 || e?.unknownOutcome) {
      setReconcile(true);
      setReconcileKind(e?.status === 409 ? 'conflict' : 'unknown');
    }
    setMessage(e?.problem.detail || 'Не удалось сохранить календарь.');
  };
  const readFresh = async () => {
    setBusy(true);
    try {
      if (await load(campaignId, true)) {
        setReconcile(false); setReconcileKind(undefined); setMessage('Состояние перечитано. Проверьте черновик перед повторной отправкой.');
      } else {
        setMessage('Не удалось перечитать календарь. Запись остаётся заблокирована; повторите только перечитывание.');
      }
    } finally { setBusy(false); }
  };
  const editable = mode === 'gm' && canWrite && !permissionsLoading;
  const cancelShift = () => {
    if (busy) return;
    const finish = () => {
      setShiftOpen(false); setShiftStart(undefined); setShiftDays('');
      shiftBaseline.current = ''; setShiftSubmitted(false); setMessage('');
    };
    if (shiftDraftDirty) confirmation.confirm({
      title: 'Отказаться от сдвига?',
      message: 'Отказаться от черновика сдвига даты?',
      confirmLabel: 'Отказаться',
      onConfirm: finish,
    });
    else finish();
  };
  const saveRules = async () => {
    if (!editable || !draft || busy) return;
    const rules = toRules(draft);
    const currentDate = toDate(initial);
    setEditorSubmitted(true);
    if (!rules || (!state && !currentDate)) {
      setMessage('Проверьте обязательные поля и введите положительные целые числа в допустимом диапазоне.');
      return;
    }
    setBusy(true); setMessage('');
    try {
      let saved: CalendarState;
      if (state) saved = await api.putCalendar(campaignId, { expectedRevision: state.revision, rules });
      else if (currentDate) saved = await api.createCalendar(campaignId, { rules, currentDate });
      else return;
      if (!active.current || campaignRef.current !== campaignId) return;
      refreshAfterWrite(saved);
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason); }
    finally { setBusy(false); }
  };
  const setToday = async () => {
    setExactSubmitted(true);
    const currentDate = exact && toDate(exact);
    if (!state || !currentDate || !exactMonthsReady || !exactMonthValid || exactChoicesRevision !== String(state.revision) || !editable || busy) {
      if (editable && exact && !toDate(exact)) setMessage('Введите положительные целые координаты даты в допустимом диапазоне.');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const saved = await api.putCalendarDate(campaignId, { expectedRevision: state.revision, currentDate });
      if (active.current && campaignRef.current === campaignId) refreshAfterWrite(saved);
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason); }
    finally { setBusy(false); }
  };
  const submitShift = async (rawDays: string) => {
    if (!editable || !state || busy || reconcile || shiftLock.current) return;
    setShiftSubmitted(true);
    const days = signedInt32(rawDays);
    if (days === undefined) {
      setMessage('Введите целое число от −2 147 483 648 до 2 147 483 647.');
      return;
    }
    shiftLock.current = true;
    setBusy(true); setMessage('');
    try {
      const saved = await api.shiftCalendarDays(campaignId, {
        expectedRevision: state.revision,
        command: 'shift',
        days,
      });
      if (active.current && campaignRef.current === campaignId) refreshAfterWrite(saved, true);
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason); }
    finally { shiftLock.current = false; setBusy(false); }
  };
  const deleteCalendar = async () => {
    if (!state || !editable || busy) return;
    setPendingDelete(false); setBusy(true);
    try {
      await api.deleteCalendar(campaignId, state.revision);
      if (active.current && campaignRef.current === campaignId) { clearDirty(); setState(null); setView(undefined); setViewed(undefined); setEditor(false); setDraft(undefined); setExact(undefined); exactBaseline.current = undefined; }
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason); }
    finally { setBusy(false); }
  };

  if (loading && state === undefined) return <StatePanel kind="loading">Загрузка календаря…</StatePanel>;
  if (error && state === undefined) return <StatePanel kind="error" title={error instanceof CampaignApiError && error.status === 403 ? 'Нет доступа к календарю.' : 'Календарь недоступен.'}><Button type="button" onClick={() => void load()}>Повторить</Button></StatePanel>;
  const cancelEditor = () => {
    if (busy) return;
    const finish = () => { setEditor(false); setDraft(undefined); clearDirty(); };
    if (draftDirty) confirmation.confirm({
      title: 'Отказаться от черновика календаря?',
      message: 'Отказаться от несохранённых изменений календаря?',
      confirmLabel: 'Отказаться',
      onConfirm: finish,
    });
    else finish();
  };
  if (editor) return <>
    <CalendarEditor
    initial={initial}
    state={state ?? null}
    value={draft ?? toRulesDraft(state?.rules ?? emptyRules())}
    disabled={!editable || busy || reconcile}
    busy={busy}
    onChange={rules => { setDraft(rules); setMessage(''); setWriteCode(''); }}
    onInitialChange={date => { setInitial(date); setMessage(''); setWriteCode(''); }}
    onCancel={cancelEditor}
    onSave={() => void saveRules()}
    onDelete={() => setPendingDelete(true)}
    message={message}
    showErrors={editorSubmitted}
    reconcile={reconcile}
    reconcileKind={reconcileKind}
    onReadFresh={() => void readFresh()}
    writeCode={writeCode}
  />
  {confirmation.dialog}
  <ConfirmationDialog isOpen={pendingDelete} title="Удалить календарь?" confirmLabel="Удалить календарь" disabled={busy} onConfirm={() => void deleteCalendar()} onCancel={() => setPendingDelete(false)}>
    Будут удалены правила календаря и текущая дата.{draftDirty && ' Изменённый черновик также будет потерян.'}
  </ConfirmationDialog>
  </>;
  if (!state) return <section><h1>Календарь</h1><p>Календарь не настроен.</p>{editable && <Button type="button" onClick={() => {
    const rules = toRulesDraft(emptyRules());
    const date = { year: '1', month: '1', day: '1' };
    setDraft(rules); setInitial(date); setEditorSubmitted(false); draftBaseline.current = JSON.stringify({ draft: rules, initial: date }); setMessage(''); setEditor(true);
  }}>Настроить календарь</Button>}</section>;
  const validView = view && sameRevision(state, view) && view.year === viewed?.year && view.month === viewed?.month;
  const choose = (coordinate: { year: number; month: number } | null) => {
    if (coordinate) setViewed(coordinate);
  };
  const changeYear = (year: number) => choose({ year, month: 1 });
  const move = (coordinate: { year: number; month: number } | null) => choose(coordinate);
  const displayMonth = viewed?.month ?? 1;
  const weekday = state.rules.weekdays[state.currentWeekday - 1] ?? '';
  const exactDirty = exactDraftDirty;
  return <section className={styles.page} aria-busy={busy || loading || undefined}>
    <header className={styles.header}><h1>Календарь</h1>{editable && <Button type="button" onClick={() => {
      const rules = toRulesDraft(state.rules);
      const date = { year: '1', month: '1', day: '1' };
      setDraft(rules); setInitial(date); setEditorSubmitted(false); draftBaseline.current = JSON.stringify({ draft: rules, initial: date }); setMessage(''); setEditor(true);
    }}>Настройки</Button>}</header>
    {busy && <p role="status">Выполняется запрос к календарю…</p>}
    <p>{reconcile && reconcileKind === 'unknown' ? 'Последняя подтверждённая дата:' : 'Сегодня:'} {dateText(state.currentDate)} · {weekday}</p>
    {editable && <div className={styles.commands}>
      <CalendarDatePicker value={exact ?? dateDraft(state.currentDate)} onChange={date => {
        if (exact && (positiveInt(exact.year) !== positiveInt(date.year) || positiveInt(exact.month) !== positiveInt(date.month))) setExactMonthValid(false);
        setExact(date); setMessage(''); setWriteCode('');
      }} campaignId={campaignId} revision={state.revision} choices showErrors={exactSubmitted} disabled={busy || reconcile} onChoicesReady={(ready, valid, revision) => { setExactMonthsReady(ready); setExactMonthValid(valid); setExactChoicesRevision(revision); }} onRevisionMismatch={() => void load(campaignId, true)} onForbidden={onForbidden} />
      <Button type="button" disabled={busy || reconcile || !exactMonthsReady || !exactMonthValid || exactChoicesRevision !== String(state.revision)} onClick={() => void setToday()}>{busy ? 'Сохранение…' : 'Установить дату'}</Button>
      {exactDirty && <Button type="button" variant="secondary" disabled={busy} onClick={() => confirmation.confirm({
        title: 'Отказаться от изменения даты?',
        message: 'Отказаться от черновика точной даты?',
        confirmLabel: 'Отказаться',
        onConfirm: () => { const date = dateDraft(state.currentDate); setExact(date); exactBaseline.current = JSON.stringify(date); setExactSubmitted(false); setMessage(''); setWriteCode(''); clearDirty(); },
      })}>Отмена</Button>}
      <Button type="button" variant="secondary" disabled={busy || reconcile} onClick={() => void submitShift('-1')}>−1 день</Button>
      <Button type="button" variant="secondary" disabled={busy || reconcile} onClick={() => void submitShift('1')}>+1 день</Button>
      {!shiftOpen
        ? <Button type="button" variant="secondary" disabled={busy || reconcile} onClick={() => {
          setShiftDays(''); shiftBaseline.current = ''; setShiftSubmitted(false); setShiftStart(state); setShiftOpen(true); setMessage('');
        }}>Сдвинуть на…</Button>
        : <div className={styles.shiftDraft}>
          <p>Начальная дата: {dateText(shiftStart?.currentDate ?? state.currentDate)}</p>
          <Field label="Сдвиг в днях" htmlFor="calendar-shift-days" error={shiftSubmitted && signedInt32(shiftDays) === undefined ? 'Введите целое число от −2 147 483 648 до 2 147 483 647.' : undefined}>
            {field => <NumberInput {...field} id="calendar-shift-days" value={shiftDays} disabled={busy || reconcile} onValueChange={value => {
              setShiftDays(value); setMessage(''); setWriteCode('');
            }} />}
          </Field>
          <Button type="button" disabled={busy || reconcile || signedInt32(shiftDays) === undefined} onClick={() => void submitShift(shiftDays)}>{busy ? 'Сдвигаем…' : 'Применить сдвиг'}</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={cancelShift}>Отмена</Button>
        </div>}
      {writeCode === 'invalid_calendar_date' && <p role="alert">{message}</p>}
    </div>}
    {reconcile && <div><p role="status">{reconcileKind === 'unknown' ? 'Результат записи не подтверждён. Не повторяйте её до явного перечитывания.' : 'Ревизия календаря изменилась. Перечитайте актуальное состояние перед повторной записью.'} {message}</p><Button type="button" disabled={busy} onClick={() => void readFresh()}>Перечитать календарь</Button></div>}
    {!reconcile && message && <p role="status">{message}</p>}
    <div className={styles.navigation}>
      <Button type="button" disabled={!view?.previous || busy} onClick={() => move(view?.previous ?? null)} aria-label="Предыдущий месяц">‹</Button>
      <Select aria-label="Месяц" value={String(displayMonth)} disabled={!validView || busy} onChange={event => choose({ year: viewed?.year ?? state.currentDate.year, month: Number(event.target.value) })}>
      {(validView ? view?.months ?? [] : state.rules.months.map(m => m.name)).map((name, i) => <option key={`${i}:${name}`} value={i + 1}>{name}</option>)}
      </Select>
      <NumberInput aria-label="Год" min={1} max={2_147_483_647} step={1} value={String(viewed?.year ?? state.currentDate.year)} onValueChange={value => { const year = positiveInt(value); if (year) changeYear(year); }} />
      <Button type="button" disabled={!view?.next || busy} onClick={() => move(view?.next ?? null)} aria-label="Следующий месяц">›</Button>
      <Button type="button" variant="secondary" onClick={() => setViewed({ year: state.currentDate.year, month: state.currentDate.month })}>К текущей дате</Button>
    </div>
    {!validView ? error
      ? <StatePanel kind="error" title={error instanceof CampaignApiError && error.status === 403 ? 'Нет доступа к календарю.' : 'Не удалось загрузить месяц календаря.'}><Button type="button" onClick={() => setMonthAttempt(attempt => attempt + 1)}>Повторить</Button></StatePanel>
      : <StatePanel kind="loading">Загрузка месяца…</StatePanel>
      : <CalendarGrid state={state} view={view!} onTodayCell={node => { todayCellRef.current = node; }} />}
    <ConfirmationDialog isOpen={pendingDelete} title="Удалить календарь?" confirmLabel="Удалить календарь" disabled={busy} onConfirm={() => void deleteCalendar()} onCancel={() => setPendingDelete(false)}>
      Будут удалены правила календаря и текущая дата.
    </ConfirmationDialog>
    {confirmation.dialog}
  </section>;
}

function CalendarDatePicker({ value, onChange, campaignId, revision, choices = false, showErrors = false, disabled, onRevisionMismatch, onChoicesReady, onForbidden }: {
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
  return <div className={styles.datePicker}>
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

function CalendarGrid({ state, view, onTodayCell }: { state: CalendarState; view: CalendarMonthView; onTodayCell: (node: HTMLDivElement | null) => void }) {
  const columns = state.rules.weekdays.length;
  const monthCells: Array<number | null> = Array(view.firstWeekday - 1).fill(null);
  for (let day = 1; day <= view.dayCount; day++) monthCells.push(day);
  const cells = monthCells.concat(Array.from({ length: (columns - monthCells.length % columns) % columns }, () => null));
  const today = state.currentDate;
  return <div className={styles.scroll}>
    <div className={styles.grid} style={{ gridTemplateColumns: `repeat(${columns}, minmax(5rem, 1fr))` }}>
      {state.rules.weekdays.map((name, i) => <div className={styles.heading} key={`${i}:${name}`}>{name}</div>)}
      {cells.map((day, index) => {
        const isToday = day === today.day && view.year === today.year && view.month === today.month;
        const past = view.year < today.year || view.year === today.year && (view.month < today.month || view.month === today.month && (day ?? Infinity) < today.day);
        return <CalendarDay key={index} day={day} monthName={view.months[view.month - 1]} year={view.year} isToday={isToday} past={past} todayRef={isToday ? onTodayCell : undefined} />;
      })}
    </div>
  </div>;
}

function CalendarDay({ day, monthName, year, isToday, past, todayRef }: { day: number | null; monthName: string; year: number; isToday: boolean; past: boolean; todayRef?: (node: HTMLDivElement | null) => void }) {
  const label = day ? `${day} ${monthName} ${year}${isToday ? ', Сегодня' : ''}` : undefined;
  return <div ref={todayRef} role={day ? 'group' : undefined} aria-label={label} className={`${styles.day} ${past ? styles.past : ''} ${isToday ? styles.today : ''}`}>
    {day}{isToday && <span>Сегодня</span>}
  </div>;
}

function CalendarEditor({ initial, state, value, disabled, busy, onChange, onInitialChange, onCancel, onSave, onDelete, message, showErrors, reconcile, reconcileKind, onReadFresh, writeCode }: {
  initial: DateDraft; state: CalendarState | null; value: RulesDraft; disabled: boolean; busy: boolean;
  onChange: (rules: RulesDraft) => void; onInitialChange: (date: DateDraft) => void; onCancel: () => void; onSave: () => void; onDelete: () => void;
  message: string; showErrors: boolean;
  reconcile: boolean; reconcileKind?: 'conflict' | 'unknown'; onReadFresh: () => void;
  writeCode: string;
}) {
  const id = useId();
  const updateWeekday = (index: number, name: string) => onChange({ ...value, weekdays: value.weekdays.map((item, i) => i === index ? name : item) });
  const updateMonthName = (index: number, name: string) => onChange({ ...value, months: value.months.map((month, i) => i === index ? { ...month, name } : month) });
  const moveWeekday = (index: number, offset: number) => onChange({
    ...value,
    weekdays: reorder(value.weekdays, index, index + offset),
  });
  const moveMonth = (index: number, offset: number) => onChange({
    ...value,
    months: reorder(value.months, index, index + offset),
  });
  const drop = (list: 'weekdays' | 'months', event: React.DragEvent, index: number) => {
    event.preventDefault();
    const payload = parseDragPayload(event.dataTransfer.getData('text/plain'));
    if (!payload || payload.list !== list || payload.index === index) return;
    if (list === 'weekdays') onChange({ ...value, weekdays: reorder(value.weekdays, payload.index, index) });
    else onChange({ ...value, months: reorder(value.months, payload.index, index) });
  };
  const updateLength = (index: number, key: 'ordinaryDays' | 'leapDays', raw: string) => {
    const months = value.months.map((month, i) => i === index ? { ...month, [key]: raw } : month);
    onChange({ ...value, months });
  };
  const addWeekday = () => onChange({ ...value, weekdays: [...value.weekdays, ''] });
  const addMonth = () => onChange({ ...value, months: [...value.months, { name: '', ordinaryDays: '30', leapDays: '', leapOnly: false }] });
  const removeWeekday = (index: number) => onChange({ ...value, weekdays: value.weekdays.filter((_, i) => i !== index) });
  const removeMonth = (index: number) => onChange({ ...value, months: value.months.filter((_, i) => i !== index) });
  const numberError = (raw: string, label: string) => showErrors && !positiveInt(raw) ? `Введите ${label}: положительное целое число до 2 147 483 647.` : undefined;
  return <section className={styles.page} aria-busy={busy || undefined}>
    <header className={styles.header}><h1>{state ? 'Настройки календаря' : 'Настроить календарь'}</h1></header>
    {busy && <p role="status">Выполняется запрос к календарю…</p>}
    {message && <p role="alert">{message}</p>}
    {reconcile && <div role="status"><p>{reconcileKind === 'unknown' ? 'Результат записи не подтверждён. Не отправляйте её снова до явного перечитывания.' : 'Ревизия календаря изменилась. Черновик сохранён локально; перечитайте состояние перед повторной записью.'}</p><Button type="button" disabled={busy} onClick={onReadFresh}>Перечитать календарь</Button></div>}
    <div className={styles.editor}>
      <section><h2>Дни недели</h2>{value.weekdays.map((name, i) => <div className={styles.row} key={i} onDragOver={event => event.preventDefault()} onDrop={event => drop('weekdays', event, i)}>
        <DragHandle label={`Переместить день недели ${i + 1}`} draggable={!disabled} onDragStart={event => event.dataTransfer.setData('text/plain', JSON.stringify({ list: 'weekdays', index: i }))} />
        <Field label={`День недели ${i + 1}`} htmlFor={`${id}-weekday-${i}`} error={showErrors && !name.trim() ? 'Введите название дня недели.' : undefined}>{field => <Input {...field} value={name} disabled={disabled} onChange={e => updateWeekday(i, e.target.value)} />}</Field>
        <Button type="button" variant="secondary" aria-label="Переместить выше" disabled={disabled || i === 0} onClick={() => moveWeekday(i, -1)}>↑</Button>
        <Button type="button" variant="secondary" aria-label="Переместить ниже" disabled={disabled || i === value.weekdays.length - 1} onClick={() => moveWeekday(i, 1)}>↓</Button>
        <Button type="button" variant="secondary" disabled={disabled || value.weekdays.length < 2} onClick={() => removeWeekday(i)}>Удалить</Button>
      </div>)}<Button type="button" variant="secondary" disabled={disabled} onClick={addWeekday}>Добавить день недели</Button></section>
      <section><h2>Месяцы</h2>{value.months.map((month, i) => <div className={styles.monthRow} key={i} onDragOver={event => event.preventDefault()} onDrop={event => drop('months', event, i)}>
        <DragHandle label={`Переместить месяц ${i + 1}`} draggable={!disabled} onDragStart={event => event.dataTransfer.setData('text/plain', JSON.stringify({ list: 'months', index: i }))} />
        <Field label={`Месяц ${i + 1}`} htmlFor={`${id}-month-name-${i}`} error={showErrors && !month.name.trim() ? 'Введите название месяца.' : undefined}>{field => <Input {...field} value={month.name} disabled={disabled} onChange={e => updateMonthName(i, e.target.value)} />}</Field>
        <Checkbox label="Только в високосном году" checked={month.leapOnly} disabled={disabled || !value.cycleEnabled} onChange={event => onChange({ ...value, months: value.months.map((item, index) => index === i ? { ...item, leapOnly: event.target.checked } : item) })} />
        {!month.leapOnly && <Field label="Обычных дней" htmlFor={`${id}-ordinary-${i}`} error={numberError(month.ordinaryDays, 'положительное количество обычных дней')}>{field => <NumberInput {...field} value={month.ordinaryDays} disabled={disabled} onValueChange={v => updateLength(i, 'ordinaryDays', v)} />}</Field>}
        <Field label={month.leapOnly ? 'Дней в високосном году (обязательно)' : 'Дней в високосном году (необязательно)'} htmlFor={`${id}-leap-${i}`} error={month.leapOnly && showErrors && !positiveInt(month.leapDays) ? 'Для месяца, существующего только в високосном году, укажите положительную длину.' : month.leapDays !== '' ? numberError(month.leapDays, 'положительную длину високосного месяца') : undefined}>
          {field => <NumberInput {...field} value={month.leapDays} disabled={disabled} onValueChange={v => updateLength(i, 'leapDays', v)} />}
        </Field>
        <Button type="button" variant="secondary" disabled={disabled || value.months.length < 2} onClick={() => removeMonth(i)}>Удалить</Button>
        <Button type="button" variant="secondary" aria-label="Переместить выше" disabled={disabled || i === 0} onClick={() => moveMonth(i, -1)}>↑</Button>
        <Button type="button" variant="secondary" aria-label="Переместить ниже" disabled={disabled || i === value.months.length - 1} onClick={() => moveMonth(i, 1)}>↓</Button>
      </div>)}<Button type="button" variant="secondary" disabled={disabled} onClick={addMonth}>Добавить месяц</Button></section>
      <section><h2>Високосный цикл</h2><Checkbox label="Использовать цикл" checked={value.cycleEnabled} disabled={disabled} onChange={e => onChange({ ...value, cycleEnabled: e.target.checked })} />
        {value.cycleEnabled && <div className={styles.row}>
          <Field label="Первый год" htmlFor={`${id}-first-year`} error={numberError(value.leapCycle.firstYear, 'первый год')}>{field => <NumberInput {...field} value={value.leapCycle.firstYear} disabled={disabled} onValueChange={v => onChange({ ...value, leapCycle: { ...value.leapCycle!, firstYear: v } })} />}</Field>
          <Field label="Интервал" htmlFor={`${id}-interval`} error={numberError(value.leapCycle.interval, 'положительный интервал')}>{field => <NumberInput {...field} value={value.leapCycle.interval} disabled={disabled} onValueChange={v => onChange({ ...value, leapCycle: { ...value.leapCycle!, interval: v } })} />}</Field>
        </div>}
        {showErrors && !value.cycleEnabled && value.months.some(month => month.leapOnly || month.leapDays !== '') && <p role="alert">Указаны длины или месяцы для високосного года, но цикл выключен. Включите цикл или исправьте черновик; введённые значения сохранены.</p>}
      </section>
      <section><h2>Точка отсчёта недели</h2><p>Для даты укажите числовой номер месяца в выбранном году; в году без месяца номер не существует.</p><CalendarDatePicker value={value.anchor.date} showErrors={showErrors} disabled={disabled} onChange={date => onChange({ ...value, anchor: { ...value.anchor, date } })} />
        <Field label="День недели" htmlFor={`${id}-anchor-weekday`} error={showErrors && (!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length) ? 'Выберите существующий день недели.' : undefined}>
          {field => <Select {...field} value={value.anchor.weekday} disabled={disabled} onChange={event => onChange({ ...value, anchor: { ...value.anchor, weekday: event.target.value } })}>
            {(!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length) && <option value={value.anchor.weekday}>№ {value.anchor.weekday} — отсутствует</option>}
            {value.weekdays.map((day, index) => <option key={index} value={index + 1}>{day || `День ${index + 1}`}</option>)}
          </Select>}
        </Field>
        {writeCode === 'invalid_calendar_anchor' && <p role="alert">{message}</p>}
      </section>
      {!state && <section><h2>Начальная дата</h2><p>Для даты укажите числовой номер месяца в выбранном году.</p><CalendarDatePicker value={initial} showErrors={showErrors} disabled={disabled} onChange={onInitialChange} />
        {writeCode === 'invalid_calendar_date' && <p role="alert">{message}</p>}
      </section>}
    </div>
    {state && <p>Текущая дата: {dateText(state.currentDate)}. Измените её отдельно на странице календаря.</p>}
    {writeCode === 'current_date_invalidated' && <p role="alert">{message} Сначала измените текущую дату отдельно на странице календаря.</p>}
    <div className={styles.actions}><Button type="button" disabled={busy} onClick={onSave}>{busy ? 'Сохранение…' : 'Сохранить'}</Button><Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Отмена</Button>{state && <Button type="button" variant="danger" disabled={busy || disabled} onClick={onDelete}>Удалить календарь</Button>}</div>
  </section>;
}
