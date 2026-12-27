import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionEntry, CollectionViewModel, FeedbackModel, SearchModel } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import type { CharacterMetadata } from './types';
import type { CharacterDirectoryAccess, CharacterDirectoryRecord } from './CharacterDirectory';

export type CharacterDescriptionTarget = {
  character: CharacterMetadata;
  accessKey: unknown;
};

export type CharacterDescription = {
  accessKey: unknown;
  kind: 'loading' | 'ready' | 'failed';
  text?: string;
};

export function useCharacterDescriptions(
  scope: string,
  campaignId: number,
  admittedTargets: readonly CharacterDescriptionTarget[],
  visibleTargets: readonly CharacterDescriptionTarget[],
) {
  const { api } = useWorkspace();
  const [state, setState] = useState<{ scope: string; values: Map<string, CharacterDescription> }>({ scope, values: new Map() });
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const admittedRef = useRef(new Map<string, unknown>());
  admittedRef.current = new Map<string, unknown>(admittedTargets.map(target =>
    [target.character.id, target.accessKey] as const));
  const requests = useRef({ scope, values: new Map<string, { accessKey: unknown; token: symbol }>() });
  if (requests.current.scope !== scope) requests.current = { scope, values: new Map() };

  const load = useCallback((target: CharacterDescriptionTarget) => {
    const { character, accessKey } = target;
    if (admittedRef.current.get(character.id) !== accessKey) return;
    const currentRequest = requests.current.values.get(character.id);
    if (requests.current.scope === scope && currentRequest?.accessKey === accessKey) return;
    const token = Symbol();
    requests.current.values.set(character.id, { accessKey, token });
    setState(current => {
      const values = current.scope === scope ? new Map(current.values) : new Map<string, CharacterDescription>();
      values.set(character.id, { accessKey, kind: 'loading' });
      return { scope, values };
    });

    api.getSheet(campaignId, character.id).then(
      sheet => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(character.id)?.token !== token) return;
        requests.current.values.delete(character.id);
        if (admittedRef.current.get(character.id) !== accessKey) return;
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(character.id, { accessKey, kind: 'ready', text: sheet.description });
          return { scope, values };
        });
      },
      () => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(character.id)?.token !== token) return;
        requests.current.values.delete(character.id);
        if (admittedRef.current.get(character.id) !== accessKey) return;
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(character.id, { accessKey, kind: 'failed' });
          return { scope, values };
        });
      },
    );
  }, [api, campaignId, scope]);

  useEffect(() => {
    const values = state.scope === scope ? new Map(state.values) : new Map<string, CharacterDescription>();
    let pruned = false;
    for (const [id, value] of values) {
      if (admittedRef.current.get(id) !== value.accessKey) {
        values.delete(id);
        pruned = true;
      }
    }
    if (pruned) setState({ scope, values });
    for (const target of visibleTargets) {
      if (values.get(target.character.id)?.accessKey !== target.accessKey) load(target);
    }
  }, [load, scope, state, visibleTargets]);
  useEffect(() => () => {
    if (requests.current.scope === scope) requests.current = { scope, values: new Map() };
  }, [scope]);

  return {
    values: state.scope === scope ? state.values : new Map<string, CharacterDescription>(),
    retry: load,
  };
}

const importanceLabel: Record<CharacterMetadata['importance'], string> = {
  Background: 'Фоновый',
  Secondary: 'Второстепенный',
  Key: 'Ключевой',
};

export function characterCollectionEntry(
  target: CharacterDescriptionTarget,
  description: CharacterDescription | undefined,
  open: () => void,
  retry: () => void,
  descriptionEnabled = true,
): CollectionEntry {
  const { character } = target;
  const currentDescription = descriptionEnabled && description?.accessKey === target.accessKey ? description : undefined;
  const text = currentDescription?.kind === 'ready' ? currentDescription.text?.trim() : undefined;
  const feedback: FeedbackModel | undefined = currentDescription?.kind === 'failed' ? {
    id: `character-description:${character.id}`,
    tone: 'warning',
    message: 'Описание персонажа недоступно.',
    retry: {
      id: `retry-character-description:${character.id}`,
      icon: 'undo',
      label: `Повторить загрузку описания: ${character.name}`,
      onClick: retry,
    },
  } : undefined;

  return {
    id: `character:${character.id}`,
    summary: {
      title: { mode: 'read', value: character.name },
      description: !descriptionEnabled
        ? undefined
        : text
          ? { mode: 'read', value: text }
        : currentDescription?.kind === 'ready' || currentDescription?.kind === 'failed'
          ? undefined
          : { mode: 'read', value: 'Загрузка описания…' },
      tags: { mode: 'read', items: [{ key: 'importance', label: importanceLabel[character.importance] ?? character.importance }] },
      tools: [],
    },
    open: { kind: 'command', run: open },
    ariaBusy: descriptionEnabled && (!currentDescription || currentDescription.kind === 'loading') || undefined,
    feedback,
  };
}

type CharacterCollectionRoot = 'key' | 'secondary' | 'background' | 'can-manage' | 'can-view';

export function useStandardCharacterCollection({
  records,
  dataAvailable,
  loading,
  error,
  retry,
  mode,
  worldTab,
  collectionRoot,
  effectiveSearch,
  searchFor,
  descriptionsEnabled,
  campaignId,
  descriptionScope,
  onOpenCharacter,
}: {
  records: readonly CharacterDirectoryRecord[];
  dataAvailable: boolean;
  loading: boolean;
  error: unknown;
  retry: () => void;
  mode: 'gm' | 'player';
  worldTab: boolean;
  collectionRoot?: CharacterCollectionRoot;
  effectiveSearch: Pick<SearchModel, 'query'>;
  searchFor: (key: string, label: string) => SearchModel;
  descriptionsEnabled: boolean;
  campaignId: number;
  descriptionScope: string;
  onOpenCharacter?: (characterId: string, title: string) => void;
}) {
  const query = effectiveSearch.query.trim().toLocaleLowerCase();
  const matches = (character: CharacterMetadata) => !query || character.name.toLocaleLowerCase().includes(query);
  const isImportanceRoot = collectionRoot === 'key' || collectionRoot === 'secondary' || collectionRoot === 'background';
  const isPlayerGroupRoot = collectionRoot === 'can-manage' || collectionRoot === 'can-view';
  const sourceRecords = dataAvailable ? records : [];
  const groupSpecs: {
    id: CharacterCollectionRoot;
    title: string;
    records: CharacterDirectoryRecord[];
    emptyMessage?: string;
  }[] = !dataAvailable
    ? []
    : mode === 'gm' || worldTab
      ? (['Key', 'Secondary', 'Background'] as const)
        .filter(importance => !isImportanceRoot || importance.toLocaleLowerCase() === collectionRoot)
        .map(importance => ({
          id: importance.toLocaleLowerCase() as CharacterCollectionRoot,
          title: importance === 'Key' ? 'Ключевые' : importance === 'Secondary' ? 'Второстепенные' : 'Фоновые',
          records: sourceRecords.filter(record => record.character.importance === importance
            && (worldTab || record.access.status === 'allowed')),
        }))
    : ([
        { id: 'can-manage' as const, title: 'Могу вести', canWrite: true, emptyMessage: 'Нет персонажей для ведения.' },
        { id: 'can-view' as const, title: 'Могу просматривать', canWrite: false, emptyMessage: 'Нет персонажей только для просмотра.' },
      ])
        .filter(group => !isPlayerGroupRoot || group.id === collectionRoot)
        .map(group => ({
          id: group.id,
          title: group.title,
          emptyMessage: group.emptyMessage,
          records: sourceRecords.filter(record => record.access.status === 'allowed'
            && record.access.permissions.canWrite === group.canWrite),
        }));
  const allowedGroupRecords = new Set(groupSpecs.flatMap(group => group.records));
  const scopeRecords = sourceRecords.filter(record => {
    if (isImportanceRoot && record.character.importance.toLocaleLowerCase() !== collectionRoot) return false;
    if (!isPlayerGroupRoot || mode !== 'player' || worldTab) return true;
    return allowedGroupRecords.has(record) || record.access.status === 'checking' || record.access.status === 'error';
  });
  const matchedScope = scopeRecords.filter(({ character }) => matches(character));
  const matchedRecords = new Set(matchedScope);
  const groupEntryRecords = groupSpecs.map(group => group.records.filter(record => matchedRecords.has(record)));
  const entryRecords = groupEntryRecords.flat();
  const descriptionTargets = descriptionsEnabled
    ? entryRecords.map(record => ({ character: record.character, accessKey: record.access }))
    : [];
  const descriptions = useCharacterDescriptions(descriptionScope, campaignId, descriptionTargets, descriptionTargets);
  const groupModels: CollectionViewModel[] = groupSpecs.map((group, index) => {
    const recordsForGroup = groupEntryRecords[index];
    const matchesGroupScope = (record: CharacterDirectoryRecord) =>
      mode !== 'gm' || record.character.importance.toLocaleLowerCase() === group.id;
    const checking = !worldTab && matchedScope.some(record =>
      record.access.status === 'checking' && matchesGroupScope(record));
    const failed = !worldTab && matchedScope.some(record =>
      record.access.status === 'error' && matchesGroupScope(record));
    return {
      id: group.id,
      title: group.title,
      search: searchFor(group.id, 'Поиск персонажей'),
      tools: [],
      state: recordsForGroup.length
        ? { kind: 'ready' as const, refreshing: loading || checking }
        : checking
          ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
          : failed
            ? {
                kind: 'failed' as const,
                failure: {
                  id: `character-group-membership:${group.id}`,
                  tone: 'error' as const,
                  message: 'Состав группы не удалось определить.',
                },
              }
            : group.records.length === 0
              ? { kind: 'empty' as const, message: group.emptyMessage ?? 'В этой группе пока нет персонажей.', refreshing: loading }
              : { kind: 'noMatches' as const, message: 'Совпадений нет.', refreshing: loading },
      feedback: [],
      entries: recordsForGroup.map(record => makeEntry(record)),
      groups: [],
    };
  });
  const failed = !worldTab
    ? matchedScope.filter((record): record is CharacterDirectoryRecord & { access: Extract<CharacterDirectoryAccess, { status: 'error' }> } => record.access.status === 'error')
    : [];
  const checking = !worldTab && matchedScope.some(record => record.access.status === 'checking');
  const failedFeedback: FeedbackModel[] = failed.map(record => ({
    id: `character-access:${record.character.id}`,
    tone: 'error',
    message: 'Не удалось проверить доступ к персонажу.',
    retry: {
      id: `retry-character-access:${record.character.id}`,
      icon: 'undo',
      label: 'Повторить проверку доступа',
      onClick: record.access.retry,
    },
  }));
  const primaryFailure = !entryRecords.length && !checking ? failedFeedback[0] : undefined;
  const baseCount = groupSpecs.reduce((count, group) => count + group.records.length, 0);
  const emptyMessage = collectionRoot
    ? groupSpecs.find(group => group.id === collectionRoot)?.emptyMessage ?? 'В этой группе пока нет персонажей.'
    : 'Персонажей пока нет.';
  const inaccessible = !worldTab && !collectionRoot && matchedScope.length > 0
    && !entryRecords.length && !failed.length && !checking;
  const state = !dataAvailable && error
    ? { kind: 'failed' as const, failure: { id: 'character-directory-failure', tone: 'error' as const, message: 'Не удалось загрузить список персонажей.', retry: { id: 'retry-character-directory', icon: 'undo' as const, label: 'Повторить загрузку', onClick: retry } } }
    : !dataAvailable
      ? { kind: 'loading' as const, message: 'Загрузка персонажей…' }
      : entryRecords.length
        ? { kind: 'ready' as const, refreshing: loading || checking }
        : checking
          ? { kind: 'loading' as const, message: 'Проверка доступа к персонажам…' }
          : primaryFailure
            ? { kind: 'failed' as const, failure: primaryFailure }
            : inaccessible
              ? { kind: 'empty' as const, message: 'Нет доступных персонажей.', refreshing: loading }
              : { kind: query && baseCount > 0 ? 'noMatches' as const : 'empty' as const, message: query && baseCount > 0 ? 'Совпадений нет.' : emptyMessage, refreshing: loading };
  const feedback = [
    ...failedFeedback,
    ...(error && dataAvailable ? [{
      id: 'character-directory-refresh-failure',
      tone: 'error' as const,
      message: 'Не удалось обновить список. Показаны ранее загруженные данные.',
      retry: { id: 'retry-character-directory', icon: 'undo' as const, label: 'Повторить загрузку', onClick: retry },
    }] : []),
  ];
  const primaryStateFailure = state.kind === 'failed' ? state.failure : undefined;
  return {
    state,
    feedback: feedback.filter(item => item !== primaryStateFailure),
    groups: groupModels,
  };

  function makeEntry(record: CharacterDirectoryRecord): CollectionEntry {
    const target = { character: record.character, accessKey: record.access };
    return characterCollectionEntry(
      target,
      descriptions.values.get(record.character.id),
      () => onOpenCharacter?.(record.character.id, record.character.name),
      () => descriptions.retry(target),
      descriptionsEnabled,
    );
  }
}
