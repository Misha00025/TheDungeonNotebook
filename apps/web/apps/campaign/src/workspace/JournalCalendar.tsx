import { useEffect, useRef, useState } from 'react';
import { Button, Notification } from './CampaignSheetUI';
import { CalendarPage } from './Calendar';
import type { CalendarMonthContext, CalendarJournalModel } from './Calendar';
import { CampaignApiError } from './api';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { usePlayableCharacter } from './usePlayableCharacter';
import { journalChangedEvent } from './journalEvents';
import type { CalendarDueResponse, CalendarDeadlineBlocker } from './types';
import type { WorkspaceMode, WorkspacePageOpen } from './WorkspacePageRequest';

type Props = {
  campaignId: number;
  mode: WorkspaceMode;
  canWrite: boolean;
  permissionsLoading: boolean;
  onForbidden: () => void;
  openPage: WorkspacePageOpen;
};

export function JournalCalendarPage(props: Props) {
  return props.mode === 'gm'
    ? <JournalCalendarComposition {...props} />
    : <PlayableJournalCalendar {...props} />;
}

function PlayableJournalCalendar(props: Props) {
  const playable = usePlayableCharacter(props.campaignId);
  return <JournalCalendarComposition {...props} characterId={playable.selected?.id} characterName={playable.selected?.name} />;
}

function JournalCalendarComposition({
  campaignId, mode, canWrite, permissionsLoading, onForbidden, openPage, characterId, characterName,
}: Props & { characterId?: string; characterName?: string }) {
  const { api, sessionKey } = useWorkspace();
  const [month, setMonth] = useState<CalendarMonthContext | null>(null);
  const [blockers, setBlockers] = useState<CalendarDeadlineBlocker[]>([]);
  const [dueInvalid, setDueInvalid] = useState(false);
  const scope = mode === 'gm' ? 'gm' : characterId ?? 'no-playable-character';
  const queryKey = JSON.stringify([sessionKey, campaignId, mode, scope, month?.year, month?.month, month?.revision === undefined ? undefined : String(month.revision)]);
  const liveScope = useRef({ queryKey, month });
  liveScope.current = { queryKey, month };
  const due = useResource<CalendarDueResponse>(
    queryKey,
    () => api.listJournalDue(campaignId, month!.year, month!.month, month!.revision, mode === 'player' ? { characterId: characterId! } : undefined),
    Boolean(month && (mode === 'gm' || characterId)),
  );

  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== `${sessionKey}:${campaignId}`) return;
      setBlockers([]);
      setDueInvalid(true);
      due.reload();
    };
    window.addEventListener(journalChangedEvent, changed);
    return () => window.removeEventListener(journalChangedEvent, changed);
  }, [campaignId, due.reload, sessionKey]);
  useEffect(() => {
    if (due.data && !due.loading && !due.error) setDueInvalid(false);
  }, [due.data, due.error, due.loading]);

  const response = due.data;
  const journal: CalendarJournalModel | undefined = !dueInvalid && !due.error && month && response
    && response.year === month.year && response.month === month.month
    && String(response.calendarRevision) === String(month.revision)
    ? {
      year: month.year, month: month.month, revision: month.revision,
      entries: response.entries.map(entry => {
        const openingScope = queryKey;
        const openingMonth = month;
        return {
          id: entry.id,
          day: entry.day,
          text: entry.title,
          accessibleLabel: `${entry.title}${entry.closed ? ', закрыто' : ''}`,
          supportingText: entry.closed ? 'Закрыто' : undefined,
          onOpen: () => {
            const current = liveScope.current;
            if (current.queryKey !== openingScope || !current.month || current.month.year !== openingMonth.year
              || current.month.month !== openingMonth.month || String(current.month.revision) !== String(openingMonth.revision)) return;
            if (mode === 'gm') openPage({ type: 'journal-record', recordId: entry.id, title: entry.title });
            else if (characterId) openPage({
              type: 'journal', characterId, characterName, recordId: entry.id, title: entry.title, returnToCalendar: true,
            });
          },
        };
      }),
    }
    : undefined;
  const handleWriteError = (error: unknown) => {
    if (!(error instanceof CampaignApiError) || error.problem.code !== 'journal_deadline_conflict') return false;
    setBlockers(error.problem.blockers ?? []);
    return true;
  };

  return <>
    {blockers.length > 0 && <section aria-label="Записи блокируют изменение календаря">
      <Notification kind="warning" eventKey="journal-deadline-conflict">
        Изменение календаря заблокировано сроками. Исправьте указанные записи и явно повторите сохранение правил.
      </Notification>
      {blockers.map(blocker => <p key={blocker.id}>
        <Button type="button" variant="ghost" onClick={() => openPage({ type: 'journal-record', recordId: blocker.id, title: blocker.title })}>
          {blocker.title} — {blocker.date.day}.{blocker.date.month}.{blocker.date.year}
        </Button>
      </p>)}
    </section>}
    {due.error && !(due.error instanceof CampaignApiError && due.error.problem.code === 'calendar_revision_conflict')
      && <Notification kind="warning" eventKey="calendar-journal-due-error">
        Сроки временно недоступны; календарь остаётся доступен.
      </Notification>}
    {due.error && !(due.error instanceof CampaignApiError && due.error.problem.code === 'calendar_revision_conflict')
      && <Button type="button" variant="secondary" onClick={() => { setDueInvalid(true); due.reload(); }}>Повторить загрузку сроков</Button>}
    <CalendarPage
      campaignId={campaignId}
      mode={mode}
      canWrite={canWrite}
      permissionsLoading={permissionsLoading}
      onForbidden={onForbidden}
      onMonthContext={setMonth}
      journal={journal}
      onWriteError={handleWriteError}
      onWriteSuccess={() => setBlockers([])}
      deleteWarning={<p>Живые сроки записей сохранятся как исторический текст и больше не будут отображаться в календаре.</p>}
    />
  </>;
}
