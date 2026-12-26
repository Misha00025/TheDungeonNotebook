import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SearchableCardList, StatePanel } from './CampaignSheetUI';
import type { CollectionEntry, CollectionViewModel, ParameterValueModel, ToggleTool } from '@tdn/shared';
import CharacterCatalogAddDialog from './CharacterCatalogAddDialog';
import { catalogAttributeTags } from './catalogAttributeTags';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import { useCharacterCatalog } from './CharacterCatalogContext';
import { useCharacterCatalogQuantityViewModel, quantityDisplay } from './CharacterCatalogQuantityViewModel';
import { useCharacterSkillActivationViewModel } from './CharacterSkillActivation';
import { useWorkspace } from './Workspace';

type SafeFeedback = { tone: 'info' | 'warning' | 'error'; message: string };
type EntryProjection = {
  signature: string;
  value?: ParameterValueModel;
  tools: readonly ToggleTool[];
  feedback?: SafeFeedback;
};

type EntryCommands = {
  begin: () => void;
  change: (raw: string) => void;
  commit: () => void;
  cancel: () => void;
  decrement: () => void;
  increment: () => void;
  reconcile: () => Promise<void>;
  useLatest: () => void;
  keepDraft: () => void;
  activate: () => void;
};

const noop = () => {};

const projectionSignature = (
  value: ParameterValueModel | undefined,
  tools: readonly ToggleTool[],
  feedback: SafeFeedback | undefined,
) => JSON.stringify({
  value: value?.mode === 'display'
    ? ['display', value.label, value.text]
    : value ? [
      'stepper', value.label, value.decrementLabel, value.incrementLabel, value.text,
      value.editing, value.disabled, value.busy, value.validation, value.invalid, value.statusId,
      value.decrementDisabled, value.incrementDisabled,
      value.feedback && [value.feedback.tone, value.feedback.message],
      value.recovery && [
        value.recovery.message,
        value.recovery.actions.map(action => [action.label, action.disabled, action.busy]),
      ],
    ] : null,
  tools: tools.map(tool => [
    tool.id, tool.icon, tool.label, tool.pressed, tool.variant, tool.disabled, tool.busy,
  ]),
  feedback: feedback && [feedback.tone, feedback.message],
});

const HeadlessOwnedEntry: React.FC<{
  entry: CharacterCatalogEntryEnvelope;
  audience: 'player' | 'gm';
  projectionKey: string;
  onProjection: (key: string, value: EntryProjection) => void;
  onQuantityStateChange: (id: string, active: boolean) => void;
}> = ({ entry, audience, projectionKey, onProjection, onQuantityStateChange }) => {
  const quantity = useCharacterCatalogQuantityViewModel({ entry, onStateChange: onQuantityStateChange });
  const activation = useCharacterSkillActivationViewModel({ entry, audience });
  const commandRef = useRef<EntryCommands>({
    begin: quantity.stepper.begin,
    change: quantity.stepper.change,
    commit: quantity.stepper.commit,
    cancel: quantity.stepper.cancel,
    decrement: quantity.stepper.decrement,
    increment: quantity.stepper.increment,
    reconcile: quantity.reconcile,
    useLatest: quantity.useLatest,
    keepDraft: quantity.keepDraft,
    activate: activation.toggle?.onClick ?? noop,
  });
  commandRef.current = {
    begin: quantity.stepper.begin,
    change: quantity.stepper.change,
    commit: quantity.stepper.commit,
    cancel: quantity.stepper.cancel,
    decrement: quantity.stepper.decrement,
    increment: quantity.stepper.increment,
    reconcile: quantity.reconcile,
    useLatest: quantity.useLatest,
    keepDraft: quantity.keepDraft,
    activate: activation.toggle?.onClick ?? noop,
  };
  const commands = useMemo<EntryCommands>(() => ({
    begin: () => commandRef.current.begin(),
    change: raw => commandRef.current.change(raw),
    commit: () => commandRef.current.commit(),
    cancel: () => commandRef.current.cancel(),
    decrement: () => commandRef.current.decrement(),
    increment: () => commandRef.current.increment(),
    reconcile: () => commandRef.current.reconcile(),
    useLatest: () => commandRef.current.useLatest(),
    keepDraft: () => commandRef.current.keepDraft(),
    activate: () => commandRef.current.activate(),
  }), []);

  const value: ParameterValueModel | undefined = entry.definition.kind !== 'Item'
    ? undefined
    : quantity.entryEditable || quantity.editing
      ? {
        mode: 'stepper',
        ...quantity.stepper,
        begin: commands.begin,
        change: commands.change,
        commit: commands.commit,
        cancel: commands.cancel,
        decrement: commands.decrement,
        increment: commands.increment,
        feedback: quantity.validationMessage || quantity.operationMessage && !quantity.blocked
          ? { tone: 'error', message: quantity.operationMessage ?? quantity.validationMessage ?? '' }
          : undefined,
        recovery: quantity.blocked ? {
          message: quantity.recoveryEntry
            ? `На сервере: ${quantityDisplay(quantity.recoveryEntry) || '—'}; черновик: ${quantity.raw || '—'}`
            : quantity.unavailable ? 'Запись недоступна; черновик сохранён до отмены.'
              : quantity.recoveryError ? 'Не удалось сверить запись.' : 'Требуется сверка с сервером.',
          actions: [
            ...(quantity.recoveryError ? [{
              label: 'Повторить сверку',
              run: commands.reconcile,
              disabled: quantity.recoveryBusy,
              busy: quantity.recoveryBusy,
            }] : []),
            ...(!quantity.recoveryEntry && !quantity.recoveryError && !quantity.unavailable
              ? [{
                label: quantity.recoveryBusy ? 'Сверка…' : 'Сверить',
                run: commands.reconcile,
                disabled: quantity.recoveryBusy,
                busy: quantity.recoveryBusy,
              }]
              : []),
            ...(quantity.recoveryEntry ? [
              { label: 'Использовать актуальное', run: commands.useLatest },
              { label: 'Оставить черновик', run: commands.keepDraft },
            ] : []),
            ...(quantity.unavailable ? [{ label: 'Отменить черновик', run: commands.cancel }] : []),
          ],
        } : !quantity.newPolicyCanEdit && quantity.editing ? {
          message: 'Формат количества изменился. Черновик нельзя сохранить.',
          actions: [{ label: 'Отменить черновик', run: commands.cancel, disabled: quantity.blocked || quantity.busy }],
        } : undefined,
      }
      : { mode: 'display', label: 'Количество', text: quantity.displayed };
  const tools: readonly ToggleTool[] = activation.toggle
    ? [{ ...activation.toggle, onClick: commands.activate }]
    : [];
  const feedback = activation.safeFeedback;
  const projection: EntryProjection = {
    signature: projectionSignature(value, tools, feedback),
    value,
    tools,
    feedback,
  };
  const projectionRef = useRef(projection);
  projectionRef.current = projection;
  useEffect(() => onProjection(projectionKey, projectionRef.current), [onProjection, projectionKey, projection.signature]);
  return null;
};

export type OwnedCharacterCatalogCollectionProps = {
  audience: 'player' | 'gm';
  characterName?: string;
  sheetFocusStyle?: boolean;
  canPublishDefinition?: boolean;
  definitionPermissionsPending?: boolean;
  onDefinitionForbidden?: () => void;
  preventOpenWhileQuantityActive?: boolean;
  onOpen: (entry: CharacterCatalogEntryEnvelope) => void;
};

export default function OwnedCharacterCatalogCollection({
  audience,
  characterName,
  sheetFocusStyle = false,
  canPublishDefinition = false,
  definitionPermissionsPending = false,
  onDefinitionForbidden,
  preventOpenWhileQuantityActive = false,
  onOpen,
}: OwnedCharacterCatalogCollectionProps) {
  const catalog = useCharacterCatalog();
  const { sessionKey } = useWorkspace();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [activeQuantityIds, setActiveQuantityIds] = useState<Set<string>>(() => new Set());
  const [projections, setProjections] = useState<Record<string, EntryProjection>>({});
  const sourceEntries = catalog.entries?.filter(entry => entry.definition.kind === catalog.kind) ?? [];
  const permittedEntries = catalog.canRead && !catalog.permissionsPending ? sourceEntries : [];
  const liveScope = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${catalog.kind}`;
  const projectionKeys = permittedEntries.map(entry => `${liveScope}:${entry.record.id}`);
  const projectionScope = JSON.stringify(projectionKeys);
  const liveProjectionKeys = useMemo(() => new Set(projectionKeys), [projectionScope]);
  useEffect(() => {
    setProjections(current => {
      const next = Object.fromEntries(Object.entries(current).filter(([key]) => liveProjectionKeys.has(key)));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [liveProjectionKeys]);
  const publishProjection = useCallback((key: string, projection: EntryProjection) => {
    setProjections(current => {
      if (current[key]?.signature === projection.signature) return current;
      return { ...current, [key]: projection };
    });
  }, []);
  const onQuantityStateChange = useCallback((id: string, active: boolean) => {
    setActiveQuantityIds(current => {
      if (current.has(id) === active) return current;
      const next = new Set(current);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const openEntry = useCallback((entry: CharacterCatalogEntryEnvelope) => {
    if (preventOpenWhileQuantityActive && activeQuantityIds.has(entry.record.id)) return;
    onOpen(entry);
  }, [activeQuantityIds, onOpen, preventOpenWhileQuantityActive]);
  const addDialog = adding && <CharacterCatalogAddDialog
    kind={catalog.kind}
    sheetFocusStyle={sheetFocusStyle}
    canPublishDefinition={canPublishDefinition}
    characterName={characterName}
    definitionPermissionsPending={definitionPermissionsPending}
    audience={audience}
    onDefinitionForbidden={onDefinitionForbidden}
    onClose={() => setAdding(false)}
  />;

  if (catalog.permissionsPending) return <><StatePanel kind="loading">Проверка доступа к записям персонажа…</StatePanel>{addDialog}</>;
  if (!catalog.canRead) return <><StatePanel kind="error">Доступ к записям этого персонажа не подтверждён.</StatePanel>{addDialog}</>;

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleEntries = sourceEntries
    .filter(entry => entry.definition.name.toLocaleLowerCase().includes(normalizedQuery))
    .sort((left, right) => left.definition.name.localeCompare(right.definition.name));
  const retryTool = {
    id: 'retry-character-catalog',
    icon: 'undo' as const,
    label: 'Повторить загрузку записей',
    onClick: catalog.reload,
    disabled: !catalog.canRead || catalog.permissionsPending,
  };
  const hasReadError = Boolean(catalog.entriesError || catalog.schemaError);
  const safeError = catalog.entriesError
    ? 'Не удалось загрузить записи персонажа.'
    : 'Не удалось загрузить характеристики записей.';
  const state: CollectionViewModel['state'] = !catalog.entries
    ? catalog.entriesError || catalog.schemaError
      ? { kind: 'failed', failure: { id: 'character-catalog-failed', tone: 'error', message: safeError, retry: retryTool } }
      : { kind: 'loading', message: 'Загрузка записей персонажа…' }
    : catalog.entriesError && !sourceEntries.length
      ? { kind: 'failed', failure: { id: 'character-catalog-failed', tone: 'error', message: safeError, retry: retryTool } }
      : !sourceEntries.length
        ? { kind: 'empty', message: catalog.kind === 'Item' ? 'У персонажа пока нет предметов.' : 'У персонажа пока нет навыков.', refreshing: catalog.loading }
        : !visibleEntries.length
          ? { kind: 'noMatches', message: 'Ничего не найдено.', refreshing: catalog.loading }
          : { kind: 'ready', refreshing: catalog.loading };
  const addTool = catalog.canWrite ? [{
    id: 'add-character-catalog-entry',
    icon: 'add' as const,
    label: catalog.kind === 'Item' ? 'Добавить предмет' : 'Добавить навык',
    variant: 'primary' as const,
    onClick: () => setAdding(true),
  }] : [];
  const feedback = hasReadError && (sourceEntries.length > 0 || catalog.entries !== undefined)
    ? [{ id: 'character-catalog-read-error', tone: 'error' as const, message: safeError, retry: retryTool }]
    : [];
  const collection: CollectionViewModel = {
    id: `${liveScope}:collection`,
    title: catalog.kind === 'Item' ? 'Инвентарь персонажа' : 'Навыки персонажа',
    search: {
      label: catalog.kind === 'Item' ? 'Поиск в инвентаре' : 'Поиск по навыкам',
      placeholder: catalog.kind === 'Item' ? 'Поиск в инвентаре' : 'Поиск по навыкам',
      query,
      change: setQuery,
    },
    tools: addTool,
    state,
    feedback,
    entries: visibleEntries.map(entry => {
      const key = `${liveScope}:${entry.record.id}`;
      const projection = projections[key];
      const tags = catalogAttributeTags(catalog.definitions ?? [], entry.effectiveAttributes);
      const item: CollectionEntry = {
        id: entry.record.id,
        summary: {
          title: entry.definition.name,
          description: { mode: 'read', text: entry.definitionDescription ?? '' },
          tags: { mode: 'read', items: tags.map(tag => ({ key: tag.attributeId, label: `${tag.title}: ${tag.values.join('; ')}` })) },
          tools: projection?.tools ?? [],
        },
        open: { kind: 'command', run: () => openEntry(entry) },
        value: projection?.value ?? (entry.definition.kind === 'Item' ? {
          mode: 'display',
          label: 'Количество',
          text: entry.definition.quantityUnit === 'Single' ? '1' : quantityDisplay(entry) || '—',
        } : undefined),
        feedback: projection?.feedback ? { id: `entry-feedback:${entry.record.id}`, ...projection.feedback } : undefined,
      };
      return item;
    }),
    groups: [],
  };
  return <>
    {permittedEntries.map(entry => <HeadlessOwnedEntry
      key={`${liveScope}:${entry.record.id}`}
      entry={entry}
      audience={audience}
      projectionKey={`${liveScope}:${entry.record.id}`}
      onProjection={publishProjection}
      onQuantityStateChange={onQuantityStateChange}
    />)}
    <SearchableCardList collection={collection} />
    {addDialog}
  </>;
}
