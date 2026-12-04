import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActionRow, Badge, Button, ClampedText, Field, IconButton, LinkButton, List, ListItem, Notification, PageHeader, Panel, Select, StatePanel } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import { useResource } from './hooks';
import type { CharacterMetadata, PlayerCharactersResponse, PresentationEnvelope, ResolvedPresentation } from './types';
import { ApiError } from './Feedback';
import CreateCharacter from './CreateCharacter';
import CharacterSheet from './CharacterSheet';
import styles from './Characters.module.css';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CharacterDirectoryProvider, useCharacterDirectory } from './CharacterDirectory';

type CardState = { dirty: boolean; busy: boolean };
const importanceLabel: Record<CharacterMetadata['importance'], string> = { Background: 'Фоновый', Secondary: 'Второстепенный', Key: 'Ключевой' };
const playerSelectionKey = (sessionKey: string, campaignId: number) => `tdn.player.character.${encodeURIComponent(sessionKey)}.${campaignId}`;

export const PlayerCharactersEntry: React.FC = () => {
  const { groupId = '' } = useParams();
  const campaignId = Number(groupId);
  const { api, path, sessionKey, navigate } = useWorkspace();
  const { campaign } = useCampaignWorkspace();
  const key = `${sessionKey}:${campaign.id}:player-entry`;
  const characters = useResource<PlayerCharactersResponse>(key, () => api.listPlayerScreenCharacters(campaignId));
  const eligible = characters.data?.characters ?? [];
  const selectionKey = playerSelectionKey(sessionKey, campaign.id);
  const storedSelection = window.localStorage.getItem(selectionKey);
  const selected = eligible.find(character => character.id === storedSelection);
  useEffect(() => {
    if (characters.data && !characters.error && eligible.length === 1) {
      navigate(path(`/${campaignId}/player/characters/${encodeURIComponent(eligible[0].id)}`), { replace: true });
    } else if (characters.data && !characters.error && selected) {
      navigate(path(`/${campaignId}/player/characters/${encodeURIComponent(selected.id)}`), { replace: true });
    }
  }, [characters.data, characters.error, eligible, selected, campaignId, navigate, path]);
  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  return <section>
    <PageHeader title="Мой персонаж" headingLevel={2} />
    {eligible.length === 0 && !characters.error && <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять. Разделы «Мир» и «Каталог» доступны в навигации.</StatePanel>}
    {eligible.length > 1 && <Field label="Персонаж" htmlFor="player-character-selection">
      <Select variant="single-line" id="player-character-selection" value="" onChange={event => {
        const characterId = event.target.value;
        if (!eligible.some(character => character.id === characterId)) return;
        window.localStorage.setItem(selectionKey, characterId);
        navigate(path(`/${campaignId}/player/characters/${encodeURIComponent(characterId)}`));
      }}>
        <option value="">Выберите персонажа</option>
        {eligible.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
      </Select>
    </Field>}
  </section>;
};

const CharacterCard: React.FC<{ character: CharacterMetadata; href: string; mode: 'gm' | 'player' }> = ({ character, href, mode }) => (
  <Panel
    as="article"
    title={character.name}
    headingLevel={mode === 'player' ? 4 : 3}
    status={<Badge>{importanceLabel[character.importance] ?? character.importance}</Badge>}
    actions={<ActionRow justify="end"><LinkButton to={href} variant="secondary" aria-label={`Открыть лист ${character.name}`}>Открыть лист</LinkButton></ActionRow>}
  />
);

const CharacterRow: React.FC<{ character: CharacterMetadata; href: string; mode: 'gm' | 'player' }> = ({ character, href, mode }) => {
  const { navigate } = useWorkspace();
  if (mode === 'gm') return <Button className={styles.compactEntry} size="small" variant="ghost" type="button" aria-label={`Открыть лист ${character.name}`} onClick={() => navigate(href)}><span>{character.name}</span><Badge>{importanceLabel[character.importance] ?? character.importance}</Badge></Button>;
  return (
  <ListItem
    meta={<Badge>{importanceLabel[character.importance] ?? character.importance}</Badge>}
    actions={<LinkButton to={href} variant="secondary" aria-label={`Открыть лист ${character.name}`}>Открыть лист</LinkButton>}
  >
    <strong>{character.name}</strong>
  </ListItem>
  );
};

const GMCharacterEntry: React.FC<{ character: CharacterMetadata; href: string; campaignId: number; resourceKey: string }> = ({ character, href, campaignId, resourceKey }) => {
  const { api, navigate } = useWorkspace();
  const resource = useResource(`${resourceKey}:${character.id}:description`, async () => (await api.getSheet(campaignId, character.id)).description);
  const description = resource.data?.trim() ? resource.data : undefined;
  const entryClass = character.importance === 'Secondary' ? styles.secondaryEntry : character.importance === 'Background' ? styles.backgroundEntry : styles.keyEntry;
  return <div className={`${styles.entryWrapper} ${character.importance === 'Key' ? styles.keyWrapper : ''}`} aria-busy={resource.loading || undefined}>
    <Button className={`${styles.characterEntry} ${entryClass}`} variant="ghost" type="button" aria-label={`Открыть лист ${character.name}`} onClick={() => navigate(href)}>
      <span className={styles.entryContent}>
        <span className={styles.characterName}>{character.name}</span>
        {description && <span className={styles.descriptionArea}>
          {character.importance === 'Key'
              ? <ClampedText className={styles.characterDescription} maxHeight="calc(var(--key-card-width) * 4 / 3 * 0.4)">{description}</ClampedText>
              : <span className={styles.characterDescription}>{description}</span>}
        </span>}
      </span>
    </Button>
    {Boolean(resource.error) && <ApiError error={resource.error} onRetry={resource.reload} />}
  </div>;
};

export const CharactersPage: React.FC<{ campaignId: number; compact?: boolean; worldTab?: boolean }> = ({ campaignId, compact = false, worldTab = false }) => {
  const { path, sessionKey } = useWorkspace();
  const { campaign, mode, permissions, permissionsLoading } = useCampaignWorkspace();
  const key = `${sessionKey}:${campaign.id}:characters`;
  const directory = useCharacterDirectory();
  if (!directory || directory.scope !== key || directory.campaignId !== campaignId || directory.mode !== mode) {
    return <CharacterDirectoryProvider scope={key} campaignId={campaignId} mode={mode}>
      <CharactersContent compact={compact} worldTab={worldTab} campaignId={campaignId} directoryScope={key} />
    </CharacterDirectoryProvider>;
  }
  return <CharactersContent compact={compact} worldTab={worldTab} campaignId={campaignId} directoryScope={key} />;
};

const Characters: React.FC<{ compact?: boolean; worldTab?: boolean }> = ({ compact = false, worldTab = false }) => {
  const { groupId = '' } = useParams();
  return <CharactersPage campaignId={Number(groupId)} compact={compact} worldTab={worldTab} />;
};

const CharactersContent: React.FC<{ compact: boolean; worldTab: boolean; campaignId: number; directoryScope: string }> = ({ compact, worldTab, campaignId, directoryScope }) => {
  const { api, path, sessionKey } = useWorkspace();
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
  const characterHref = (id: string) => path(`/${campaignId}/${mode}/characters/${encodeURIComponent(id)}`);
  const retryCardSetup = () => { if (presentationResource.error) presentationResource.reload(); else cardPresentationResource.reload(); };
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
  />;
  const headingId = React.useId();
  if (resource.loading && !resource.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (resource.error && !resource.data) return <ApiError error={resource.error} onRetry={resource.reload} />;
  return <section className={styles.characters} aria-label={!compact ? (mode === 'gm' ? 'Персонажи кампании' : 'Мои персонажи') : undefined} aria-busy={resource.loading || !settled || (!compact && (presentationResource.loading || Boolean(hasCardAssignment && cardPresentationResource.loading))) || undefined}><List layout="vertical" stretch>
    {!compact && <>
      <CampaignSearchToolbar
        search={{ searchTerm: search, onSearchChange: setSearch, placeholder: 'Поиск…', 'aria-label': 'Поиск персонажей' }}
        actions={mode === 'gm' && <IconButton icon="add" title="Создать персонажа" ariaLabel="Создать персонажа" size="small" variant="primary" disabled={!permissions.canWrite || permissionsLoading || createOpen} onClick={() => setCreateOpen(true)} />}
      />
    </>}
    {Boolean(resource.error) && <ApiError error={resource.error} onRetry={resource.reload} />}
    {Boolean(cardSetupError) && <div className={styles.presentationError}><ApiError error={cardSetupError} /><Button variant="secondary" type="button" disabled={presentationResource.loading || cardPresentationResource.loading} onClick={retryCardSetup}>Повторить загрузку назначения</Button></div>}
    {retainedDraftCards.length > 0 && <p className={styles.retainedDraftNote}>Карточки с несохранённым вводом или выполняющимся сохранением остаются видимыми, даже если не совпадают с поиском.</p>}
    {!resource.data?.length && !resource.loading && !resource.error && <StatePanel kind="empty">{emptyText}</StatePanel>}
    {Boolean(resource.data?.length) && filtered.length === 0 && <StatePanel kind="empty">Совпадений нет.</StatePanel>}
    {mode === 'gm' && compact && <List layout="vertical" stretch>
      {groups[0][1].map(item => compact
         ? <CharacterRow key={item.id} character={item} href={characterHref(item.id)} mode="gm" />
        : <CharacterCard key={item.id} character={item} href={characterHref(item.id)} mode="gm" />)}
    </List>}
    {(mode === 'gm' || worldTab) && !compact && <>
      {(['Key', 'Secondary', 'Background'] as const).map((importance, index) => {
        const titles = ['Ключевые', 'Второстепенные', 'Фоновые'];
        const items = allowed.filter(item => item.importance === importance);
        if (!items.length) return null;
        const id = `${headingId}-gm-${index}`;
        return <section key={importance} aria-labelledby={id}>
          <h3 id={id}>{titles[index]}</h3>
           {cardModeActive ? <List layout="grid" columns={3} minItemWidth="18rem">{items.map(renderWorkingCard)}</List> : <>
             {importance === 'Key' && <List layout="horizontal" gap="medium">
               {items.map(item => <GMCharacterEntry key={item.id} character={item} href={characterHref(item.id)} campaignId={campaignId} resourceKey={key} />)}
             </List>}
             {importance === 'Secondary' && <List layout="vertical" stretch gap="small">
               {items.map(item => <GMCharacterEntry key={item.id} character={item} href={characterHref(item.id)} campaignId={campaignId} resourceKey={key} />)}
             </List>}
             {importance === 'Background' && <List layout="vertical" stretch gap="small" style={{ gap: '0.125rem' }}>
               {items.map(item => <GMCharacterEntry key={item.id} character={item} href={characterHref(item.id)} campaignId={campaignId} resourceKey={key} />)}
             </List>}
           </>}
        </section>;
      })}
    </>}
    {mode === 'player' && !worldTab && <List layout="grid" columns={2} minItemWidth="18rem">
      {groups.map(([title, items], index) => {
        const id = `${headingId}-${index}`;
        const emptyLabel = index === 0 ? 'Нет персонажей для ведения.' : 'Нет персонажей только для просмотра.';
        const mayShowEmpty = filtered.length > 0 && settled && failed.length === 0 && !resource.loading && !resource.error && items.length === 0;
        return <section key={title} aria-labelledby={id}>
          <h3 id={id}>{title}</h3>
          <List layout={cardModeActive ? 'grid' : 'vertical'} columns={cardModeActive ? 3 : undefined} minItemWidth={cardModeActive ? '18rem' : undefined} stretch={!cardModeActive}>
             {items.map(item => compact
               ? <CharacterRow key={item.id} character={item} href={characterHref(item.id)} mode="player" />
               : cardModeActive ? renderWorkingCard(item) : <CharacterCard key={item.id} character={item} href={characterHref(item.id)} mode="player" />)}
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
    {mode === 'gm' && !compact && createOpen && <CreateCharacter campaignId={campaignId} onClose={() => setCreateOpen(false)} />}
  </List></section>;
};

export default Characters;
