import React, { useId, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Checkbox, DataTable, DataTableCell, StatePanel } from '@tdn/shared';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { useDirtyDraft } from './Workspace';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { stringifyJson } from './json';
import type { CatalogMetadata } from './catalogTypes';

type Props = {
  groupLabel: string;
  targetKey: string;
  openingKey: string;
  initialEntryIds: string[];
  catalogEntries: CatalogMetadata[];
  disabled: boolean;
  isCurrent: () => boolean;
  canApplyResult: () => boolean;
  onApply: (entryIds: string[]) => void;
  onClose: () => void;
};

const CatalogGroupMembersDialog: React.FC<Props> = ({ groupLabel, targetKey, openingKey, initialEntryIds, catalogEntries, disabled, isCurrent, canApplyResult, onApply, onClose }) => {
  const id = useId();
  const initialIds = useRef([...new Set(initialEntryIds)]);
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialEntryIds));
  const [search, setSearch] = useState('');
  const selected = [...selectedIds];
  const dirty = stringifyJson(selected) !== stringifyJson(initialIds.current);
  useDirtyDraft(`catalog-group-members-${id}`, dirty);

  const entryById = useMemo(() => new Map(catalogEntries.map(entry => [entry.id, entry])), [catalogEntries]);
  const visibleEntries = useMemo(() => catalogEntries.filter(entry => entry.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())), [catalogEntries, search]);
  const unavailableIds = selected.filter(entryId => !entryById.has(entryId));
  const toggle = (entryId: string, checked: boolean) => setSelectedIds(current => {
    const next = new Set(current);
    if (checked) next.add(entryId);
    else next.delete(entryId);
    return next;
  });
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const state = { groupLabel, disabled, selectedIds, search, visibleEntries, unavailableIds };
  const commands = {
    onSearchChange: setSearch,
    onToggle: toggle,
    onApply: (report: (entryIds: string[]) => boolean) => report([...state.selectedIds]),
  };
  const page = {
    descriptor: { key: `catalog-group-members:${targetKey}`, title: `Состав: ${groupLabel}` },
    state,
    commands,
    requestExit,
    isCurrent,
    isResultValid: (entryIds: string[]) => !disabled && canApplyResult()
      && stringifyJson(entryIds) === stringifyJson(selected),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit: exit, reportResult }) => <>
      <CampaignSearchToolbar search={{ searchTerm: state.search, onSearchChange: commands.onSearchChange, 'aria-label': 'Поиск предметов и навыков' }} />
      <DataTable aria-label={`Состав группы ${state.groupLabel}`}>
        <thead><tr><DataTableCell as="th" scope="col" sizing="control">В группе</DataTableCell><DataTableCell as="th" scope="col">Предмет или навык</DataTableCell><DataTableCell as="th" scope="col" sizing="content">Тип</DataTableCell></tr></thead>
        <tbody>
          {state.visibleEntries.map(entry => <tr key={entry.id}>
            <DataTableCell sizing="control"><Checkbox aria-label={`Включить ${entry.name} в группу`} checked={state.selectedIds.has(entry.id)} disabled={state.disabled} onChange={event => commands.onToggle(entry.id, event.target.checked)} /></DataTableCell>
            <DataTableCell as="th" scope="row">{entry.name}{entry.isHidden && <small> · скрытое</small>}</DataTableCell>
            <DataTableCell sizing="content">{entry.kind === 'Item' ? 'Предмет' : 'Навык'}</DataTableCell>
          </tr>)}
          {state.unavailableIds.map((entryId, index) => <tr key={`unavailable-${entryId}`}>
            <DataTableCell sizing="control"><Checkbox aria-label={`Убрать недоступную запись ${index + 1} из группы`} checked disabled={state.disabled} onChange={event => commands.onToggle(entryId, event.target.checked)} /></DataTableCell>
            <DataTableCell as="th" scope="row">Недоступная запись</DataTableCell>
            <DataTableCell sizing="content">Недоступно</DataTableCell>
          </tr>)}
        </tbody>
      </DataTable>
      {state.visibleEntries.length === 0 && <StatePanel kind="empty">Ничего не найдено</StatePanel>}
      <ActionRow style={{ gap: '0.5rem' }}>
        <Button type="button" disabled={state.disabled} onClick={() => commands.onApply(reportResult)}>Применить</Button>
        <Button type="button" variant="secondary" onClick={() => { void exit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </>,
    continuation: onApply,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, string[]>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Состав: ${groupLabel}`} size="wide" />;
};

export default CatalogGroupMembersDialog;
