import React, { useEffect, useState } from 'react';
import { ActionRow, Button, Field, FieldSet, Input, StatePanel } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { useResource } from './hooks';
import { useWorkspace } from './Workspace';
import { useCharacterCatalog } from './CharacterCatalogContext';
import type { BestiaryGroup, BestiarySkillGroup, CatalogKind } from './catalogTypes';
import { useDirtyDraft } from './Workspace';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { stringifyJson } from './json';
import { validateCharacterQuantity } from './characterCatalogModel';
import { CampaignApiError } from './api';
import { useConfirmation } from './useConfirmation';
import type { BestiaryGroupConfiguration } from './catalogTypes';
import CatalogBrowser from './CatalogBrowser';
import { CharacterQuantityInput } from './CharacterQuantityInput';

type Props = { kind: CatalogKind };
type GroupAlternativeDraft = { catalogEntryId: string; weight: number; quantityRaw: string };
type GroupDraft = {
  chanceRaw: string;
  alternatives: GroupAlternativeDraft[];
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
  const [selectionTarget, setSelectionTarget] = useState<{ groupIndex: number; alternativeIndex: number }>();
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
  return <section aria-label={kind === 'Item' ? 'Группы предметов' : 'Группы навыков'}>
    <>
    <h3>Один из</h3>
    {groups.map((group, groupIndex) => <FieldSet key={groupIndex} legend={`Группа ${groupIndex + 1}`} disabled={busy || !catalog.canWrite}>
       <Field label="Шанс включения (%)" htmlFor={`bestiary-${kind}-group-${groupIndex}-chance`}><Input variant="single-line" id={`bestiary-${kind}-group-${groupIndex}-chance`} type="number" min="0" max="100" step="any" value={group.chanceRaw} onChange={event => updateGroup(groupIndex, { chanceRaw: event.target.value })} /></Field>
       <p>Пустое значение означает гарантированное включение.</p>
       {group.alternatives.map((alternative, alternativeIndex) => <div key={alternativeIndex}>
         <Button type="button" variant="secondary" disabled={busy || !catalog.canWrite} onClick={() => setSelectionTarget(
           selectionTarget?.groupIndex === groupIndex && selectionTarget.alternativeIndex === alternativeIndex
             ? undefined
             : { groupIndex, alternativeIndex },
         )}>
           {alternative.catalogEntryId ? definitions.data?.find(item => item.id === alternative.catalogEntryId)?.name ?? 'Выбрать альтернативу' : 'Выбрать альтернативу'}
         </Button>
         {selectionTarget?.groupIndex === groupIndex && selectionTarget.alternativeIndex === alternativeIndex && <section aria-label="Выбор альтернативы">
           <Button type="button" variant="secondary" onClick={() => setSelectionTarget(undefined)}>Закрыть выбор</Button>
           <CatalogBrowser
             campaignId={catalog.campaignId}
             kind={kind}
             audience="gm"
             canManage={false}
             onForbidden={() => {}}
             selectionDisabled={!catalog.canWrite || busy || blocked}
             onSelectEntry={metadata => {
               setGroups(current => current.map((item, index) => index !== groupIndex ? item : {
                 ...item,
                 alternatives: item.alternatives.map((choice, choiceIndex) => choiceIndex === alternativeIndex
                   ? { ...choice, catalogEntryId: metadata.id }
                   : choice),
               }));
               setSelectionTarget(undefined);
             }}
           />
         </section>}
         <Field label="Вес" htmlFor={`bestiary-${kind}-group-${groupIndex}-weight-${alternativeIndex}`}><Input variant="single-line" id={`bestiary-${kind}-group-${groupIndex}-weight-${alternativeIndex}`} type="number" min="1" max="2147483647" step="1" value={alternative.weight} onChange={event => setGroups(current => current.map((item, index) => index !== groupIndex ? item : {
           ...item,
           alternatives: item.alternatives.map((choice, choiceIndex) => choiceIndex === alternativeIndex ? { ...choice, weight: Number(event.target.value) } : choice),
         }))} /></Field>
         {kind === 'Item' && definitions.data?.find(item => item.id === alternative.catalogEntryId) && <CharacterQuantityInput
           metadata={definitions.data.find(item => item.id === alternative.catalogEntryId)!}
           raw={alternative.quantityRaw}
           required={false}
           disabled={busy || !catalog.canWrite}
           onRawChange={quantityRaw => setGroups(current => current.map((item, index) => index !== groupIndex ? item : {
           ...item,
           alternatives: item.alternatives.map((choice, choiceIndex) => {
             if (choiceIndex !== alternativeIndex) return choice;
             return { ...choice, quantityRaw };
           }),
         }))}
         />}
        <Button type="button" variant="secondary" onClick={() => updateGroup(groupIndex, { alternatives: group.alternatives.filter((_choice, index) => index !== alternativeIndex) })}>Убрать альтернативу</Button>
      </div>)}
      <ActionRow>
       <Button type="button" variant="secondary" onClick={() => updateGroup(groupIndex, { alternatives: [...group.alternatives, { catalogEntryId: '', weight: 1, quantityRaw: '' }] })}>Добавить альтернативу</Button>
        <Button type="button" variant="danger-ghost" onClick={() => setGroups(current => current.filter((_item, index) => index !== groupIndex))}>Удалить группу</Button>
      </ActionRow>
    </FieldSet>)}
    <ActionRow>
      <Button type="button" variant="secondary" disabled={!catalog.canWrite || busy} onClick={addGroup}>Добавить группу</Button>
      <Button type="button" disabled={!catalog.canWrite || busy || blocked || !valid} busy={busy} onClick={() => void save()}>Сохранить группы</Button>
    </ActionRow>
    {!valid && <p role="alert">Укажите шанс от 0 до 100%, минимум одну допустимую альтернативу, положительный целый вес и допустимое количество.</p>}
    {error && <ApiError error={error} />}
    {blocked && <section>
      <>
      <p role="status">Конфигурация групп изменилась или результат записи не подтверждён. Черновик сохранён, повторная запись остановлена.</p>
      <ActionRow>
        <Button type="button" disabled={busy} onClick={() => void checkServer()}>Проверить группы</Button>
        {snapshot && <Button type="button" disabled={busy} onClick={useServerRevision}>Использовать ревизию, сохранив черновик</Button>}
        {snapshot && <Button type="button" variant="secondary" disabled={busy} onClick={loadServerGroups}>Загрузить серверные группы</Button>}
      </ActionRow>
      {snapshotError && <ApiError error={snapshotError} />}
      {confirmation.dialog}
      </>
    </section>}
    </>
  </section>;
};

export default BestiaryGroups;
