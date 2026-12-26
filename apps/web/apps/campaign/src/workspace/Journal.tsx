import type { PropsWithChildren } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionRow, Button, DocumentView, Field, IconButton, Input, List, ListItem, Notification, SearchableCardList, Select, StatePanel } from './CampaignSheetUI';
import type { CollectionEntry, CollectionViewModel, CollectionCardTool, DocumentModel, DocumentServiceField, FeedbackModel } from '@tdn/shared';
import { DeleteTool, EditTool, SaveTool, CancelTool } from '@tdn/shared';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { useCampaignWorkspace } from './Shell';
import { useConfirmation } from './useConfirmation';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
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
import MaterialSearchLayout from './MaterialSearchLayout';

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
  if (mode === 'gm' && !recordId) {
    return <StatePanel kind="empty">Выберите задание или обещание в дереве кампании.</StatePanel>;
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

export function JournalCreatePage({ campaignId, kind, onCancel, onCreated }: {
  campaignId: number; kind: JournalKind; onCancel: () => void; onCreated: (record: JournalRecord | undefined) => void;
}) {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  if (permissionsLoading) return <StatePanel kind="loading">Проверка доступа…</StatePanel>;
  if (!permissions.canWrite) return <StatePanel kind="error">Нет доступа к созданию записей журнала.</StatePanel>;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="gm">
    <JournalEditor
      campaignId={campaignId}
      mode="gm"
      inspected={false}
      fixedKind={kind}
       onCancel={onCancel}
       onAccessLost={onCancel}
       onSaved={onCreated}
    />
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
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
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
  const denied = isDenied(resource.error);
  const query = search.trim().toLocaleLowerCase();
  const grouped = { quests: [] as JournalRecordSummary[], promises: [] as JournalRecordSummary[], closed: [] as JournalRecordSummary[] };
  const snapshot = denied ? undefined : resource.data;
  for (const entry of snapshot ?? []) {
    if (query && !entry.title.toLocaleLowerCase().includes(query)) continue;
    if (entry.closed) grouped.closed.push(entry);
    else if (entry.kind === 'quest') grouped.quests.push(entry);
    else grouped.promises.push(entry);
  }
  const visibleCount = grouped.quests.length + grouped.promises.length + grouped.closed.length;
  const openRecord = (entry: Pick<JournalRecordSummary, 'id' | 'title'>) => openPage(mode === 'gm'
    ? { type: 'journal-record', recordId: entry.id, title: entry.title }
    : { type: 'journal', ...(inspected ? { characterId, characterName } : {}), recordId: entry.id, title: entry.title });
  const collectionState = resource.error && !snapshot
    ? {
        kind: 'failed' as const,
        failure: {
          id: 'journal-list-failure',
          tone: 'error' as const,
          message: 'Не удалось загрузить журнал.',
          retry: { id: 'retry-journal-list', icon: 'undo' as const, label: 'Повторить загрузку', onClick: resource.reload },
        },
      }
    : resource.loading && !snapshot
      ? { kind: 'loading' as const, message: 'Загрузка журнала…' }
      : snapshot === undefined
        ? { kind: 'loading' as const, message: 'Загрузка журнала…' }
        : visibleCount > 0
          ? { kind: 'ready' as const, refreshing: resource.loading }
          : snapshot.length === 0
            ? { kind: 'empty' as const, message: 'Журнал пока пуст.', refreshing: resource.loading }
            : { kind: 'noMatches' as const, message: 'По запросу записи не найдены.', refreshing: resource.loading };
  const feedback: FeedbackModel[] = resource.error && snapshot ? [{
    id: 'journal-list-refresh-failure',
    tone: 'error',
    message: 'Не удалось обновить журнал. Показаны ранее загруженные записи.',
    retry: { id: 'retry-journal-list', icon: 'undo', label: 'Повторить загрузку', onClick: resource.reload },
  }] : [];
  const childSearch = { label: 'Поиск по названию записи', query: '', change: setSearch };
  const groups: CollectionViewModel[] = visibleCount === 0 ? [] : [
    { id: 'quests', title: 'Задания', records: grouped.quests },
    { id: 'promises', title: 'Обещания', records: grouped.promises },
    { id: 'closed', title: 'Закрыто', records: grouped.closed },
  ].map(group => ({
    id: group.id,
    title: group.title,
    search: childSearch,
    tools: [],
    state: { kind: 'ready' as const, refreshing: resource.loading },
    feedback: [],
    entries: group.records.map(entry => {
      const first = entry.kind === 'quest' ? 'Кто просит' : 'Кто обещает';
      const second = entry.kind === 'quest' ? 'Исполнители' : 'Кому обещают';
      const firstNames = entry.parties.first.map(person => person.name).filter(Boolean);
      const secondNames = entry.parties.second.map(person => person.name).filter(Boolean);
      const parties = [
        firstNames.length > 0 ? `${first}: ${firstNames.join(', ')}` : undefined,
        secondNames.length > 0 ? `${second}: ${secondNames.join(', ')}` : undefined,
      ].filter(Boolean).join(' · ');
      const tags = [
        entry.status ? { key: 'status', label: `Статус: ${entry.status.name}` } : undefined,
        entry.deadline !== null ? { key: 'deadline', label: `Срок: ${deadlineText(entry.deadline)}` } : undefined,
      ].filter((tag): tag is { key: string; label: string } => tag !== undefined);
      const summary: CollectionEntry['summary'] = {
        title: entry.title,
        description: parties ? { mode: 'read', text: parties } : undefined,
        tags: tags.length > 0 ? { mode: 'read', items: tags } : undefined,
        tools: [],
      };
      return {
        id: `journal:${entry.id}`,
        summary,
        open: { kind: 'command' as const, run: () => openRecord(entry) },
      };
    }),
    groups: [],
  }));
  const createTools = canCreate && !creating ? [{
    id: 'create-journal-record',
    icon: 'add' as const,
    label: 'Создать запись',
    onClick: () => setCreating(true),
  }] : [];

  return <>
    <section aria-label={characterName ? `Задания и обещания персонажа ${characterName}` : 'Задания и обещания'} hidden={Boolean(recordId)}>
      <MaterialSearchLayout>
        {denied
          ? denial()
          : <>
          {creating && canCreate && <JournalEditor key={`${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:new`}
            campaignId={campaignId} mode={mode} characterId={characterId}
            activeCharacterId={mode === 'player' && !inspected ? characterId : undefined} inspected={inspected}
            onCancel={() => setCreating(false)} onAccessLost={() => setCreating(false)}
            onRereadList={() => api.listJournalRecords(campaignId, mode === 'player' ? { characterId } : undefined)
              .then(records => { resource.setData(records); })}
            onSaved={record => { setCreating(false); resource.reload(); if (record) openRecord(record); }} />}
          <SearchableCardList collection={{
            id: `journal:${scope}`,
            title: characterName ? `Задания и обещания персонажа ${characterName}` : 'Задания и обещания',
            search: { label: 'Поиск по названию записи', placeholder: 'Поиск по названию', query: search, change: setSearch },
            tools: createTools,
            state: collectionState,
            feedback,
            entries: [],
            groups,
          }} />
        </>}
      </MaterialSearchLayout>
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
  const lifecycle = useRecordLifecycle({ campaignId, mode, characterId, inspected, record: resource.data, reload: resource.reload, onDeleted: onClose });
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
  const readOnly = inspected || (mode === 'gm' && (!permissions.canWrite || permissionsLoading));
  const canManage = Boolean(!readOnly && resource.data?.canManage);
  if (resource.error && isDenied(resource.error)) return denial();
  if (resource.error && !resource.data) return <ApiError error={resource.error} onRetry={resource.reload} />;
  if (resource.loading && !resource.data) return <StatePanel kind="loading">Загрузка записи…</StatePanel>;
  if (!resource.data) return <StatePanel kind="empty">Запись недоступна.</StatePanel>;
  if (editing && canManage) {
    return <JournalEditor key={`${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:${resource.data.id}`}
      campaignId={campaignId} mode={mode} characterId={characterId}
      inspected={false} record={resource.data} onCancel={() => setEditing(false)}
      onAccessLost={() => { setEditing(false); onClose?.(); }}
      onSaved={updated => { setEditing(false); if (updated) resource.setData(updated); else onClose?.(); }} />;
  }
  const readTools: CollectionCardTool[] = [
    ...(canManage ? [EditTool(() => setEditing(true))] : []),
    ...lifecycle.tools,
    ...(resource.error ? [{
      id: 'journal-record-retry',
      icon: 'undo' as const,
      label: 'Перечитать запись',
      disabled: resource.loading,
      onClick: resource.reload,
    }] : []),
  ];
  const firstLabel = resource.data.kind === 'quest' ? 'Кто просит' : 'Кто обещает';
  const secondLabel = resource.data.kind === 'quest' ? 'Исполнители' : 'Кому обещают';
  const document: DocumentModel = {
    summary: { title: { mode: 'read', value: resource.data.title }, tools: readTools },
    parameterGroups: [
      {
        key: 'record-details',
        kind: 'service',
        fields: [
          { key: 'kind', kind: 'read', label: 'Вид', text: kindLabel[resource.data.kind] },
          { key: 'closed', kind: 'read', label: 'Состояние', text: resource.data.closed ? 'Закрыта' : 'Открыта' },
          { key: 'status', kind: 'read', label: 'Статус', text: resource.data.status?.name ?? 'Без статуса' },
          { key: 'deadline', kind: 'read', label: 'Срок', text: deadlineText(resource.data.deadline) },
        ],
      },
      {
        key: 'participants',
        kind: 'named',
        fields: [{ key: 'role', label: 'Сторона' }, { key: 'value', label: 'Участники' }],
        rows: [
          { key: 'first', values: { role: { text: firstLabel }, value: { text: resource.data.parties.first.map(person => person.name).join(', ') } } },
          { key: 'second', values: { role: { text: secondLabel }, value: { text: resource.data.parties.second.map(person => person.name).join(', ') } } },
        ],
      },
    ],
    body: resource.data.description.trim() ? { mode: 'read', text: resource.data.description } : undefined,
    documents: [],
  };
  return <article aria-label={`Запись ${resource.data.title}`}>
    <MaterialSearchLayout>
      <>
      {resource.error && <Notification kind="warning" eventKey={resource.error}>Не удалось обновить запись. Показаны последние загруженные данные.</Notification>}
      {lifecycle.error && <Notification kind="error" eventKey={lifecycle.error}>{lifecycle.error}</Notification>}
      <DocumentView document={document} readTitle="host" />
      {lifecycle.confirmation}
      </>
    </MaterialSearchLayout>
  </article>;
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
  onAccessLost, onRereadList, fixedKind,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; activeCharacterId?: string; inspected: boolean;
  record?: JournalRecord; onCancel: () => void; onSaved: (record?: JournalRecord) => void; onAccessLost: () => void;
  onRereadList?: () => Promise<void>;
  fixedKind?: JournalKind;
}) {
  const { api, sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { permissions, permissionsLoading } = campaign;
  const directory = useCharacterDirectory();
  const [kind, setKind] = useState<JournalKind>(record?.kind ?? fixedKind ?? 'quest');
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
  const [dateChoicesKey, setDateChoicesKey] = useState<string>();
  const [appliedDeadlineChoicesKey, setAppliedDeadlineChoicesKey] = useState<string>();
  const [deadlinePickerOpen, setDeadlinePickerOpen] = useState(false);
  const [deadlinePickerDraft, setDeadlinePickerDraft] = useState<DateDraft>();
  const deadlinePickerInitial = useRef<DateDraft | undefined>(undefined);
  const deadlineActionRef = useRef<HTMLButtonElement>(null);
  const wasDeadlinePickerOpen = useRef(false);
  const [calendarRevisionUnconfirmed, setCalendarRevisionUnconfirmed] = useState(false);
  const canAssignStatus = Boolean(record?.canManage && !inspected
    && (mode !== 'gm' || permissions.canWrite && !permissionsLoading));
  const statuses = useResource<JournalStatus[]>(
    `${sessionKey}:${campaignId}:journal-statuses`,
    () => api.listJournalStatuses(campaignId),
    Boolean(record && canAssignStatus),
  );
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorTextValue] = useState('');
  const [errorEvent, setErrorEvent] = useState(0);
  const [reconcile, setReconcile] = useState(false);
  const [createUncertain, setCreateUncertain] = useState(false);
  const [fieldError, setFieldErrorValue] = useState('');
  const [fieldErrorEvent, setFieldErrorEvent] = useState(0);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const firstPartyAddRef = useRef<HTMLButtonElement>(null);
  const secondPartyAddRef = useRef<HTMLButtonElement>(null);
  const setErrorText = (message: string) => {
    setErrorTextValue(message);
    if (message) setErrorEvent(current => current + 1);
  };
  const setFieldError = (message: string) => {
    setFieldErrorValue(message);
    if (message) setFieldErrorEvent(current => current + 1);
  };
  const identity = `${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:${record?.id ?? 'new'}`;
  const initial = useRef(JSON.stringify({ kind, title, description, statusId, deadlineDraft, parties }));
  const pickerDirty = deadlinePickerOpen && deadlinePickerDraft !== undefined
    && JSON.stringify(deadlinePickerDraft) !== JSON.stringify(deadlinePickerInitial.current);
  const dirty = JSON.stringify({ kind, title, description, statusId, deadlineDraft, parties }) !== initial.current
    || pickerDirty;
  useDirtyDraft(`journal-${identity}`, dirty && !busy);
  const confirmation = useConfirmation();
  useLayoutEffect(() => {
    if (wasDeadlinePickerOpen.current && !deadlinePickerOpen) deadlineActionRef.current?.focus();
    wasDeadlinePickerOpen.current = deadlinePickerOpen;
  }, [deadlinePickerOpen]);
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
  const append = (side: 'first' | 'second', entry: DraftEntry) => setParties(current => ({
    ...current,
    [side]: [...current[side], entry],
  }));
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
    if (busy || reconcile || inspected || deadlinePickerOpen) return;
    if (!title.trim() || !validParties || !activeLinked) {
      setErrorText('');
      setFieldError(!title.trim() ? 'Укажите название.' : !validParties ? 'Заполните обе стороны участниками.' : 'Добавьте ссылку на активного персонажа.');
      if (!title.trim()) titleInputRef.current?.focus();
      else if (!validParties) (parties.first.length === 0 ? firstPartyAddRef : secondPartyAddRef).current?.focus();
      else firstPartyAddRef.current?.focus();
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
      || appliedDeadlineChoicesKey !== `${deadlineDraft.year}:${deadlineDraft.month}:${String(calendar.data.calendar.revision)}`)) {
      setErrorText(calendar.error
        ? 'Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.'
        : !calendar.data?.calendar
          ? 'Календарь недоступен. Перечитайте календарь перед сохранением срока.'
        : calendar.data?.calendar && appliedDeadlineChoicesKey !== `${deadlineDraft.year}:${deadlineDraft.month}:${String(calendar.data.calendar.revision)}`
          ? 'Календарь изменился. Откройте срок снова, чтобы проверить дату.'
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
        if (!record) setReconcile(true);
        if (!record && apiError.problem.code !== 'calendar_revision_conflict') setCreateUncertain(true);
        if (apiError.problem.code === 'calendar_revision_conflict') setCalendarRevisionUnconfirmed(true);
      }
      setErrorText(record && (apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0 || apiError?.status === 502 || apiError?.status === 504)
        ? 'Не получилось записать изменения.'
        : apiError?.status === 409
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
  const openDeadlinePicker = () => {
    const currentDate = deadlineDraft && toDate(deadlineDraft);
    const initialDate = currentDate
      ? deadlineDraft!
      : record?.deadline && 'date' in record.deadline
        ? dateDraft(record.deadline.date)
        : calendar.data?.calendar ? dateDraft(calendar.data.calendar.currentDate) : undefined;
    if (!initialDate || !calendar.data?.calendar || busy) return;
    deadlinePickerInitial.current = initialDate;
    setDeadlinePickerDraft(initialDate);
    setDeadlinePickerOpen(true);
  };
  const pickerRevision = calendar.data?.calendar && String(calendar.data.calendar.revision);
  const pickerChoiceKey = deadlinePickerDraft && pickerRevision
    ? `${deadlinePickerDraft.year}:${deadlinePickerDraft.month}:${pickerRevision}`
    : undefined;
  const canApplyDeadline = Boolean(deadlinePickerDraft && toDate(deadlinePickerDraft)
    && !calendarRevisionUnconfirmed && dateChoicesReady && dateMonthValid
    && dateChoicesRevision === pickerRevision && dateChoicesKey === pickerChoiceKey);
  const applyDeadline = () => {
    if (!deadlinePickerDraft || !canApplyDeadline || !pickerChoiceKey) return;
    setDeadlineDraft(deadlinePickerDraft);
    setAppliedDeadlineChoicesKey(pickerChoiceKey);
    setDeadlinePickerOpen(false);
    setDeadlinePickerDraft(undefined);
  };
  const cancelDeadlinePicker = () => {
    setDeadlinePickerOpen(false);
    setDeadlinePickerDraft(undefined);
  };
  const stagedDate = deadlineDraft && toDate(deadlineDraft);
  const storedDate = record?.deadline && 'date' in record.deadline ? record.deadline.date : undefined;
  const sameAsStoredDate = Boolean(stagedDate && storedDate
    && stagedDate.year === storedDate.year && stagedDate.month === storedDate.month && stagedDate.day === storedDate.day);
  const hasDeadline = deadlineDraft !== null && Boolean(deadlineDraft || record?.deadline);
  const deadlineSummary = deadlineDraft === null
    ? 'Без срока'
    : stagedDate
      ? sameAsStoredDate && record?.deadline
        ? deadlineText(record.deadline)
        : `Дата в черновике: ${stagedDate.day}.${stagedDate.month}.${stagedDate.year}`
      : record?.deadline ? deadlineText(record.deadline) : 'Без срока';
  const cancel = () => {
    if (busy) return;
    if (!dirty) { onCancel(); return; }
    confirmation.confirm({ title: 'Отменить изменения?', message: 'Несохранённые изменения будут отброшены.', confirmLabel: 'Отменить изменения', confirmVariant: 'danger', onConfirm: onCancel });
  };
  const tools: CollectionCardTool[] = [
    SaveTool(() => void save(), { disabled: busy || reconcile || createUncertain || deadlinePickerOpen, busy }),
    CancelTool(cancel, { label: 'Отмена', disabled: busy }),
    ...(calendar.error ? [{
      id: 'journal-calendar-retry',
      icon: 'undo' as const,
      label: 'Перечитать календарь',
      disabled: busy || deadlinePickerOpen,
      onClick: calendar.reload,
    }] : []),
    ...(reconcile && !record ? [{
      id: 'journal-list-retry',
      icon: 'undo' as const,
      label: 'Перечитать список',
      disabled: busy || deadlinePickerOpen,
      onClick: () => void reread(),
    }] : []),
  ];
  const serviceFields: DocumentServiceField[] = [];
  if (!record) {
    serviceFields.push(fixedKind
      ? { key: 'kind', kind: 'read', label: 'Вид', text: kindLabel[kind] }
      : {
        key: 'kind',
        kind: 'choice',
        label: 'Вид записи',
        value: { mode: 'edit', label: 'Вид записи', raw: kind, disabled: busy, change: value => setKind(value as JournalKind) },
        options: [{ key: 'quest', label: 'Задание' }, { key: 'promise', label: 'Обещание' }],
      });
  } else {
    serviceFields.push({ key: 'kind', kind: 'read', label: 'Вид', text: kindLabel[kind] });
    serviceFields.push({ key: 'closed', kind: 'read', label: 'Состояние', text: record.closed ? 'Закрыта' : 'Открыта' });
    serviceFields.push(canAssignStatus
      ? {
        key: 'status',
        kind: 'choice',
        label: 'Статус',
        value: { mode: 'edit', label: 'Статус', raw: statusId, disabled: busy, change: setStatusId },
        options: [
          { key: '', label: 'Без статуса' },
          ...(record.status && !statuses.data?.some(status => status.id === record.status?.id)
            ? [{ key: record.status.id, label: record.status.name }]
            : []),
          ...(statuses.data ?? []).map(status => ({ key: status.id, label: status.name })),
        ],
      }
      : { key: 'status', kind: 'read', label: 'Статус', text: record.status?.name ?? 'Без статуса' });
  }
  serviceFields.push({ key: 'deadline', kind: 'read', label: 'Срок', text: deadlineSummary });
  const document: DocumentModel = {
    summary: {
      title: {
        mode: 'edit',
        label: 'Название',
        raw: title,
        disabled: busy,
        validation: fieldError && !title.trim() ? fieldError : undefined,
        change: setTitle,
      },
      tools,
    },
    parameterGroups: [{ key: 'record-details', kind: 'service', fields: serviceFields }],
    body: { mode: 'edit', text: description, change: setDescription, label: 'Описание', disabled: busy },
    documents: [],
  };
  if (inspected) return null;
  return <section aria-label={record ? 'Редактирование записи' : 'Создание записи'}>
    <MaterialSearchLayout>
      <>
      {fieldError && <Notification kind="error" eventKey={`${identity}:field:${fieldErrorEvent}`}>{fieldError}</Notification>}
      {errorText && <Notification kind="error" eventKey={`${identity}:operation:${errorEvent}`}>{errorText}</Notification>}
      {record && statuses.error && <Notification kind="warning" eventKey={statuses.error}>Список статусов недоступен. Остальные изменения записи можно сохранить.</Notification>}
      {calendar.error && <Notification kind="warning" eventKey={calendar.error}>
        Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.
      </Notification>}
      <DocumentView document={document} readTitle="host" titleInputRef={titleInputRef} />
      <ActionRow>
        {!calendar.loading && !calendar.error && calendar.data?.calendar === null
          && <span>Календарь не настроен. Запись можно сохранить без срока.</span>}
        {calendar.data?.calendar && <Button ref={deadlineActionRef} type="button" size="small" variant="secondary"
          disabled={busy || deadlinePickerOpen} onClick={openDeadlinePicker}>
          {hasDeadline ? 'Изменить срок' : 'Назначить срок'}
        </Button>}
        {deadlineDraft && <Button type="button" size="small" variant="secondary" disabled={busy || deadlinePickerOpen} onClick={() => {
          setDeadlineDraft(record?.deadline && 'text' in record.deadline ? undefined : null);
          setAppliedDeadlineChoicesKey(undefined);
          setErrorText('');
        }}>Убрать срок</Button>}
      </ActionRow>
      {deadlinePickerOpen && deadlinePickerDraft && calendar.data?.calendar && <section aria-label="Выбор срока">
        <CalendarDatePicker
          value={deadlinePickerDraft}
          onChange={date => {
            if (date.year !== deadlinePickerDraft.year || date.month !== deadlinePickerDraft.month) {
              setDateChoicesReady(false);
              setDateMonthValid(false);
              setDateChoicesRevision(undefined);
              setDateChoicesKey(undefined);
            }
            setDeadlinePickerDraft(date);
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
            setDateChoicesKey(ready && valid && revision && deadlinePickerDraft
              ? `${deadlinePickerDraft.year}:${deadlinePickerDraft.month}:${revision}`
              : undefined);
          }}
          onForbidden={campaign.reloadPermissions}
        />
        <ActionRow justify="end">
          <Button type="button" size="small" variant="secondary" disabled={busy} onClick={cancelDeadlinePicker}>Отмена</Button>
          <Button type="button" size="small" disabled={busy || !canApplyDeadline} onClick={applyDeadline}>Применить срок</Button>
        </ActionRow>
      </section>}
      <PartyEditor side="first" label={firstLabel} entries={parties.first} characters={available} disabled={busy} addButtonRef={firstPartyAddRef} update={updateEntry} append={append} remove={remove} />
      <PartyEditor side="second" label={secondLabel} entries={parties.second} characters={available} disabled={busy} addButtonRef={secondPartyAddRef} update={updateEntry} append={append} remove={remove} />
      {confirmation.dialog}
      </>
    </MaterialSearchLayout>
  </section>;
}

function PartyEditor({
  side, label, entries, characters, disabled, addButtonRef, update, append, remove,
}: {
  side: 'first' | 'second'; label: string; entries: DraftEntry[]; characters: { id: string; name: string }[]; disabled: boolean;
  addButtonRef: React.RefObject<HTMLButtonElement | null>;
  update: (side: 'first' | 'second', key: string, participant: JournalParticipant, displayName?: string) => void;
  append: (side: 'first' | 'second', entry: DraftEntry) => void; remove: (side: 'first' | 'second', key: string) => void;
}) {
  const [editor, setEditor] = useState<{
    openingKey: string;
    target?: DraftEntry;
    mode: 'name' | 'character';
    name: string;
    characterId: string;
  }>();
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const [validationAttempted, setValidationAttempted] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const characterSelectRef = useRef<HTMLSelectElement>(null);
  const openAdd = () => { setValidationAttempted(false); setEditor({ openingKey: crypto.randomUUID(), mode: 'name', name: '', characterId: '' }); };
  const openReplace = (entry: DraftEntry) => {
    setValidationAttempted(false);
    const isCharacter = 'characterId' in entry.participant;
    let characterId = '';
    if ('characterId' in entry.participant) {
      const currentCharacterId = entry.participant.characterId;
      if (characters.some(character => character.id === currentCharacterId)) characterId = currentCharacterId;
    }
    setEditor({
      openingKey: crypto.randomUUID(),
      target: entry,
      mode: isCharacter ? 'character' : 'name',
      name: 'name' in entry.participant ? entry.participant.name : entry.displayName ?? '',
      characterId,
    });
  };
  const selectedCharacter = characters.find(character => character.id === editor?.characterId);
  const valid = editor && (editor.mode === 'name' ? Boolean(editor.name.trim()) : Boolean(selectedCharacter));
  const requestExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (disabled || !editor || editorRef.current?.openingKey !== editor.openingKey) return Promise.resolve('stayed');
    setEditor(undefined);
    return Promise.resolve('left');
  };
  const isEligibleParticipant = (participant: JournalParticipant) => {
    if ('characterId' in participant) {
      const { characterId } = participant;
      return characters.some(character => character.id === characterId);
    }
    return true;
  };
  const reportPartyResult = (result: {
    side: 'first' | 'second'; targetKey?: string; openingKey: string;
    participant: JournalParticipant; displayName: string;
  }) => {
    const liveEditor = editorRef.current;
    if (!liveEditor || result.openingKey !== liveEditor.openingKey || result.side !== side) return;
    if (result.targetKey ? !entries.some(entry => entry.key === result.targetKey) : Boolean(liveEditor.target)) return;
    const participant = result.participant;
    if (!isEligibleParticipant(participant)) return;
    if (result.targetKey) update(result.side, result.targetKey, participant, result.displayName);
    else append(result.side, { key: `${result.side}:new:${Math.random()}`, participant, displayName: result.displayName });
    setEditor(undefined);
  };
  const entryName = (entry: DraftEntry) => 'name' in entry.participant
    ? entry.participant.name
    : entry.displayName || 'Персонаж';
  const addTitle = label === 'Кто просит'
    ? 'Добавить просителя'
    : label === 'Исполнители'
      ? 'Добавить исполнителя'
      : label === 'Кто обещает'
        ? 'Добавить обещающего'
        : 'Добавить того, кому обещают';
  type PartyResult = { side: 'first' | 'second'; targetKey?: string; openingKey: string; participant: JournalParticipant; displayName: string };
  const partyState = { side, targetKey: editor?.target?.key, openingKey: editor?.openingKey, entries, characters, disabled, editor, selectedCharacter, valid, validationAttempted };
  const partyCommands = { setEditor };
  const partyPage = {
    descriptor: { key: `journal-party:${side}:${editor?.target?.key ?? 'add'}`, title: `${editor?.target ? 'Заменить' : 'Добавить'} участника: ${label}` },
    state: partyState,
    commands: partyCommands,
    requestExit,
    isCurrent: () => editorRef.current?.openingKey === editor?.openingKey,
    isResultValid: (result: PartyResult) => result.side === side && result.openingKey === editor?.openingKey
      && (result.targetKey ? entries.some(entry => entry.key === result.targetKey) : !editor?.target)
      && isEligibleParticipant(result.participant),
    resultless: false as const,
    bindBody: ({ state: boundState, commands: boundCommands, requestExit: boundExit, reportResult }: {
      state: Readonly<typeof partyState>;
      commands: typeof partyCommands;
      requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
      reportResult: (result: PartyResult) => boolean;
    }) => {
      const { side: boundSide, characters: eligibleCharacters, disabled: isDisabled, editor: currentEditor, selectedCharacter: currentCharacter, valid: isValid } = boundState;
      const { setEditor: updateEditor } = boundCommands;
      if (!currentEditor) return null;
      const applyBound = () => {
        if (!isValid) {
          setValidationAttempted(true);
          if (currentEditor.mode === 'name') nameInputRef.current?.focus();
          else characterSelectRef.current?.focus();
          return;
        }
        if (currentEditor.mode === 'name') {
          reportResult({ side: boundSide, targetKey: currentEditor.target?.key, openingKey: currentEditor.openingKey,
            participant: { name: currentEditor.name }, displayName: currentEditor.name });
        } else if (currentCharacter) {
          reportResult({ side: boundSide, targetKey: currentEditor.target?.key, openingKey: currentEditor.openingKey,
            participant: { characterId: currentCharacter.id }, displayName: currentCharacter.name });
        }
      };
      return <>
        <Field label="Вид участника" htmlFor={`journal-party-mode-${boundSide}`}>
          <Select id={`journal-party-mode-${boundSide}`} value={currentEditor.mode} disabled={isDisabled}
            onChange={event => updateEditor(current => current ? { ...current, mode: event.target.value as 'name' | 'character' } : current)}>
            <option value="name">Имя</option>
            <option value="character">Персонаж</option>
          </Select>
        </Field>
        {currentEditor.mode === 'name'
          ? <Field label="Имя" htmlFor={`journal-party-name-${boundSide}`} getError={() => validationAttempted && !currentEditor.name.trim() ? 'Введите имя участника.' : undefined}>
            {props => <Input ref={nameInputRef} id={props.id} value={currentEditor.name} disabled={isDisabled} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
              onChange={event => updateEditor(current => current ? { ...current, name: event.target.value } : current)} />}
          </Field>
          : <Field label="Персонаж" htmlFor={`journal-party-character-${boundSide}`} getError={() => validationAttempted && !currentCharacter ? 'Выберите персонажа.' : undefined}>
            {props => <Select ref={characterSelectRef} id={props.id} value={currentEditor.characterId} disabled={isDisabled} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
              onChange={event => updateEditor(current => current ? { ...current, characterId: event.target.value } : current)}>
              <option value="">Выберите персонажа</option>
              {eligibleCharacters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
            </Select>}
          </Field>}
        <ActionRow justify="end">
          <Button type="button" variant="secondary" disabled={isDisabled} onClick={() => { void boundExit('cancel'); }}>Отмена</Button>
          <Button type="button" disabled={isDisabled} onClick={applyBound}>{currentEditor.target ? 'Заменить' : 'Добавить'}</Button>
        </ActionRow>
      </>;
    },
    continuation: reportPartyResult,
  } satisfies Omit<ResultCampaignPage<typeof partyState, typeof partyCommands, PartyResult>, 'instance'>;

  return <section aria-label={label} style={{ maxWidth: '40rem' }}>
    <ActionRow>
      <h2>{label}</h2>
      <IconButton icon="add" title={addTitle} ariaLabel={addTitle} size="small" variant="ghost"
        buttonRef={addButtonRef} disabled={disabled} onClick={openAdd} />
    </ActionRow>
    {entries.length > 0 && <List aria-label={label} layout="vertical" gap="small">
      {entries.map(entry => <ListItem key={entry.key} density="compact" actions={<>
        <IconButton icon="edit" title="Заменить участника" ariaLabel={`Заменить участника: ${entryName(entry)}`}
          size="small" variant="ghost" disabled={disabled} onClick={() => openReplace(entry)} />
        <IconButton icon="close" title="Удалить участника" ariaLabel={`Удалить участника: ${entryName(entry)}`}
          size="small" variant="ghost" disabled={disabled} onClick={() => remove(side, entry.key)} />
      </>}>
        {entryName(entry)}
      </ListItem>)}
    </List>}
    {editor && <CampaignModalPage isOpen size="compact" title={`${editor.target ? 'Заменить' : 'Добавить'} участника: ${label}`}
      openingKey={`${side}:${editor.openingKey}`} dismissDisabled={disabled} page={partyPage} />}
  </section>;
}

function useRecordLifecycle({
  campaignId, mode, characterId, inspected, record, reload, onDeleted,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; inspected: boolean; record?: JournalRecord; reload: () => void; onDeleted?: () => void;
}) {
  const { api, sessionKey } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsReread, setNeedsReread] = useState(false);
  const confirmation = useConfirmation();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  const allowed = Boolean(record?.canManage && !inspected && (mode !== 'gm' || permissions.canWrite && !permissionsLoading));
  const act = async (action: 'close' | 'reopen' | 'delete') => {
    if (!record || !allowed || busy) return;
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
      setError(action !== 'delete' && (apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0)
        ? 'Не получилось записать изменения.'
        : apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0
          ? 'Результат операции требует перечитывания. Действие не повторялось.'
          : 'Не удалось изменить запись.');
      if (action === 'delete' && (apiError?.status === 409 || apiError?.unknownOutcome || apiError?.status === 0)) setNeedsReread(true);
    } finally { setBusy(false); }
  };
  const tools: CollectionCardTool[] = !allowed || !record ? [] : [
    {
      id: 'journal-record-close',
      icon: record.closed ? 'undo' : 'check',
      label: record.closed ? 'Открыть запись' : 'Закрыть запись',
      disabled: busy,
      busy,
      onClick: () => void act(record.closed ? 'reopen' : 'close'),
    },
    DeleteTool(() => confirmation.confirm({
      title: 'Удалить запись?', message: 'Запись будет удалена и исчезнет из журнала.', confirmLabel: 'Удалить', confirmVariant: 'danger',
      onConfirm: () => { void act('delete'); },
    }), { disabled: busy }),
    ...(needsReread ? [{
      id: 'journal-record-delete-retry',
      icon: 'undo' as const,
      label: 'Перечитать запись',
      disabled: busy,
      onClick: () => { reload(); setNeedsReread(false); },
    }] : []),
  ];
  return { tools, error, confirmation: confirmation.dialog };
}
