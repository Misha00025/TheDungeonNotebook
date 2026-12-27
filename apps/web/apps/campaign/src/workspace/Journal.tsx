import type { PropsWithChildren, ReactElement, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DocumentView, Field, Input, NamedParameters, Notification, SearchableCardList, Select, StatePanel } from './CampaignSheetUI';
import type { CollectionEntry, CollectionViewModel, Tool, DocumentModel, DocumentServiceField, FeedbackModel } from '@tdn/shared';
import { DeleteTool, EditTool, SaveTool, CancelTool } from '@tdn/shared';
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
import { calendarDateSelectionKey, dateDraft, toDate } from './CalendarDateFields';
import type { DateDraft } from './CalendarDateFields';
import { CampaignDateValueDialog } from './CampaignDateValueDialog';
import { journalChangedEvent, publishJournalChanged } from './journalEvents';
import type { JournalKind, JournalParticipant, JournalRecord, JournalRecordSummary, JournalStatus } from './types';
import type { WorkspacePageOpen } from './WorkspacePageRequest';
import MaterialSearchLayout from './MaterialSearchLayout';
import { TextReferenceValueDialog } from './TextReferenceValueDialog';
import type { TextReferenceValueResult } from './TextReferenceValueDialog';
import { useCollectionGroupSearch } from './useCollectionGroupSearch';
import { DocumentPage } from './DocumentPage';
import type { DocumentPageHost } from './DocumentPage';
import { workspacePageTitle } from './WorkspacePageRequest';

const kindLabel: Record<JournalKind, string> = { quest: 'Задание', promise: 'Обещание' };
type JournalCollectionRoot = 'quests' | 'promises' | 'closed';
const isDenied = (error: unknown) => error instanceof CampaignApiError && (error.status === 403 || error.status === 404);
const denial = () => <StatePanel kind="error" title="Журнал недоступен в текущем контексте." />;
const deadlineText = (deadline: JournalRecordSummary['deadline']) => deadline === null
  ? 'Без срока'
  : 'date' in deadline
    ? `${deadline.date.day} ${deadline.monthName}, год ${deadline.date.year}`
    : `Прежний срок: ${deadline.text}`;
const deadlineDraftFor = (record?: JournalRecord): DateDraft | undefined =>
  record?.deadline && 'date' in record.deadline ? dateDraft(record.deadline.date) : undefined;

export function PlayerJournal({ campaignId, openPage, collectionRoot }: {
  campaignId: number; openPage: WorkspacePageOpen; collectionRoot?: JournalCollectionRoot;
}) {
  const { sessionKey } = useWorkspace();
  const playable = usePlayableCharacter(campaignId);
  if (playable.loading && !playable.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (playable.error && !playable.data) return <ApiError error={playable.error} onRetry={playable.reload} />;
  if (!playable.eligible.length) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!playable.selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="player">
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode="player"
      characterId={playable.selected.id} characterName={playable.selected.name} openPage={openPage} canCreate
      collectionRoot={collectionRoot} />
  </JournalDirectory>;
}

function JournalDirectory({ campaignId, sessionKey, mode, children }: PropsWithChildren<{
  campaignId: number; sessionKey: string; mode: 'gm' | 'player';
}>) {
  const scope = `${sessionKey}:${campaignId}:${mode}:journal-directory`;
  return <CharacterDirectoryProvider scope={scope} campaignId={campaignId} mode={mode}>{children}</CharacterDirectoryProvider>;
}

export function JournalPage({
  campaignId, mode, characterId, characterName, recordId, openPage, closePage, onTitleResolved, collectionRoot, renderHost,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; characterName?: string; recordId?: string;
  openPage: WorkspacePageOpen; closePage: () => void; onTitleResolved?: (title: string) => void;
  collectionRoot?: JournalCollectionRoot;
  renderHost?: DocumentPageHost;
}) {
  const { sessionKey } = useWorkspace();
  const campaign = useCampaignWorkspace();
  const { permissions, permissionsLoading } = campaign;
  if (mode === 'gm' && permissionsLoading) {
    const state = <StatePanel kind="loading">Проверка доступа к журналу…</StatePanel>;
    return recordId ? <DocumentPage fallbackTitle={{ mode: 'read', value: 'Запись журнала' }} renderHost={renderHost}>{state}</DocumentPage> : state;
  }
  if (mode === 'gm' && !permissions.canRead && !permissions.canWrite) {
    const state = <StatePanel kind="error" title="Нет доступа к журналу кампании." />;
    return recordId ? <DocumentPage fallbackTitle={{ mode: 'read', value: 'Запись журнала' }} renderHost={renderHost}>{state}</DocumentPage> : state;
  }
  if (mode === 'gm' && !recordId) {
    return <StatePanel kind="empty">Выберите задание или обещание в дереве кампании.</StatePanel>;
  }
  if (mode === 'player' && !characterId) {
    return <PlayableJournalPage campaignId={campaignId} sessionKey={sessionKey} recordId={recordId}
      openPage={openPage} closePage={closePage} onTitleResolved={onTitleResolved} collectionRoot={collectionRoot}
      renderHost={renderHost} />;
  }
  if (recordId) {
    return <JournalRecordPage campaignId={campaignId} sessionKey={sessionKey} mode={mode} characterId={characterId}
      inspected={Boolean(characterId)} recordId={recordId} onClose={closePage} onTitleResolved={onTitleResolved}
      renderHost={renderHost} />;
  }
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode={mode}>
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode={mode}
      characterId={characterId} characterName={characterName} inspected={Boolean(characterId)} openPage={openPage}
      canCreate={mode === 'gm' && permissions.canWrite && !permissionsLoading} collectionRoot={collectionRoot} />
  </JournalDirectory>;
}

export function JournalCreatePage({ campaignId, kind, onCancel, onCreated, renderHost }: {
  campaignId: number; kind: JournalKind; onCancel: () => void; onCreated: (record: JournalRecord | undefined) => void;
  renderHost?: DocumentPageHost;
}) {
  const { sessionKey } = useWorkspace();
  const { permissions, permissionsLoading } = useCampaignWorkspace();
  if (permissionsLoading) return <DocumentPage fallbackTitle={{ mode: 'read', value: workspacePageTitle({ type: 'journal-create', kind }) }} renderHost={renderHost}>
    <StatePanel kind="loading">Проверка доступа…</StatePanel>
  </DocumentPage>;
  if (!permissions.canWrite) return <DocumentPage fallbackTitle={{ mode: 'read', value: workspacePageTitle({ type: 'journal-create', kind }) }} renderHost={renderHost}>
    <StatePanel kind="error">Нет доступа к созданию записей журнала.</StatePanel>
  </DocumentPage>;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="gm">
    <JournalEditor
      campaignId={campaignId}
      mode="gm"
      inspected={false}
      fixedKind={kind}
      pageTitle={workspacePageTitle({ type: 'journal-create', kind })}
      renderHost={renderHost}
       onCancel={onCancel}
       onAccessLost={onCancel}
       onSaved={onCreated}
    />
  </JournalDirectory>;
}

function PlayableJournalPage({ campaignId, sessionKey, recordId, openPage, closePage, onTitleResolved, collectionRoot, renderHost }: {
  campaignId: number; sessionKey: string; recordId?: string; openPage: WorkspacePageOpen; closePage: () => void;
  onTitleResolved?: (title: string) => void;
  collectionRoot?: JournalCollectionRoot;
  renderHost?: DocumentPageHost;
}) {
  const playable = usePlayableCharacter(campaignId);
  const statePage = (state: ReactElement) => recordId
    ? <DocumentPage fallbackTitle={{ mode: 'read', value: 'Запись журнала' }} renderHost={renderHost}>{state}</DocumentPage>
    : state;
  if (playable.loading && !playable.data) return statePage(<StatePanel kind="loading">Загрузка персонажей…</StatePanel>);
  if (playable.error && !playable.data) return statePage(<ApiError error={playable.error} onRetry={playable.reload} />);
  if (!playable.eligible.length) return statePage(<StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>);
  if (!playable.selected) return statePage(<StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>);
  if (recordId) return <JournalRecordPage campaignId={campaignId} sessionKey={sessionKey} mode="player"
    characterId={playable.selected.id} inspected={false} recordId={recordId} onClose={closePage}
    onTitleResolved={onTitleResolved} renderHost={renderHost} />;
  return <JournalDirectory campaignId={campaignId} sessionKey={sessionKey} mode="player">
    <JournalList campaignId={campaignId} sessionKey={sessionKey} mode="player" characterId={playable.selected.id}
      characterName={playable.selected.name} openPage={openPage} canCreate collectionRoot={collectionRoot} />
  </JournalDirectory>;
}

function JournalList({
  campaignId, sessionKey, mode, characterId, characterName, inspected = false, openPage, canCreate = false, collectionRoot,
}: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; characterName?: string;
  inspected?: boolean; openPage: WorkspacePageOpen; canCreate?: boolean;
  collectionRoot?: JournalCollectionRoot;
}) {
  const { api } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const scope = `${sessionKey}:${campaignId}:${mode}:${inspected ? 'inspected' : 'active'}:${characterId ?? 'campaign'}`;
  const { searchFor } = useCollectionGroupSearch(scope);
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
  const grouped = { quests: [] as JournalRecordSummary[], promises: [] as JournalRecordSummary[], closed: [] as JournalRecordSummary[] };
  const snapshot = denied ? undefined : resource.data;
  for (const entry of snapshot ?? []) {
    if (entry.closed) grouped.closed.push(entry);
    else if (entry.kind === 'quest') grouped.quests.push(entry);
    else grouped.promises.push(entry);
  }
  const groupSearch = collectionRoot ? searchFor(collectionRoot, 'Поиск по названию записи') : undefined;
  const effectiveSearch = groupSearch ?? { query: search, change: setSearch };
  const query = effectiveSearch.query.trim().toLocaleLowerCase();
  const filtered = (records: JournalRecordSummary[]) => query
    ? records.filter(entry => entry.title.toLocaleLowerCase().includes(query))
    : records;
  const visibleGroups = collectionRoot ? undefined : {
    quests: filtered(grouped.quests),
    promises: filtered(grouped.promises),
    closed: filtered(grouped.closed),
  };
  const standaloneRecords = collectionRoot ? filtered(grouped[collectionRoot]) : [];
  const visibleCount = collectionRoot
    ? standaloneRecords.length
    : Object.values(visibleGroups!).reduce((count, records) => count + records.length, 0);
  const selectedRawCount = collectionRoot ? grouped[collectionRoot].length : snapshot?.length ?? 0;
  const openRecord = (entry: Pick<JournalRecordSummary, 'id' | 'title'>) => openPage(mode === 'gm'
    ? { type: 'journal-record', recordId: entry.id, title: entry.title }
    : { type: 'journal', ...(inspected ? { characterId, characterName } : {}), recordId: entry.id, title: entry.title });
  const makeEntry = (entry: JournalRecordSummary): CollectionEntry => {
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
    return {
      id: `journal:${entry.id}`,
      summary: {
        title: { mode: 'read', value: entry.title },
        description: parties ? { mode: 'read', value: parties } : undefined,
        tags: tags.length > 0 ? { mode: 'read', items: tags } : undefined,
        tools: [],
      },
      open: { kind: 'command', run: () => openRecord(entry) },
    };
  };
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
          : selectedRawCount === 0
            ? { kind: 'empty' as const, message: 'Журнал пока пуст.', refreshing: resource.loading }
            : { kind: 'noMatches' as const, message: 'По запросу записи не найдены.', refreshing: resource.loading };
  const feedback: FeedbackModel[] = resource.error && snapshot ? [{
    id: 'journal-list-refresh-failure',
    tone: 'error',
    message: 'Не удалось обновить журнал. Показаны ранее загруженные записи.',
    retry: { id: 'retry-journal-list', icon: 'undo', label: 'Повторить загрузку', onClick: resource.reload },
  }] : [];
  const groups: CollectionViewModel[] = !collectionRoot && visibleCount > 0 ? ([
    { id: 'quests', title: 'Задания' },
    { id: 'promises', title: 'Обещания' },
    { id: 'closed', title: 'Закрыто' },
  ] as const).map(group => {
    const records = visibleGroups![group.id];
    const childSearch = searchFor(group.id, 'Поиск по названию записи');
    return {
      id: group.id,
      title: group.title,
      search: childSearch,
      tools: [],
      state: records.length > 0
        ? { kind: 'ready' as const, refreshing: resource.loading }
        : grouped[group.id].length === 0
          ? { kind: 'empty' as const, message: 'В этой группе пока нет записей.', refreshing: resource.loading }
          : { kind: 'noMatches' as const, message: 'По запросу записи не найдены.', refreshing: resource.loading },
      feedback: [],
      entries: records.map(makeEntry),
      groups: [],
    };
  }) : [];
  const entries = standaloneRecords.map(makeEntry);
  const createTools = canCreate && !creating ? [{
    id: 'create-journal-record',
    icon: 'add' as const,
    label: 'Создать запись',
    onClick: () => setCreating(true),
  }] : [];

  return <>
    <section aria-label={characterName ? `Задания и обещания персонажа ${characterName}` : 'Задания и обещания'}>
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
            search: { label: 'Поиск по названию записи', placeholder: 'Поиск по названию', query: effectiveSearch.query, change: effectiveSearch.change },
            tools: createTools,
            state: collectionState,
            feedback,
            entries,
            groups,
          }} />
        </>}
      </MaterialSearchLayout>
    </section>
  </>;
}

export function JournalRecordPage(props: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; inspected?: boolean;
  recordId: string; onClose?: () => void; onTitleResolved?: (title: string) => void;
  renderHost?: DocumentPageHost;
}) {
  return <JournalDirectory campaignId={props.campaignId} sessionKey={props.sessionKey} mode={props.mode}>
    <JournalRecordPageContent {...props} />
  </JournalDirectory>;
}

function JournalRecordPageContent({
  campaignId, sessionKey, mode, characterId, inspected = false, recordId, onClose, onTitleResolved, renderHost,
}: {
  campaignId: number; sessionKey: string; mode: 'gm' | 'player'; characterId?: string; inspected?: boolean;
  recordId: string; onClose?: () => void; onTitleResolved?: (title: string) => void;
  renderHost?: DocumentPageHost;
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
  const pageTitle = resource.error && isDenied(resource.error) ? 'Запись журнала' : resource.data?.title || 'Запись журнала';
  const statePage = (state: ReactNode) => <DocumentPage fallbackTitle={{ mode: 'read', value: pageTitle }} renderHost={renderHost}>{state}</DocumentPage>;
  if (resource.error && isDenied(resource.error)) return statePage(denial());
  if (resource.error && !resource.data) return statePage(<ApiError error={resource.error} onRetry={resource.reload} />);
  if (resource.loading && !resource.data) return statePage(<StatePanel kind="loading">Загрузка записи…</StatePanel>);
  if (!resource.data) return statePage(<StatePanel kind="empty">Запись недоступна.</StatePanel>);
  if (editing && canManage) {
    return <JournalEditor key={`${sessionKey}:${campaignId}:${mode}:${characterId ?? 'campaign'}:${resource.data.id}`}
      campaignId={campaignId} mode={mode} characterId={characterId}
      inspected={false} record={resource.data} onCancel={() => setEditing(false)}
      pageTitle={pageTitle} renderHost={renderHost}
      onAccessLost={() => { setEditing(false); onClose?.(); }}
      onSaved={updated => { setEditing(false); if (updated) resource.setData(updated); else onClose?.(); }} />;
  }
  const readTools: Tool[] = [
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
  return <DocumentPage
    fallbackTitle={{ mode: 'read', value: pageTitle }}
    document={document}
    renderHost={renderHost}
    beforeDocument={<>
      {resource.error && <Notification kind="warning" eventKey={resource.error}>Не удалось обновить запись. Показаны последние загруженные данные.</Notification>}
      {lifecycle.error && <Notification kind="error" eventKey={lifecycle.error}>{lifecycle.error}</Notification>}
    </>}
  >
    {lifecycle.confirmation}
  </DocumentPage>;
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
  onAccessLost, onRereadList, fixedKind, pageTitle, renderHost,
}: {
  campaignId: number; mode: 'gm' | 'player'; characterId?: string; activeCharacterId?: string; inspected: boolean;
  record?: JournalRecord; onCancel: () => void; onSaved: (record?: JournalRecord) => void; onAccessLost: () => void;
  onRereadList?: () => Promise<void>;
  fixedKind?: JournalKind;
  pageTitle?: string;
  renderHost?: DocumentPageHost;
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
  const partiesRef = useRef(parties);
  partiesRef.current = parties;
  const [partyEditor, setPartyEditor] = useState<{
    side: 'first' | 'second'; targetKey?: string; targetFingerprint?: string; openingKey: string;
    mode: 'text' | 'reference'; text: string; characterId: string; focusLabel: string;
  }>();
  const partyEditorRef = useRef(partyEditor);
  partyEditorRef.current = partyEditor;
  const participantRegionRef = useRef<HTMLElement>(null);
  const previousPartyEditor = useRef(partyEditor);
  const [baseRecord, setBaseRecord] = useState(record);
  const calendar = useResource(`${sessionKey}:${campaignId}:journal-calendar`, () => api.getCalendar(campaignId));
  const [appliedDeadlineChoicesKey, setAppliedDeadlineChoicesKey] = useState<string>();
  const [deadlineDialog, setDeadlineDialog] = useState<{ openingKey: string; initialDate: DateDraft; draftKey: string }>();
  const deadlineDialogRef = useRef(deadlineDialog);
  deadlineDialogRef.current = deadlineDialog;
  const deadlineDraftRef = useRef(deadlineDraft);
  deadlineDraftRef.current = deadlineDraft;
  const deadlineWritableRef = useRef(false);
  const deadlineRegionRef = useRef<HTMLDivElement>(null);
  const [calendarRevisionUnconfirmed, setCalendarRevisionUnconfirmed] = useState(false);
  const canAssignStatus = Boolean(record?.canManage && !inspected
    && (mode !== 'gm' || permissions.canWrite && !permissionsLoading));
  const statuses = useResource<JournalStatus[]>(
    `${sessionKey}:${campaignId}:journal-statuses`,
    () => api.listJournalStatuses(campaignId),
    Boolean(record && canAssignStatus),
  );
  const [busy, setBusy] = useState(false);
  const partyWritable = !busy && !inspected && (mode !== 'gm' || permissions.canWrite && !permissionsLoading)
    && (!record || record.canManage);
  deadlineWritableRef.current = partyWritable;
  const [errorText, setErrorTextValue] = useState('');
  const [errorEvent, setErrorEvent] = useState(0);
  const [reconcile, setReconcile] = useState(false);
  const [createUncertain, setCreateUncertain] = useState(false);
  const [fieldError, setFieldErrorValue] = useState('');
  const [fieldErrorEvent, setFieldErrorEvent] = useState(0);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const focusPartyAction = (label: string) => {
    const buttons = participantRegionRef.current?.querySelectorAll<HTMLButtonElement>('button[aria-label]');
    for (const button of buttons ?? []) if (button.getAttribute('aria-label') === label) { button.focus(); return; }
  };
  useLayoutEffect(() => {
    if (previousPartyEditor.current && !partyEditor) {
      const previous = previousPartyEditor.current;
      const currentEntry = previous.targetKey && parties[previous.side].find(entry => entry.key === previous.targetKey);
      if (currentEntry) focusPartyAction(`Заменить участника: ${entryName(currentEntry)}`);
      else if (previous.targetKey) focusPartyAction(previous.side === 'first'
        ? (kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего')
        : (kind === 'quest' ? 'Добавить исполнителя' : 'Добавить того, кому обещают'));
      else focusPartyAction(previous.focusLabel);
    }
    previousPartyEditor.current = partyEditor;
  }, [kind, parties, partyEditor]);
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
    if (busy || reconcile || inspected || deadlineDialog) return;
    if (!title.trim() || !validParties || !activeLinked) {
      setErrorText('');
      setFieldError(!title.trim() ? 'Укажите название.' : !validParties ? 'Заполните обе стороны участниками.' : 'Добавьте ссылку на активного персонажа.');
      if (!title.trim()) titleInputRef.current?.focus();
      else if (!validParties) focusPartyAction(parties.first.length === 0 ? (kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего') : (kind === 'quest' ? 'Добавить исполнителя' : 'Добавить того, кому обещают'));
      else focusPartyAction(kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего');
      return;
    }
    const changedDeadlineDate = deadlineDraft && toDate(deadlineDraft);
    const deadlineChoicesKey = deadlineDraft && calendar.data?.calendar
      ? calendarDateSelectionKey(deadlineDraft, calendar.data.calendar.revision, changedDeadlineDate || undefined)
      : undefined;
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
      || appliedDeadlineChoicesKey !== deadlineChoicesKey)) {
      setErrorText(calendar.error
        ? 'Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.'
        : !calendar.data?.calendar
          ? 'Календарь недоступен. Перечитайте календарь перед сохранением срока.'
        : calendar.data?.calendar && appliedDeadlineChoicesKey !== deadlineChoicesKey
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
    if (!initialDate || !calendar.data?.calendar || !partyWritable) return;
    setDeadlineDialog({ openingKey: crypto.randomUUID(), initialDate, draftKey: JSON.stringify(deadlineDraft) });
  };
  const cancelDeadlinePicker = (openingKey: string) =>
    setDeadlineDialog(current => current?.openingKey === openingKey ? undefined : current);
  const applyDeadline = (result: {
    targetKey: string; openingKey: string; date: DateDraft; choicesRevision: string; choicesKey: string;
  }) => {
    const current = deadlineDialogRef.current;
    const liveCalendar = calendar.data?.calendar;
    const parsedDate = toDate(result.date);
    const expectedKey = liveCalendar ? calendarDateSelectionKey(result.date, liveCalendar.revision, parsedDate) : undefined;
    if (!current || current.openingKey !== result.openingKey || result.targetKey !== identity || !partyWritable
      || JSON.stringify(deadlineDraftRef.current) !== current.draftKey || !liveCalendar
      || calendarRevisionUnconfirmed || result.choicesRevision !== String(liveCalendar.revision)
      || result.choicesKey !== expectedKey || !toDate(result.date)) return;
    setDeadlineDraft(result.date);
    setAppliedDeadlineChoicesKey(result.choicesKey);
    setErrorText('');
    setDeadlineDialog(undefined);
  };
  const deadlineDialogCurrent = (openingKey: string) => Boolean(
    deadlineDialogRef.current?.openingKey === openingKey && liveIdentity.current === identity,
  );
  const deadlineApplyAllowed = (openingKey: string, draftKey: string) => Boolean(
    deadlineDialogCurrent(openingKey) && deadlineWritableRef.current
    && JSON.stringify(deadlineDraftRef.current) === draftKey
    && calendar.data?.calendar && !calendarRevisionUnconfirmed,
  );
  const openPartyEditor = (side: 'first' | 'second', target?: DraftEntry) => {
    if (!partyWritable) return;
    const label = side === 'first' ? firstLabel : secondLabel;
    const title = `${target ? 'Заменить' : 'Добавить'} участника: ${label}`;
    const participant = target?.participant;
    const currentReferenceId = participant && 'characterId' in participant ? participant.characterId : undefined;
    const currentIsReference = Boolean(participant && 'characterId' in participant);
    const characterId = currentReferenceId !== undefined && available.some(item => item.id === currentReferenceId)
      ? currentReferenceId
      : '';
    setPartyEditor({
      side, targetKey: target?.key,
      targetFingerprint: target ? JSON.stringify({ participant: target.participant, displayName: target.displayName }) : undefined,
      openingKey: crypto.randomUUID(),
      mode: currentIsReference ? 'reference' : 'text',
      text: target ? ('name' in target.participant ? target.participant.name : target.displayName ?? '') : '',
      characterId,
      focusLabel: target
        ? `Заменить участника: ${entryName(target)}`
        : side === 'first' ? (kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего') : (kind === 'quest' ? 'Добавить исполнителя' : 'Добавить того, кому обещают'),
    });
  };
  const entryName = (entry: DraftEntry) => 'name' in entry.participant
    ? entry.participant.name
    : entry.displayName || 'Персонаж';
  const applyPartyValue = (openingKey: string, value: TextReferenceValueResult) => {
    const current = partyEditorRef.current;
    if (!current || current.openingKey !== openingKey || !partyWritable) return;
    const liveEntries = partiesRef.current[current.side];
    const liveTarget = current.targetKey && liveEntries.find(entry => entry.key === current.targetKey);
    if (current.targetKey ? !liveTarget || JSON.stringify({ participant: liveTarget.participant, displayName: liveTarget.displayName }) !== current.targetFingerprint : Boolean(current.targetFingerprint)) return;
    let participant: JournalParticipant;
    let displayName: string;
    if (value.kind === 'text') {
      if (!value.text.trim() || value.text !== current.text) return;
      participant = { name: value.text };
      displayName = value.text;
    } else {
      const character = available.find(item => item.id === value.key);
      if (!character || current.mode !== 'reference' || value.key !== current.characterId) return;
      participant = { characterId: character.id };
      displayName = character.name;
    }
    if (current.targetKey) updateEntry(current.side, current.targetKey, participant, displayName);
    else append(current.side, { key: `${current.side}:new:${crypto.randomUUID()}`, participant, displayName });
  };
  const partyRecords = [
    { key: 'first', role: firstLabel, entries: parties.first },
    { key: 'second', role: secondLabel, entries: parties.second },
  ].map(({ key, role, entries }) => ({
    key,
    values: {
      role: { text: role },
      value: {
        mode: 'multiple' as const,
        values: entries.map(entry => ({
          key: entry.key,
          text: entryName(entry),
          replace: { label: 'Заменить участника', ariaLabel: `Заменить участника: ${entryName(entry)}`, disabled: !partyWritable, run: () => openPartyEditor(key as 'first' | 'second', entry) },
          remove: { label: 'Удалить участника', ariaLabel: `Удалить участника: ${entryName(entry)}`, disabled: !partyWritable, run: () => remove(key as 'first' | 'second', entry.key) },
        })),
        add: {
          label: key === 'first'
            ? (kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего')
            : (kind === 'quest' ? 'Добавить исполнителя' : 'Добавить того, кому обещают'),
          disabled: !partyWritable,
          ariaLabel: key === 'first'
            ? (kind === 'quest' ? 'Добавить просителя' : 'Добавить обещающего')
            : (kind === 'quest' ? 'Добавить исполнителя' : 'Добавить того, кому обещают'),
          run: () => openPartyEditor(key as 'first' | 'second'),
        },
      },
    },
  }));
  const editorStillCurrent = Boolean(partyEditor && !busy && !inspected
    && partyWritable
    && (!partyEditor.targetKey || partiesRef.current[partyEditor.side].some(entry => entry.key === partyEditor.targetKey
      && JSON.stringify({ participant: entry.participant, displayName: entry.displayName }) === partyEditor.targetFingerprint)));
  const editorChoices = [{ key: '', label: 'Выберите персонажа' }, ...available.map(character => ({ key: character.id, label: character.name }))];
  const stagedDate = deadlineDraft && toDate(deadlineDraft);
  const storedDate = record?.deadline && 'date' in record.deadline ? record.deadline.date : undefined;
  const sameAsStoredDate = Boolean(stagedDate && storedDate
    && stagedDate.year === storedDate.year && stagedDate.month === storedDate.month && stagedDate.day === storedDate.day);
  const hasDeadline = deadlineDraft !== null && Boolean(deadlineDraft || record?.deadline);
  const deadlineToolLabel = hasDeadline ? 'Изменить срок' : 'Назначить срок';
  const deadlineDialogOpen = Boolean(deadlineDialog);
  const wasDeadlineDialogOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasDeadlineDialogOpen.current && !deadlineDialogOpen) {
      deadlineRegionRef.current?.querySelector<HTMLButtonElement>(`button[aria-label="${deadlineToolLabel}"]`)?.focus();
    }
    wasDeadlineDialogOpen.current = deadlineDialogOpen;
  }, [deadlineDialogOpen, deadlineToolLabel]);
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
  const tools: Tool[] = [
    SaveTool(() => void save(), { disabled: busy || reconcile || createUncertain || deadlineDialogOpen, busy }),
    CancelTool(cancel, { label: 'Отмена', disabled: busy }),
    ...(calendar.error ? [{
      id: 'journal-calendar-retry',
      icon: 'undo' as const,
      label: 'Перечитать календарь',
      disabled: busy || deadlineDialogOpen,
      onClick: calendar.reload,
    }] : []),
    ...(reconcile && !record ? [{
      id: 'journal-list-retry',
      icon: 'undo' as const,
      label: 'Перечитать список',
      disabled: busy || deadlineDialogOpen,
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
  serviceFields.push({
    key: 'deadline',
    kind: 'value',
    label: 'Срок',
    value: {
      mode: 'read',
      text: deadlineSummary,
      ...(!calendar.loading && !calendar.error && calendar.data?.calendar === null
        ? { notes: ['Календарь не настроен. Запись можно сохранить без срока.'] }
        : {}),
    },
    tools: [
      ...(calendar.data?.calendar ? [{
        id: 'deadline-date',
        icon: 'calendar-date' as const,
        label: deadlineToolLabel,
        disabled: !partyWritable || deadlineDialogOpen,
        onClick: openDeadlinePicker,
      }] : []),
      ...(deadlineDraft ? [{
        id: 'deadline-clear',
        icon: 'close' as const,
        label: 'Убрать срок',
        disabled: !partyWritable || deadlineDialogOpen,
        onClick: () => {
          setDeadlineDraft(record?.deadline && 'text' in record.deadline ? undefined : null);
          setAppliedDeadlineChoicesKey(undefined);
          setErrorText('');
        },
      }] : []),
    ],
  });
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
  const feedback = <>
      {fieldError && <Notification kind="error" eventKey={`${identity}:field:${fieldErrorEvent}`}>{fieldError}</Notification>}
      {errorText && <Notification kind="error" eventKey={`${identity}:operation:${errorEvent}`}>{errorText}</Notification>}
      {record && statuses.error && <Notification kind="warning" eventKey={statuses.error}>Список статусов недоступен. Остальные изменения записи можно сохранить.</Notification>}
      {calendar.error && <Notification kind="warning" eventKey={calendar.error}>
        Не удалось прочитать календарь. Срок не изменён; остальные данные записи можно сохранить.
      </Notification>}
    </>;
  const afterDocument = <>
      {deadlineDialog && calendar.data?.calendar && <CampaignDateValueDialog
        targetKey={identity}
        openingKey={deadlineDialog.openingKey}
        title="Выбор срока"
        campaignId={campaignId}
        revision={calendar.data.calendar.revision}
        initialDate={deadlineDialog.initialDate}
        disabled={!partyWritable}
        dismissDisabled={busy}
        isCurrent={() => deadlineDialogCurrent(deadlineDialog.openingKey)}
        canApplyResult={() => deadlineApplyAllowed(deadlineDialog.openingKey, deadlineDialog.draftKey)}
        onRevisionMismatch={calendar.reload}
        onForbidden={campaign.reloadPermissions}
        onApply={applyDeadline}
        onCancel={() => cancelDeadlinePicker(deadlineDialog.openingKey)}
      />}
      <section ref={participantRegionRef} aria-label="Стороны записи">
        <NamedParameters heading="Участники" ariaLabel="Участники записи" fields={[{ key: 'role', label: 'Сторона', rowHeader: true }, { key: 'value', label: 'Участники' }]} records={partyRecords} />
      </section>
      {partyEditor && <TextReferenceValueDialog
        targetKey={`${partyEditor.side}:${partyEditor.targetKey ?? 'add'}`}
        openingKey={partyEditor.openingKey}
        title={`${partyEditor.targetKey ? 'Заменить' : 'Добавить'} участника: ${partyEditor.side === 'first' ? firstLabel : secondLabel}`}
        mode={partyEditor.mode}
        text={partyEditor.text}
        selectedKey={partyEditor.characterId}
        choices={editorChoices}
        disabled={!partyWritable}
        canApply={editorStillCurrent}
        isCurrent={() => {
          const current = partyEditorRef.current;
          return Boolean(current?.openingKey === partyEditor.openingKey && !busy && !inspected);
        }}
        isResultValid={value => {
          const current = partyEditorRef.current;
          return Boolean(current?.openingKey === partyEditor.openingKey && !busy && !inspected
            && partyWritable
            && (!current.targetKey || partiesRef.current[current.side].some(entry => entry.key === current.targetKey
              && JSON.stringify({ participant: entry.participant, displayName: entry.displayName }) === current.targetFingerprint))
            && (value.kind === 'text'
              ? current.mode === 'text' && Boolean(value.text.trim()) && value.text === current.text
              : current.mode === 'reference' && value.key === current.characterId && available.some(item => item.id === value.key)));
        }}
        onChangeText={text => setPartyEditor(current => current?.openingKey === partyEditor.openingKey ? { ...current, text } : current)}
        onChangeKey={characterId => setPartyEditor(current => current?.openingKey === partyEditor.openingKey ? { ...current, characterId } : current)}
        onChangeMode={mode => setPartyEditor(current => current?.openingKey === partyEditor.openingKey ? { ...current, mode } : current)}
        onCancel={() => setPartyEditor(current => current?.openingKey === partyEditor.openingKey ? undefined : current)}
        onApply={(value, close) => {
          if (!partyEditorRef.current || partyEditorRef.current.openingKey !== partyEditor.openingKey) return;
          applyPartyValue(partyEditor.openingKey, value);
          void close();
        }}
      />}
      {confirmation.dialog}
  </>;
  const content = pageTitle
    ? <DocumentPage
      fallbackTitle={{ mode: 'read', value: pageTitle }}
      document={document}
      documentViewProps={{ titleInputRef }}
      beforeDocument={feedback}
      fields={{ ref: deadlineRegionRef, after: afterDocument }}
      closeDisabled={busy}
      renderHost={renderHost}
    />
    : <MaterialSearchLayout>
      {feedback}
      <div ref={deadlineRegionRef}><DocumentView document={document} titleInputRef={titleInputRef} /></div>
      {afterDocument}
    </MaterialSearchLayout>;
  return <section aria-label={record ? 'Редактирование записи' : 'Создание записи'}>{content}</section>;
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
  const tools: Tool[] = !allowed || !record ? [] : [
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
