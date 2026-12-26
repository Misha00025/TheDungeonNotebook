import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CollectionCard, IconButton, List, StatePanel } from './CampaignSheetUI';
import { CharacterCatalogProvider, useCharacterCatalog } from './CharacterCatalogContext';
import type { CatalogAttributeDefinition, CatalogKind, CharacterCatalogEntryEnvelope } from './catalogTypes';
import { catalogAttributeTags } from './catalogAttributeTags';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import CharacterCatalogAddDialog from './CharacterCatalogAddDialog';
import { ApiError } from './Feedback';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import { useCampaignWorkspace } from './Shell';
import { useCharacterSkillActivationViewModel } from './CharacterSkillActivation';
import { usePlayableCharacter } from './usePlayableCharacter';
import { quantityDisplay, useCharacterCatalogQuantityViewModel } from './CharacterCatalogQuantityViewModel';
import type { ParameterValueModel, ToggleTool } from '@tdn/shared';

const noop = () => {};
type EntryCardProps = { entry: CharacterCatalogEntryEnvelope; definitions: CatalogAttributeDefinition[] };

const EntryCardSurface: React.FC<EntryCardProps & {
  value?: ParameterValueModel;
  tools?: readonly ToggleTool[];
  feedback?: { tone: 'info' | 'warning' | 'error'; message: string };
}> = ({ entry, definitions, value, tools = [], feedback }) => {
  const linked = usePlayerLinkedDetails();
  const tags = catalogAttributeTags(definitions, entry.effectiveAttributes);
  return <CollectionCard
    id={entry.record.id}
    summary={{
      title: entry.definition.name,
      description: { mode: 'read', text: entry.definitionDescription ?? '' },
      tags: { mode: 'read', items: tags.map(tag => ({ key: tag.attributeId, label: `${tag.title}: ${tag.values.join('; ')}` })) },
      tools,
    }}
    open={{ kind: 'command', run: () => linked.show({ type: 'catalog-entry', kind: entry.definition.kind, entryId: entry.definition.id }) }}
    value={value}
    feedback={feedback}
  />;
};

const ItemEntryCard: React.FC<EntryCardProps> = props => {
  const quantity = useCharacterCatalogQuantityViewModel({ entry: props.entry, onStateChange: noop });
  const stepper: ParameterValueModel = quantity.entryEditable || quantity.editing ? {
    mode: 'stepper',
    ...quantity.stepper,
    feedback: quantity.validationMessage || quantity.operationMessage && !quantity.blocked
      ? { tone: 'error', message: quantity.operationMessage ?? quantity.validationMessage ?? '' }
      : undefined,
    recovery: quantity.blocked ? {
      message: quantity.recoveryEntry
        ? `На сервере: ${quantityDisplay(quantity.recoveryEntry) || '—'}; черновик: ${quantity.raw || '—'}`
        : quantity.unavailable ? 'Запись недоступна; черновик сохранён до отмены.'
          : quantity.recoveryError ? 'Не удалось сверить запись.' : 'Требуется сверка с сервером.',
      actions: [
        ...(quantity.recoveryError ? [{ label: 'Повторить сверку', run: () => { void quantity.reconcile(); }, disabled: quantity.recoveryBusy, busy: quantity.recoveryBusy }] : []),
        ...(!quantity.recoveryEntry && !quantity.recoveryError && !quantity.unavailable
          ? [{ label: quantity.recoveryBusy ? 'Сверка…' : 'Сверить', run: () => { void quantity.reconcile(); }, disabled: quantity.recoveryBusy, busy: quantity.recoveryBusy }]
          : []),
        ...(quantity.recoveryEntry ? [
          { label: 'Использовать актуальное', run: quantity.useLatest },
          { label: 'Оставить черновик', run: quantity.keepDraft },
        ] : []),
        ...(quantity.unavailable ? [{ label: 'Отменить черновик', run: quantity.cancel }] : []),
      ],
    } : !quantity.newPolicyCanEdit && quantity.editing ? {
      message: 'Формат количества изменился. Черновик нельзя сохранить.',
      actions: [{ label: 'Отменить черновик', run: quantity.cancel, disabled: quantity.blocked || quantity.busy }],
    } : undefined,
  } : { mode: 'display', label: `Количество`, text: quantity.displayed };
  return <EntryCardSurface {...props} value={stepper} />;
};

const SkillEntryCard: React.FC<EntryCardProps> = props => {
  const activation = useCharacterSkillActivationViewModel({ entry: props.entry, audience: 'player' });
  return <EntryCardSurface {...props} tools={activation.toggle ? [activation.toggle] : []} feedback={activation.safeFeedback} />;
};

const EntryCard: React.FC<EntryCardProps> = props => props.entry.definition.kind === 'Item'
  ? <ItemEntryCard {...props} />
  : <SkillEntryCard {...props} />;

const CatalogEntries: React.FC<{ kind: CatalogKind; characterName: string }> = ({ kind, characterName }) => {
  const catalog = useCharacterCatalog();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const definitions = catalog.definitions ?? [];
  const assignedEntries = (catalog.entries ?? []).filter(entry => entry.definition.kind === kind);
  const entries = assignedEntries
    .filter(entry => entry.definition.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((left, right) => left.definition.name.localeCompare(right.definition.name));
  const addAction = catalog.canWrite && !catalog.permissionsPending && <IconButton
    icon="add"
    title={kind === 'Item' ? 'Добавить предмет' : 'Добавить навык'}
    ariaLabel={kind === 'Item' ? 'Добавить предмет' : 'Добавить навык'}
    size="medium"
    variant="primary"
    onClick={() => setAdding(true)}
  />;
  if (catalog.entriesError) return <ApiError error={catalog.entriesError} onRetry={catalog.reload} />;
  if (catalog.schemaError) return <ApiError error={catalog.schemaError} onRetry={catalog.reload} />;
  if (!catalog.canRead && !catalog.permissionsPending) return <StatePanel kind="error">Доступ к записям этого персонажа не подтверждён.</StatePanel>;
  if (catalog.loading && !catalog.entries) return <StatePanel kind="loading">Загрузка записей персонажа…</StatePanel>;
  if (catalog.schemaLoading && !catalog.definitions) return <StatePanel kind="loading">Загрузка характеристик…</StatePanel>;
  return <>
    {assignedEntries.length > 0 && <CampaignSearchToolbar
      variant="presentation"
      search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': kind === 'Item' ? 'Поиск в инвентаре' : 'Поиск по навыкам', placeholder: kind === 'Item' ? 'Поиск в инвентаре' : 'Поиск по навыкам' }}
      actions={addAction}
    />}
    {!entries.length
      ? assignedEntries.length > 0
        ? <p role="status">Ничего не найдено</p>
        : <StatePanel kind="empty" actions={addAction}>{kind === 'Item' ? 'У персонажа пока нет предметов.' : 'У персонажа пока нет навыков.'}</StatePanel>
      : <List aria-label={kind === 'Item' ? 'Инвентарь' : 'Навыки'} layout="vertical" gap="small" stretch style={{ width: '100%', minWidth: 0 }}>
        {entries.map(entry => <EntryCard key={entry.record.id} entry={entry} definitions={definitions} />)}
      </List>}
    {adding && <CharacterCatalogAddDialog kind={kind} audience="player" characterName={characterName} onClose={() => setAdding(false)} />}
  </>;
};

const SelectedCharacterCatalog: React.FC<{ campaignId: number; characterId: string; characterName: string; kind: CatalogKind; canWrite: boolean; onForbidden: () => void }> = ({ campaignId, characterId, characterName, kind, canWrite, onForbidden }) => (
  <CharacterCatalogProvider campaignId={campaignId} characterId={characterId} kind={kind} canRead canWrite={canWrite} onForbidden={onForbidden}>
    <CatalogEntries kind={kind} characterName={characterName} />
  </CharacterCatalogProvider>
);

export default function PlayerCharacterCatalog({ kind }: { kind: CatalogKind }) {
  const { groupId = '' } = useParams();
  const { campaign } = useCampaignWorkspace();
  const campaignId = Number(groupId);
  const characters = usePlayableCharacter(campaign.id);
  const { eligible, selected } = characters;

  if (characters.loading && !characters.data) return <StatePanel kind="loading">Загрузка персонажей…</StatePanel>;
  if (characters.error && !characters.data) return <ApiError error={characters.error} onRetry={characters.reload} />;
  if (eligible.length === 0) return <StatePanel kind="empty">В этой кампании пока нет персонажей, которыми вы можете управлять.</StatePanel>;
  if (!selected) return <StatePanel kind="empty">Выберите персонажа в разделе «Мой персонаж».</StatePanel>;
  return <SelectedCharacterCatalog campaignId={campaignId} characterId={selected.id} characterName={selected.name} kind={kind} canWrite={selected.canWrite} onForbidden={characters.reload} />;
}
