import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, Checkbox, DataTable, DataTableActions, DataTableCell, DataTableRow, DragHandle, Field, FieldFeedback, IconButton, Input, Notification, NumberInput, Select, StatePanel, UiIcon } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import { CampaignApiError } from './api';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useConfirmation } from './useConfirmation';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { CalendarDatePicker, dateDraft, positiveInt, toDate } from './CalendarDateFields';
import type { DateDraft } from './CalendarDateFields';
import type { CalendarDate, CalendarMonthView, CalendarRules, CalendarState } from './types';
import type { WorkspaceMode } from './WorkspacePageRequest';
import styles from './Calendar.module.css';
import { requestGuardedPageExit } from './CampaignPageExit';

export type CalendarMonthContext = { year: number; month: number; revision: CalendarState['revision'] };
export type CalendarDayContentContext = CalendarMonthContext & { day: number; monthName: string };
type Props = {
  campaignId: number; mode: WorkspaceMode; canWrite: boolean; permissionsLoading: boolean; onForbidden: () => void;
  onMonthContext?: (context: CalendarMonthContext | null) => void;
  renderDayContent?: (context: CalendarDayContentContext) => ReactNode;
  deleteWarning?: ReactNode;
  onWriteError?: (error: unknown) => boolean;
  onWriteSuccess?: () => void;
};
const sameRevision = (a: CalendarState, b: CalendarMonthView) => String(a.revision) === String(b.revision);
const dateText = (date: CalendarDate) => `${date.day}.${date.month}.${date.year}`;
type MonthDraft = { name: string; ordinaryDays: string; leapDays: string; leapOnly: boolean };
type RulesDraft = {
  weekdays: string[];
  months: MonthDraft[];
  cycleEnabled: boolean;
  leapCycle: { firstYear: string; interval: string };
  anchor: { date: DateDraft; weekday: string };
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

export function CalendarPage({
  campaignId, mode, canWrite, permissionsLoading, onForbidden, onMonthContext, renderDayContent,
  deleteWarning, onWriteError, onWriteSuccess,
}: Props) {
  const { api, sessionKey } = useWorkspace();
  const scopeKey = `${sessionKey}:${campaignId}`;
  const [state, setState] = useState<CalendarState | null | undefined>(undefined);
  const [loadedScope, setLoadedScope] = useState<string | undefined>(undefined);
  const [viewed, setViewed] = useState<{ year: number; month: number } | undefined>(undefined);
  const [view, setView] = useState<CalendarMonthView | undefined>(undefined);
  const [monthAttempt, setMonthAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(undefined);
  const [editor, setEditor] = useState(false);
  const [draft, setDraft] = useState<RulesDraft | undefined>(undefined);
  const [initial, setInitial] = useState<DateDraft>({ year: '1', month: '1', day: '1' });
  const [exact, setExact] = useState<DateDraft | undefined>(undefined);
  const [exactOpen, setExactOpen] = useState(false);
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
  const [writeErrorEvent, setWriteErrorEvent] = useState(0);
  const [notice, setNotice] = useState<{ kind: 'success' | 'warning'; text: string; event: number }>();
  const noticeSequence = useRef(0);
  const notify = (kind: 'success' | 'warning', text: string) => setNotice({ kind, text, event: ++noticeSequence.current });
  const confirmation = useConfirmation();
  const draftBaseline = useRef('');
  const exactBaseline = useRef<{ value?: string; generation: number; scope: string; open: boolean; busy: boolean; mounted: boolean; dirty: boolean }>({
    generation: 0, scope: scopeKey, open: false, busy: false, mounted: false, dirty: false,
  });
  exactBaseline.current.scope = scopeKey;
  exactBaseline.current.open = exactOpen;
  exactBaseline.current.busy = busy;
  const shiftLock = useRef(false);
  const shiftBaseline = useRef('');
  const pendingScrollRevision = useRef<string | undefined>(undefined);
  const todayCellRef = useRef<HTMLDivElement | null>(null);
  const campaignRef = useRef(campaignId);
  campaignRef.current = campaignId;
  const requestId = useRef(0);
  const active = useRef(true);
  exactBaseline.current.mounted = active.current && !editor && state !== undefined && loadedScope === scopeKey;
  useEffect(() => { active.current = true; return () => { active.current = false; requestId.current++; }; }, []);
  const load = async (targetCampaign = campaignId, preserveView = false, retry = 0): Promise<boolean> => {
    const id = ++requestId.current;
    setLoading(true); setError(undefined);
    try {
      const result = await api.getCalendar(targetCampaign);
      const saved = result.calendar;
      let nextView = saved ? { year: saved.currentDate.year, month: saved.currentDate.month } : undefined;
      let nextMonthView: CalendarMonthView | undefined;
      if (saved && preserveView && viewed) {
        const choices = await api.getCalendarMonth(targetCampaign, viewed.year, 1);
        if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
        if (!sameRevision(saved, choices)) {
          if (retry < 2) return await load(targetCampaign, true, retry + 1);
          setError(new Error('Calendar changed while it was being reread.'));
          setLoading(false);
          if (loadedScope === `${sessionKey}:${targetCampaign}`) notify('warning', 'Не удалось обновить календарь. Показаны последние подтверждённые данные.');
          return false;
        }
        const selectedView = { year: viewed.year, month: viewed.month <= choices.months.length ? viewed.month : 1 };
        nextView = selectedView;
        nextMonthView = selectedView.month === 1 && viewed.month > choices.months.length
          ? choices
          : await api.getCalendarMonth(targetCampaign, selectedView.year, selectedView.month);
        if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
        if (!sameRevision(saved, nextMonthView)) {
          if (retry < 2) return await load(targetCampaign, true, retry + 1);
          setError(new Error('Calendar changed while it was being reread.'));
          setLoading(false);
          if (loadedScope === `${sessionKey}:${targetCampaign}`) notify('warning', 'Не удалось обновить календарь. Показаны последние подтверждённые данные.');
          return false;
        }
      }
      if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
      setState(saved);
      setLoadedScope(`${sessionKey}:${targetCampaign}`);
      setView(nextMonthView);
      setViewed(nextView);
      if (saved && (!exact || JSON.stringify(exact) === exactBaseline.current.value)) {
        const savedDateDraft = dateDraft(saved.currentDate);
        setExact(savedDateDraft);
        exactBaseline.current.value = JSON.stringify(savedDateDraft);
        setExactSubmitted(false);
      } else if (!saved) {
        exactBaseline.current.value = undefined;
      }
      setLoading(false);
      return true;
    } catch (reason) {
      if (!active.current || requestId.current !== id || targetCampaign !== campaignRef.current) return false;
      setError(reason); setLoading(false);
      if (loadedScope === `${sessionKey}:${targetCampaign}`) notify('warning', 'Не удалось обновить календарь. Показаны последние подтверждённые данные.');
      if (reason instanceof CampaignApiError && reason.status === 403) onForbidden();
      return false;
    }
  };
  useEffect(() => {
    setState(undefined); setLoadedScope(undefined); setViewed(undefined); setView(undefined); setError(undefined); exactBaseline.current.value = undefined;
    setEditor(false); setDraft(undefined); setExact(undefined); setExactOpen(false);
    void load();
  }, [campaignId, sessionKey]);
  useEffect(() => {
    if (!state || !viewed) { setView(undefined); return; }
    const id = ++requestId.current;
    const campaign = campaignId;
    const coordinates = viewed;
    if (view && view.year === coordinates.year && view.month === coordinates.month && sameRevision(state, view)) {
      setLoading(false);
      return;
    }
    setError(undefined); setLoading(true);
    void api.getCalendarMonth(campaign, coordinates.year, coordinates.month).then(result => {
      if (!active.current || requestId.current !== id || campaign !== campaignRef.current) return;
      if (state && !sameRevision(state, result)) {
        void load(campaign, true);
        return;
      }
      setView(result);
      setLoading(false);
    }).catch(reason => {
      if (!active.current || requestId.current !== id || campaign !== campaignRef.current) return;
      setError(reason); setLoading(false);
      if (view && sameRevision(state, view)) notify('warning', 'Не удалось обновить месяц календаря. Показаны последние подтверждённые данные.');
      if (reason instanceof CampaignApiError && reason.status === 403) onForbidden();
    });
  }, [api, campaignId, monthAttempt, onForbidden, state, viewed, view]);
  const scopeReady = loadedScope === scopeKey;
  const monthContext = scopeReady && state && view && viewed && sameRevision(state, view)
    && view.year === viewed.year && view.month === viewed.month
    ? { year: view.year, month: view.month, revision: state.revision }
    : null;
  useLayoutEffect(() => {
    onMonthContext?.(monthContext);
  }, [onMonthContext, monthContext?.year, monthContext?.month, monthContext?.revision]);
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
  const exactDraftDirty = exactOpen && Boolean(state && exact && exactBaseline.current.value && JSON.stringify(exact) !== exactBaseline.current.value);
  exactBaseline.current.dirty = exactDraftDirty;
  const shiftDraftDirty = shiftOpen && shiftDays !== shiftBaseline.current;
  const clearDirty = useDirtyDraft(`calendar-${sessionKey}:${campaignId}`, draftDirty || exactDraftDirty || shiftDraftDirty);

  const refreshAfterWrite = (saved: CalendarState, scrollToday = false) => {
    onWriteSuccess?.();
    notify('success', 'Изменения календаря сохранены.');
      setState(saved); setEditor(false); setDraft(undefined); setReconcile(false); setReconcileKind(undefined); clearDirty();
      setExactOpen(false);
    setShiftOpen(false); setShiftStart(undefined); setShiftDays(''); setShiftSubmitted(false); shiftBaseline.current = '';
    const savedDateDraft = dateDraft(saved.currentDate);
    setExact(savedDateDraft); exactBaseline.current.value = JSON.stringify(savedDateDraft); setExactSubmitted(false);
    setViewed({ year: saved.currentDate.year, month: saved.currentDate.month });
    if (scrollToday) pendingScrollRevision.current = String(saved.revision);
  };
  const writeError = (reason: unknown, requiresVerification = true) => {
    const handled = onWriteError?.(reason) ?? false;
    const e = reason instanceof CampaignApiError ? reason : undefined;
    if (!handled && e?.status === 403) onForbidden();
    if (!handled && requiresVerification && (e?.status === 409 || e?.unknownOutcome)) {
      setReconcile(true);
      setReconcileKind(e?.status === 409 ? 'conflict' : 'unknown');
    }
    setWriteErrorEvent(event => event + 1);
  };
  const writeErrorNotification = writeErrorEvent > 0
    ? <Notification kind="error" eventKey={writeErrorEvent}>Не получилось записать изменения</Notification>
    : null;
  const noticeNotification = notice && <Notification kind={notice.kind} eventKey={notice.event}>{notice.text}</Notification>;
  const reconcileNotification = reconcile && <Notification kind="warning" eventKey={`calendar-reconcile:${campaignId}:${String(state?.revision)}:${reconcileKind}`}>
    {reconcileKind === 'unknown' ? 'Результат записи не подтверждён. Не повторяйте её до явного перечитывания.' : 'Ревизия календаря изменилась. Черновик сохранён; перечитайте актуальное состояние перед повторной записью.'}
  </Notification>;
  const readFresh = async () => {
    setBusy(true);
    try {
      if (await load(campaignId, true)) {
        setReconcile(false); setReconcileKind(undefined); notify('success', 'Состояние перечитано. Проверьте черновик перед повторной отправкой.');
      }
    } finally { setBusy(false); }
  };
  const editable = mode === 'gm' && canWrite && !permissionsLoading;
  const cancelShift = () => {
    if (busy) return;
    const finish = () => {
      setShiftOpen(false); setShiftStart(undefined); setShiftDays('');
      shiftBaseline.current = ''; setShiftSubmitted(false);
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
      return;
    }
    setBusy(true);
    try {
      let saved: CalendarState;
      if (state) saved = await api.putCalendar(campaignId, { expectedRevision: state.revision, rules });
      else if (currentDate) saved = await api.createCalendar(campaignId, { rules, currentDate });
      else return;
      if (!active.current || campaignRef.current !== campaignId) return;
      refreshAfterWrite(saved);
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason, false); }
    finally { setBusy(false); }
  };
  type CalendarDateSaveResult = { campaignId: number; openingKey: string; revision: CalendarState['revision']; saved: CalendarState };
  const setToday = async (reportResult: (result: CalendarDateSaveResult) => void) => {
    setExactSubmitted(true);
    const currentDate = exact && toDate(exact);
    if (!state || !currentDate || !exactMonthsReady || !exactMonthValid || exactChoicesRevision !== String(state.revision) || !editable || busy) {
      return;
    }
    setBusy(true);
    try {
      const saved = await api.putCalendarDate(campaignId, { expectedRevision: state.revision, currentDate });
      if (active.current && campaignRef.current === campaignId) reportResult({ campaignId, openingKey: exactOpeningKey, revision: state.revision, saved });
    } catch (reason) { if (active.current && campaignRef.current === campaignId) writeError(reason, false); }
    finally { setBusy(false); }
  };
  const openExactDate = () => {
    if (!state || busy || reconcile) return;
    const savedDate = dateDraft(state.currentDate);
    setExact(savedDate);
    exactBaseline.current.generation++;
    exactBaseline.current.value = JSON.stringify(savedDate);
    setExactSubmitted(false);
    setExactOpen(true);
  };
  const exactOpeningKey = `${scopeKey}:exact:${exactBaseline.current.generation}`;
  const requestExactExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    const generation = exactBaseline.current.generation;
    const promptDirty = exactBaseline.current.dirty;
    const current = () => active.current && campaignRef.current === campaignId && exactBaseline.current.scope === scopeKey
      && exactBaseline.current.open && exactBaseline.current.generation === generation
      && exactBaseline.current.mounted && exactBaseline.current.dirty === promptDirty;
    const finish = () => {
      if (!current() || exactBaseline.current.busy) return false;
      if (state) {
        const savedDate = dateDraft(state.currentDate);
        setExact(savedDate);
        exactBaseline.current.value = JSON.stringify(savedDate);
      }
      setExactSubmitted(false);
      setExactOpen(false);
      clearDirty();
      return true;
    };
    return requestGuardedPageExit(confirmation, {
      isCurrent: current,
      isDirty: () => exactBaseline.current.dirty,
      canLeave: () => !exactBaseline.current.busy,
      leave: () => finish(),
      decision: {
        title: 'Отказаться от изменения даты?',
        message: 'Отказаться от черновика точной даты?',
        confirmLabel: 'Отказаться',
      },
    });
  };
  const submitShift = async (rawDays: string) => {
    if (!editable || !state || busy || reconcile || shiftLock.current) return;
    setShiftSubmitted(true);
    const days = signedInt32(rawDays);
    if (days === undefined) {
      return;
    }
    shiftLock.current = true;
    setBusy(true);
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
      if (active.current && campaignRef.current === campaignId) { onWriteSuccess?.(); notify('success', 'Календарь удалён.'); clearDirty(); setState(null); setView(undefined); setViewed(undefined); setEditor(false); setDraft(undefined); setExact(undefined); exactBaseline.current.value = undefined; }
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
  if (state !== undefined && !scopeReady) return <StatePanel kind="loading">Загрузка календаря…</StatePanel>;
  if (editor) return <>
    <CalendarEditor
    initial={initial}
    state={state ?? null}
    value={draft ?? toRulesDraft(state?.rules ?? emptyRules())}
    disabled={!editable || busy || reconcile}
    busy={busy}
    onChange={setDraft}
    onInitialChange={setInitial}
    onCancel={cancelEditor}
    onSave={() => void saveRules()}
    onDelete={() => setPendingDelete(true)}
    showErrors={editorSubmitted}
    reconcile={reconcile}
    onReadFresh={() => void readFresh()}
  />
  {writeErrorNotification}
  {noticeNotification}
  {reconcileNotification}
  {confirmation.dialog}
  <ConfirmationDialog isOpen={pendingDelete} title="Удалить календарь?" confirmLabel="Удалить календарь" disabled={busy} onConfirm={() => void deleteCalendar()} onCancel={() => setPendingDelete(false)}>
    Будут удалены правила календаря и текущая дата.{draftDirty && ' Изменённый черновик также будет потерян.'}
    {deleteWarning}
  </ConfirmationDialog>
  </>;
  if (!state) return <section aria-label="Календарь"><p>Календарь не настроен.</p>{writeErrorNotification}{noticeNotification}{reconcileNotification}{editable && <Button type="button" onClick={() => {
    const rules = toRulesDraft(emptyRules());
    const date = { year: '1', month: '1', day: '1' };
    setDraft(rules); setInitial(date); setEditorSubmitted(false); draftBaseline.current = JSON.stringify({ draft: rules, initial: date }); setEditor(true);
  }}>Настроить календарь</Button>}</section>;
  const validView = view && sameRevision(state, view) && view.year === viewed?.year && view.month === viewed?.month;
  const choose = (coordinate: { year: number; month: number } | null) => {
    if (coordinate) setViewed(coordinate);
  };
  const changeYear = (year: number) => choose({ year, month: 1 });
  const move = (coordinate: { year: number; month: number } | null) => choose(coordinate);
  const displayMonth = viewed?.month ?? 1;
  const weekday = state.rules.weekdays[state.currentWeekday - 1] ?? '';
  const exactPageState = { campaignId, revision: state.revision, currentDate: state.currentDate, busy, reconcile, editable, exact, exactSubmitted, exactMonthsReady, exactMonthValid, exactChoicesRevision };
  const exactPageCommands = {
    setExact,
    setExactMonthsReady,
    setExactMonthValid,
    setExactChoicesRevision,
    onForbidden,
    onRevisionMismatch: () => void load(campaignId, true),
    setToday,
    readFresh: () => void readFresh(),
  };
  const exactOpeningGeneration = exactBaseline.current.generation;
  const exactPage = {
    descriptor: { key: `${scopeKey}:exact-date`, title: 'Установить точную дату' },
    state: exactPageState,
    commands: exactPageCommands,
    requestExit: requestExactExit,
    isCurrent: () => active.current && campaignRef.current === campaignId && exactBaseline.current.open
      && exactBaseline.current.generation === exactOpeningGeneration
      && exactBaseline.current.scope === scopeKey && exactBaseline.current.mounted,
    isResultValid: (result: CalendarDateSaveResult) => result.campaignId === campaignId && result.openingKey === exactOpeningKey
      && String(result.revision) === String(state.revision),
    resultless: false as const,
    bindBody: ({ state: boundState, commands: boundCommands }) => {
      const { campaignId: boundCampaignId, revision, currentDate, busy: boundBusy, reconcile: isReconciling, editable: canEdit, exact: date, exactSubmitted: submitted } = boundState;
      const { setExact: changeDate, setExactMonthValid: setValid, setExactMonthsReady: setReady, setExactChoicesRevision: setChoicesRevision, onForbidden: forbidden, onRevisionMismatch: mismatch } = boundCommands;
      return <CalendarDatePicker value={date ?? dateDraft(currentDate)} onChange={nextDate => {
        if (date && (positiveInt(date.year) !== positiveInt(nextDate.year) || positiveInt(date.month) !== positiveInt(nextDate.month))) setValid(false);
        changeDate(nextDate);
      }} campaignId={boundCampaignId} revision={revision} choices showErrors={submitted} disabled={!canEdit || boundBusy || isReconciling}
        onChoicesReady={(ready, valid, choicesRevision) => { setReady(ready); setValid(valid); setChoicesRevision(choicesRevision); }}
        onRevisionMismatch={mismatch} onForbidden={forbidden} />;
    },
    continuation: (result: CalendarDateSaveResult) => {
      if (active.current && campaignRef.current === result.campaignId && exactBaseline.current.open
        && exactBaseline.current.scope === scopeKey && exactBaseline.current.mounted
        && String(state.revision) === String(result.revision)) refreshAfterWrite(result.saved);
    },
  } satisfies Omit<ResultCampaignPage<typeof exactPageState, typeof exactPageCommands, CalendarDateSaveResult>, 'instance'>;
  return <section className={styles.page} aria-label="Календарь" aria-busy={busy || loading || undefined}>
    <div className={styles.toolbar}>
      <div className={styles.overviewGroup}>
        <p className={styles.todaySummary}>{reconcile && reconcileKind === 'unknown' ? 'Последняя подтверждённая дата:' : 'Сегодня:'} {dateText(state.currentDate)} · {weekday}</p>
        {editable && <div className={styles.commands}>
          <Button type="button" size="small" variant="secondary" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={busy || reconcile} busy={busy} onClick={() => void submitShift('1')}>+1 день</Button>
          {!shiftOpen
            ? <Button type="button" size="small" variant="secondary" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={busy || reconcile} onClick={() => {
          setShiftDays(''); shiftBaseline.current = ''; setShiftSubmitted(false); setShiftStart(state); setShiftOpen(true);
          }}>Сдвинуть на…</Button>
            : <div className={styles.shiftDraft}>
              <p>Начальная дата: {dateText(shiftStart?.currentDate ?? state.currentDate)}</p>
              <Field label="Сдвиг в днях" htmlFor="calendar-shift-days" error={shiftSubmitted && signedInt32(shiftDays) === undefined ? 'Введите целое число от −2 147 483 648 до 2 147 483 647.' : undefined}>
                {field => <NumberInput {...field} id="calendar-shift-days" value={shiftDays} disabled={busy || reconcile} onValueChange={value => {
                  setShiftDays(value);
                }} />}
              </Field>
              <Button type="button" size="small" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={busy || reconcile || signedInt32(shiftDays) === undefined} busy={busy} onClick={() => void submitShift(shiftDays)}>{busy ? 'Сдвигаем…' : 'Применить сдвиг'}</Button>
              <Button type="button" size="small" variant="secondary" disabled={busy} onClick={cancelShift}>Отмена</Button>
            </div>}
          <Button type="button" size="small" leadingIcon={<UiIcon icon="calendar-date" />} disabled={busy || reconcile} onClick={openExactDate}>Установить дату…</Button>
          <IconButton icon="settings" title="Настройки календаря" ariaLabel="Настройки календаря" size="small" disabled={!editable || busy || reconcile} onClick={() => {
            const rules = toRulesDraft(state.rules);
            const date = { year: '1', month: '1', day: '1' };
            setDraft(rules); setInitial(date); setEditorSubmitted(false); draftBaseline.current = JSON.stringify({ draft: rules, initial: date }); setEditor(true);
          }} />
        </div>}
      </div>
      <div className={styles.navigation}>
        <IconButton icon="chevron-left" title="Предыдущий месяц" ariaLabel="Предыдущий месяц" size="small" disabled={!view?.previous || busy} onClick={() => move(view?.previous ?? null)} />
        <div className={styles.monthSelect}><Select aria-label="Месяц просмотра" value={String(displayMonth)} disabled={!validView || busy} onChange={event => choose({ year: viewed?.year ?? state.currentDate.year, month: Number(event.target.value) })}>
          {(validView ? view?.months ?? [] : state.rules.months.map(m => m.name)).map((name, i) => <option key={`${i}:${name}`} value={i + 1}>{name}</option>)}
        </Select></div>
        <div className={styles.yearInput}><NumberInput aria-label="Год просмотра" min={1} max={2_147_483_647} step={1} value={String(viewed?.year ?? state.currentDate.year)} onValueChange={value => { const year = positiveInt(value); if (year) changeYear(year); }} /></div>
        <IconButton icon="chevron-right" title="Следующий месяц" ariaLabel="Следующий месяц" size="small" disabled={!view?.next || busy} onClick={() => move(view?.next ?? null)} />
        <IconButton icon="calendar-date" title="К текущей дате" ariaLabel="К текущей дате" size="small" disabled={busy} onClick={() => setViewed({ year: state.currentDate.year, month: state.currentDate.month })} />
      </div>
      {reconcile && <ActionRow><Button type="button" variant="secondary" disabled={busy} busy={busy} onClick={() => void readFresh()}>{busy ? 'Перечитывание…' : 'Перечитать календарь'}</Button></ActionRow>}
    </div>
    {writeErrorNotification}
    {noticeNotification}
    {reconcileNotification}
    <CampaignModalPage isOpen={exactOpen} openingKey={exactOpeningKey} page={exactPage} footer={(reportResult: (result: CalendarDateSaveResult) => boolean, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => <ActionRow>
      <Button type="button" disabled={!editable || busy || reconcile || exactChoicesRevision !== String(state.revision)} busy={busy} onClick={() => void exactPage.commands.setToday(result => { reportResult(result); })}>{busy ? 'Сохранение…' : 'Применить'}</Button>
      {reconcile && <Button type="button" variant="secondary" disabled={busy} busy={busy} onClick={() => exactPage.commands.readFresh()}>{busy ? 'Перечитывание…' : 'Перечитать календарь'}</Button>}
      <Button type="button" variant="secondary" disabled={busy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
    </ActionRow>}
      title="Установить точную дату" size="compact" dismissDisabled={busy} />
    {!validView ? error
      ? <StatePanel kind="error" title={error instanceof CampaignApiError && error.status === 403 ? 'Нет доступа к календарю.' : 'Не удалось загрузить месяц календаря.'}><Button type="button" onClick={() => setMonthAttempt(attempt => attempt + 1)}>Повторить</Button></StatePanel>
      : <StatePanel kind="loading">Загрузка месяца…</StatePanel>
      : <CalendarGrid state={state} view={view!} onTodayCell={node => { todayCellRef.current = node; }} renderDayContent={renderDayContent} />}
    <ConfirmationDialog isOpen={pendingDelete} title="Удалить календарь?" confirmLabel="Удалить календарь" disabled={busy} onConfirm={() => void deleteCalendar()} onCancel={() => setPendingDelete(false)}>
      Будут удалены правила календаря и текущая дата.
      {deleteWarning}
    </ConfirmationDialog>
    {confirmation.dialog}
  </section>;
}

function CalendarGrid({ state, view, onTodayCell, renderDayContent }: {
  state: CalendarState; view: CalendarMonthView; onTodayCell: (node: HTMLDivElement | null) => void;
  renderDayContent?: (context: CalendarDayContentContext) => ReactNode;
}) {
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
        return <CalendarDay key={index} day={day} monthName={view.months[view.month - 1]} year={view.year} isToday={isToday} past={past} todayRef={isToday ? onTodayCell : undefined}
          content={day === null ? undefined : renderDayContent?.({ day, monthName: view.months[view.month - 1], year: view.year, month: view.month, revision: state.revision })} />;
      })}
    </div>
  </div>;
}

function CalendarDay({ day, monthName, year, isToday, past, todayRef, content }: {
  day: number | null; monthName: string; year: number; isToday: boolean; past: boolean;
  todayRef?: (node: HTMLDivElement | null) => void; content?: ReactNode;
}) {
  const label = day ? `${day} ${monthName} ${year}${isToday ? ', Сегодня' : ''}` : undefined;
  return <div ref={todayRef} role={day ? 'group' : undefined} aria-label={label} className={`${styles.day} ${past ? styles.past : ''} ${isToday ? styles.today : ''}`}>
     {day}{isToday && <span>Сегодня</span>}{content}
  </div>;
}

function CalendarEditor({ initial, state, value, disabled, busy, onChange, onInitialChange, onCancel, onSave, onDelete, showErrors, reconcile, onReadFresh }: {
  initial: DateDraft; state: CalendarState | null; value: RulesDraft; disabled: boolean; busy: boolean;
  onChange: (rules: RulesDraft) => void; onInitialChange: (date: DateDraft) => void; onCancel: () => void; onSave: () => void; onDelete: () => void;
  showErrors: boolean;
  reconcile: boolean; onReadFresh: () => void;
}) {
  const id = useId();
  const editorRef = useRef<HTMLElement>(null);
  const nextRowKey = useRef(0);
  const [weekdayKeys, setWeekdayKeys] = useState(() => value.weekdays.map(() => `weekday:${nextRowKey.current++}`));
  const [monthKeys, setMonthKeys] = useState(() => value.months.map(() => `month:${nextRowKey.current++}`));
  const updateWeekday = (index: number, name: string) => onChange({ ...value, weekdays: value.weekdays.map((item, i) => i === index ? name : item) });
  const updateMonthName = (index: number, name: string) => onChange({ ...value, months: value.months.map((month, i) => i === index ? { ...month, name } : month) });
  const moveWeekday = (index: number, offset: number) => {
    onChange({ ...value, weekdays: reorder(value.weekdays, index, index + offset) });
    setWeekdayKeys(keys => reorder(keys, index, index + offset));
  };
  const moveMonth = (index: number, offset: number) => {
    onChange({ ...value, months: reorder(value.months, index, index + offset) });
    setMonthKeys(keys => reorder(keys, index, index + offset));
  };
  const drop = (list: 'weekdays' | 'months', event: React.DragEvent, index: number) => {
    event.preventDefault();
    const payload = parseDragPayload(event.dataTransfer.getData('text/plain'));
    if (!payload || payload.list !== list || payload.index === index) return;
    if (list === 'weekdays') {
      onChange({ ...value, weekdays: reorder(value.weekdays, payload.index, index) });
      setWeekdayKeys(keys => reorder(keys, payload.index, index));
    } else {
      onChange({ ...value, months: reorder(value.months, payload.index, index) });
      setMonthKeys(keys => reorder(keys, payload.index, index));
    }
  };
  const updateLength = (index: number, key: 'ordinaryDays' | 'leapDays', raw: string) => {
    const months = value.months.map((month, i) => i === index ? { ...month, [key]: raw } : month);
    onChange({ ...value, months });
  };
  const addWeekday = () => {
    onChange({ ...value, weekdays: [...value.weekdays, ''] });
    setWeekdayKeys(keys => [...keys, `weekday:${nextRowKey.current++}`]);
  };
  const addMonth = () => {
    onChange({ ...value, months: [...value.months, { name: '', ordinaryDays: '30', leapDays: '', leapOnly: false }] });
    setMonthKeys(keys => [...keys, `month:${nextRowKey.current++}`]);
  };
  const removeWeekday = (index: number) => {
    onChange({ ...value, weekdays: value.weekdays.filter((_, i) => i !== index) });
    setWeekdayKeys(keys => keys.filter((_, i) => i !== index));
  };
  const removeMonth = (index: number) => {
    onChange({ ...value, months: value.months.filter((_, i) => i !== index) });
    setMonthKeys(keys => keys.filter((_, i) => i !== index));
  };
  const numberError = (raw: string, label: string) => showErrors && !positiveInt(raw) ? `Введите ${label}: положительное целое число до 2 147 483 647.` : undefined;
  useEffect(() => {
    if (!showErrors) return;
    editorRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [showErrors]);
  const onHandleKeyDown = (list: 'weekdays' | 'months', index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || disabled) return;
    const length = list === 'weekdays' ? value.weekdays.length : value.months.length;
    const target = index + (event.key === 'ArrowUp' ? -1 : 1);
    event.preventDefault();
    if (target < 0 || target >= length) return;
    if (list === 'weekdays') moveWeekday(index, target - index);
    else moveMonth(index, target - index);
  };
  return <section ref={editorRef} className={styles.page} aria-label={state ? 'Настройки календаря' : 'Настройка календаря'} aria-busy={busy || undefined}>
    <div className={styles.editorActions}><ActionRow>
      <Button type="button" onClick={onSave} disabled={disabled} busy={busy}>Сохранить</Button>
      <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Отмена</Button>
      {reconcile && <Button type="button" variant="secondary" onClick={onReadFresh} disabled={busy} busy={busy}>{busy ? 'Перечитывание…' : 'Перечитать календарь'}</Button>}
    </ActionRow></div>
    <div className={styles.editor}>
      <section className={styles.editorSection} aria-labelledby={`${id}-weekdays`}>
        <header className={styles.sectionHeader}>
          <h2 id={`${id}-weekdays`}>Дни недели</h2>
          <ActionRow><Button type="button" size="small" leadingIcon={<UiIcon icon="add" />} disabled={disabled} onClick={addWeekday}>Добавить день недели</Button></ActionRow>
        </header>
        <DataTable appearance="embedded" density="compact" minWidth="34rem" aria-label="Дни недели">
          <thead><tr><DataTableCell as="th" scope="col" sizing="control">#</DataTableCell><DataTableCell as="th" scope="col">День недели</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
          <tbody>{value.weekdays.map((name, i) => <DataTableRow key={weekdayKeys[i]} onDragOver={event => event.preventDefault()} onDrop={event => drop('weekdays', event, i)}>
            <DataTableCell as="th" scope="row" sizing="control"><DataTableActions><span>{i + 1}</span><DragHandle label={`Переместить день недели ${i + 1}`} title="Перетащите или используйте стрелки вверх и вниз" draggable={!disabled} onDragStart={event => {
              event.dataTransfer.setData('text/plain', JSON.stringify({ list: 'weekdays', index: i }));
              event.dataTransfer.effectAllowed = 'move';
            }} onKeyDown={onHandleKeyDown('weekdays', i)} /></DataTableActions></DataTableCell>
            <DataTableCell sizing="editor"><FieldFeedback getError={() => showErrors && !name.trim() ? 'Введите название дня недели.' : undefined}>{feedback => <Input ref={feedback.ref} variant="embedded" value={name} aria-label={`День недели ${i + 1}`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} onChange={e => updateWeekday(i, e.target.value)} />}</FieldFeedback></DataTableCell>
            <DataTableCell sizing="control"><DataTableActions>
              <IconButton icon="arrow-up" title={`Переместить день недели ${i + 1} выше`} ariaLabel={`Переместить день недели ${i + 1} выше`} size="small" disabled={disabled || i === 0} onClick={() => moveWeekday(i, -1)} />
              <IconButton icon="arrow-down" title={`Переместить день недели ${i + 1} ниже`} ariaLabel={`Переместить день недели ${i + 1} ниже`} size="small" disabled={disabled || i === value.weekdays.length - 1} onClick={() => moveWeekday(i, 1)} />
              <IconButton icon="delete" title={`Удалить день недели ${i + 1}`} ariaLabel={`Удалить день недели ${i + 1}`} size="small" variant="danger" disabled={disabled || value.weekdays.length < 2} onClick={() => removeWeekday(i)} />
            </DataTableActions></DataTableCell>
          </DataTableRow>)}</tbody>
        </DataTable>
      </section>
      <section className={styles.editorSection} aria-labelledby={`${id}-months`}>
        <header className={styles.sectionHeader}>
          <h2 id={`${id}-months`}>Месяцы</h2>
          <ActionRow><Button type="button" size="small" leadingIcon={<UiIcon icon="add" />} disabled={disabled} onClick={addMonth}>Добавить месяц</Button></ActionRow>
        </header>
        <DataTable appearance="embedded" density="compact" minWidth="68rem" aria-label="Месяцы">
          <thead><tr><DataTableCell as="th" scope="col" sizing="control">#</DataTableCell><DataTableCell as="th" scope="col">Название</DataTableCell><DataTableCell as="th" scope="col">Только в високосном году</DataTableCell><DataTableCell as="th" scope="col">Обычных дней</DataTableCell><DataTableCell as="th" scope="col">Дней в високосном году</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
          <tbody>{value.months.map((month, i) => <DataTableRow key={monthKeys[i]} onDragOver={event => event.preventDefault()} onDrop={event => drop('months', event, i)}>
            <DataTableCell as="th" scope="row" sizing="control"><DataTableActions><span>{i + 1}</span><DragHandle label={`Переместить месяц ${i + 1}`} title="Перетащите или используйте стрелки вверх и вниз" draggable={!disabled} onDragStart={event => {
              event.dataTransfer.setData('text/plain', JSON.stringify({ list: 'months', index: i }));
              event.dataTransfer.effectAllowed = 'move';
            }} onKeyDown={onHandleKeyDown('months', i)} /></DataTableActions></DataTableCell>
            <DataTableCell sizing="editor"><FieldFeedback getError={() => showErrors && !month.name.trim() ? 'Введите название месяца.' : undefined}>{feedback => <Input ref={feedback.ref} variant="embedded" value={month.name} aria-label={`Название месяца ${i + 1}`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} onChange={e => updateMonthName(i, e.target.value)} />}</FieldFeedback></DataTableCell>
            <DataTableCell><Checkbox label={`Только в високосном году: ${month.name || `месяц ${i + 1}`}`} checked={month.leapOnly} disabled={disabled || !value.cycleEnabled} onChange={event => onChange({ ...value, months: value.months.map((item, index) => index === i ? { ...item, leapOnly: event.target.checked } : item) })} /></DataTableCell>
            <DataTableCell sizing="editor">{!month.leapOnly && <FieldFeedback getError={() => numberError(month.ordinaryDays, 'положительное количество обычных дней')}>{feedback => <NumberInput ref={feedback.ref} variant="embedded" value={month.ordinaryDays} aria-label={`Обычных дней: ${month.name || `месяц ${i + 1}`}`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} onValueChange={v => updateLength(i, 'ordinaryDays', v)} />}</FieldFeedback>}</DataTableCell>
            <DataTableCell sizing="editor"><FieldFeedback getError={() => month.leapOnly && showErrors && !positiveInt(month.leapDays) ? 'Для месяца, существующего только в високосном году, укажите положительную длину.' : month.leapDays !== '' ? numberError(month.leapDays, 'положительную длину високосного месяца') : undefined}>{feedback => <NumberInput ref={feedback.ref} variant="embedded" value={month.leapDays} aria-label={`Дней в високосном году: ${month.name || `месяц ${i + 1}`}`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} onValueChange={v => updateLength(i, 'leapDays', v)} />}</FieldFeedback></DataTableCell>
            <DataTableCell sizing="control"><DataTableActions>
              <IconButton icon="arrow-up" title={`Переместить месяц ${i + 1} выше`} ariaLabel={`Переместить месяц ${i + 1} выше`} size="small" disabled={disabled || i === 0} onClick={() => moveMonth(i, -1)} />
              <IconButton icon="arrow-down" title={`Переместить месяц ${i + 1} ниже`} ariaLabel={`Переместить месяц ${i + 1} ниже`} size="small" disabled={disabled || i === value.months.length - 1} onClick={() => moveMonth(i, 1)} />
              <IconButton icon="delete" title={`Удалить месяц ${i + 1}`} ariaLabel={`Удалить месяц ${i + 1}`} size="small" variant="danger" disabled={disabled || value.months.length < 2} onClick={() => removeMonth(i)} />
            </DataTableActions></DataTableCell>
          </DataTableRow>)}</tbody>
        </DataTable>
      </section>
      <div className={styles.compactSections}>
        <section className={styles.editorSection} aria-labelledby={`${id}-cycle`}><h2 id={`${id}-cycle`}>Високосный цикл</h2><FieldFeedback getError={() => showErrors && !value.cycleEnabled && value.months.some(month => month.leapOnly || month.leapDays !== '') ? 'Указаны длины или месяцы для високосного года. Включите цикл или исправьте черновик.' : undefined}>{feedback => <Checkbox ref={feedback.ref} label="Использовать цикл" checked={value.cycleEnabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} disabled={disabled} onChange={e => onChange({ ...value, cycleEnabled: e.target.checked })} />}</FieldFeedback>
        {value.cycleEnabled && <div className={styles.row}>
          <Field label="Первый год" htmlFor={`${id}-first-year`} error={numberError(value.leapCycle.firstYear, 'первый год')}>{field => <NumberInput {...field} value={value.leapCycle.firstYear} disabled={disabled} onValueChange={v => onChange({ ...value, leapCycle: { ...value.leapCycle!, firstYear: v } })} />}</Field>
          <Field label="Интервал" htmlFor={`${id}-interval`} error={numberError(value.leapCycle.interval, 'положительный интервал')}>{field => <NumberInput {...field} value={value.leapCycle.interval} disabled={disabled} onValueChange={v => onChange({ ...value, leapCycle: { ...value.leapCycle!, interval: v } })} />}</Field>
        </div>}
      </section>
      <section className={styles.editorSection} aria-labelledby={`${id}-anchor`}><h2 id={`${id}-anchor`}>Точка отсчёта недели</h2><p>Для даты укажите числовой номер месяца в выбранном году; в году без месяца номер не существует.</p><CalendarDatePicker value={value.anchor.date} showErrors={showErrors} disabled={disabled} onChange={date => onChange({ ...value, anchor: { ...value.anchor, date } })} />
        <Field label="День недели" htmlFor={`${id}-anchor-weekday`} error={showErrors && (!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length) ? 'Выберите существующий день недели.' : undefined}>
          {field => <Select {...field} value={value.anchor.weekday} disabled={disabled} onChange={event => onChange({ ...value, anchor: { ...value.anchor, weekday: event.target.value } })}>
            {(!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length) && <option value={value.anchor.weekday}>№ {value.anchor.weekday} — отсутствует</option>}
            {value.weekdays.map((day, index) => <option key={index} value={index + 1}>{day || `День ${index + 1}`}</option>)}
          </Select>}
        </Field>
      </section>
      {!state && <section className={styles.editorSection} aria-labelledby={`${id}-initial`}><h2 id={`${id}-initial`}>Начальная дата</h2><p>Для даты укажите числовой номер месяца в выбранном году.</p><CalendarDatePicker value={initial} showErrors={showErrors} disabled={disabled} onChange={onInitialChange} /></section>}
      </div>
    </div>
    {state && <section className={styles.editorSection} aria-labelledby={`${id}-delete`}><h2 id={`${id}-delete`}>Удаление календаря</h2><p>Удаление удалит правила календаря и текущую дату.</p><ActionRow><Button type="button" variant="danger" disabled={busy || disabled} onClick={onDelete}>Удалить календарь</Button></ActionRow></section>}
  </section>;
}
