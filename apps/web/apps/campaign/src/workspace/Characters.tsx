import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Badge, Button, Field, IconButton, List, ListItem, Notification, PageHeader, Select, StatePanel } from '@tdn/shared';
import type { CollectionEntry, CollectionViewModel, FeedbackModel } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useResource } from './hooks';
import type { CharacterMetadata, PlayerCharactersResponse, PresentationEnvelope, ResolvedPresentation } from './types';
import { ApiError } from './Feedback';
import CreateCharacter from './CreateCharacter';
import CharacterSheet from './CharacterSheet';
import { playerSelectionKey } from './PlayerCharacterChooser';
import styles from './Characters.module.css';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';
import { characterCollectionEntry, useCharacterDescriptions } from './CharacterCollection';
import { SearchableCardList } from './CampaignSheetUI';
import { matchesCollectionSearch, useCollectionGroupSearch } from './useCollectionGroupSearch';

type CardState = { dirty: boolean; busy: boolean };
const importanceLabel: Record<CharacterMetadata['importance'], string> = { Background: 'Фоновый', Secondary: 'Второстепенный', Key: 'Ключевой' };

const PlayerCharactersSelection: React.FC<{
  campaignId: number;
  onSelectCharacter: (characterId: string, title?: string) => void;
  onAutoSelectCharacter: (characterId: string, title?: string) => void;
  disableMountAutoSelection?: boolean;
}> = ({ campaignId, onSelectCharacter, onAutoSelectCharacter, disableMountAutoSelection }) => {
  const { api, sessionKey } = useWorkspace();
  const { campaign } = useCampaignWorkspace();
  const key = `${sessionKey}:${campaign.id}:player-entry`;
  const characters = useResource<PlayerCharactersResponse>(key, () => api.listPlayerScreenCharacters(campaignId));
  const eligible = characters.data?.characters ?? [];
  const selectionKey = playerSelectionKey(sessionKey, campaign.id);
  const storedSelection = window.localStorage.getItem(selectionKey);
  const selected = eligible.find(character => character.id === storedSelection);
  const autoSelectionRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (disableMountAutoSelection || !characters.data || characters.error) return;
    const character = eligible.length === 1 ? eligible[0] : selected;
    if (!character) return;
    const selection = `${key}:${character.id}`;
    if (autoSelectionRef.current === selection) return;
    autoSelectionRef.current = selection;
    onAutoSelectCharacter(character.id, character.name);
  }, [characters.data, characters.error, disableMountAutoSelection, eligible, key, onAutoSelectCharacter, selected]);
  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  return <section>
    <PageHeader title="Мой персонаж" headingLevel={2} />
    {eligible.length === 0 && !characters.error && <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять. Разделы «Мир» и «Каталог» доступны в навигации.</StatePanel>}
    {eligible.length > 1 && <Field label="Персонаж" htmlFor="player-character-selection">
      <Select variant="single-line" id="player-character-selection" value="" onChange={event => {
        const characterId = event.target.value;
        const character = eligible.find(candidate => candidate.id === characterId);
        if (!character) return;
        window.localStorage.setItem(selectionKey, characterId);
        onSelectCharacter(characterId, character.name);
      }}>
        <option value="">Выберите персонажа</option>
        {eligible.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
      </Select>
    </Field>}
  </section>;
};

export const PlayerCharactersPage: React.FC<{
  campaignId: number;
  onSelectCharacter: (characterId: string, title?: string) => void;
  disableMountAutoSelection?: boolean;
}> = ({ campaignId, onSelectCharacter, disableMountAutoSelection }) => (
  <PlayerCharactersSelection
    campaignId={campaignId}
    onSelectCharacter={onSelectCharacter}
    onAutoSelectCharacter={onSelectCharacter}
    disableMountAutoSelection={disableMountAutoSelection}
  />
);

const CharacterRow: React.FC<{ character: CharacterMetadata; mode: 'gm' | 'player'; onOpen?: (characterId: string, title: string) => void }> = ({ character, mode, onOpen }) => {
  if (mode === 'gm') return <Button className={styles.compactEntry} size="small" variant="ghost" type="button" aria-label={`Открыть лист ${character.name}`} onClick={() => onOpen?.(character.id, character.name)}><span>{character.name}</span><Badge>{importanceLabel[character.importance] ?? character.importance}</Badge></Button>;
  return (
  <ListItem
    meta={<Badge>{importanceLabel[character.importance] ?? character.importance}</Badge>}
    actions={<Button type="button" size="small" variant="secondary" aria-label={`Открыть лист ${character.name}`} onClick={() => onOpen?.(character.id, character.name)}>Открыть лист</Button>}
  >
    <strong>{character.name}</strong>
  </ListItem>
  );
};

type CharacterCollectionRoot = 'key' | 'secondary' | 'background' | 'can-manage' | 'can-view';

export const CharactersPage: React.FC<{ campaignId: number; compact?: boolean; worldTab?: boolean; collectionRoot?: CharacterCollectionRoot; onOpenCharacter?: (characterId: string, title: string) => void }> = ({ campaignId, compact = false, worldTab = false, collectionRoot, onOpenCharacter }) => {
  const { sessionKey } = useWorkspace();
  const { campaign, mode, permissions, permissionsLoading } = useCampaignWorkspace();
  const key = `${sessionKey}:${campaign.id}:characters`;
  const directory = useCharacterDirectory();
  if (!directory || directory.scope !== key || directory.campaignId !== campaignId || directory.mode !== mode) {
    return <CharacterDirectoryProvider scope={key} campaignId={campaignId} mode={mode}>
      <CharactersContent compact={compact} worldTab={worldTab} collectionRoot={collectionRoot} campaignId={campaignId} directoryScope={key} onOpenCharacter={onOpenCharacter} />
    </CharacterDirectoryProvider>;
  }
  return <CharactersContent compact={compact} worldTab={worldTab} collectionRoot={collectionRoot} campaignId={campaignId} directoryScope={key} onOpenCharacter={onOpenCharacter} />;
};

const Characters: React.FC<{ compact?: boolean; worldTab?: boolean }> = ({ compact = false, worldTab = false }) => {
  const { groupId = '' } = useParams();
  return <CharactersPage campaignId={Number(groupId)} compact={compact} worldTab={worldTab} />;
};

const CharactersContent: React.FC<{ compact: boolean; worldTab: boolean; collectionRoot?: CharacterCollectionRoot; campaignId: number; directoryScope: string; onOpenCharacter?: (characterId: string, title: string) => void }> = ({ compact, worldTab, collectionRoot, campaignId, directoryScope, onOpenCharacter }) => {
  const { api, sessionKey } = useWorkspace();
  const { campaign, mode, permissions, permissionsLoading } = useCampaignWorkspace();
  const key = directoryScope;
  const directory = useCharacterDirectory();
  if (!directory) return null;
  const resource = { data: directory.characters, loading: directory.loading, error: directory.error, reload: directory.retry };
  const presentationResource = useResource<PresentationEnvelope>(`${key}:presentation`, () => api.getPresentation(campaignId), !compact);
  const cardViewKey = presentationResource.data?.defaults.character_card ?? '';
  const cardPresentationResource = useResource<ResolvedPresentation>(`${key}:card:${cardViewKey}`, () => api.resolvePresentation(campaignId, 'character_card'), !compact && Boolean(cardViewKey) && Boolean(presentationResource.data) && !presentationResource.error);
  const [cardStates, setCardStates] = useState<{ key: string; values: Record<string, CardState> }>({ key, values: {} });
  const cardStatesRef = useRef(cardStates);
  cardStatesRef.current = cardStates;
  if (cardStatesRef.current.key !== key) cardStatesRef.current = { key, values: {} };
  const [search, setSearch] = useState('');
  const { searchFor } = useCollectionGroupSearch(`${key}:${worldTab ? 'world-tab' : 'directory'}`);
  const groupRootSearch = collectionRoot ? searchFor(collectionRoot, 'Поиск персонажей') : undefined;
  const effectiveSearch = groupRootSearch ?? { query: search, change: setSearch };
  const [createOpen, setCreateOpen] = useState(false);
  const accessMap = Object.fromEntries(directory.records.map(({ character, access }) => [character.id, access]));
  const cardStateMap = cardStates.key === key ? cardStates.values : {};
  const onCardStateChange = useCallback((id: string, state: CardState) => {
    if (cardStatesRef.current.key !== key) return;
    setCardStates(current => {
      const valuesAtScope = current.key === key ? current.values : {};
      const previous = valuesAtScope[id] ?? { dirty: false, busy: false };
      if (previous.dirty === state.dirty && previous.busy === state.busy) return current;
      const values = { ...valuesAtScope };
      if (!state.dirty && !state.busy) delete values[id];
      else values[id] = state;
      return { key, values };
    });
  }, [key]);
  const filtered = useMemo(() => directory.records.map(record => record.character).filter(item => item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) || Boolean(!compact && (cardStateMap[item.id]?.dirty || cardStateMap[item.id]?.busy))), [directory.records, search, compact, cardStateMap]);
  const retainedDraftCards = filtered.filter(item => !item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && Boolean(cardStateMap[item.id]?.dirty || cardStateMap[item.id]?.busy));
  const presentationConfig = presentationResource.data;
  const hasCardAssignment = Boolean(presentationConfig?.defaults.character_card);
  const cardSetupError = presentationResource.error ?? (hasCardAssignment ? cardPresentationResource.error : undefined);
  const cardModeActive = !compact && hasCardAssignment;
  const allowed = worldTab ? filtered : filtered.filter(item => accessMap[item.id]?.status === 'allowed');
  const failed = worldTab ? [] : filtered.filter(item => accessMap[item.id]?.status === 'error');
  const settled = worldTab || filtered.every(item => {
    const status = accessMap[item.id]?.status;
    return status === 'allowed' || status === 'denied' || status === 'error';
  });
  const standardSettled = worldTab || directory.records.every(({ access }) =>
    access.status === 'allowed' || access.status === 'denied' || access.status === 'error');
  const standardFailed = worldTab ? [] : directory.records.filter(({ access }) => access.status === 'error');
  const groups = mode === 'player' && !worldTab ? [
    ['Могу вести', allowed.filter(item => {
      const access = accessMap[item.id];
      return access?.status === 'allowed' && access.permissions.canWrite;
    })],
    ['Могу просматривать', allowed.filter(item => {
      const access = accessMap[item.id];
      return access?.status === 'allowed' && !access.permissions.canWrite;
    })]
  ] as const : [['Персонажи', allowed]] as const;
  const emptyText = search ? 'Совпадений нет.' : 'Персонажей пока нет.';
  const retryCardSetup = () => { if (presentationResource.error) presentationResource.reload(); else cardPresentationResource.reload(); };
  const hasCardWork = Object.values(cardStateMap).some(state => state.dirty || state.busy);
  const standardDirectory = !compact && Boolean(presentationConfig) && !presentationResource.loading
    && !presentationResource.error && !hasCardAssignment && !hasCardWork;
  const descriptionsEnabled = standardDirectory && (mode === 'gm' || worldTab);
  const descriptionTargets = descriptionsEnabled
    ? allowed.map(character => ({ character, accessKey: accessMap[character.id] }))
    : [];
  const descriptions = useCharacterDescriptions(
    `${key}:${worldTab ? 'world-tab' : 'directory'}:descriptions`,
    campaignId,
    descriptionTargets,
    descriptionTargets,
  );
  const makeCollectionEntry = (character: CharacterMetadata): CollectionEntry => {
    const target = { character, accessKey: accessMap[character.id] };
    return characterCollectionEntry(
      target,
      descriptions.values.get(character.id),
      () => onOpenCharacter?.(character.id, character.name),
      () => descriptions.retry(target),
      descriptionsEnabled,
    );
  };
  const accessFeedback: FeedbackModel[] = failed.flatMap(character => {
    const access = accessMap[character.id];
    return access?.status === 'error' ? [{
      id: `character-access:${character.id}`,
      tone: 'error' as const,
      message: 'Не удалось проверить доступ к персонажу.',
      retry: {
        id: `retry-character-access:${character.id}`,
        icon: 'undo' as const,
        label: 'Повторить проверку доступа',
        onClick: access.retry,
      },
    }] : [];
  });
  const standardGroups: { id: CharacterCollectionRoot; title: string; characters: CharacterMetadata[]; emptyMessage?: string }[] = [];
  if (mode === 'gm' || worldTab) {
    const baseline = directory.records.map(({ character, access }) => ({ character, access })).filter(({ access }) => worldTab || access.status === 'allowed');
    const grouped = { Key: [] as CharacterMetadata[], Secondary: [] as CharacterMetadata[], Background: [] as CharacterMetadata[] };
    for (const { character } of baseline) grouped[character.importance].push(character);
    for (const importance of ['Key', 'Secondary', 'Background'] as const) {
      if (grouped[importance].length > 0 || !collectionRoot || collectionRoot === importance.toLowerCase()) standardGroups.push({
        id: importance.toLowerCase() as CharacterCollectionRoot,
        title: importance === 'Key' ? 'Ключевые' : importance === 'Secondary' ? 'Второстепенные' : 'Фоновые',
        characters: grouped[importance],
      });
    }
  } else {
    groups.forEach(([title], index) => {
      const id = index === 0 ? 'can-manage' : 'can-view';
      const characters = directory.records.flatMap(({ character, access }) =>
        access.status === 'allowed' && (index === 0 ? access.permissions.canWrite : !access.permissions.canWrite) ? [character] : []);
      if (characters.length > 0 || !collectionRoot || collectionRoot === id) standardGroups.push({
      id,
      title,
      characters,
      emptyMessage: index === 0 ? 'Нет персонажей для ведения.' : 'Нет персонажей только для просмотра.',
    });
    });
  }
  const selectedGroups = collectionRoot ? standardGroups.filter(group => group.id === collectionRoot) : standardGroups;
  const query = effectiveSearch.query.trim();
  const collectionGroups: CollectionViewModel[] = selectedGroups.map(group => {
    const groupSearch = searchFor(group.id, 'Поиск персонажей');
    const characters = collectionRoot
      ? group.characters.filter(character => matchesCollectionSearch(character.name, groupSearch.query))
      : group.characters.filter(character => matchesCollectionSearch(character.name, query));
    const pendingAccess = !standardSettled;
    const accessFailure = standardFailed.length > 0;
    const groupState = characters.length > 0
      ? { kind: 'ready' as const, refreshing: resource.loading || pendingAccess }
      : pendingAccess
        ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
        : accessFailure
          ? { kind: 'failed' as const, failure: {
              id: `character-group-access-failure:${group.id}`,
              tone: 'error' as const,
              message: 'Не удалось проверить доступ к персонажам.',
            } }
        : group.characters.length === 0
          ? { kind: 'empty' as const, message: group.emptyMessage ?? 'В этой группе пока нет персонажей.', refreshing: resource.loading }
          : { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: resource.loading };
    return {
      id: group.id,
      title: group.title,
      search: groupSearch,
      tools: [],
      state: groupState,
      feedback: [],
      entries: characters.map(makeCollectionEntry),
      groups: [],
    };
  });
  const inaccessible = !worldTab && filtered.length > 0 && allowed.length === 0 && failed.length === 0 && settled;
  const selectedBaseCount = collectionRoot
    ? standardGroups.find(group => group.id === collectionRoot)?.characters.length ?? 0
    : directory.records.filter(({ access }) => worldTab || access.status === 'allowed').length;
  const selectedMatchCount = collectionRoot
    ? collectionGroups.reduce((count, group) => count + group.entries.length, 0)
    : directory.records.filter(({ character, access }) =>
        (worldTab || access.status === 'allowed') && matchesCollectionSearch(character.name, query)).length;
  const collectionState = resource.error && !resource.data
    ? {
        kind: 'failed' as const,
        failure: {
          id: 'character-directory-failure',
          tone: 'error' as const,
          message: 'Не удалось загрузить список персонажей.',
          retry: { id: 'retry-character-directory', icon: 'undo' as const, label: 'Повторить загрузку', onClick: resource.reload },
        },
      }
    : resource.loading && !resource.data
      ? { kind: 'loading' as const, message: 'Загрузка персонажей…' }
      : !resource.data
        ? { kind: 'loading' as const, message: 'Загрузка персонажей…' }
        : collectionRoot
          ? selectedMatchCount > 0
            ? { kind: 'ready' as const, refreshing: resource.loading || !settled }
            : !standardSettled
              ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
              : standardFailed.length > 0
                ? { kind: 'failed' as const, failure: {
                    id: 'character-access-failure',
                    tone: 'error' as const,
                    message: 'Не удалось проверить доступ к персонажам.',
                  } }
                : selectedBaseCount === 0
                  ? { kind: 'empty' as const, message: standardGroups.find(group => group.id === collectionRoot)?.emptyMessage ?? 'В этой группе пока нет персонажей.', refreshing: resource.loading }
                  : { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: resource.loading }
        : selectedMatchCount > 0
          ? { kind: 'ready' as const, refreshing: resource.loading || !standardSettled }
          : !standardSettled
            ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
            : standardFailed.length > 0
              ? { kind: 'failed' as const, failure: {
                  id: 'character-access-failure',
                  tone: 'error' as const,
                  message: 'Не удалось проверить доступ к персонажам.',
                } }
              : inaccessible
                ? { kind: 'empty' as const, message: 'Нет доступных персонажей.', refreshing: resource.loading }
                : {
                    kind: query && selectedBaseCount > selectedMatchCount ? 'noMatches' as const : 'empty' as const,
                    message: query && selectedBaseCount > selectedMatchCount ? 'Совпадений нет.' : 'Персонажей пока нет.',
                    refreshing: resource.loading,
                  };
  const collectionFeedback: FeedbackModel[] = [
    ...accessFeedback.slice(allowed.length === 0 && failed.length > 0 ? 1 : 0),
    ...(resource.error && resource.data ? [{
      id: 'character-directory-refresh-failure',
      tone: 'error' as const,
      message: 'Не удалось обновить список. Показаны ранее загруженные данные.',
      retry: { id: 'retry-character-directory', icon: 'undo' as const, label: 'Повторить загрузку', onClick: resource.reload },
    }] : []),
  ];
  const renderWorkingCard = (character: CharacterMetadata) => <CharacterSheet
    key={`${sessionKey}:${campaignId}:${character.id}`}
    campaignId={campaignId}
    characterId={character.id}
    mode={mode}
    variant="card"
    cardPresentation={cardPresentationResource.error ? undefined : cardPresentationResource.data}
    presentationConfig={presentationResource.error ? undefined : presentationConfig}
    initialMetadata={character}
    onCardStateChange={onCardStateChange}
    onOpenCharacter={onOpenCharacter}
  />;
  const headingId = React.useId();
  const createDialog = mode === 'gm' && !compact && createOpen
    ? <CreateCharacter campaignId={campaignId} onClose={() => setCreateOpen(false)} onCreated={(characterId, title) => {
        directory.retry();
        onOpenCharacter?.(characterId, title);
      }} />
    : null;

  if (standardDirectory) return <section className={styles.characters} aria-label={mode === 'gm' ? 'Персонажи кампании' : worldTab ? 'Персонажи' : 'Мои персонажи'}>
    <SearchableCardList collection={{
      id: `${key}:${worldTab ? 'world-tab' : 'directory'}`,
      title: mode === 'gm' ? 'Персонажи кампании' : worldTab ? 'Персонажи' : 'Мои персонажи',
      search: { label: 'Поиск персонажей', placeholder: 'Поиск…', query: effectiveSearch.query, change: effectiveSearch.change },
      tools: mode === 'gm' ? [{
        id: 'create-character',
        icon: 'add',
        label: 'Создать персонажа',
        variant: 'primary',
        disabled: !permissions.canWrite || permissionsLoading || createOpen,
        onClick: () => setCreateOpen(true),
      }] : [],
      state: collectionState,
      feedback: collectionFeedback,
      entries: [],
      groups: collectionGroups,
    }} />
    {createDialog}
  </section>;

  if (!compact && !hasCardAssignment) return <section className={styles.characters} aria-label={mode === 'gm' ? 'Персонажи кампании' : worldTab ? 'Персонажи' : 'Мои персонажи'}>
    <CampaignSearchToolbar
      search={{ searchTerm: search, onSearchChange: setSearch, placeholder: 'Поиск…', 'aria-label': 'Поиск персонажей' }}
      actions={mode === 'gm' && <IconButton icon="add" title="Создать персонажа" ariaLabel="Создать персонажа" size="medium" variant="primary" disabled={!permissions.canWrite || permissionsLoading || createOpen} onClick={() => setCreateOpen(true)} />}
    />
    {presentationResource.loading && !presentationResource.error && <StatePanel kind="loading">Загрузка представления персонажей…</StatePanel>}
    {Boolean(resource.error) && <ApiError error={resource.error} onRetry={resource.reload} />}
    {Boolean(cardSetupError) && <div className={styles.presentationError}><ApiError error={cardSetupError} /><Button variant="secondary" type="button" disabled={presentationResource.loading || cardPresentationResource.loading} onClick={retryCardSetup}>Повторить загрузку назначения</Button></div>}
    {resource.loading && !resource.data && !presentationResource.loading && <StatePanel kind="loading">Загрузка персонажей…</StatePanel>}
    {retainedDraftCards.length > 0 && <p className={styles.retainedDraftNote}>Карточки с несохранённым вводом или выполняющимся сохранением остаются видимыми, даже если не совпадают с поиском.</p>}
    {hasCardWork && <List layout="grid" columns={3} minItemWidth="18rem">
      {allowed.filter(character => cardStateMap[character.id]?.dirty || cardStateMap[character.id]?.busy).map(renderWorkingCard)}
    </List>}
    {createDialog}
  </section>;

  if (resource.loading && !resource.data && !cardSetupError) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (resource.error && !resource.data && !cardSetupError) return <ApiError error={resource.error} onRetry={resource.reload} />;
  return <section className={styles.characters} aria-label={!compact ? (mode === 'gm' ? 'Персонажи кампании' : 'Мои персонажи') : undefined} aria-busy={resource.loading || !settled || (!compact && (presentationResource.loading || Boolean(hasCardAssignment && cardPresentationResource.loading))) || undefined}><List layout="vertical" stretch>
    {!compact && <>
      <CampaignSearchToolbar
        search={{ searchTerm: search, onSearchChange: setSearch, placeholder: 'Поиск…', 'aria-label': 'Поиск персонажей' }}
         actions={mode === 'gm' && <IconButton icon="add" title="Создать персонажа" ariaLabel="Создать персонажа" size="medium" variant="primary" disabled={!permissions.canWrite || permissionsLoading || createOpen} onClick={() => setCreateOpen(true)} />}
      />
    </>}
    {Boolean(resource.error) && <ApiError error={resource.error} onRetry={resource.reload} />}
    {Boolean(cardSetupError) && <div className={styles.presentationError}><ApiError error={cardSetupError} /><Button variant="secondary" type="button" disabled={presentationResource.loading || cardPresentationResource.loading} onClick={retryCardSetup}>Повторить загрузку назначения</Button></div>}
    {retainedDraftCards.length > 0 && <p className={styles.retainedDraftNote}>Карточки с несохранённым вводом или выполняющимся сохранением остаются видимыми, даже если не совпадают с поиском.</p>}
    {!resource.data?.length && !resource.loading && !resource.error && <StatePanel kind="empty">{emptyText}</StatePanel>}
    {Boolean(resource.data?.length) && filtered.length === 0 && <StatePanel kind="empty">Совпадений нет.</StatePanel>}
    {mode === 'gm' && compact && <List layout="vertical" stretch>
      {allowed.map(character => <CharacterRow key={character.id} character={character} mode="gm" onOpen={onOpenCharacter} />)}
    </List>}
    {mode === 'player' && compact && !worldTab && <List layout="grid" columns={2} minItemWidth="18rem">
      {groups.map(([title, items], index) => {
        const id = `${headingId}-compact-${index}`;
        const emptyLabel = index === 0 ? 'Нет персонажей для ведения.' : 'Нет персонажей только для просмотра.';
        const mayShowEmpty = filtered.length > 0 && settled && failed.length === 0 && !resource.loading && !resource.error && items.length === 0;
        return <section key={title} aria-labelledby={id}>
          <h3 id={id}>{title}</h3>
          <List layout="vertical" stretch>
            {items.map(item => <CharacterRow key={item.id} character={item} mode="player" onOpen={onOpenCharacter} />)}
            {mayShowEmpty && <StatePanel kind="empty">{emptyLabel}</StatePanel>}
          </List>
        </section>;
      })}
    </List>}
    {compact && worldTab && <List layout="vertical" stretch>
      {allowed.map(character => <CharacterRow key={character.id} character={character} mode={mode} onOpen={onOpenCharacter} />)}
    </List>}
    {(mode === 'gm' || worldTab) && !compact && cardModeActive && <>
      {(['Key', 'Secondary', 'Background'] as const).map((importance, index) => {
        const titles = ['Ключевые', 'Второстепенные', 'Фоновые'];
        const items = allowed.filter(item => item.importance === importance);
        if (!items.length) return null;
        const id = `${headingId}-gm-${index}`;
        return <section key={importance} aria-labelledby={id}>
          <h3 id={id}>{titles[index]}</h3>
          <List layout="grid" columns={3} minItemWidth="18rem">{items.map(renderWorkingCard)}</List>
        </section>;
      })}
    </>}
    {mode === 'player' && !worldTab && !compact && cardModeActive && <List layout="grid" columns={2} minItemWidth="18rem">
      {groups.map(([title, items], index) => {
        const id = `${headingId}-${index}`;
        const emptyLabel = index === 0 ? 'Нет персонажей для ведения.' : 'Нет персонажей только для просмотра.';
        const mayShowEmpty = filtered.length > 0 && settled && failed.length === 0 && !resource.loading && !resource.error && items.length === 0;
        return <section key={title} aria-labelledby={id}>
          <h3 id={id}>{title}</h3>
          <List layout="grid" columns={3} minItemWidth="18rem">
            {items.map(renderWorkingCard)}
            {mayShowEmpty && <StatePanel kind="empty">{emptyLabel}</StatePanel>}
          </List>
        </section>;
      })}
    </List>}
     {failed.map(character => {
       const access = accessMap[character.id];
       return access?.status === 'error' ? <ApiError key={`${key}:${character.id}:permission`} error={access.error} onRetry={access.retry} /> : null;
     })}
     {failed.length > 0 && <Notification kind="error" eventKey={failed.map(item => item.id).sort().join(',')}>Не удалось загрузить права для {failed.length} персонажей.</Notification>}
    {Boolean(resource.data?.length) && filtered.length > 0 && settled && allowed.length === 0 && failed.length === 0 && <StatePanel kind="empty">Нет доступных персонажей.</StatePanel>}
       {createDialog}
  </List></section>;
};

export default Characters;
