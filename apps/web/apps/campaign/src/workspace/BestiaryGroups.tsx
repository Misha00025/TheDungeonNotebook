import React, { useEffect, useState } from 'react';
import { ActionRow, Button, DataTable, DataTableCell, DataTableRow, Field, FieldFeedback, Input, StatePanel } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { useResource } from './hooks';
import { useWorkspace } from './Workspace';
import { useCharacterCatalog } from './CharacterCatalogContext';
import type { BestiaryGroup, BestiarySkillGroup, CatalogKind } from './catalogTypes';
import { useDirtyDraft } from './Workspace';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { stringifyJson } from './json';
import { validateCharacterQuantity } from './characterCatalogModel';
import type { CharacterQuantityIssue } from './characterCatalogModel';
import { CampaignApiError } from './api';
import { useConfirmation } from './useConfirmation';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import type { BestiaryGroupConfiguration } from './catalogTypes';
import CatalogBrowser from './CatalogBrowser';
import styles from './BestiaryGroups.module.css';

type Props = { kind: CatalogKind };
type GroupAlternativeDraft = { catalogEntryId: string; weight: number; quantityRaw: string };
type GroupDraft = {
  chanceRaw: string;
  alternatives: GroupAlternativeDraft[];
};
const quantityIssueLabels: Record<CharacterQuantityIssue, string> = {
  required: 'Введите количество.',
  invalid_number: 'Введите корректное число.',
  whole_required: 'Для целого количества нужно целое число.',
  negative_not_allowed: 'Отрицательное количество запрещено для этого предмета.',
  invalid_definition: 'Для предмета не задан формат количества.',
};
const groupsToDraft = (groups: (BestiaryGroup | BestiarySkillGroup)[]): GroupDraft[] => groups.map(group => ({
  chanceRaw: group.chance === null ? '' : String(group.chance * 100),
  alternatives: group.alternatives.map(alternative => ({
    catalogEntryId: alternative.catalogEntryId,
    weight: alternative.weight,
    quantityRaw: 'quantity' in alternative && alternative.quantity !== null ? String(alternative.quantity) : '',
  })),
}));
const parseChance = (raw: string): number | null | undefined => {
  if (!raw.trim()) return null;
  const percentage = Number(raw);
  return Number.isFinite(percentage) && percentage >= 0 && percentage <= 100 ? percentage / 100 : undefined;
};
const BestiaryGroups: React.FC<Props> = ({ kind }) => {
  const { api, sessionKey } = useWorkspace();
  const catalog = useCharacterCatalog();
  const bestiary = useBestiaryDirectory();
  const confirmation = useConfirmation();
  const resource = useResource(`${sessionKey}:${catalog.campaignId}:bestiary:${catalog.characterId}:${kind}:groups`,
    () => kind === 'Item' ? api.getBestiaryCreatureItemGroups(catalog.campaignId, catalog.characterId) : api.getBestiaryCreatureSkillGroups(catalog.campaignId, catalog.characterId));
  const definitions = useResource(`${sessionKey}:${catalog.campaignId}:${kind}:bestiary-group-catalog`, () => api.listCatalog(catalog.campaignId, kind));
  const [groups, setGroups] = useState<GroupDraft[]>([]);
  const [revision, setRevision] = useState<import('./types').Revision>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [blocked, setBlocked] = useState(false);
  const [snapshot, setSnapshot] = useState<BestiaryGroupConfiguration>();
  const [snapshotError, setSnapshotError] = useState<unknown>();
  const [selectionTarget, setSelectionTarget] = useState<{
    groupIndex: number;
    alternativeIndex: number;
    group: GroupDraft;
    alternative: GroupAlternativeDraft;
    opening: string;
  }>();
  const groupsRef = React.useRef(groups);
  const selectionTargetRef = React.useRef(selectionTarget);
  const availabilityRef = React.useRef({ canWrite: catalog.canWrite, busy, blocked });
  groupsRef.current = groups;
  selectionTargetRef.current = selectionTarget;
  availabilityRef.current = { canWrite: catalog.canWrite, busy, blocked };
  const pendingRef = React.useRef<Promise<boolean> | undefined>(undefined);
  const savedGroups = React.useMemo(() => groupsToDraft(resource.data?.groups ?? []), [resource.data]);
  const dirty = Boolean(resource.data && stringifyJson(groups) !== stringifyJson(savedGroups));
  useDirtyDraft(`bestiary-groups-${kind}-${catalog.characterId}`, dirty);
  const quantityValue = (alternative: GroupAlternativeDraft) => {
    const definition = definitions.data?.find(item => item.id === alternative.catalogEntryId);
    if (!definition) return null;
    return validateCharacterQuantity(alternative.quantityRaw, definition, false).value ?? null;
  };
  const valid = groups.every(group => parseChance(group.chanceRaw) !== undefined
    && group.alternatives.length > 0
    && group.alternatives.every(alternative => {
      const definition = definitions.data?.find(item => item.id === alternative.catalogEntryId);
      if (!definition || alternative.weight < 1 || alternative.weight > 2147483647 || !Number.isInteger(alternative.weight)) return false;
      if (kind !== 'Item') return true;
      const quantity = validateCharacterQuantity(alternative.quantityRaw, definition, false);
      return !quantity.issue && quantity.value !== undefined;
    }));
  const editorStateRef = React.useRef<{ groups: typeof groups; saved: typeof groups } | undefined>(undefined);
  const saveRef = React.useRef<() => Promise<boolean>>(async () => false);
  editorStateRef.current = { groups, saved: savedGroups };
  useEffect(() => {
    if (!resource.data) return;
    setGroups(groupsToDraft(resource.data.groups));
    setRevision(resource.data.contentRevision);
  }, [resource.data]);
  const addGroup = () => setGroups(current => [...current, { chanceRaw: '', alternatives: [] }]);
  const save = async (): Promise<boolean> => {
    if (pendingRef.current) return pendingRef.current;
    if (revision === undefined || busy || blocked || !valid) return false;
    const operation = async () => {
    setBusy(true);
    setError(undefined);
    try {
       const result = kind === 'Item'
         ? await api.putBestiaryCreatureItemGroups(catalog.campaignId, catalog.characterId, {
           expectedRevision: revision,
           groups: groups.map(group => ({
            chance: parseChance(group.chanceRaw) ?? null,
            alternatives: group.alternatives.map(alternative => ({
              catalogEntryId: alternative.catalogEntryId,
              weight: alternative.weight,
              quantity: quantityValue(alternative),
            })),
           })),
         })
         : await api.putBestiaryCreatureSkillGroups(catalog.campaignId, catalog.characterId, {
           expectedRevision: revision,
           groups: groups.map(group => ({
              chance: parseChance(group.chanceRaw) ?? null,
             alternatives: group.alternatives.map(({ catalogEntryId, weight }) => ({ catalogEntryId, weight })),
           })),
         });
      setRevision(result.contentRevision);
      resource.setData(result);
       const nextGroups = groupsToDraft(result.groups);
       setGroups(nextGroups);
       editorStateRef.current = { groups: nextGroups, saved: nextGroups };
       setBlocked(false);
       setSnapshot(undefined);
       return true;
    } catch (failure) {
      setError(failure);
      if (failure instanceof CampaignApiError && (failure.conflict || failure.unknownOutcome || failure.status === 0)) setBlocked(true);
      return false;
    }
    finally { setBusy(false); }
    };
    const pending = operation().finally(() => { pendingRef.current = undefined; });
    pendingRef.current = pending;
    return pending;
  };
  useEffect(() => bestiary?.registerEditor(catalog.characterId, {
    hasDraft: () => Boolean(editorStateRef.current && stringifyJson(editorStateRef.current.groups) !== stringifyJson(editorStateRef.current.saved)),
   waitForIdle: async () => pendingRef.current ? pendingRef.current : true,
    save: () => saveRef.current(),
    focusProblem: () => {},
  }, `groups-${kind}`), [bestiary, catalog.characterId, kind, groups, resource.data]);
  saveRef.current = save;
  const checkServer = async () => {
    setSnapshotError(undefined);
    try {
      const current = kind === 'Item'
        ? await api.getBestiaryCreatureItemGroups(catalog.campaignId, catalog.characterId)
        : await api.getBestiaryCreatureSkillGroups(catalog.campaignId, catalog.characterId);
      setSnapshot(current);
    } catch (failure) { setSnapshotError(failure); }
  };
  const useServerRevision = () => {
    if (!snapshot) return;
    setRevision(snapshot.contentRevision);
    setSnapshot(undefined);
    setBlocked(false);
    setError(undefined);
  };
  const loadServerGroups = () => confirmation.confirm({
    title: 'Загрузить серверные группы?',
    message: 'Заменить локальный список групп актуальным серверным списком?',
    confirmLabel: 'Загрузить серверные группы',
    confirmVariant: 'primary',
    onConfirm: () => {
      if (!snapshot) return;
      setRevision(snapshot.contentRevision);
      const nextGroups = groupsToDraft(snapshot.groups);
      setGroups(nextGroups);
      resource.setData(snapshot);
      editorStateRef.current = { groups: nextGroups, saved: nextGroups };
      setSnapshot(undefined);
      setBlocked(false);
      setError(undefined);
    },
  });
  if (resource.loading && !resource.data) return <StatePanel kind="loading">Загрузка групп…</StatePanel>;
  if (resource.error && !resource.data) return <ApiError error={resource.error} onRetry={resource.reload} />;
  const updateGroup = (index: number, patch: Partial<GroupDraft>) => setGroups(current => current.map((group, itemIndex) => itemIndex === index ? { ...group, ...patch } : group));
  const selectionOpeningIsCurrent = (target: NonNullable<typeof selectionTarget>) =>
    selectionTargetRef.current?.opening === target.opening;
  const selectionTargetIsApplicable = (target: NonNullable<typeof selectionTarget>) =>
    selectionOpeningIsCurrent(target)
    && groupsRef.current[target.groupIndex] === target.group
    && target.group.alternatives[target.alternativeIndex] === target.alternative
    && availabilityRef.current.canWrite && !availabilityRef.current.busy && !availabilityRef.current.blocked;
  const closeSelection = () => {
    if (!selectionTarget || !selectionOpeningIsCurrent(selectionTarget)) return false;
    setSelectionTarget(undefined);
    return true;
  };
  const requestSelectionExit = (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> =>
    Promise.resolve(closeSelection() ? 'left' : 'stayed');
  const selectionState = { kind, campaignId: catalog.campaignId, characterId: catalog.characterId, busy, blocked, canWrite: catalog.canWrite, target: selectionTarget };
  const selectionCommands = { requestSelectionExit, selectionTargetIsApplicable: (target: NonNullable<typeof selectionTarget>) => selectionTargetIsApplicable(target) };
  const selectionPage = selectionTarget && {
    descriptor: {
      key: `bestiary-group-choice:${catalog.characterId}:${kind}:${selectionTarget.groupIndex}:${selectionTarget.alternativeIndex}`,
      title: `Выбрать ${kind === 'Item' ? 'предмет' : 'навык'} для группы ${selectionTarget.groupIndex + 1}, вариант ${selectionTarget.alternativeIndex + 1}`,
    },
    state: selectionState,
    commands: selectionCommands,
    requestExit: requestSelectionExit,
    isCurrent: () => selectionOpeningIsCurrent(selectionTarget),
    isResultValid: (entryId: string) => Boolean(entryId) && selectionTargetIsApplicable(selectionTarget),
    resultless: false as const,
    bindBody: ({ state: { kind, campaignId, busy, blocked, canWrite, target }, commands: { selectionTargetIsApplicable }, reportResult }) => <CatalogBrowser
      campaignId={campaignId}
      kind={kind}
      audience="gm"
      canManage={false}
      onForbidden={() => {}}
      selectionDisabled={!canWrite || busy || blocked}
      onSelectEntry={entry => { if (target && selectionTargetIsApplicable(target)) reportResult(entry.id); }}
    />,
    continuation: (entryId: string) => {
      const target = selectionTarget;
      if (!target || !selectionTargetIsApplicable(target)) return;
      setGroups(current => {
        if (current[target.groupIndex] !== target.group
          || target.group.alternatives[target.alternativeIndex] !== target.alternative
          || !availabilityRef.current.canWrite || availabilityRef.current.busy || availabilityRef.current.blocked) return current;
        return current.map((group, index) => index !== target.groupIndex ? group : {
          ...group,
          alternatives: group.alternatives.map((alternative, index) => index !== target.alternativeIndex
            ? alternative
            : { ...alternative, catalogEntryId: entryId }),
        });
      });
      setSelectionTarget(undefined);
    },
  } satisfies Omit<ResultCampaignPage<typeof selectionState, typeof selectionCommands, string>, 'instance'>;
  const columnCount = kind === 'Item' ? 4 : 3;
  return <section aria-label={kind === 'Item' ? 'Группы предметов' : 'Группы навыков'}>
    <>
    <header className={styles.header}>
      <div>
        <h3>{kind === 'Item' ? 'Один предмет из группы' : 'Один навык из группы'}</h3>
        <p>Пустой шанс означает гарантированное включение группы.</p>
      </div>
      <ActionRow><Button type="button" disabled={!catalog.canWrite || busy || blocked || !valid} busy={busy} onClick={() => void save()}>Сохранить группы</Button></ActionRow>
    </header>
    <DataTable aria-label={kind === 'Item' ? 'Группы предметов' : 'Группы навыков'} minWidth={kind === 'Item' ? '38rem' : '30rem'} density="compact">
      <thead><tr>
        <DataTableCell as="th" scope="col" sizing="editor">{kind === 'Item' ? 'Предмет' : 'Навык'}</DataTableCell>
        <DataTableCell as="th" scope="col" sizing="control">Вес</DataTableCell>
        {kind === 'Item' && <DataTableCell as="th" scope="col" sizing="control">Количество</DataTableCell>}
        <DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell>
      </tr></thead>
      <tbody>{groups.map((group, groupIndex) => <React.Fragment key={groupIndex}>
        <DataTableRow>
          <DataTableCell sizing="editor">
            <strong>Группа {groupIndex + 1}</strong>
            <Field label={`Шанс включения группы ${groupIndex + 1} (%)`} htmlFor={`bestiary-${kind}-group-${groupIndex}-chance`} getError={() => parseChance(group.chanceRaw) === undefined ? 'Укажите шанс от 0 до 100%.' : undefined}>
              {control => <Input {...control} variant="single-line" type="number" min="0" max="100" step="any" value={group.chanceRaw} disabled={busy || !catalog.canWrite} onChange={event => updateGroup(groupIndex, { chanceRaw: event.target.value })} />}
            </Field>
          </DataTableCell>
          <DataTableCell colSpan={columnCount - 2} />
          <DataTableCell sizing="control">
            <Button type="button" variant="danger-ghost" disabled={busy || !catalog.canWrite} aria-label={`Удалить группу ${groupIndex + 1}`} onClick={() => setGroups(current => current.filter((_item, index) => index !== groupIndex))}>Удалить группу</Button>
          </DataTableCell>
        </DataTableRow>
        {group.alternatives.map((alternative, alternativeIndex) => {
          const definition = definitions.data?.find(item => item.id === alternative.catalogEntryId);
          const rowId = `bestiary-${kind}-group-${groupIndex}-alternative-${alternativeIndex}`;
          return <DataTableRow key={`${groupIndex}-${alternativeIndex}`}>
            <DataTableCell sizing="editor">
              <FieldFeedback getError={() => definitions.data && !definition ? `Выберите ${kind === 'Item' ? 'предмет' : 'навык'}.` : undefined}>
                 {feedback => <Button ref={feedback.ref} id={`${rowId}-choice`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} type="button" variant="secondary" disabled={busy || !catalog.canWrite} aria-label={`Выбрать ${kind === 'Item' ? 'предмет' : 'навык'} для группы ${groupIndex + 1}, вариант ${alternativeIndex + 1}${definition ? `: ${definition.name}` : ''}`} onClick={() => setSelectionTarget({ groupIndex, alternativeIndex, group, alternative, opening: crypto.randomUUID() })}>
                  {definition?.name ?? `Выбрать ${kind === 'Item' ? 'предмет' : 'навык'}`}
                </Button>}
              </FieldFeedback>
            </DataTableCell>
            <DataTableCell sizing="control">
              <FieldFeedback getError={() => !Number.isInteger(alternative.weight) || alternative.weight < 1 || alternative.weight > 2147483647 ? 'Укажите положительный целый вес.' : undefined}>
                {feedback => <Input ref={feedback.ref} id={`${rowId}-weight`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} aria-label={`Вес, группа ${groupIndex + 1}, вариант ${alternativeIndex + 1}`} variant="single-line" type="number" min="1" max="2147483647" step="1" value={alternative.weight} disabled={busy || !catalog.canWrite} onChange={event => setGroups(current => current.map((item, index) => index !== groupIndex ? item : {
                  ...item,
                  alternatives: item.alternatives.map((choice, choiceIndex) => choiceIndex === alternativeIndex ? { ...choice, weight: Number(event.target.value) } : choice),
                }))} />}
              </FieldFeedback>
            </DataTableCell>
            {kind === 'Item' && <DataTableCell sizing="control">
              {definition && (definition.quantityUnit === 'Single'
                ? <output aria-label={`Количество, группа ${groupIndex + 1}, вариант ${alternativeIndex + 1}`}>1</output>
                : <FieldFeedback getError={() => {
                    const issue = validateCharacterQuantity(alternative.quantityRaw, definition, false).issue;
                    return issue ? quantityIssueLabels[issue] : undefined;
                  }}>
                    {feedback => <Input
                      ref={feedback.ref}
                      id={`${rowId}-quantity`}
                      aria-describedby={feedback['aria-describedby']}
                      aria-invalid={feedback['aria-invalid']}
                      aria-label={`Количество, группа ${groupIndex + 1}, вариант ${alternativeIndex + 1}`}
                      variant="single-line"
                      inputMode="decimal"
                      value={alternative.quantityRaw}
                      disabled={busy || !catalog.canWrite}
                      onChange={event => setGroups(current => current.map((item, index) => index !== groupIndex ? item : {
                        ...item,
                        alternatives: item.alternatives.map((choice, choiceIndex) => choiceIndex === alternativeIndex ? { ...choice, quantityRaw: event.target.value } : choice),
                      }))}
                    />}
                  </FieldFeedback>)}
            </DataTableCell>}
            <DataTableCell sizing="control">
              <Button type="button" variant="secondary" disabled={busy || !catalog.canWrite} aria-label={`Убрать вариант ${alternativeIndex + 1} из группы ${groupIndex + 1}`} onClick={() => updateGroup(groupIndex, { alternatives: group.alternatives.filter((_choice, index) => index !== alternativeIndex) })}>Убрать</Button>
            </DataTableCell>
          </DataTableRow>;
        })}
        <DataTableRow>
          <DataTableCell colSpan={columnCount}>
            <FieldFeedback getError={() => group.alternatives.length ? undefined : 'Добавьте минимум одну альтернативу.'}>
              {feedback => <Button ref={feedback.ref} id={`bestiary-${kind}-group-${groupIndex}-add-alternative`} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} type="button" size="small" variant="ghost" disabled={busy || !catalog.canWrite} aria-label={`Добавить альтернативу в группу ${groupIndex + 1}`} onClick={() => updateGroup(groupIndex, { alternatives: [...group.alternatives, { catalogEntryId: '', weight: 1, quantityRaw: '' }] })}>+ Альтернатива</Button>}
            </FieldFeedback>
          </DataTableCell>
        </DataTableRow>
      </React.Fragment>)}</tbody>
    </DataTable>
    <ActionRow>
      <Button type="button" variant="secondary" disabled={!catalog.canWrite || busy} onClick={addGroup}>Добавить группу</Button>
    </ActionRow>
    {error && <ApiError error={error} context="edit-write" />}
    {selectionTarget && selectionPage && <CampaignModalPage
      page={selectionPage}
      isOpen
      openingKey={selectionTarget.opening}
      title={selectionPage.descriptor.title}
      size="wide"
      dismissDisabled={busy || blocked || !catalog.canWrite}
    />}
    </>
  </section>;
};

export default BestiaryGroups;
