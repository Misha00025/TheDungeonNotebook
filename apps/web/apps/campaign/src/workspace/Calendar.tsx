import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, DocumentView, EditableField, IconButton, Notification, NumberInput, Select, StatePanel, UiIcon, SaveTool, CancelTool } from '@tdn/shared';
import type { RecordMoveModel } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import { CampaignApiError } from './api';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useConfirmation } from './useConfirmation';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { CalendarDatePicker, calendarDateSelectionKey, dateDraft, positiveInt, prepareCalendarDateFields, toDate } from './CalendarDateFields';
import type { CalendarDateSelection, DateDraft } from './CalendarDateFields';
import type { CalendarDate, CalendarMonthView, CalendarRules, CalendarState } from './types';
import type { WorkspaceMode } from './WorkspacePageRequest';
import styles from './Calendar.module.css';
import { requestGuardedPageExit } from './CampaignPageExit';

export type CalendarMonthContext = { year: number; month: number; revision: CalendarState['revision'] };
export type CalendarJournalEvent = {
  id: string;
  day: number;
  text: string;
  accessibleLabel: string;
  supportingText?: string;
  onOpen: () => void;
};
export type CalendarJournalModel = CalendarMonthContext & { entries: CalendarJournalEvent[] };
type Props = {
  campaignId: number; mode: WorkspaceMode; canWrite: boolean; permissionsLoading: boolean; onForbidden: () => void;
  onMonthContext?: (context: CalendarMonthContext | null) => void;
  journal?: CalendarJournalModel;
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
  campaignId, mode, canWrite, permissionsLoading, onForbidden, onMonthContext, journal,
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
  const [exactSelection, setExactSelection] = useState<CalendarDateSelection>();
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
  const liveMonthContext = useRef(monthContext);
  liveMonthContext.current = monthContext;
  const validJournal = journal && monthContext && journal.year === monthContext.year && journal.month === monthContext.month
    && String(journal.revision) === String(monthContext.revision) ? journal : undefined;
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
  const setToday = async (openingKey: string, selection: CalendarDateSelection | undefined, reportResult: (result: CalendarDateSaveResult) => void) => {
    setExactSubmitted(true);
    const currentDate = exact && toDate(exact);
    const selectionDate = selection && toDate(selection.date);
    const currentKey = state && exact ? calendarDateSelectionKey(exact, state.revision, currentDate) : undefined;
    if (!state || !currentDate || !selection || !selectionDate || JSON.stringify(selection.date) !== JSON.stringify(exact)
      || JSON.stringify(selectionDate) !== JSON.stringify(currentDate)
      || selection.choicesRevision !== String(state.revision) || selection.choicesKey !== currentKey
      || !editable || busy || reconcile || !exactBaseline.current.open || exactBaseline.current.scope !== scopeKey
      || !exactBaseline.current.mounted || openingKey !== exactOpeningKey) {
      return;
    }
    setBusy(true);
    try {
      const saved = await api.putCalendarDate(campaignId, { expectedRevision: state.revision, currentDate });
      if (active.current && campaignRef.current === campaignId && exactBaseline.current.open
        && exactBaseline.current.scope === scopeKey && openingKey === exactOpeningKey) {
        reportResult({ campaignId, openingKey, revision: state.revision, saved });
      }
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
  const headings = state.rules.weekdays.map((label, index) => ({ key: `${index}:${label}`, label }));
  const eventsByDay = new Map<number, CalendarJournalEvent[]>();
  for (const event of validJournal?.entries ?? []) {
    const dayEvents = eventsByDay.get(event.day) ?? [];
    dayEvents.push({
      ...event,
      onOpen: () => {
        const current = liveMonthContext.current;
        if (current && current.year === journal?.year && current.month === journal?.month
          && String(current.revision) === String(journal?.revision)) event.onOpen();
      },
    });
    eventsByDay.set(event.day, dayEvents);
  }
  const activeView = validView ? view : undefined;
  const gridCells: CalendarCellModel[] = activeView ? [
    ...Array.from({ length: activeView.firstWeekday - 1 }, (_, index): CalendarCellModel => ({ day: undefined, key: `padding:${index}`, isToday: false, past: false, events: [] })),
    ...Array.from({ length: activeView.dayCount }, (_, index): CalendarCellModel => {
      const day = index + 1;
      const isToday = day === state.currentDate.day && activeView.month === state.currentDate.month && activeView.year === state.currentDate.year;
      const past = activeView.year < state.currentDate.year || activeView.year === state.currentDate.year
        && (activeView.month < state.currentDate.month || activeView.month === state.currentDate.month && day < state.currentDate.day);
      return {
        key: `day:${day}`, day, isToday, past,
        ariaLabel: `${day} ${activeView.months[activeView.month - 1]} ${activeView.year}${isToday ? ', Сегодня' : ''}`,
        events: eventsByDay.get(day) ?? [],
      };
    }),
  ] : [];
  if (activeView) while (gridCells.length % headings.length) {
    gridCells.push({ day: undefined, key: `padding:${gridCells.length}`, isToday: false, past: false, events: [] });
  }
  const choose = (coordinate: { year: number; month: number } | null) => {
    if (coordinate) setViewed(coordinate);
  };
  const changeYear = (year: number) => choose({ year, month: 1 });
  const move = (coordinate: { year: number; month: number } | null) => choose(coordinate);
  const displayMonth = viewed?.month ?? 1;
  const weekday = state.rules.weekdays[state.currentWeekday - 1] ?? '';
  const openSettings = () => {
    const rules = toRulesDraft(state.rules);
    const date = { year: '1', month: '1', day: '1' };
    setDraft(rules); setInitial(date); setEditorSubmitted(false); draftBaseline.current = JSON.stringify({ draft: rules, initial: date }); setEditor(true);
  };
  const calendarViewProps: CalendarViewProps = {
    summary: `${reconcile && reconcileKind === 'unknown' ? 'Последняя подтверждённая дата:' : 'Сегодня:'} ${dateText(state.currentDate)} · ${weekday}`,
    navigation: {
      months: (validView ? view?.months ?? [] : state.rules.months.map(m => m.name)).map((label, index) => ({ key: `${index}:${label}`, label })),
      month: displayMonth,
      year: viewed?.year ?? state.currentDate.year,
      enabled: Boolean(validView),
      busy,
      previousEnabled: Boolean(validView && view?.previous),
      nextEnabled: Boolean(validView && view?.next),
      onChooseMonth: month => choose({ year: viewed?.year ?? state.currentDate.year, month }),
      onYearInput: value => { const year = positiveInt(value); if (year) changeYear(year); },
      onPrevious: () => move(view?.previous ?? null),
      onNext: () => move(view?.next ?? null),
      onToday: () => setViewed({ year: state.currentDate.year, month: state.currentDate.month }),
    },
    timeControls: editable ? {
      disabled: busy || reconcile,
      busy,
      shiftOpen,
      shiftDays,
      shiftStartText: dateText(shiftStart?.currentDate ?? state.currentDate),
      shiftInvalid: shiftSubmitted && signedInt32(shiftDays) === undefined,
      shiftSubmitDisabled: signedInt32(shiftDays) === undefined,
      labels: {
        shiftOne: '+1 день',
        startShift: 'Сдвинуть на…',
        shiftInput: 'Сдвиг в днях',
        invalidShift: 'Введите целое число от −2 147 483 648 до 2 147 483 647.',
        submitShift: 'Применить сдвиг',
        submittingShift: 'Сдвигаем…',
        cancelShift: 'Отмена',
        exactDate: 'Установить дату…',
        settings: 'Настройки календаря',
      },
      onShiftOne: () => void submitShift('1'),
      onStartShift: () => {
        setShiftDays(''); shiftBaseline.current = ''; setShiftSubmitted(false); setShiftStart(state); setShiftOpen(true);
      },
      onChangeShift: setShiftDays,
      onSubmitShift: () => void submitShift(shiftDays),
      onCancelShift: cancelShift,
      onExactDate: openExactDate,
      onSettings: openSettings,
    } : undefined,
    reread: reconcile ? {
      busy,
      label: busy ? 'Перечитывание…' : 'Перечитать календарь',
      onClick: () => void readFresh(),
    } : undefined,
    month: {
      loading: !validView && !error,
      errorTitle: !validView && error
        ? error instanceof CampaignApiError && error.status === 403 ? 'Нет доступа к календарю.' : 'Не удалось загрузить месяц календаря.'
        : undefined,
      onRetry: () => setMonthAttempt(attempt => attempt + 1),
      headings,
      cells: gridCells,
      onTodayCell: node => { todayCellRef.current = node; },
    },
  };
  const exactPageState = { campaignId, revision: state.revision, currentDate: state.currentDate, busy, reconcile, editable, exact, exactSubmitted, exactSelection };
  const exactPageCommands = {
    setExact,
    setExactSelection,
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
      const { setExact: changeDate, setExactSelection: changeSelection, onForbidden: forbidden, onRevisionMismatch: mismatch } = boundCommands;
      return <CalendarDatePicker value={date ?? dateDraft(currentDate)} onChange={nextDate => {
        changeDate(nextDate);
      }} campaignId={boundCampaignId} revision={revision} choices showErrors={submitted} disabled={!canEdit || boundBusy || isReconciling}
        onSelection={changeSelection}
        onRevisionMismatch={mismatch} onForbidden={forbidden} />;
    },
    continuation: (result: CalendarDateSaveResult) => {
      if (active.current && campaignRef.current === result.campaignId && exactBaseline.current.open
        && exactBaseline.current.scope === scopeKey && exactBaseline.current.mounted
        && String(state.revision) === String(result.revision)) refreshAfterWrite(result.saved);
    },
  } satisfies Omit<ResultCampaignPage<typeof exactPageState, typeof exactPageCommands, CalendarDateSaveResult>, 'instance'>;
  return <section className={styles.page} aria-label="Календарь" aria-busy={busy || loading || undefined}>
    <CalendarView part="toolbar" {...calendarViewProps} />
    {writeErrorNotification}
    {noticeNotification}
    {reconcileNotification}
    <CampaignModalPage isOpen={exactOpen} openingKey={exactOpeningKey} page={exactPage} footer={(reportResult: (result: CalendarDateSaveResult) => boolean, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => <ActionRow>
      <Button type="button" disabled={!editable || busy || reconcile || !exactSelection} busy={busy} onClick={() => void exactPage.commands.setToday(exactOpeningKey, exactSelection, result => { reportResult(result); })}>{busy ? 'Сохранение…' : 'Применить'}</Button>
      {reconcile && <Button type="button" variant="secondary" disabled={busy} busy={busy} onClick={() => exactPage.commands.readFresh()}>{busy ? 'Перечитывание…' : 'Перечитать календарь'}</Button>}
      <Button type="button" variant="secondary" disabled={busy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
    </ActionRow>}
      title="Установить точную дату" size="compact" dismissDisabled={busy} />
    <CalendarView part="month" {...calendarViewProps} />
    <ConfirmationDialog isOpen={pendingDelete} title="Удалить календарь?" confirmLabel="Удалить календарь" disabled={busy} onConfirm={() => void deleteCalendar()} onCancel={() => setPendingDelete(false)}>
      Будут удалены правила календаря и текущая дата.
      {deleteWarning}
    </ConfirmationDialog>
    {confirmation.dialog}
  </section>;
}

type CalendarHeading = { key: string; label: string };
type CalendarCellModel = { key: string; day?: number; isToday: boolean; past: boolean; ariaLabel?: string; events: CalendarJournalEvent[] };
type CalendarNavigationModel = {
  months: CalendarHeading[]; month: number; year: number; enabled: boolean; busy: boolean;
  previousEnabled: boolean; nextEnabled: boolean;
  onChooseMonth: (month: number) => void; onYearInput: (value: string) => void;
  onPrevious: () => void; onNext: () => void; onToday: () => void;
};
type CalendarTimeControls = {
  disabled: boolean; busy: boolean; shiftOpen: boolean; shiftDays: string;
  shiftStartText: string; shiftInvalid: boolean; shiftSubmitDisabled: boolean;
  labels: { shiftOne: string; startShift: string; shiftInput: string; invalidShift: string; submitShift: string; submittingShift: string; cancelShift: string; exactDate: string; settings: string };
  onShiftOne: () => void; onStartShift: () => void; onChangeShift: (value: string) => void;
  onSubmitShift: () => void; onCancelShift: () => void; onExactDate: () => void; onSettings: () => void;
};
type CalendarViewProps = {
  summary: string; navigation: CalendarNavigationModel; timeControls?: CalendarTimeControls;
  reread?: { busy: boolean; label: string; onClick: () => void };
  month: {
    loading: boolean; errorTitle?: string; onRetry: () => void;
    headings: CalendarHeading[]; cells: CalendarCellModel[]; onTodayCell: (node: HTMLDivElement | null) => void;
  };
};
function CalendarView({ part, summary, navigation, timeControls, reread, month }: CalendarViewProps & { part: 'toolbar' | 'month' }) {
  if (part === 'toolbar') return <div className={styles.toolbar}>
    <div className={styles.overviewGroup}>
      <p className={styles.todaySummary}>{summary}</p>
      {timeControls && <div className={styles.commands}>
        <Button type="button" size="small" variant="secondary" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={timeControls.disabled} busy={timeControls.busy} onClick={timeControls.onShiftOne}>{timeControls.labels.shiftOne}</Button>
        {!timeControls.shiftOpen
          ? <Button type="button" size="small" variant="secondary" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={timeControls.disabled} onClick={timeControls.onStartShift}>{timeControls.labels.startShift}</Button>
          : <div className={styles.shiftDraft}>
            <p>Начальная дата: {timeControls.shiftStartText}</p>
            <EditableField kind="number" inputMode="numeric" state={{
              mode: 'edit',
              label: timeControls.labels.shiftInput,
              raw: timeControls.shiftDays,
              disabled: timeControls.disabled,
              validation: timeControls.shiftInvalid ? timeControls.labels.invalidShift : undefined,
              change: timeControls.onChangeShift,
            }} />
            <Button type="button" size="small" leadingIcon={<UiIcon icon="calendar-shift" />} disabled={timeControls.disabled || timeControls.shiftSubmitDisabled} busy={timeControls.busy} onClick={timeControls.onSubmitShift}>{timeControls.busy ? timeControls.labels.submittingShift : timeControls.labels.submitShift}</Button>
            <Button type="button" size="small" variant="secondary" disabled={timeControls.busy} onClick={timeControls.onCancelShift}>{timeControls.labels.cancelShift}</Button>
          </div>}
        <Button type="button" size="small" leadingIcon={<UiIcon icon="calendar-date" />} disabled={timeControls.disabled} onClick={timeControls.onExactDate}>{timeControls.labels.exactDate}</Button>
        <IconButton icon="settings" title={timeControls.labels.settings} ariaLabel={timeControls.labels.settings} size="small" disabled={timeControls.disabled} onClick={timeControls.onSettings} />
      </div>}
    </div>
    <CalendarNavigation {...navigation} />
    {reread && <ActionRow><Button type="button" variant="secondary" disabled={reread.busy} busy={reread.busy} onClick={reread.onClick}>{reread.label}</Button></ActionRow>}
  </div>;
  return month.errorTitle
    ? <StatePanel kind="error" title={month.errorTitle}><Button type="button" onClick={month.onRetry}>Повторить</Button></StatePanel>
    : month.loading
      ? <StatePanel kind="loading">Загрузка месяца…</StatePanel>
      : <CalendarGrid headings={month.headings} cells={month.cells} onTodayCell={month.onTodayCell} />;
}

function CalendarGrid({ headings, cells, onTodayCell }: { headings: CalendarHeading[]; cells: CalendarCellModel[]; onTodayCell: (node: HTMLDivElement | null) => void }) {
  const columns = headings.length;
  return <div className={styles.scroll}>
    <div className={styles.grid} style={{ gridTemplateColumns: `repeat(${columns}, minmax(5rem, 1fr))` }}>
      {headings.map(heading => <div className={styles.heading} key={heading.key}>{heading.label}</div>)}
      {cells.map(cell => <CalendarDay key={cell.key} model={cell} onTodayCell={cell.isToday ? onTodayCell : undefined} />)}
    </div>
  </div>;
}

function CalendarDay({ model, onTodayCell }: { model: CalendarCellModel; onTodayCell?: (node: HTMLDivElement | null) => void }) {
  return <div ref={onTodayCell} role={model.day ? 'group' : undefined} aria-label={model.ariaLabel} className={`${styles.day} ${model.past ? styles.past : ''} ${model.isToday ? styles.today : ''}`}>
    {model.day}{model.isToday && <span>Сегодня</span>}{model.events.map(event => <CalendarEvent key={event.id} event={event} />)}
  </div>;
}

function CalendarEvent({ event }: { event: CalendarJournalEvent }) {
  return <div>
    <Button type="button" size="small" variant="ghost" aria-label={event.accessibleLabel} onClick={event.onOpen}>{event.text}</Button>
    {event.supportingText && <span>{event.supportingText}</span>}
  </div>;
}

function CalendarNavigation({ months, month, year, enabled, busy, previousEnabled, nextEnabled, onChooseMonth, onYearInput, onPrevious, onNext, onToday }: {
  months: CalendarHeading[]; month: number; year: number; enabled: boolean; busy: boolean;
  previousEnabled: boolean; nextEnabled: boolean;
  onChooseMonth: (month: number) => void; onYearInput: (value: string) => void;
  onPrevious: () => void; onNext: () => void; onToday: () => void;
}) {
  return <div className={styles.navigation}>
    <IconButton icon="chevron-left" title="Предыдущий месяц" ariaLabel="Предыдущий месяц" size="small" disabled={!previousEnabled || busy} onClick={onPrevious} />
    <div className={styles.monthSelect}><Select aria-label="Месяц просмотра" value={String(month)} disabled={!enabled || busy} onChange={event => onChooseMonth(Number(event.target.value))}>
      {months.map((item, index) => <option key={item.key} value={index + 1}>{item.label}</option>)}
    </Select></div>
    <div className={styles.yearInput}><NumberInput aria-label="Год просмотра" min={1} max={2_147_483_647} step={1} value={String(year)} onValueChange={onYearInput} /></div>
    <IconButton icon="chevron-right" title="Следующий месяц" ariaLabel="Следующий месяц" size="small" disabled={!nextEnabled || busy} onClick={onNext} />
    <IconButton icon="calendar-date" title="К текущей дате" ariaLabel="К текущей дате" size="small" disabled={busy} onClick={onToday} />
  </div>;
}

function CalendarEditor({ initial, state, value, disabled, busy, onChange, onInitialChange, onCancel, onSave, onDelete, showErrors, reconcile, onReadFresh }: {
  initial: DateDraft; state: CalendarState | null; value: RulesDraft; disabled: boolean; busy: boolean;
  onChange: (rules: RulesDraft) => void; onInitialChange: (date: DateDraft) => void; onCancel: () => void; onSave: () => void; onDelete: () => void;
  showErrors: boolean;
  reconcile: boolean; onReadFresh: () => void;
}) {
  const editorRef = useRef<HTMLElement>(null);
  const nextRowKey = useRef(0);
  const [weekdayKeys, setWeekdayKeys] = useState(() => value.weekdays.map(() => `weekday:${nextRowKey.current++}`));
  const [monthKeys, setMonthKeys] = useState(() => value.months.map(() => `month:${nextRowKey.current++}`));
  const valueRef = useRef(value);
  const weekdayKeysRef = useRef(weekdayKeys);
  const monthKeysRef = useRef(monthKeys);
  const disabledRef = useRef(disabled);
  valueRef.current = value;
  weekdayKeysRef.current = weekdayKeys;
  monthKeysRef.current = monthKeys;
  disabledRef.current = disabled;
  const changeWeekdays = (weekdays: string[]) => {
    const current = valueRef.current;
    const next = { ...current, weekdays };
    valueRef.current = next;
    onChange(next);
  };
  const changeMonths = (months: MonthDraft[]) => {
    const current = valueRef.current;
    const next = { ...current, months };
    valueRef.current = next;
    onChange(next);
  };
  const moveRows = (list: 'weekdays' | 'months', keys: readonly string[], label: (index: number) => string): RecordMoveModel => ({
    rows: keys.map((key, index) => ({
      key,
      handleLabel: label(index),
      positionLabel: `${index + 1}`,
      targets: keys.flatMap((targetKey, targetIndex) => targetKey === key ? [] : [{ key: targetKey, label: `Позиция ${targetIndex + 1}` }]),
      previousKey: keys[index - 1],
      nextKey: keys[index + 1],
    })),
    disabled,
    move: (sourceKey, targetKey) => {
      if (disabledRef.current) return;
      const currentKeys = list === 'weekdays' ? weekdayKeysRef.current : monthKeysRef.current;
      const sourceIndex = currentKeys.indexOf(sourceKey);
      const targetIndex = currentKeys.indexOf(targetKey);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
      const current = valueRef.current;
      if (list === 'weekdays') {
        changeWeekdays(reorder(current.weekdays, sourceIndex, targetIndex));
        const nextKeys = reorder(currentKeys, sourceIndex, targetIndex);
        weekdayKeysRef.current = nextKeys;
        setWeekdayKeys(nextKeys);
      } else {
        changeMonths(reorder(current.months, sourceIndex, targetIndex));
        const nextKeys = reorder(currentKeys, sourceIndex, targetIndex);
        monthKeysRef.current = nextKeys;
        setMonthKeys(nextKeys);
      }
    },
  });
  const weekdayMove = moveRows('weekdays', weekdayKeys, index => `Переместить день недели ${index + 1}`);
  const monthMove = moveRows('months', monthKeys, index => `Переместить месяц ${index + 1}`);
  const updateWeekday = (key: string, name: string) => {
    const index = weekdayKeysRef.current.indexOf(key);
    if (index >= 0) changeWeekdays(valueRef.current.weekdays.map((item, i) => i === index ? name : item));
  };
  const updateMonth = (key: string, change: (month: MonthDraft) => MonthDraft) => {
    const index = monthKeysRef.current.indexOf(key);
    if (index >= 0) changeMonths(valueRef.current.months.map((month, i) => i === index ? change(month) : month));
  };
  const addWeekday = () => {
    changeWeekdays([...valueRef.current.weekdays, '']);
    const keys = [...weekdayKeysRef.current, `weekday:${nextRowKey.current++}`];
    weekdayKeysRef.current = keys;
    setWeekdayKeys(keys);
  };
  const addMonth = () => {
    changeMonths([...valueRef.current.months, { name: '', ordinaryDays: '30', leapDays: '', leapOnly: false }]);
    const keys = [...monthKeysRef.current, `month:${nextRowKey.current++}`];
    monthKeysRef.current = keys;
    setMonthKeys(keys);
  };
  const removeWeekday = (key: string) => {
    const index = weekdayKeysRef.current.indexOf(key);
    if (index < 0 || valueRef.current.weekdays.length < 2) return;
    changeWeekdays(valueRef.current.weekdays.filter((_, i) => i !== index));
    const keys = weekdayKeysRef.current.filter(item => item !== key);
    weekdayKeysRef.current = keys;
    setWeekdayKeys(keys);
  };
  const removeMonth = (key: string) => {
    const index = monthKeysRef.current.indexOf(key);
    if (index < 0 || valueRef.current.months.length < 2) return;
    changeMonths(valueRef.current.months.filter((_, i) => i !== index));
    const keys = monthKeysRef.current.filter(item => item !== key);
    monthKeysRef.current = keys;
    setMonthKeys(keys);
  };
  const numberError = (raw: string, label: string) => showErrors && !positiveInt(raw) ? `Введите ${label}: положительное целое число до 2 147 483 647.` : undefined;
  useEffect(() => {
    if (!showErrors) return;
    editorRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [showErrors]);
  const dateFields = (date: DateDraft, onDateChange: (date: DateDraft) => void) =>
    prepareCalendarDateFields(date, onDateChange, { disabled, showErrors });
  const document = {
    summary: {
      title: { mode: 'read' as const, value: state ? 'Настройки календаря' : 'Настройка календаря' },
      tools: [
        SaveTool(onSave, { disabled: disabled || busy, busy }),
        CancelTool(onCancel, { disabled: busy }),
        ...(reconcile ? [{ id: 'read-fresh', icon: 'view' as const, label: busy ? 'Перечитывание…' : 'Перечитать календарь', onClick: onReadFresh, disabled: busy, busy }] : []),
      ],
    },
    parameterGroups: [
      {
        key: 'weekdays', kind: 'named' as const, heading: 'Дни недели',
        fields: [{ key: 'name', label: 'День недели', sizing: 'editor' as const }],
        tableProps: { appearance: 'embedded' as const, density: 'compact' as const, minWidth: '34rem' },
        tools: [{ id: 'add-weekday', icon: 'add' as const, label: 'Добавить день недели', disabled, onClick: addWeekday }],
        move: weekdayMove,
        rows: value.weekdays.map((name, i) => {
          const key = weekdayKeys[i];
          return {
            key,
            values: { name: { mode: 'field' as const, kind: 'text' as const, state: {
              mode: 'edit' as const, label: `День недели ${i + 1}`, raw: name, disabled,
              validation: showErrors && !name.trim() ? 'Введите название дня недели.' : undefined,
              change: (next: string) => updateWeekday(key, next),
            } } },
            tools: [
              { id: 'up', icon: 'arrow-up' as const, label: `Переместить день недели ${i + 1} выше`, disabled: disabled || i === 0, onClick: () => weekdayMove.move(key, weekdayKeysRef.current[i - 1] ?? key) },
              { id: 'down', icon: 'arrow-down' as const, label: `Переместить день недели ${i + 1} ниже`, disabled: disabled || i === value.weekdays.length - 1, onClick: () => weekdayMove.move(key, weekdayKeysRef.current[i + 1] ?? key) },
              { id: 'delete', icon: 'delete' as const, label: `Удалить день недели ${i + 1}`, variant: 'danger' as const, disabled: disabled || value.weekdays.length < 2, onClick: () => removeWeekday(key) },
            ],
          };
        }),
      },
      {
        key: 'months', kind: 'named' as const, heading: 'Месяцы',
        fields: [
          { key: 'name', label: 'Название', sizing: 'editor' as const },
          { key: 'leapOnly', label: 'Только в високосном году' },
          { key: 'ordinaryDays', label: 'Обычных дней', sizing: 'editor' as const },
          { key: 'leapDays', label: 'Дней в високосном году', sizing: 'editor' as const },
        ],
        tableProps: { appearance: 'embedded' as const, density: 'compact' as const, minWidth: '68rem' },
        tools: [{ id: 'add-month', icon: 'add' as const, label: 'Добавить месяц', disabled, onClick: addMonth }],
        move: monthMove,
        rows: value.months.map((month, i) => {
          const key = monthKeys[i];
          const monthLabel = month.name || `месяц ${i + 1}`;
          return {
            key,
            values: {
              name: { mode: 'field' as const, kind: 'text' as const, state: {
                mode: 'edit' as const, label: `Название месяца ${i + 1}`, raw: month.name, disabled,
                validation: showErrors && !month.name.trim() ? 'Введите название месяца.' : undefined,
                change: (next: string) => updateMonth(key, current => ({ ...current, name: next })),
              } },
              leapOnly: { mode: 'field' as const, kind: 'checked' as const, state: {
                mode: 'edit' as const, label: `Только в високосном году: ${monthLabel}`, raw: month.leapOnly, disabled: disabled || !value.cycleEnabled,
                change: (checked: boolean) => updateMonth(key, current => ({ ...current, leapOnly: checked })),
              } },
              ordinaryDays: !month.leapOnly ? { mode: 'field' as const, kind: 'number' as const, inputMode: 'numeric' as const, state: {
                mode: 'edit' as const, label: `Обычных дней: ${monthLabel}`, raw: month.ordinaryDays, disabled,
                validation: numberError(month.ordinaryDays, 'положительное количество обычных дней'),
                change: (raw: string) => updateMonth(key, current => ({ ...current, ordinaryDays: raw })),
              } } : undefined,
              leapDays: { mode: 'field' as const, kind: 'number' as const, inputMode: 'numeric' as const, state: {
                mode: 'edit' as const, label: `Дней в високосном году: ${monthLabel}`, raw: month.leapDays, disabled,
                validation: month.leapOnly && showErrors && !positiveInt(month.leapDays)
                  ? 'Для месяца, существующего только в високосном году, укажите положительную длину.'
                  : month.leapDays !== '' ? numberError(month.leapDays, 'положительную длину високосного месяца') : undefined,
                change: (raw: string) => updateMonth(key, current => ({ ...current, leapDays: raw })),
              } },
            },
            tools: [
              { id: 'up', icon: 'arrow-up' as const, label: `Переместить месяц ${i + 1} выше`, disabled: disabled || i === 0, onClick: () => monthMove.move(key, monthKeysRef.current[i - 1] ?? key) },
              { id: 'down', icon: 'arrow-down' as const, label: `Переместить месяц ${i + 1} ниже`, disabled: disabled || i === value.months.length - 1, onClick: () => monthMove.move(key, monthKeysRef.current[i + 1] ?? key) },
              { id: 'delete', icon: 'delete' as const, label: `Удалить месяц ${i + 1}`, variant: 'danger' as const, disabled: disabled || value.months.length < 2, onClick: () => removeMonth(key) },
            ],
          };
        }),
      },
      {
        key: 'leap-cycle', kind: 'service' as const, heading: 'Високосный цикл',
        fields: [
          {
            key: 'enabled', kind: 'checked' as const, label: 'Использовать цикл',
            value: { mode: 'edit' as const, label: 'Использовать цикл', raw: value.cycleEnabled, disabled,
              validation: showErrors && !value.cycleEnabled && value.months.some(month => month.leapOnly || month.leapDays !== '')
                ? 'Указаны длины или месяцы для високосного года. Включите цикл или исправьте черновик.'
                : undefined,
              change: (checked: boolean) => onChange({ ...value, cycleEnabled: checked }) },
          },
          ...(value.cycleEnabled ? [
            { key: 'first-year', kind: 'number' as const, label: 'Первый год', inputMode: 'numeric' as const,
              value: { mode: 'edit' as const, label: 'Первый год', raw: value.leapCycle.firstYear, disabled,
                validation: numberError(value.leapCycle.firstYear, 'первый год'),
                change: (raw: string) => onChange({ ...value, leapCycle: { ...value.leapCycle, firstYear: raw } }) } },
            { key: 'interval', kind: 'number' as const, label: 'Интервал', inputMode: 'numeric' as const,
              value: { mode: 'edit' as const, label: 'Интервал', raw: value.leapCycle.interval, disabled,
                validation: numberError(value.leapCycle.interval, 'положительный интервал'),
                change: (raw: string) => onChange({ ...value, leapCycle: { ...value.leapCycle, interval: raw } }) } },
          ] : []),
        ],
      },
      {
        key: 'anchor', kind: 'service' as const, heading: 'Точка отсчёта недели',
        fields: [
          { key: 'date-guidance', kind: 'read' as const, label: 'Дата', text: 'Укажите числовой номер месяца в выбранном году; в году без месяца номер не существует.' },
          ...dateFields(value.anchor.date, date => onChange({ ...value, anchor: { ...value.anchor, date } })),
          {
            key: 'weekday', kind: 'choice' as const, label: 'День недели',
            value: { mode: 'edit' as const, label: 'День недели', raw: value.anchor.weekday, disabled,
              validation: showErrors && (!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length)
                ? 'Выберите существующий день недели.' : undefined,
              change: (raw: string) => onChange({ ...value, anchor: { ...value.anchor, weekday: raw } }) },
            options: [
              ...((!positiveInt(value.anchor.weekday) || Number(value.anchor.weekday) > value.weekdays.length)
                ? [{ key: value.anchor.weekday, label: `№ ${value.anchor.weekday} — отсутствует` }]
                : []),
              ...value.weekdays.map((day, index) => ({ key: String(index + 1), label: day || `День ${index + 1}` })),
            ],
          },
        ],
      },
      ...(!state ? [{
        key: 'initial-date', kind: 'service' as const, heading: 'Начальная дата',
        fields: [
          { key: 'date-guidance', kind: 'read' as const, label: 'Дата', text: 'Укажите числовой номер месяца в выбранном году.' },
          ...dateFields(initial, onInitialChange),
        ],
      }] : []),
    ],
    documents: [],
  };
  return <section ref={editorRef} className={styles.page} aria-label={state ? 'Настройки календаря' : 'Настройка календаря'} aria-busy={busy || undefined}>
    <DocumentView document={document} readTitle="host" />
    {state && <section className={styles.editorSection} aria-label="Удаление календаря"><h2>Удаление календаря</h2><p>Удаление удалит правила календаря и текущую дату.</p><ActionRow><Button type="button" variant="danger" disabled={busy || disabled} onClick={onDelete}>Удалить календарь</Button></ActionRow></section>}
  </section>;
}
