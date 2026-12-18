import type { PropsWithChildren } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, DisclosureListItem, Field, IconButton, Input, List, MarkdownEditor, MarkdownViewer, Notification, PageHeader, Select, StatePanel, TabBar, Tooltip } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { useCampaignWorkspace } from './Shell';
import { useConfirmation } from './useConfirmation';
import { useDirtyDraft } from './Workspace';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { usePlayableCharacter } from './usePlayableCharacter';
import { buildJournalParticipantChanges, journalParticipantInput } from './journalChanges';
import type { JournalPartyDraftEntry } from './journalChanges';
import { CalendarDatePicker, dateDraft, toDate } from './CalendarDateFields';
import type { DateDraft } from './CalendarDateFields';
import { journalChangedEvent, publishJournalChanged } from './journalEvents';
import type { JournalKind, JournalParticipant, JournalRecord, JournalRecordSummary, JournalStatus } from './types';
import type { WorkspacePageOpen } from './WorkspacePageRequest';

const kindTabs = [
  { id: 'all', label: 'Все' },
  { id: 'quest', label: 'Задания' },
  { id: 'promise', label: 'Обещания' },
];
const kindLabel: Record<JournalKind, string> = { quest: 'Задание', promise: 'Обещание' };
const isDenied = (error: unknown) => error instanceof CampaignApiError && (error.status === 403 || error.status === 404);
const denial = () => <StatePanel kind="error" title="Журнал недоступен в текущем контексте." />;
const deadlineText = (deadline: JournalRecordSummary['deadline']) => deadline === null
  ? 'Без срока'
  : 'date' in deadline
    ? `${deadline.date.day} ${deadline.monthName}, год ${deadline.date.year}`
    : `Прежний срок: ${deadline.text}`;
const deadlineDraftFor = (record?: JournalRecord): DateDraft | undefined =>
  record?.deadline && 'date' in record.deadline ? dateDraft(record.deadline.date) : undefined;

export function PlayerJournal({ campaignId, openPage }: { campaignId: number; openPage: WorkspacePageOpen }) {
  const { sessionKey } = useWorkspace();
  const playable = usePlayableCharacter(campaignId);
  if (playable.loading && !playable.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (playable.error && !playable.data) return <ApiError error={playable.error} onRetry={playable.reload} />;
  if (!playable.eligible.length) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!playable.selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="player">
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode="player"
      characterId={playable.selected.id} characterName={playable.selected.name} openPage={openPage} canCreate />
  </JournalDirectory>;
}

function JournalDirectory({ campaignId, sessionKey, mode, children }: PropsWithChildren<{
  campaignId: number; sessionKey: string; mode: 'gm' | 'player';
}>) {
  const scope = `${sessionKey}:${campaignId}:${mode}:journal-directory`;
  return <CharacterDirectoryProvider scope={scope} campaignId={campaignId} mode={mode}>{children}</CharacterDirectoryProvider>;
}

export function JournalPage({
  campaignId, mode, characterId, characterName, recordId, openPage, closePage, onTitleResolved,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; characterName?: string; recordId?: string;
  openPage: WorkspacePageOpen; closePage: () => void; onTitleResolved?: (title: string) => void;
}) {
  const { sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { permissions, permissionsLoading } = campaign;
  if (mode === 'gm' && !permissions.canRead && !permissions.canWrite) {
    return <StatePanel kind="error" title="Нет доступа к журналу кампании." />;
  }
  if (mode === 'player' && !characterId) {
    return <PlayableJournalPage campaignId={campaignId} sessionKey={sessionKey} recordId={recordId}
      openPage={openPage} closePage={closePage} onTitleResolved={onTitleResolved} />;
  }
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode={mode}>
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode={mode}
      characterId={characterId} characterName={characterName} inspected={Boolean(characterId)}
      recordId={recordId} openPage={openPage} closePage={closePage} onTitleResolved={onTitleResolved}
      canCreate={mode === 'gm' && permissions.canWrite && !permissionsLoading} />
  </JournalDirectory>;
}

function PlayableJournalPage({ campaignId, sessionKey, recordId, openPage, closePage, onTitleResolved }: {
  campaignId: number; sessionKey: string; recordId?: string; openPage: WorkspacePageOpen; closePage: () => void;
  onTitleResolved?: (title: string) => void;
}) {
  const playable = usePlayableCharacter(campaignId);
  if (playable.loading && !playable.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (playable.error && !playable.data) return <ApiError error={playable.error} onRetry={playable.reload} />;
  if (!playable.eligible.length) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!playable.selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="player">
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode="player" characterId={playable.selected.id}
      characterName={playable.selected.name} recordId={recordId} openPage={openPage} closePage={closePage}
      onTitleResolved={onTitleResolved} canCreate />
  </JournalDirectory>;
}

function JournalList({
  campaignId, sessionKey, mode, characterId, characterName, inspected = false, recordId, openPage, closePage,
  onTitleResolved, canCreate = false,
}: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; characterName?: string;
  inspected?: boolean; recordId?: string; openPage: WorkspacePageOpen; closePage?: () => void;
  onTitleResolved?: (title: string) => void; canCreate?: boolean;
}) {
  const { api } = useWorkspace();
  const [kind, setKind] = useState<'all' | JournalKind>('all');
  const [closed, setClosed] = useState(false);
  const [creating, setCreating] = useState(false);
  const scope = `${sessionKey}:${campaignId}:${mode}:${inspected ? 'inspected' : 'active'}:${characterId ?? 'campaign'}`;
  const resource = useResource<JournalRecordSummary[]>(
    `${scope}:journal-list`,
    () => api.listJournalRecords(campaignId, mode === 'player' ? { characterId } : undefined),
    mode === 'gm' || Boolean(characterId),
  );
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === `${sessionKey}:${campaignId}`) resource.reload();
    };
    window.addEventListener(journalChangedEvent, changed);
    return () => window.removeEventListener(journalChangedEvent, changed);
  }, [campaignId, resource.reload, sessionKey]);
  const entries = (isDenied(resource.error) ? [] : resource.data ?? []).filter(entry =>
    (kind === 'all' || entry.kind === kind) && entry.closed === closed,
  );
  const openRecord = (entry: Pick<JournalRecordSummary, 'id' | 'title'>) => openPage(mode === 'gm'
    ? { type: 'journal-record', recordId: entry.id, title: entry.title }
    : { type: 'journal', ...(inspected ? { characterId, characterName } : {}), recordId: entry.id, title: entry.title });

  return <>
    <section aria-label="Задания и обещания" hidden={Boolean(recordId)}>
      <>
      <PageHeader title={inspected ? `Задания и обещания · ${characterName ?? 'Персонаж'}` : `Задания и обещания${characterName ? ` · ${characterName}` : ''}`} headingLevel={2} inset="none" />
      {canCreate && !creating && <Button type="button" onClick={() => setCreating(true)}>Создать запись</Button>}
      {creating && canCreate && !isDenied(resource.error) && <JournalEditor key={`${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:new`}
        campaignId={campaignId} mode={mode} characterId={characterId}
        activeCharacterId={mode === 'player' && !inspected ? characterId : undefined} inspected={inspected}
        onCancel={() => setCreating(false)} onAccessLost={() => setCreating(false)}
        onRereadList={() => api.listJournalRecords(campaignId, mode === 'player' ? { characterId } : undefined)
          .then(records => { resource.setData(records); })}
        onSaved={record => { setCreating(false); resource.reload(); if (record) openRecord(record); }} />}
      <TabBar aria-label="Вид записи" tabs={kindTabs} activeTabId={kind} onSelect={id => setKind(id as typeof kind)} />
      <label>Состояние
        <Select variant="single-line" value={closed ? 'closed' : 'open'} onChange={event => setClosed(event.target.value === 'closed')}>
          <option value="open">Открытые</option><option value="closed">Закрытые</option>
        </Select>
      </label>
      {resource.error && (isDenied(resource.error) ? denial() : <ApiError error={resource.error} onRetry={resource.reload} />)}
      {resource.loading && !resource.data && <StatePanel kind="loading">Загрузка журнала…</StatePanel>}
      {resource.data && !resource.error && !resource.data.length && <StatePanel kind="empty">Журнал пока пуст.</StatePanel>}
      {resource.data && !resource.error && resource.data.length > 0 && !entries.length && <StatePanel kind="empty">По выбранным фильтрам записей нет.</StatePanel>}
      {entries.length > 0 && <List aria-label="Записи журнала" layout="vertical" gap="small" stretch>
        {entries.map(entry => {
          const first = entry.kind === 'quest' ? 'Кто просит' : 'Кто обещает';
          const second = entry.kind === 'quest' ? 'Исполнители' : 'Кому обещают';
          return <DisclosureListItem key={entry.id} title={entry.title} titleAside={<Badge>{kindLabel[entry.kind]}</Badge>}
          description={`${first}: ${entry.parties.first.map(person => person.name).join(', ')} · ${second}: ${entry.parties.second.map(person => person.name).join(', ')} · Статус: ${entry.status?.name ?? 'Без статуса'} · ${deadlineText(entry.deadline)} · ${entry.closed ? 'Закрыто' : 'Открыто'}`}
            expanded={false} onExpandedChange={() => openRecord(entry)} />;
        })}
      </List>}
      </>
    </section>
    {recordId && <JournalRecordPage campaignId={campaignId} sessionKey={sessionKey} mode={mode} characterId={characterId}
      inspected={inspected} recordId={recordId} onClose={closePage} onTitleResolved={onTitleResolved} />}
  </>;
}

export function JournalRecordPage(props: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; inspected?: boolean;
  recordId: string; onClose?: () => void; onTitleResolved?: (title: string) => void;
}) {
  return <JournalDirectory campaignId={props.campaignId} sessionKey={props.sessionKey} mode={props.mode}>
    <JournalRecordPageContent {...props} />
  </JournalDirectory>;
}

function JournalRecordPageContent({
  campaignId, sessionKey, mode, characterId, inspected = false, recordId, onClose, onTitleResolved,
}: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; inspected?: boolean;
  recordId: string; onClose?: () => void; onTitleResolved?: (title: string) => void;
}) {
  const { api } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const [editing, setEditing] = useState(false);
  const accessLost = useRef(false);
  const scope = `${sessionKey}:${campaignId}:${mode}:${inspected ? 'inspected' : 'active'}:${characterId ?? 'campaign'}:journal-record:${recordId}`;
  const resource = useResource<JournalRecord>(scope, () => api.getJournalRecord(campaignId, recordId, mode === 'player' ? { characterId } : undefined));
  useEffect(() => { if (resource.data?.title) onTitleResolved?.(resource.data.title); }, [onTitleResolved, resource.data?.title]);
  useEffect(() => {
    if (!accessLost.current && ((!permissionsLoading && mode === 'gm' && !permissions.canRead && !permissions.canWrite) || isDenied(resource.error))) {
      accessLost.current = true;
      publishJournalChanged(sessionKey, campaignId);
      onClose?.();
    }
  }, [permissions.canRead, permissions.canWrite, permissionsLoading, campaignId, mode, onClose, resource.error, sessionKey]);
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === `${sessionKey}:${campaignId}`) resource.reload();
    };
    window.addEventListener(journalChangedEvent, changed);
    return () => window.removeEventListener(journalChangedEvent, changed);
  }, [campaignId, resource.reload, sessionKey]);
  if (resource.error && isDenied(resource.error)) return denial();
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  if (resource.loading && !resource.data) return <StatePanel kind="loading">Загрузка записи…</StatePanel>;
  if (!resource.data) return <StatePanel kind="empty">Запись недоступна.</StatePanel>;
  const readOnly = inspected || (mode === 'gm' && (!permissions.canWrite || permissionsLoading));
  const canManage = !readOnly && resource.data.canManage;
  return <article>
    {onClose && <IconButton icon="arrow-left" title="Назад к списку" ariaLabel="Назад к списку" variant="ghost" onClick={onClose} />}
    <PageHeader title={resource.data.title} subtitle={kindLabel[resource.data.kind]} headingLevel={2} inset="none" />
    <p>{resource.data.closed ? 'Закрыто' : 'Открыто'}</p>
    <p>Статус: {resource.data.status?.name ?? 'Без статуса'}</p>
    <PartyDetails record={resource.data} />
    <MarkdownViewer value={resource.data.description} />
    {!readOnly && canManage && !editing && <div>
      <Button type="button" onClick={() => setEditing(true)}>Изменить</Button>
      <RecordLifecycle campaignId={campaignId} mode={mode} characterId={characterId} record={resource.data}
        reload={resource.reload} onDeleted={onClose} />
    </div>}
    {editing && canManage && <JournalEditor key={`${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:${resource.data.id}`}
      campaignId={campaignId} mode={mode} characterId={characterId}
      inspected={false} record={resource.data} onCancel={() => setEditing(false)}
      onAccessLost={() => { setEditing(false); onClose?.(); }}
      onSaved={updated => { setEditing(false); if (updated) resource.setData(updated); else onClose?.(); }} />}
  </article>;
}

function PartyDetails({ record }: { record: JournalRecord }) {
  const first = record.kind === 'quest' ? 'Кто просит' : 'Кто обещает';
  const second = record.kind === 'quest' ? 'Исполнители' : 'Кому обещают';
  return <dl><dt>{first}</dt><dd>{record.parties.first.map(person => person.name).join(', ')}</dd>
    <dt>{second}</dt><dd>{record.parties.second.map(person => person.name).join(', ')}</dd>
     <dt>Срок</dt><dd>{deadlineText(record.deadline)}</dd></dl>;
}

type DraftEntry = { key: string; originalIndex?: number; participant: JournalParticipant; displayName?: string };
const makeDraft = (record?: JournalRecord) => ({
  first: (record?.parties.first ?? []).map((visible, index) => ({
    key: `first:${index}`, originalIndex: index, displayName: visible.name,
    participant: visible.characterId ? { characterId: visible.characterId } : { name: visible.name },
  })),
  second: (record?.parties.second ?? []).map((visible, index) => ({
    key: `second:${index}`, originalIndex: index, displayName: visible.name,
    participant: visible.characterId ? { characterId: visible.characterId } : { name: visible.name },
  })),
});

function JournalEditor({
  campaignId, mode, characterId, activeCharacterId, inspected, record, onCancel, onSaved,
  onAccessLost, onRereadList,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; activeCharacterId?: string; inspected: boolean;
  record?: JournalRecord; onCancel: () => void; onSaved: (record?: JournalRecord) => void; onAccessLost: () => void;
  onRereadList?: () => Promise<void>;
}) {
  const { api, sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { permissions, permissionsLoading } = campaign;
  const directory = useCharacterDirectory();
  const [kind, setKind] = useState<JournalKind>(record?.kind ?? 'quest');
  const [title, setTitle] = useState(record?.title ?? '');
  const [description, setDescription] = useState(record?.description ?? '');
  const [statusId, setStatusId] = useState(record?.status?.id ?? '');
  const [deadlineDraft, setDeadlineDraft] = useState<DateDraft | null | undefined>(() => deadlineDraftFor(record));
  const [parties, setParties] = useState<{ first: JournalPartyDraftEntry[]; second: JournalPartyDraftEntry[] }>(() => makeDraft(record));
  const [baseRecord, setBaseRecord] = useState(record);
  const calendar = useResource(`${sessionKey}:${campaignId}:journal-calendar`, () => api.getCalendar(campaignId));
  const [dateChoicesReady, setDateChoicesReady] = useState(false);
  const [dateMonthValid, setDateMonthValid] = useState(false);
  const [dateChoicesRevision, setDateChoicesRevision] = useState<string | undefined>();
  const [calendarRevisionUnconfirmed, setCalendarRevisionUnconfirmed] = useState(false);
  const canAssignStatus = Boolean(record?.canManage && !inspected
    && (mode !== 'gm' || permissions.canWrite && !permissionsLoading));
  const statuses = useResource<JournalStatus[]>(
    `${sessionKey}:${campaignId}:journal-statuses`,
    () => api.listJournalStatuses(campaignId),
    Boolean(record && canAssignStatus),
  );
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [reconcile, setReconcile] = useState(false);
  const [createUncertain, setCreateUncertain] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const identity = `${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:${record?.id ?? 'new'}`;
  const initial = useRef(JSON.stringify({ kind, title, description, statusId, deadlineDraft, parties }));
  const dirty = JSON.stringify({ kind, title, description, statusId, deadlineDraft, parties }) !== initial.current;
  useDirtyDraft(`journal-${identity}`, dirty && !busy);
  const confirmation = useConfirmation();
  const requestId = useRef(0);
  const liveIdentity = useRef(identity);
  liveIdentity.current = identity;
  useEffect(() => { requestId.current += 1; return () => { requestId.current += 1; }; }, [identity]);
  useEffect(() => {
    if (!record || !baseRecord || String(record.revision) === String(baseRecord.revision)
      || JSON.stringify(record.parties) !== JSON.stringify(baseRecord.parties)) return;
    const previous = baseRecord;
    setTitle(current => current === previous.title ? record.title : current);
    setDescription(current => current === previous.description ? record.description : current);
    setStatusId(current => current === (previous.status?.id ?? '') ? record.status?.id ?? '' : current);
    setDeadlineDraft(current => JSON.stringify(current) === JSON.stringify(deadlineDraftFor(previous)) ? deadlineDraftFor(record) : current);
    setBaseRecord(record);
  }, [baseRecord, record]);
  useEffect(() => {
    if (!record) return;
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === `${sessionKey}:${campaignId}`) statuses.reload();
    };
    window.addEventListener(journalChangedEvent, changed);
    return () => window.removeEventListener(journalChangedEvent, changed);
  }, [campaignId, record, sessionKey, statuses.reload]);
  const available = (directory?.records ?? []).filter(item => item.access.status === 'allowed').map(item => item.character);
  const firstLabel = kind === 'quest' ? 'Кто просит' : 'Кто обещает';
  const secondLabel = kind === 'quest' ? 'Исполнители' : 'Кому обещают';
  const updateEntry = (side: 'first' | 'second', key: string, participant: JournalParticipant, displayName?: string) =>
    setParties(current => ({ ...current, [side]: current[side].map(entry => entry.key === key ? { ...entry, participant, displayName } : entry) }));
  const append = (side: 'first' | 'second') => setParties(current => ({ ...current,
    [side]: [...current[side], { key: `${side}:new:${Math.random()}`, participant: { name: '' } }] }));
  const remove = (side: 'first' | 'second', key: string) =>
    setParties(current => ({ ...current, [side]: current[side].filter(entry => entry.key !== key) }));
  const validParties = parties.first.length > 0 && parties.second.length > 0
    && [...parties.first, ...parties.second].every(entry => 'characterId' in entry.participant
      ? Boolean(entry.participant.characterId.trim())
      : entry.participant.name.trim().length > 0);
  const activeLinked = !activeCharacterId || [...parties.first, ...parties.second].some(entry =>
    'characterId' in entry.participant && entry.participant.characterId === activeCharacterId);
  const publish = () => publishJournalChanged(sessionKey, campaignId);
  const save = async () => {
    if (busy || reconcile || inspected) return;
    if (!title.trim() || !validParties || !activeLinked) {
      setFieldError(!title.trim() ? 'Укажите название.' : !validParties ? 'Заполните обе стороны участниками.' : 'Добавьте ссылку на активного персонажа.');
      return;
    }
    const changedDeadlineDate = deadlineDraft && toDate(deadlineDraft);
    const oldLiveDate = record?.deadline && 'date' in record.deadline ? record.deadline.date : undefined;
    const deadlineChanged = record
      ? deadlineDraft === null ? Boolean(oldLiveDate)
        : Boolean(changedDeadlineDate && (!oldLiveDate || changedDeadlineDate.year !== oldLiveDate.year
          || changedDeadlineDate.month !== oldLiveDate.month || changedDeadlineDate.day !== oldLiveDate.day))
      : Boolean(changedDeadlineDate);
    if (deadlineDraft && !changedDeadlineDate) {
      setErrorText('Укажите допустимую дату срока.');
      return;
    }
    if (deadlineChanged && deadlineDraft && (calendarRevisionUnconfirmed || !calendar.data?.calendar
      || dateChoicesRevision !== String(calendar.data.calendar.revision) || !dateChoicesReady || !dateMonthValid)) {
      setErrorText(calendar.error
        ? 'Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.'
        : 'Дождитесь проверки даты по текущим правилам календаря.');
      return;
    }
    const request = ++requestId.current;
    setBusy(true); setErrorText(''); setFieldError('');
    try {
      if (!record) {
        const deadline = changedDeadlineDate && calendar.data?.calendar
          ? { deadline: { date: changedDeadlineDate, calendarRevision: calendar.data.calendar.revision } }
          : {};
        const created = await api.createJournalRecord(campaignId, {
          kind, title: title.trim(), description,
          parties: {
            first: parties.first.map(journalParticipantInput),
            second: parties.second.map(journalParticipantInput),
          },
          ...deadline,
        }, mode === 'player' ? { characterId } : undefined);
        if (request !== requestId.current || liveIdentity.current !== identity) return;
        publish(); onSaved(created);
      } else {
        const participantChanges = buildJournalParticipantChanges(baseRecord!, parties);
        const deadlineChange = deadlineDraft === null && oldLiveDate
          ? { deadline: null }
          : deadlineChanged && changedDeadlineDate && calendar.data?.calendar
            ? { deadline: { date: changedDeadlineDate, calendarRevision: calendar.data.calendar.revision } }
            : {};
        const patch = {
          expectedRevision: baseRecord!.revision,
          ...(title.trim() === baseRecord!.title ? {} : { title: title.trim() }),
          ...(description === baseRecord!.description ? {} : { description }),
          ...(statusId === (baseRecord!.status?.id ?? '') ? {} : { statusId: statusId || null }),
          ...deadlineChange,
          ...(participantChanges.length ? { participantChanges } : {}),
        };
        if (Object.keys(patch).length === 1) { onCancel(); return; }
        const updated = await api.changeJournalRecord(campaignId, baseRecord!.id, patch, mode === 'player' ? { characterId } : undefined);
        if (request !== requestId.current || liveIdentity.current !== identity) return;
        publish(); onSaved(updated);
      }
    } catch (error) {
      if (request !== requestId.current || liveIdentity.current !== identity) return;
      const apiError = error instanceof CampaignApiError ? error : undefined;
      if (apiError?.status === 403 || apiError?.status === 404) {
        publish();
        onAccessLost();
        return;
      }
      if (apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0 || apiError?.status === 502 || apiError?.status === 504) {
        setReconcile(true);
        if (!record && apiError.problem.code !== 'calendar_revision_conflict') setCreateUncertain(true);
        if (apiError.problem.code === 'calendar_revision_conflict') setCalendarRevisionUnconfirmed(true);
      }
      setErrorText(apiError?.status === 409
        ? apiError.problem.code === 'calendar_revision_conflict'
          ? 'Календарь изменился. Перечитайте календарь перед продолжением.'
          : 'Запись изменилась. Перечитайте данные перед продолжением.'
        : apiError?.unknownOutcome || apiError?.status === 0 || apiError?.status === 502 || apiError?.status === 504
          ? 'Результат сохранения неизвестен. Перечитайте данные; повтор автоматически не выполняется.'
          : apiError?.status === 403 || apiError?.status === 404
            ? 'Нет доступа к записи.'
            : 'Не удалось сохранить запись. Проверьте поля и попробуйте ещё раз.');
    } finally { if (request === requestId.current && liveIdentity.current === identity) setBusy(false); }
  };
  const reread = async () => {
    if (!record) {
      setBusy(true);
      try {
        await onRereadList?.();
        calendar.setData(await api.getCalendar(campaignId));
        setCalendarRevisionUnconfirmed(false);
        setErrorText(createUncertain
          ? 'Список и календарь перечитаны. Проверьте, не появилась ли запись; создание автоматически не повторяется.'
          : 'Список и календарь перечитаны. Проверьте дату и повторите создание явно.');
        setReconcile(false);
      } catch {
        setErrorText('Не удалось перечитать список.');
      } finally { setBusy(false); }
      return;
    }
    const request = ++requestId.current;
    setBusy(true);
    try {
      const latest = await api.getJournalRecord(campaignId, record.id, mode === 'player' ? { characterId } : undefined);
      if (request !== requestId.current || liveIdentity.current !== identity) return;
      const hadPartyChanges = buildJournalParticipantChanges(baseRecord!, parties).length > 0;
      const serverPartiesChanged = JSON.stringify(baseRecord!.parties) !== JSON.stringify(latest.parties);
      const latestCalendar = await api.getCalendar(campaignId);
      if (request !== requestId.current || liveIdentity.current !== identity) return;
      setTitle(current => current === baseRecord!.title ? latest.title : current);
      setDescription(current => current === baseRecord!.description ? latest.description : current);
      setStatusId(current => current === (baseRecord!.status?.id ?? '') ? latest.status?.id ?? '' : current);
      setDeadlineDraft(current => JSON.stringify(current) === JSON.stringify(deadlineDraftFor(baseRecord))
        ? deadlineDraftFor(latest)
        : current);
      calendar.setData(latestCalendar);
      setCalendarRevisionUnconfirmed(false);
      setBaseRecord(latest);
      if (hadPartyChanges || serverPartiesChanged) setParties(makeDraft(latest));
      setErrorText(hadPartyChanges || serverPartiesChanged
       ? 'Данные перечитаны. Черновик названия, описания, статуса и срока сохранён; изменения сторон сброшены. Внесите их заново.'
       : 'Данные перечитаны. Черновик сохранён; проверьте изменения перед новым сохранением.');
      setReconcile(false);
    } catch (error) {
      if (request !== requestId.current || liveIdentity.current !== identity) return;
      setErrorText(isDenied(error) ? 'Запись или доступ больше не доступны.' : 'Не удалось перечитать запись и календарь.');
    } finally { if (request === requestId.current) setBusy(false); }
  };
  if (inspected) return null;
  return <section aria-label={record ? 'Редактирование записи' : 'Создание записи'}>
    <>
    <PageHeader title={record ? 'Изменить запись' : 'Новая запись'} headingLevel={3} />
    {!record && <Field label="Вид записи" htmlFor={`journal-kind-${identity}`}>
      <Select id={`journal-kind-${identity}`} value={kind} onChange={event => setKind(event.target.value as JournalKind)}>
        <option value="quest">Задание</option><option value="promise">Обещание</option>
      </Select>
    </Field>}
    {record && canAssignStatus && <Field label="Статус" htmlFor={`journal-status-assignment-${identity}`}>
      <Select id={`journal-status-assignment-${identity}`} value={statusId}
        onChange={event => setStatusId(event.target.value)}>
        <option value="">Без статуса</option>
        {record.status && !statuses.data?.some(status => status.id === record.status?.id)
          && <option value={record.status.id}>{record.status.name}</option>}
        {(statuses.data ?? []).map(status => <option key={status.id} value={status.id}>{status.name}</option>)}
      </Select>
    </Field>}
    {record && statuses.error && <Notification kind="warning" eventKey="journal-status-read-error">Список статусов недоступен. Остальные изменения записи можно сохранить.</Notification>}
    {record?.deadline && 'text' in record.deadline && <p>{deadlineText(record.deadline)}</p>}
    {calendar.error && <Notification kind="warning" eventKey="journal-calendar-read-error">
      Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.
    </Notification>}
    {calendar.error && <Button type="button" variant="secondary" disabled={busy} onClick={calendar.reload}>Повторить чтение календаря</Button>}
    {deadlineDraft && !calendar.data?.calendar && <p>{record?.deadline && 'date' in record.deadline ? deadlineText(record.deadline) : 'Срок будет назначен после загрузки календаря.'}</p>}
    {calendar.data?.calendar && deadlineDraft && <CalendarDatePicker
      value={deadlineDraft}
      onChange={date => {
        if (date.year !== deadlineDraft.year || date.month !== deadlineDraft.month) {
          setDateChoicesReady(false);
          setDateMonthValid(false);
          setDateChoicesRevision(undefined);
        }
        setDeadlineDraft(date);
      }}
      campaignId={campaignId}
      revision={calendar.data.calendar.revision}
      choices
      showErrors
      disabled={busy}
      onRevisionMismatch={calendar.reload}
      onChoicesReady={(ready, valid, revision) => {
        setDateChoicesReady(ready);
        setDateMonthValid(valid);
        setDateChoicesRevision(revision);
      }}
      onForbidden={campaign.reloadPermissions}
    />}
    {!calendar.loading && !calendar.error && calendar.data?.calendar === null && <p>Календарь не настроен. Запись можно сохранить без срока.</p>}
    {calendar.data?.calendar && !deadlineDraft && <Button type="button" variant="secondary" disabled={busy} onClick={() => {
      setDeadlineDraft(dateDraft(calendar.data!.calendar!.currentDate));
      setErrorText('');
    }}>Назначить срок</Button>}
    {deadlineDraft === undefined && (!record || record.deadline === null) && <p>Без срока</p>}
    {deadlineDraft && <Button type="button" variant="secondary" disabled={busy} onClick={() => {
      setDeadlineDraft(record?.deadline && 'text' in record.deadline ? undefined : null);
      setErrorText('');
    }}>{record?.deadline && 'text' in record.deadline ? 'Вернуть прежний срок' : 'Убрать срок'}</Button>}
    {deadlineDraft === null && <p>Без срока</p>}
    <Field label="Название" htmlFor={`journal-title-${identity}`} error={fieldError && !title.trim() ? fieldError : undefined}>
      <Tooltip text={fieldError && !title.trim() ? fieldError : ''}>{props =>
        <span ref={props.ref}><Input id={`journal-title-${identity}`} aria-describedby={props['aria-describedby']}
          value={title} onChange={event => setTitle(event.target.value)} disabled={busy} /></span>}
      </Tooltip>
    </Field>
    <Field label="Описание" htmlFor={`journal-description-${identity}`}>
      <MarkdownEditor value={description} onChange={setDescription} textareaProps={{ id: `journal-description-${identity}` }} />
    </Field>
    <PartyEditor side="first" label={firstLabel} entries={parties.first} characters={available} disabled={busy} update={updateEntry} append={append} remove={remove} />
    <PartyEditor side="second" label={secondLabel} entries={parties.second} characters={available} disabled={busy} update={updateEntry} append={append} remove={remove} />
    {fieldError && <Notification kind="error" eventKey={fieldError}>{fieldError}</Notification>}
    {errorText && <Notification kind="error" eventKey={errorText}>{errorText}</Notification>}
    {reconcile && <Button type="button" variant="secondary" disabled={busy} onClick={reread}>{record ? 'Перечитать запись' : 'Перечитать список'}</Button>}
    <Button type="button" disabled={busy || reconcile || createUncertain} onClick={save}>{busy ? 'Сохранение…' : 'Сохранить'}</Button>
    <Button type="button" variant="secondary" disabled={busy} onClick={() => {
      if (!dirty) { onCancel(); return; }
      confirmation.confirm({ title: 'Отменить изменения?', message: 'Несохранённые изменения будут отброшены.', confirmLabel: 'Отменить изменения', confirmVariant: 'danger', onConfirm: onCancel });
    }}>Отмена</Button>
    {confirmation.dialog}
    </>
  </section>;
}

function PartyEditor({
  side, label, entries, characters, disabled, update, append, remove,
}: {
  side: 'first' | 'second'; label: string; entries: DraftEntry[]; characters: { id: string; name: string }[]; disabled: boolean;
  update: (side: 'first' | 'second', key: string, participant: JournalParticipant, displayName?: string) => void;
  append: (side: 'first' | 'second') => void; remove: (side: 'first' | 'second', key: string) => void;
}) {
  return <fieldset disabled={disabled}>
    <legend>{label}</legend>
    {entries.map((entry, index) => <div key={entry.key}>
      <label htmlFor={`journal-party-type-${side}-${entry.key}`}>Участник {index + 1}</label>
      <Select id={`journal-party-type-${side}-${entry.key}`} value={'characterId' in entry.participant ? 'character' : 'name'}
        onChange={event => update(side, entry.key, event.target.value === 'character' ? { characterId: '' } : { name: entry.displayName ?? ('name' in entry.participant ? entry.participant.name : '') })}>
        <option value="name">Имя</option><option value="character">Персонаж</option>
      </Select>
      {'characterId' in entry.participant
        ? <Select aria-label={`Персонаж, ${label}`} value={entry.participant.characterId}
            onChange={event => update(side, entry.key, { characterId: event.target.value }, characters.find(person => person.id === event.target.value)?.name)}>
            <option value="">Выберите персонажа</option>
            {characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
          </Select>
        : <Input aria-label={`Имя участника, ${label}`} value={entry.participant.name}
            onChange={event => update(side, entry.key, { name: event.target.value }, event.target.value)} />}
      <IconButton icon="close" title="Удалить участника" ariaLabel="Удалить участника" variant="ghost" onClick={() => remove(side, entry.key)} />
    </div>)}
    <Button type="button" variant="secondary" onClick={() => append(side)}>Добавить участника</Button>
  </fieldset>;
}

function RecordLifecycle({
  campaignId, mode, characterId, record, reload, onDeleted,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; record: JournalRecord; reload: () => void; onDeleted?: () => void;
}) {
  const { api, sessionKey } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsReread, setNeedsReread] = useState(false);
  const confirmation = useConfirmation();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const allowed = record.canManage && (mode !== 'gm' || permissions.canWrite && !permissionsLoading);
  const act = async (action: 'close' | 'reopen' | 'delete') => {
    if (!allowed || busy) return;
    setBusy(true); setError('');
    try {
      if (action === 'delete') {
        await api.deleteJournalRecord(campaignId, record.id, record.revision, mode === 'player' ? { characterId } : undefined);
        publishJournalChanged(sessionKey, campaignId);
        onDeleted?.();
        return;
      }
    const updated = await api.changeJournalRecord(campaignId, record.id, { expectedRevision: record.revision, closed: action === 'close' }, mode === 'player' ? { characterId } : undefined);
      publishJournalChanged(sessionKey, campaignId);
      if (updated) reload(); else onDeleted?.();
    } catch (failure) {
      const apiError = failure instanceof CampaignApiError ? failure : undefined;
      if (apiError?.status === 403 || apiError?.status === 404) {
        publishJournalChanged(sessionKey, campaignId);
        onDeleted?.();
        return;
      }
      setError(apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0
        ? 'Результат операции требует перечитывания. Действие не повторялось.'
        : apiError?.status === 403 || apiError?.status === 404 ? 'Нет доступа к записи.'
          : 'Не удалось изменить запись.');
      if (apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0) setNeedsReread(true);
    } finally { setBusy(false); }
  };
  if (!allowed) return null;
  return <div>
    <Button type="button" disabled={busy} onClick={() => void act(record.closed ? 'reopen' : 'close')}>{record.closed ? 'Открыть' : 'Закрыть'}</Button>
    <Button type="button" variant="secondary" disabled={busy} onClick={() => confirmation.confirm({
      title: 'Удалить запись?', message: 'Запись будет удалена и исчезнет из журнала.', confirmLabel: 'Удалить', confirmVariant: 'danger', onConfirm: () => { void act('delete'); },
    })}>Удалить</Button>
    {error && <Notification kind="error" eventKey={error}>{error}</Notification>}
    {needsReread && <Button type="button" variant="secondary" disabled={busy} onClick={() => { reload(); setNeedsReread(false); }}>Перечитать запись</Button>}
    {confirmation.dialog}
  </div>;
}
