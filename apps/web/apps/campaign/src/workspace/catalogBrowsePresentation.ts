import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionEntry, CollectionViewModel, CollectionViewState, FeedbackModel } from '@tdn/shared';
import { CampaignApiError } from './api';
import { catalogAttributeTags } from './catalogAttributeTags';
import type { CatalogBrowseSection } from './catalogBrowseModel';
import type { CatalogAttributeDefinition, CatalogContentEnvelope, CatalogMetadata } from './catalogTypes';
import { matchesCollectionSearch } from './useCollectionGroupSearch';

export type CatalogContentValue = {
  key: string;
  content?: CatalogContentEnvelope;
  loading: boolean;
  error?: unknown;
};

export type CatalogContentTarget = {
  entry: CatalogMetadata;
  key: string;
};

export function useCatalogBrowseContent(
  scope: string,
  targets: readonly CatalogContentTarget[],
  loadContent: (entryId: string) => Promise<CatalogContentEnvelope>,
) {
  const [state, setState] = useState<{ scope: string; values: Map<string, CatalogContentValue> }>({ scope, values: new Map() });
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const requests = useRef({ scope, values: new Map<string, { key: string; token: symbol }>() });
  if (requests.current.scope !== scope) requests.current = { scope, values: new Map() };
  const currentValues = state.scope === scope ? state.values : new Map<string, CatalogContentValue>();
  const valuesRef = useRef(currentValues);
  valuesRef.current = currentValues;

  const load = useCallback((target: CatalogContentTarget, retry = false) => {
    const { entry, key } = target;
    const currentRequest = requests.current.values.get(entry.id);
    if (currentRequest?.key === key) return;
    if (!retry && valuesRef.current.get(entry.id)?.key === key) return;
    const token = Symbol();
    requests.current.values.set(entry.id, { key, token });
    setState(current => {
      const values = current.scope === scope ? new Map(current.values) : new Map<string, CatalogContentValue>();
      values.set(entry.id, { key, loading: true });
      return { scope, values };
    });

    Promise.resolve().then(() => loadContent(entry.id)).then(
      content => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(entry.id)?.token !== token) return;
        requests.current.values.delete(entry.id);
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(entry.id, { key, content, loading: false });
          return { scope, values };
        });
      },
      error => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(entry.id)?.token !== token) return;
        requests.current.values.delete(entry.id);
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(entry.id, { key, loading: false, error });
          return { scope, values };
        });
      },
    );
  }, [loadContent, scope]);

  useEffect(() => {
    const targetKeys = new Map(targets.map(target => [target.entry.id, target.key] as const));
    const values = new Map(currentValues);
    let pruned = false;
    for (const [id, value] of values) {
      if (targetKeys.get(id) !== value.key) {
        values.delete(id);
        pruned = true;
      }
    }
    for (const [id, request] of requests.current.values) {
      if (targetKeys.get(id) !== request.key) requests.current.values.delete(id);
    }
    if (pruned) setState({ scope, values });
    for (const target of targets) {
      if (values.get(target.entry.id)?.key !== target.key) load(target);
    }
  }, [currentValues, load, scope, targets]);
  useEffect(() => () => {
    if (requests.current.scope === scope) requests.current = { scope, values: new Map() };
  }, [scope]);

  return {
    values: currentValues,
    retry: (target: CatalogContentTarget) => load(target, true),
  };
}

export type CatalogEntryProjection = {
  description?: string;
  tags: { key: string; label: string }[];
  summaryStatus?: string;
  warnings: string[];
};

export function catalogEntryProjection({
  entry,
  content,
  contentLoading = false,
  contentError,
  definitions,
  showVisibility = false,
}: {
  entry: CatalogMetadata;
  content?: CatalogContentEnvelope;
  contentLoading?: boolean;
  contentError?: unknown;
  definitions?: CatalogAttributeDefinition[];
  showVisibility?: boolean;
}): CatalogEntryProjection {
  const denied = contentError instanceof CampaignApiError
    && (contentError.status === 403 || contentError.status === 404);
  const visibleContent = denied ? undefined : content;
  const occurrences = visibleContent?.data.attributes;
  const attributeTags = definitions && occurrences
    ? catalogAttributeTags(definitions, occurrences).map(tag => ({
      key: tag.attributeId,
      label: `${tag.title}: ${tag.values.join('; ')}`,
    }))
    : [];
  const knownAttributeIds = new Set(attributeTags.map(tag => tag.key));
  const schemaUnavailable = !definitions && Boolean(occurrences?.length);
  const attributesUnavailable = Boolean(occurrences?.some(occurrence => !knownAttributeIds.has(occurrence.attributeId)));

  return {
    description: visibleContent ? visibleContent.data.description ?? '' : undefined,
    tags: [
      ...(showVisibility && entry.isHidden ? [{ key: 'visibility:hidden', label: 'Скрытая запись' }] : []),
      ...attributeTags,
    ],
    summaryStatus: visibleContent
      ? undefined
      : contentError
        ? 'Описание недоступно.'
        : contentLoading
          ? 'Загрузка описания…'
          : undefined,
    warnings: schemaUnavailable
      ? ['Характеристики недоступны; описание записи сохранено.']
      : attributesUnavailable
        ? ['Некоторые характеристики недоступны по текущей схеме.']
        : [],
  };
}

export function catalogEntryCollectionEntry({
  entry,
  occurrenceId,
  projection,
  open,
  select,
  selectionDisabled = false,
  contentError,
  contentLoading,
  retryContent,
  attributeSchemaLoading,
  addDefinition,
  addDefinitionDisabled,
  addDefinitionBusy,
}: {
  entry: CatalogMetadata;
  occurrenceId: string;
  projection: CatalogEntryProjection;
  open: () => void;
  select?: () => void;
  selectionDisabled?: boolean;
  contentError?: unknown;
  contentLoading: boolean;
  retryContent: () => void;
  attributeSchemaLoading: boolean;
  addDefinition?: () => void;
  addDefinitionDisabled?: boolean;
  addDefinitionBusy?: boolean;
}): CollectionEntry {
  const feedbackMessages = [
    ...(contentError ? [contentError instanceof CampaignApiError && contentError.status === 403
      ? 'Доступ к описанию записи запрещён.'
      : contentError instanceof CampaignApiError && contentError.status === 404
        ? 'Описание записи недоступно.'
        : 'Не удалось загрузить описание записи.'] : []),
    ...projection.warnings,
  ];
  return {
    id: occurrenceId,
    summary: {
      title: { mode: 'read', value: entry.name },
      description: projection.description !== undefined
        ? { mode: 'read', value: projection.description }
        : projection.summaryStatus
          ? { mode: 'read', value: projection.summaryStatus }
          : undefined,
      tags: { mode: 'read', items: projection.tags },
      tools: [
        ...(addDefinition ? [{
          id: 'add-to-character',
          icon: 'add' as const,
          label: `Добавить ${entry.name} персонажу`,
          disabled: addDefinitionDisabled,
          busy: addDefinitionBusy,
          onClick: addDefinition,
        }] : []),
        ...(select ? [{
          id: 'select',
          icon: 'check' as const,
          label: `Выбрать ${entry.name}`,
          disabled: selectionDisabled,
          onClick: select,
        }] : []),
      ],
    },
    open: { kind: 'command', run: open },
    ariaBusy: contentLoading || attributeSchemaLoading || undefined,
    feedback: feedbackMessages.length > 0 ? {
      id: `catalog-entry-feedback:${occurrenceId}`,
      tone: contentError ? 'error' : 'warning',
      message: feedbackMessages.join(' '),
      retry: contentError ? {
        id: `retry-catalog-content:${occurrenceId}`,
        icon: 'undo',
        label: `Повторить загрузку описания ${entry.name}`,
        onClick: retryContent,
      } : undefined,
    } : undefined,
  };
}

const diagnosticLabels: Record<string, string> = {
  invalid_condition: 'Условие группы некорректно; автоматический отбор отключён.',
  unknown_attribute: 'Условие ссылается на отсутствующий атрибут.',
  incompatible_attribute_type: 'Условие использует устаревший тип атрибута.',
  invalid_attribute_value: 'Значение условия не соответствует схеме.',
};

export function catalogGroupFeedback(section: CatalogBrowseSection): FeedbackModel[] {
  return (section.state === 'ready' ? section.diagnostics : []).map((diagnostic, index) => ({
    id: `catalog-group-diagnostic:${section.key}:${diagnostic.code}:${index}`,
    tone: 'info',
    message: diagnosticLabels[diagnostic.code] ?? 'Сервер обнаружил проблему при вычислении состава группы.',
  }));
}

export function catalogGroupState(section: CatalogBrowseSection, retry: () => void): CollectionViewState {
  if (section.state === 'error') return {
    kind: 'failed',
    failure: {
      id: `catalog-group-failure:${section.key}`,
      tone: 'error',
      message: 'Не удалось загрузить состав группы.',
      retry: {
        id: `retry-catalog-group:${section.key}`,
        icon: 'undo',
        label: `Повторить загрузку группы ${section.title}`,
        onClick: retry,
      },
    },
  };
  if (section.state === 'loading') return { kind: 'loading', message: 'Загрузка состава группы…' };
  return { kind: 'ready', refreshing: false };
}

export function catalogSectionCollectionView(
  section: CatalogBrowseSection,
  options: {
    rootQuery?: string;
    searchLabel: string;
    searchFor: (key: string, label: string, placeholder?: string) => CollectionViewModel['search'];
    contentValues: Map<string, CatalogContentValue>;
    contentKey: (entry: CatalogMetadata) => string;
    definitions?: CatalogAttributeDefinition[];
    attributeSchemaLoading: boolean;
    showVisibility: boolean;
    openDefinition: (entry: CatalogMetadata) => void;
    selectEntry?: (entry: CatalogMetadata) => void;
    selectionDisabled?: boolean;
    retryContent: (entry: CatalogMetadata) => void;
    retryMembership: (section: CatalogBrowseSection) => void;
    addDefinition?: (entry: CatalogMetadata) => void;
    addDefinitionDisabled?: boolean;
    addDefinitionBusyId?: string;
  },
  parentPath: string[] = [],
): CollectionViewModel {
  const path = [...parentPath, section.key];
  const query = options.rootQuery ?? '';
  const entries = section.ownEntries.filter(entry => matchesCollectionSearch(entry.name, query)).map(entry => {
    const key = options.contentKey(entry);
    const value = options.contentValues.get(entry.id);
    const current = value?.key === key ? value : undefined;
    const projection = catalogEntryProjection({
      entry,
      content: current?.content,
      contentLoading: !current || current.loading,
      contentError: current?.error,
      definitions: options.definitions,
      showVisibility: options.showVisibility,
    });
    return catalogEntryCollectionEntry({
      entry,
      occurrenceId: `catalog:${JSON.stringify([...path, entry.id])}`,
      projection,
      open: () => options.openDefinition(entry),
      select: options.selectEntry ? () => options.selectEntry?.(entry) : undefined,
      selectionDisabled: options.selectionDisabled,
      contentError: current?.error,
      contentLoading: !current || current.loading,
      retryContent: () => options.retryContent(entry),
      attributeSchemaLoading: options.attributeSchemaLoading,
      addDefinition: options.addDefinition ? () => options.addDefinition?.(entry) : undefined,
      addDefinitionDisabled: options.addDefinitionDisabled,
      addDefinitionBusy: options.addDefinitionBusyId === entry.id,
    });
  });
  const groups = section.children.map(child => catalogSectionCollectionView(
    child,
    options,
    path,
  ));
  const subtreeHasEntries = entries.length > 0 || groups.some(group =>
    Boolean(group.entries?.length) || Boolean(group.groups?.some(hasVisibleEntries)));
  const subtreeHasBaselineEntries = section.ownEntries.length > 0 || section.children.some(hasBaselineEntries);
  const hasUnresolvedResults = section.state !== 'ready' || groups.some(group =>
    group.state.kind === 'loading' || group.state.kind === 'failed' || Boolean(group.groups?.some(hasUnresolvedState)));
  const state = catalogGroupState(section, () => options.retryMembership(section));
  return {
    id: section.key,
    title: section.title,
    search: options.searchFor(JSON.stringify(path), options.searchLabel, options.searchLabel),
    tools: [],
    state: state.kind === 'ready' && query.trim() && subtreeHasBaselineEntries && !subtreeHasEntries && !hasUnresolvedResults
      ? { kind: 'noMatches', message: 'По запросу записи не найдены.', refreshing: false }
      : state,
    feedback: catalogGroupFeedback(section),
    entries,
    groups,
  };
}

function hasVisibleEntries(group: CollectionViewModel): boolean {
  return Boolean(group.entries?.length) || Boolean(group.groups?.some(hasVisibleEntries));
}

function hasBaselineEntries(section: CatalogBrowseSection): boolean {
  return section.ownEntries.length > 0 || section.children.some(hasBaselineEntries);
}

function hasUnresolvedState(group: CollectionViewModel): boolean {
  return group.state.kind === 'loading' || group.state.kind === 'failed'
    || Boolean(group.groups?.some(hasUnresolvedState));
}
