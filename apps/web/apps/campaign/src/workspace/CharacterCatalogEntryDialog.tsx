import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, Notification, StatePanel } from './CampaignSheetUI';
import { DeleteTool, EditTool, SaveTool, CancelTool, useAuth } from '@tdn/shared';
import type { Tool, DocumentModel, DocumentServiceField, ReadObjectSummaryField } from '@tdn/shared';
import { compareNumber } from 'lossless-json';
import type { JsonNumber } from './types';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence, CatalogKind, CharacterCatalogEntryEnvelope } from './catalogTypes';
import { characterEntryFromBestiaryChoice, useCharacterCatalog } from './CharacterCatalogContext';
import { CampaignApiError } from './api';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { ApiError } from './Feedback';
import CharacterCatalogAttributes from './CharacterCatalogAttributes';
import { CharacterQuantityInput } from './CharacterQuantityInput';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import { stringifyJson } from './json';
import { characterQuantityToRaw, supportsCharacterAttributes, validateCharacterQuantity } from './characterCatalogModel';
import { CatalogAttributeReadout } from './CatalogAttributeReadout';
import { catalogAttributeTags } from './catalogAttributeTags';
import { catalogAttributeNamedGroup } from './catalogDefinitionDocument';
import { quantityDisplay } from './CharacterCatalogQuantityViewModel';
import { useBestiaryDirectory } from './BestiaryDirectory';
import styles from './CharacterCatalogDialog.module.css';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, CampaignPageInstance, ResultCampaignPage } from './CampaignPage';
import { CampaignPageBinding } from './CampaignPageBinding';
import { DocumentPage } from './DocumentPage';
import type { DocumentPageHost } from './DocumentPage';
import { requestGuardedPageExit } from './CampaignPageExit';

type QuantityBaseline = { value: JsonNumber | null; revision: CharacterCatalogEntryEnvelope['record']['metadataRevision'] };
type AttributesBaseline = { values: CatalogAttributeOccurrence[]; revision: CharacterCatalogEntryEnvelope['localContentRevision'] };
type Domain = 'quantity' | 'attributes' | 'chance';
type EntrySnapshot = { entry: CharacterCatalogEntryEnvelope; definitions: CatalogAttributeDefinition[] };
type SnapshotReadResult = { ok: true; snapshot: EntrySnapshot } | { ok: false; source: 'entry' | 'schema'; error: unknown };

export type CharacterCatalogEntryDialogProps = {
  entryId: string;
  readOnly?: boolean;
  preview?: boolean;
  characterName?: string;
  audience?: 'gm' | 'player';
  canAdminDefinition?: boolean;
  definitionPermissionsPending?: boolean;
  onDefinitionForbidden?: () => void;
  onCompleted?: (entry: CharacterCatalogEntryEnvelope) => void;
  onClose: () => void;
  linkedHost?: {
    instance: CampaignPageInstance;
    isCurrent: () => boolean;
    requestExit: (reason: CampaignPageExitReason, canLeave?: () => boolean) => Promise<CampaignPageExitResult>;
    renderDocumentHost: DocumentPageHost;
    openDefinition: (entry: CharacterCatalogEntryEnvelope) => void;
    definitionRefreshKey?: string;
  };
};

const noop = () => {};

function isRecoverableWriteFailure(error: unknown): boolean {
  return error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0);
}

function sameQuantity(left: JsonNumber | null, right: JsonNumber | null): boolean {
  if (left === null || right === null) return left === right;
  return compareNumber(String(left), String(right)) === 0;
}

const chanceToRaw = (chance: number | null | undefined) => chance == null ? '' : String(chance * 100);

function characterOccurrenceDocument(
  entry: CharacterCatalogEntryEnvelope,
  definitions: CatalogAttributeDefinition[],
  editing: boolean,
  supportsLocalAttributes: boolean,
  tools: Tool[],
  title: ReadObjectSummaryField,
) {
  const serviceFields: DocumentServiceField[] = [];
  if (!editing && entry.definition.kind === 'Item') {
    serviceFields.push({
      key: 'quantity',
      kind: 'read',
      label: 'Количество',
      text: entry.definition.quantityUnit === 'Single' ? '1' : quantityDisplay(entry) || '—',
    });
  }
  if (typeof entry.isActive === 'boolean') {
    serviceFields.push({ key: 'isActive', kind: 'read', label: 'Активен', text: entry.isActive ? 'Да' : 'Нет' });
  }
  const tags = catalogAttributeTags(definitions, entry.effectiveAttributes);
  return {
    summary: {
      title,
      description: { mode: 'read', value: entry.definitionDescription || 'Описание отсутствует.' },
      tags: { mode: 'read', items: tags.map(tag => ({ key: tag.attributeId, label: `${tag.title}: ${tag.values.join('; ')}` })) },
      tools,
    },
    parameterGroups: [
      ...(serviceFields.length ? [{ key: 'character-entry-details', kind: 'service' as const, fields: serviceFields }] : []),
      ...(!editing || !supportsLocalAttributes ? [catalogAttributeNamedGroup(definitions, entry.effectiveAttributes)] : []),
    ],
    documents: [],
  } satisfies DocumentModel;
}

const CharacterCatalogEntryDialog: React.FC<CharacterCatalogEntryDialogProps> = ({ entryId, readOnly = false, preview = false, characterName, audience = 'player', canAdminDefinition = false, definitionPermissionsPending = false, onDefinitionForbidden = noop, onCompleted, onClose, linkedHost }) => {
  const confirmation = useConfirmation();
  const bestiary = useBestiaryDirectory();
  const { api, sessionKey } = useWorkspace();
  const catalog = useCharacterCatalog();
  const auth = useAuth();
  const editorId = useId();
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const recoveryBusyRef = useRef(false);
  const idleWaiters = useRef<(() => void)[]>([]);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);
  const initialReadBusyRef = useRef(false);
  const initialLoadStartedRef = useRef(false);
  const lastDefinitionRefreshKeyRef = useRef<string | undefined>(undefined);
  const generationRef = useRef(0);
  const canWriteRef = useRef(catalog.canWrite);
  const liveTarget = useRef(`${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${catalog.kind}:${entryId}`);
  const targetKey = `${sessionKey}:${catalog.campaignId}:${catalog.resourceKind}:${catalog.characterId}:${catalog.kind}:${entryId}`;
  liveTarget.current = targetKey;
  const onCloseRef = useRef(onClose);
  const onCompletedRef = useRef(onCompleted);
  onCloseRef.current = onClose;
  onCompletedRef.current = onCompleted;
  canWriteRef.current = catalog.canWrite && (!linkedHost || linkedHost.isCurrent());

  const [entry, setEntry] = useState<CharacterCatalogEntryEnvelope>();
  const entryRef = useRef<CharacterCatalogEntryEnvelope | undefined>(undefined);
  const [definitions, setDefinitions] = useState<CatalogAttributeDefinition[]>([]);
  const [quantityBaseline, setQuantityBaseline] = useState<QuantityBaseline>();
  const [attributesBaseline, setAttributesBaseline] = useState<AttributesBaseline>();
  const [quantityRaw, setQuantityRaw] = useState('');
  const [chanceRaw, setChanceRaw] = useState('');
  const chanceInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [chanceBusy, setChanceBusy] = useState(false);
  const chanceBusyRef = useRef(false);
  const [attributesDraft, setAttributesDraft] = useState<CatalogAttributeOccurrence[]>([]);
  const [attributesInvalid, setAttributesInvalid] = useState(false);
  const [attributesEditorGeneration, setAttributesEditorGeneration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState<unknown>();
  const [notFound, setNotFound] = useState(false);
  const [missingDraft, setMissingDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [failureDomain, setFailureDomain] = useState<Domain | 'delete'>();
  const [status, setStatusValue] = useState('');
  const [statusEvent, setStatusEvent] = useState(0);
  const setStatus = (message: string) => {
    setStatusValue(message);
    if (message) setStatusEvent(value => value + 1);
  };
  const [blockedDomains, setBlockedDomains] = useState<Set<Domain>>(() => new Set());
  const [recoverySnapshots, setRecoverySnapshots] = useState<Partial<Record<Domain, EntrySnapshot>>>({});
  const recoverySnapshotsRef = useRef(recoverySnapshots);
  recoverySnapshotsRef.current = recoverySnapshots;
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ scope: string; entryId: string; campaignId: number; characterId: string; kind: CatalogKind; revision: CharacterCatalogEntryEnvelope['record']['metadataRevision']; warning: string }>();
  const quantityBaselineRef = useRef<QuantityBaseline | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [definitionDialogOpen, setDefinitionDialogOpen] = useState(false);
  const definitionDialogOpenRef = useRef(false);
  definitionDialogOpenRef.current = definitionDialogOpen;
  const definitionChangedRef = useRef(false);

  const quantityPolicy = useMemo(() => entry ? ({
    kind: entry.definition.kind,
    quantityUnit: entry.definition.quantityUnit,
    allowNegative: entry.definition.allowNegative,
  }) : undefined, [entry]);
  const quantityValidation = quantityPolicy
    ? validateCharacterQuantity(quantityRaw, quantityPolicy)
    : { value: undefined, issue: undefined };
  const supportsLocalAttributes = catalog.resourceKind === 'character' && Boolean(entry && supportsCharacterAttributes(entry.definition));
  const parsedChance = chanceRaw.trim() === '' ? null : Number(chanceRaw);
  const parsedChanceValue = parsedChance === null ? null : parsedChance / 100;
  const chanceValid = parsedChanceValue === null || Number.isFinite(parsedChanceValue) && parsedChanceValue >= 0 && parsedChanceValue <= 1;
  const chanceBaselineRaw = entry?.chance == null ? '' : String(entry.chance * 100);
  const chanceDirty = catalog.resourceKind === 'bestiary' && entry && (
    chanceValid ? parsedChanceValue !== (entry.chance ?? null) : chanceRaw !== chanceBaselineRaw
  );
  const quantityEditable = Boolean(entry && entry.definition.kind === 'Item' && (entry.definition.quantityUnit === 'Whole' || entry.definition.quantityUnit === 'Fractional'));
  const quantityBaselineRaw = characterQuantityToRaw(quantityBaseline?.value);
  const quantityDirty = Boolean(quantityEditable && quantityBaseline && (
    quantityValidation.issue
      ? quantityRaw !== quantityBaselineRaw
      : quantityValidation.value === null
        ? quantityBaseline.value !== null
        : quantityValidation.value !== undefined
          && (quantityBaseline.value === null || !sameQuantity(quantityValidation.value, quantityBaseline.value))
  ));
  const attributesDirty = Boolean(supportsLocalAttributes && attributesBaseline
    && stringifyJson(attributesDraft) !== stringifyJson(attributesBaseline.values));
  const blockedDomainsRef = useRef(blockedDomains);
  const quantityDirtyRef = useRef(quantityDirty);
  const attributesDirtyRef = useRef(attributesDirty);
  blockedDomainsRef.current = blockedDomains;
  quantityDirtyRef.current = quantityDirty;
  attributesDirtyRef.current = attributesDirty;
  const dirty = quantityDirty || attributesDirty || Boolean(chanceDirty);
  const invalid = Boolean(quantityDirty && quantityValidation.issue) || attributesInvalid
    || catalog.resourceKind === 'bestiary' && Boolean(chanceDirty) && !chanceValid;
  const exitStateRef = useRef({ dirty: false, invalid: false, blockedDomains: new Set<Domain>(), deleteBlocked: false, missingDraft: false });
  exitStateRef.current = { dirty, invalid, blockedDomains, deleteBlocked, missingDraft };
  const writeBlocked = blockedDomains.size > 0 || deleteBlocked;
  const controlsDisabled = busy || recovering || deleting || writeBlocked || readOnly || !catalog.canWrite || catalog.permissionsPending;
  const owner = `character-catalog-entry-${sessionKey}-${catalog.campaignId}-${catalog.kind}-${catalog.characterId}-${entryId}`;
  const directoryEditorOwner = `entry-dialog-${sessionKey}-${catalog.campaignId}-${catalog.characterId}-${catalog.kind}-${entryId}-${editorId}`;
  const dirtyRef = useRef(dirty);
  const invalidRef = useRef(invalid);
  const writeBlockedRef = useRef(writeBlocked);
  const missingDraftRef = useRef(missingDraft);
  dirtyRef.current = dirty;
  invalidRef.current = invalid || catalog.resourceKind === 'bestiary' && Boolean(chanceDirty) && !chanceValid;
  writeBlockedRef.current = writeBlocked;
  missingDraftRef.current = missingDraft;
  const notifyIdle = () => {
    if (busyRef.current || recoveryBusyRef.current || chanceBusyRef.current) return;
    idleWaiters.current.splice(0).forEach(resolve => resolve());
  };
  const closeAfterIdle = async () => {
    if (busyRef.current || recoveryBusyRef.current || chanceBusyRef.current) {
      await new Promise<void>(resolve => idleWaiters.current.push(resolve));
    }
    if (mountedRef.current) onCloseRef.current();
  };
  const closeOccurrence = () => linkedHost ? void closeAfterIdle() : onCloseRef.current();
  const deleteScope = `${sessionKey}:${catalog.campaignId}:${catalog.kind}:${catalog.characterId}:${entryId}`;
  useEffect(() => { confirmation.invalidate(); }, [targetKey]);
  useDirtyDraft(owner, dirty || invalid || writeBlocked || missingDraft);

  const lockedOccurrenceIds = useMemo(() => {
    const locked = attributesDraft.filter(value => value.editLevel !== 'Character').map(value => value.id);
    for (const value of entry?.effectiveAttributes ?? []) {
      if (value.editLevel === 'Definition') locked.push(value.id);
    }
    return [...new Set(locked)];
  }, [attributesDraft, entry?.effectiveAttributes]);

  const adoptInitialSnapshot = (snapshot: EntrySnapshot) => {
    entryRef.current = snapshot.entry;
    setEntry(snapshot.entry);
    setDefinitions(snapshot.definitions);
    const nextBaseline = { value: snapshot.entry.record.quantity, revision: snapshot.entry.record.metadataRevision };
    quantityBaselineRef.current = nextBaseline;
    setQuantityBaseline(nextBaseline);
    setAttributesBaseline({ values: snapshot.entry.explicitAttributes, revision: snapshot.entry.localContentRevision });
    setQuantityRaw(characterQuantityToRaw(snapshot.entry.record.quantity));
    setChanceRaw(chanceToRaw(snapshot.entry.chance));
    setAttributesDraft(snapshot.entry.explicitAttributes);
    setAttributesInvalid(false);
    setAttributesEditorGeneration(value => value + 1);
    catalog.upsert(snapshot.entry);
  };

  const readSnapshot = async (): Promise<SnapshotReadResult> => {
    let currentEntry: CharacterCatalogEntryEnvelope;
    try {
      currentEntry = catalog.resourceKind === 'bestiary'
        ? characterEntryFromBestiaryChoice(await api.getBestiaryCreatureChoice(catalog.campaignId, catalog.characterId, catalog.kind, entryId))
        : await api.getCharacterEntry(catalog.campaignId, catalog.kind, catalog.characterId, entryId);
    } catch (error) {
      return { ok: false, source: 'entry', error };
    }
    try {
      const schema = await api.getCatalogAttributes(catalog.campaignId, catalog.kind);
      return { ok: true, snapshot: { entry: currentEntry, definitions: schema.data.definitions } };
    } catch (error) {
      return { ok: false, source: 'schema', error };
    }
  };

  const markMissing = () => {
    setMissingDraft(dirty || invalid || blockedDomains.size > 0);
    catalog.remove(entryId);
    entryRef.current = undefined;
    setEntry(undefined);
    setNotFound(true);
    setBlockedDomains(new Set());
    setRecoverySnapshots({});
    setDeleteBlocked(false);
    setReadError(undefined);
    setFailure(undefined);
    setFailureDomain(undefined);
    setStatus('Личная запись удалена или больше недоступна.');
  };

  const loadInitial = useCallback(async () => {
    if (initialReadBusyRef.current) return;
    initialReadBusyRef.current = true;
    const generation = ++generationRef.current;
    setLoading(true);
    setReadError(undefined);
    setNotFound(false);
    try {
      if (!catalog.canRead) {
        if (!catalog.permissionsPending) setReadError(new CampaignApiError(403, { code: 'forbidden', title: 'Forbidden', detail: 'Character access is unavailable.' }));
        return;
      }
      const result = await readSnapshot();
      if (!mountedRef.current || generation !== generationRef.current) return;
      if (!result.ok) {
        if (result.source === 'entry' && (result.error as { status?: number })?.status === 404) {
          markMissing();
        } else {
          if ((result.error as { status?: number })?.status === 403
            || result.source === 'schema' && (result.error as { status?: number })?.status === 404) {
            catalog.reportAccessFailure(result.error);
          }
          setReadError(result.error);
        }
      } else {
        adoptInitialSnapshot(result.snapshot);
        setFailure(undefined);
      }
    } catch (error) {
      if (mountedRef.current && generation === generationRef.current) setReadError(error);
    } finally {
      initialReadBusyRef.current = false;
      if (mountedRef.current && generation === generationRef.current) setLoading(false);
    }
  }, [api, catalog.canRead, catalog.permissionsPending, catalog.campaignId, catalog.characterId, catalog.kind, catalog.resourceKind, catalog.reportAccessFailure, catalog.upsert, entryId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);
  useEffect(() => { setPendingDelete(undefined); }, [deleteScope]);

  useEffect(() => {
    if (entryRef.current || notFound || initialLoadStartedRef.current || catalog.permissionsPending) return;
    initialLoadStartedRef.current = true;
    void loadInitial();
  }, [loadInitial, catalog.permissionsPending, notFound]);
  useEffect(() => {
    const refreshKey = linkedHost?.definitionRefreshKey;
    if (!refreshKey || refreshKey === lastDefinitionRefreshKeyRef.current) return;
    lastDefinitionRefreshKeyRef.current = refreshKey;
    void loadInitial();
  }, [linkedHost?.definitionRefreshKey, loadInitial]);

  const acceptEntrySnapshot = (snapshot: EntrySnapshot) => {
    entryRef.current = snapshot.entry;
    setEntry(snapshot.entry);
    setDefinitions(snapshot.definitions);
    const nextBaseline = { value: snapshot.entry.record.quantity, revision: snapshot.entry.record.metadataRevision };
    quantityBaselineRef.current = nextBaseline;
    setQuantityBaseline(nextBaseline);
    setAttributesBaseline({ values: snapshot.entry.explicitAttributes, revision: snapshot.entry.localContentRevision });
    setQuantityRaw(characterQuantityToRaw(snapshot.entry.record.quantity));
    setChanceRaw(chanceToRaw(snapshot.entry.chance));
    setAttributesDraft(snapshot.entry.explicitAttributes);
    setAttributesInvalid(false);
    setAttributesEditorGeneration(value => value + 1);
    setNotFound(false);
    setMissingDraft(false);
    catalog.upsert(snapshot.entry);
  };

  const saveChance = async (withinSave = false): Promise<boolean> => {
    const currentEntry = entryRef.current;
    if (!chanceDirty) return true;
    if (!chanceValid) {
      chanceInputRef.current?.focus();
      return false;
    }
    if (!currentEntry || !catalog.canWrite || readOnly || catalog.permissionsPending
      || busyRef.current && !withinSave || recoveryBusyRef.current || deleting || blockedDomainsRef.current.has('chance')
      || chanceBusyRef.current) return false;
    chanceBusyRef.current = true;
    setChanceBusy(true);
    setFailure(undefined);
    setStatus('');
    try {
      const updated = characterEntryFromBestiaryChoice(await catalog.runWrite(() => api.putBestiaryCreatureChoiceChance(
        catalog.campaignId,
        catalog.characterId,
        catalog.kind,
        currentEntry.record.id,
        { chance: parsedChanceValue, expectedRevision: currentEntry.record.metadataRevision },
      )));
      if (!mountedRef.current) return false;
      entryRef.current = updated;
      setEntry(updated);
      const quantityNext = { value: updated.record.quantity, revision: updated.record.metadataRevision };
      quantityBaselineRef.current = quantityNext;
      setQuantityBaseline(quantityNext);
      setChanceRaw(chanceToRaw(updated.chance));
      catalog.upsert(updated);
      setStatus('Вероятность сохранена.');
      return true;
    } catch (error) {
      if (mountedRef.current) {
        setFailure(error);
        setFailureDomain('chance');
        if (isRecoverableWriteFailure(error)) setBlockedDomains(current => new Set(current).add('chance'));
      }
      return false;
    } finally {
      chanceBusyRef.current = false;
      if (mountedRef.current) setChanceBusy(false);
      notifyIdle();
    }
  };

  const save = async (onConfirmed?: (entry: CharacterCatalogEntryEnvelope) => void): Promise<boolean> => {
    if (busyRef.current || recoveryBusyRef.current || chanceBusyRef.current) return false;
    if (!dirty && !invalid && !writeBlocked && !missingDraft) return true;
    if (invalid) {
      contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return false;
    }
    if (!editing || readOnly || !entry || !quantityBaseline || !attributesBaseline || !catalog.canWrite
      || controlsDisabled || writeBlocked || missingDraft
      || catalog.resourceKind === 'bestiary' && Boolean(chanceDirty) && !chanceValid) return false;
    const quantityWasDirty = quantityDirty;
    const attributesWereDirty = attributesDirty;
    const chanceWasDirty = Boolean(chanceDirty);
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    setFailureDomain(undefined);
    setStatus('');
    let activeDomain: Domain = quantityWasDirty ? 'quantity' : 'attributes';
    let quantityConfirmed = false;
    try {
      if (quantityWasDirty) {
        if (quantityValidation.value === undefined || quantityValidation.value === null) return false;
        const updated = await catalog.runWrite(async () => catalog.resourceKind === 'bestiary'
          ? characterEntryFromBestiaryChoice(await api.putBestiaryCreatureChoiceQuantity(catalog.campaignId, catalog.characterId, entryId, {
            expectedRevision: quantityBaseline.revision, quantity: quantityValidation.value as JsonNumber,
          }))
          : await api.putCharacterEntryQuantity(catalog.campaignId, catalog.characterId, entryId, {
            expectedRevision: quantityBaseline.revision, quantity: quantityValidation.value as JsonNumber,
          }));
        if (!mountedRef.current) return false;
        entryRef.current = updated;
        setEntry(updated);
        const nextBaseline = { value: updated.record.quantity, revision: updated.record.metadataRevision };
        quantityBaselineRef.current = nextBaseline;
        setQuantityBaseline(nextBaseline);
        setQuantityRaw(characterQuantityToRaw(updated.record.quantity));
        quantityConfirmed = true;
        if (!attributesWereDirty) {
          setAttributesBaseline({ values: updated.explicitAttributes, revision: updated.localContentRevision });
          setAttributesDraft(updated.explicitAttributes);
          setAttributesEditorGeneration(value => value + 1);
        }
        catalog.upsert(updated);
        setStatus('Количество сохранено.');
      }

      if (attributesWereDirty && mountedRef.current) {
        if (!supportsCharacterAttributes(entry.definition)) {
          setStatus(quantityWasDirty
            ? 'Количество сохранено. Личные характеристики недоступны для этого типа предмета; черновик характеристик не отправлен.'
            : 'Личные характеристики недоступны для этого типа предмета; черновик характеристик не отправлен.');
          return false;
        }
        if (!canWriteRef.current) {
          setStatus(quantityWasDirty
            ? 'Количество сохранено. Запись характеристик остановлена, так как право доступа изменилось.'
            : 'Запись характеристик остановлена, так как право доступа изменилось.');
          return false;
        }
        activeDomain = 'attributes';
        const updated = await catalog.runWrite(() => api.putCharacterEntryAttributes(
          catalog.campaignId,
          catalog.kind,
          catalog.characterId,
          entryId,
          { expectedRevision: attributesBaseline.revision, attributes: attributesDraft },
        ));
        if (!mountedRef.current) return false;
        entryRef.current = updated;
        setEntry(updated);
        setAttributesBaseline({ values: updated.explicitAttributes, revision: updated.localContentRevision });
        setAttributesDraft(updated.explicitAttributes);
        setAttributesEditorGeneration(value => value + 1);
        const nextBaseline = { value: updated.record.quantity, revision: updated.record.metadataRevision };
        quantityBaselineRef.current = nextBaseline;
        setQuantityBaseline(nextBaseline);
        setQuantityRaw(characterQuantityToRaw(updated.record.quantity));
        catalog.upsert(updated);
        setStatus(quantityWasDirty ? 'Изменения сохранены.' : 'Характеристики сохранены.');
      }
      if (chanceWasDirty && !await saveChance(true)) {
        if (quantityConfirmed) setStatus('Количество сохранено. Шанс не подтверждён; черновик оставлен.');
        return false;
      }
      if (mountedRef.current) {
        setEditing(false);
        const confirmedEntry = entryRef.current;
        if (onConfirmed && confirmedEntry?.record.id === entryId
          && confirmedEntry.record.campaignId === catalog.campaignId
          && confirmedEntry.record.characterId === catalog.characterId
          && confirmedEntry.definition.kind === catalog.kind) onConfirmed(confirmedEntry);
      }
      return true;
    } catch (error) {
      if (!mountedRef.current) return false;
      setFailure(error);
      if (quantityConfirmed) setStatus('Количество сохранено. Характеристики сохранить не удалось; черновик остался.');
      const statusCode = (error as { status?: number })?.status;
      if (statusCode === 403) {
        setFailureDomain(activeDomain);
        catalog.reportAccessFailure(error);
      } else if (statusCode === 404) markMissing();
      else {
        setFailureDomain(activeDomain);
        if (isRecoverableWriteFailure(error)) setBlockedDomains(current => new Set(current).add(activeDomain));
      }
      return false;
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
      notifyIdle();
    }
  };
  saveRef.current = save;

  useEffect(() => {
    if (catalog.resourceKind !== 'bestiary') return;
    return bestiary?.registerEditor(catalog.characterId, {
      hasDraft: () => dirtyRef.current || invalidRef.current || writeBlockedRef.current || missingDraftRef.current
        || busyRef.current || chanceBusyRef.current || recoveryBusyRef.current,
      waitForIdle: async () => {
        if (busyRef.current || chanceBusyRef.current || recoveryBusyRef.current) {
          await new Promise<void>(resolve => idleWaiters.current.push(resolve));
        }
      },
      save: () => saveRef.current(),
      focusProblem: () => document.getElementById(`${entryId}-chance`)?.focus(),
    }, directoryEditorOwner);
  }, [bestiary, catalog.characterId, catalog.resourceKind, directoryEditorOwner, entryId]);

  const readRecovery = async (domain: Domain) => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    recoveryBusyRef.current = true;
    setRecovering(true);
    setFailure(undefined);
    setFailureDomain(undefined);
    setRecoverySnapshots(current => {
      const next = { ...current };
      delete next[domain];
      return next;
    });
    try {
      const result = await readSnapshot();
      if (!mountedRef.current) return;
      if (!result.ok) {
        if (result.source === 'entry' && (result.error as { status?: number })?.status === 404) markMissing();
        else {
          if ((result.error as { status?: number })?.status === 403
            || result.source === 'schema' && (result.error as { status?: number })?.status === 404) catalog.reportAccessFailure(result.error);
          setFailure(result.error);
        }
        return;
      }
      setRecoverySnapshots(current => ({ ...current, [domain]: result.snapshot }));
      catalog.upsert(result.snapshot.entry);
    } finally {
      recoveryBusyRef.current = false;
      if (mountedRef.current) setRecovering(false);
      notifyIdle();
    }
  };

  const applyRecovery = (domain: Domain, action: 'accept' | 'keep', snapshot: EntrySnapshot) => {
    if (
      !mountedRef.current
      || busyRef.current
      || recoveryBusyRef.current
      || !canWriteRef.current
      || !blockedDomainsRef.current.has(domain)
      || snapshot.entry.record.id !== entryId
    ) return;
    entryRef.current = snapshot.entry;
    setEntry(snapshot.entry);
    setDefinitions(snapshot.definitions);
    if (domain === 'quantity') {
      const nextBaseline = { value: snapshot.entry.record.quantity, revision: snapshot.entry.record.metadataRevision };
      quantityBaselineRef.current = nextBaseline;
      setQuantityBaseline(nextBaseline);
      if (action === 'accept') setQuantityRaw(characterQuantityToRaw(snapshot.entry.record.quantity));
      if (!attributesDirtyRef.current && !attributesInvalid) {
        setAttributesBaseline({ values: snapshot.entry.explicitAttributes, revision: snapshot.entry.localContentRevision });
        setAttributesDraft(snapshot.entry.explicitAttributes);
        setAttributesEditorGeneration(value => value + 1);
      }
    } else if (domain === 'chance') {
      const nextBaseline = { value: snapshot.entry.record.quantity, revision: snapshot.entry.record.metadataRevision };
      quantityBaselineRef.current = nextBaseline;
      setQuantityBaseline(nextBaseline);
      if (action === 'accept') setChanceRaw(chanceToRaw(snapshot.entry.chance));
      if (!quantityDirtyRef.current) setQuantityRaw(characterQuantityToRaw(snapshot.entry.record.quantity));
    } else {
      setAttributesBaseline({ values: snapshot.entry.explicitAttributes, revision: snapshot.entry.localContentRevision });
      if (action === 'accept') {
        setAttributesDraft(snapshot.entry.explicitAttributes);
        setAttributesInvalid(false);
        setAttributesEditorGeneration(value => value + 1);
      }
      if (!quantityDirtyRef.current) {
        const nextBaseline = { value: snapshot.entry.record.quantity, revision: snapshot.entry.record.metadataRevision };
        quantityBaselineRef.current = nextBaseline;
        setQuantityBaseline(nextBaseline);
        setQuantityRaw(characterQuantityToRaw(snapshot.entry.record.quantity));
      }
    }
    setBlockedDomains(current => {
      const next = new Set(current);
      next.delete(domain);
      return next;
    });
    setRecoverySnapshots(current => {
      const next = { ...current };
      delete next[domain];
      return next;
    });
    setFailure(undefined);
    setFailureDomain(undefined);
    setMissingDraft(false);
    setStatus(action === 'accept'
      ? `Использованы актуальные значения: ${domain === 'quantity' ? 'количества' : domain === 'chance' ? 'шанса' : 'характеристик'}.`
      : 'Черновик оставлен. Для сохранения нажмите «Сохранить изменения».');
    catalog.upsert(snapshot.entry);
  };
  const resolveRecovery = (domain: Domain, action: 'accept' | 'keep') => {
    const snapshot = recoverySnapshots[domain];
    if (!snapshot || !blockedDomains.has(domain)) return;
    if (action === 'keep') { applyRecovery(domain, action, snapshot); return; }
    confirmation.confirm({
      title: 'Принять актуальные значения?',
      message: `Заменить черновик ${domain === 'quantity' ? 'количества' : domain === 'chance' ? 'шанса' : 'характеристик'} актуальными значениями?`,
      confirmLabel: 'Принять значения',
      onConfirm: () => {
        const current = recoverySnapshotsRef.current[domain];
        const usesMetadataRevision = domain === 'quantity' || domain === 'chance';
        const targetRevision = usesMetadataRevision ? snapshot.entry.record.metadataRevision : snapshot.entry.localContentRevision;
        const currentRevision = usesMetadataRevision ? current?.entry.record.metadataRevision : current?.entry.localContentRevision;
        if (
          !current
          || current.entry.record.id !== snapshot.entry.record.id
          || String(currentRevision) !== String(targetRevision)
          || !mountedRef.current
          || !canWriteRef.current
          || busyRef.current
          || recoveryBusyRef.current
          || !blockedDomainsRef.current.has(domain)
        ) return;
        applyRecovery(domain, action, snapshot);
      },
    });
  };

  const recoverDelete = async () => {
    if (busyRef.current || recoveryBusyRef.current || recovering) return;
    recoveryBusyRef.current = true;
    setRecovering(true);
    setFailure(undefined);
    setFailureDomain(undefined);
    setStatus('');
    try {
      const result = await readSnapshot();
      if (!mountedRef.current) return;
      if (!result.ok) {
        if (result.source === 'entry' && (result.error as { status?: number })?.status === 404) {
          catalog.remove(entryId);
          entryRef.current = undefined;
          closeOccurrence();
        }
        else {
          if ((result.error as { status?: number })?.status === 403
            || result.source === 'schema' && (result.error as { status?: number })?.status === 404) catalog.reportAccessFailure(result.error);
          setFailure(result.error);
          setFailureDomain('delete');
        }
        return;
      }
      acceptEntrySnapshot(result.snapshot);
      setDeleteBlocked(false);
      setStatus('Запись не удалена. Проверьте её данные и подтвердите удаление ещё раз.');
    } finally {
      recoveryBusyRef.current = false;
      if (mountedRef.current) setRecovering(false);
      notifyIdle();
    }
  };

  const openDeleteConfirmation = () => {
    const baseline = quantityBaselineRef.current;
    const currentEntry = entryRef.current;
    if (busyRef.current || recoveryBusyRef.current) return;
    if (readOnly || !currentEntry || !baseline || !catalog.canWrite || dirty || invalid || controlsDisabled || deleteBlocked) return;
    setPendingDelete({
      scope: deleteScope,
      entryId,
      campaignId: catalog.campaignId,
      characterId: catalog.characterId,
      kind: catalog.kind,
      revision: baseline.revision,
      warning: 'Удалить личную запись? Предмет или навык в каталоге останется.',
    });
  };

  const deleteEntry = async (target: NonNullable<typeof pendingDelete>) => {
    const baseline = quantityBaselineRef.current;
    const currentEntry = entryRef.current;
    if (
      busyRef.current
      || recoveryBusyRef.current
      || !mountedRef.current
      || readOnly
      || !currentEntry
      || !baseline
      || !canWriteRef.current
      || dirty
      || invalid
      || controlsDisabled
      || deleteBlocked
      || target.scope !== deleteScope
      || target.entryId !== entryId
      || target.campaignId !== catalog.campaignId
      || target.characterId !== catalog.characterId
      || target.kind !== catalog.kind
      || currentEntry.record.id !== target.entryId
      || String(currentEntry.record.metadataRevision) !== String(target.revision)
      || String(baseline.revision) !== String(target.revision)
    ) return;
    busyRef.current = true;
    setDeleting(true);
    setFailure(undefined);
    setFailureDomain(undefined);
    try {
      await catalog.runWrite(() => catalog.resourceKind === 'bestiary'
        ? api.deleteBestiaryCreatureChoice(target.campaignId, target.characterId, target.kind, target.entryId, target.revision)
        : api.deleteCharacterEntry(target.campaignId, target.kind, target.characterId, target.entryId, target.revision));
      if (!mountedRef.current) return;
      catalog.remove(entryId);
      entryRef.current = undefined;
      closeOccurrence();
    } catch (error) {
      if (!mountedRef.current) return;
      const statusCode = (error as { status?: number })?.status;
      if (statusCode === 403) {
        catalog.reportAccessFailure(error);
        setFailure(error);
        setFailureDomain('delete');
      } else if (statusCode === 404) {
        markMissing();
      } else {
        setFailure(error);
        setFailureDomain('delete');
        if (isRecoverableWriteFailure(error)) setDeleteBlocked(true);
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setDeleting(false);
      if (linkedHost) notifyIdle();
    }
  };

  const confirmDeleteEntry = () => {
    const target = pendingDelete;
    const baseline = quantityBaselineRef.current;
    const currentEntry = entryRef.current;
    if (
      !target
      || !mountedRef.current
      || target.scope !== deleteScope
      || target.entryId !== entryId
      || target.campaignId !== catalog.campaignId
      || target.characterId !== catalog.characterId
      || target.kind !== catalog.kind
      || !currentEntry
      || currentEntry.record.id !== target.entryId
      || !baseline
      || String(currentEntry.record.metadataRevision) !== String(target.revision)
      || String(baseline.revision) !== String(target.revision)
      || readOnly
      || !canWriteRef.current
      || dirty
      || invalid
      || controlsDisabled
      || deleteBlocked
      || busyRef.current
      || recoveryBusyRef.current
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void deleteEntry(target);
  };

  const finishCancelEditing = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering || deleting || writeBlocked) return;
    if (quantityBaseline) setQuantityRaw(characterQuantityToRaw(quantityBaseline.value));
    if (catalog.resourceKind === 'bestiary') setChanceRaw(chanceToRaw(entryRef.current?.chance));
    if (attributesBaseline) setAttributesDraft(attributesBaseline.values);
    setAttributesInvalid(false);
    setAttributesEditorGeneration(value => value + 1);
    setFailure(undefined);
    setFailureDomain(undefined);
    setStatus('');
    setEditing(false);
  };
  const cancelEditing = () => {
    if (busyRef.current || recoveryBusyRef.current || recovering || deleting || writeBlocked) return;
    if (!dirty && !invalid) { finishCancelEditing(); return; }
    confirmation.confirm({ title: 'Отменить изменения записи?', message: 'Отменить несохранённые изменения?', confirmLabel: 'Отменить изменения', onConfirm: finishCancelEditing });
  };

  const definition = entry?.definition;
  const userId = Number(auth.userId);
  const isDefinitionOwner = Boolean(definition && definition.creatorUserId !== null && definition.creatorUserId === userId);
  const canEditDefinition = !definitionPermissionsPending && (canAdminDefinition || isDefinitionOwner);
  const canOpenDefinition = catalog.resourceKind === 'character'
    ? Boolean(catalog.canRead && !loading && !readError && !notFound && entry && !editing)
    : Boolean(!preview && catalog.canRead && !loading && !readError && !notFound && entry && !editing && canEditDefinition && !dirty && !invalid && !busy && !recovering && !deleting
      && blockedDomains.size === 0 && !deleteBlocked && !missingDraft);
  const subtitle = definition
    ? `${definition.kind === 'Item' ? 'Предмет' : 'Навык'}${characterName ? ` · У персонажа «${characterName}»` : ''}`
    : undefined;
  const characterSubtitle = catalog.canRead && !notFound ? subtitle : undefined;
  const header = catalog.canRead && !notFound ? definition?.name ?? 'Личная запись' : 'Личная запись';
  const visible = catalog.canRead && !notFound;
  const visibleCharacterEntry = catalog.resourceKind === 'character' && !loading && !readError && !notFound && entry && visible
    ? entry
    : undefined;
  const characterTitle: ReadObjectSummaryField = { mode: 'read', value: visibleCharacterEntry?.definition.name ?? 'Личная запись' };
  const visibleCharacterSubtitle = visibleCharacterEntry ? characterSubtitle : undefined;
  const requestExit = (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    void reason;
    const needsConfirmation = exitStateRef.current.dirty || exitStateRef.current.invalid
      || exitStateRef.current.blockedDomains.size > 0 || exitStateRef.current.deleteBlocked || exitStateRef.current.missingDraft;
    const isDirty = () => exitStateRef.current.dirty || exitStateRef.current.invalid
      || exitStateRef.current.blockedDomains.size > 0 || exitStateRef.current.deleteBlocked || exitStateRef.current.missingDraft;
    return requestGuardedPageExit(confirmation, {
      isCurrent: () => mountedRef.current && liveTarget.current === targetKey,
      canLeave: () => !busyRef.current && !recoveryBusyRef.current && !definitionDialogOpenRef.current,
      isDirty,
      decision: {
        title: 'Закрыть запись персонажа?',
        message: 'Есть несохранённые изменения или незавершённое восстановление. Закрыть и потерять их?',
        confirmLabel: 'Закрыть без сохранения',
      },
      leave: () => {
        if (needsConfirmation && !isDirty()) return false;
        onCloseRef.current();
        return true;
      },
    });
  };

  const state = {
    entry, definitions, quantityRaw, chanceRaw, chanceBusy, attributesDraft, attributesInvalid,
    loading, readError, notFound, missingDraft, busy, recovering, deleting, failure,
    failureDomain, status, statusEvent, blockedDomains, recoverySnapshots, deleteBlocked,
    pendingDelete, editing, definitionDialogOpen, dirty, invalid, writeBlocked,
    quantityEditable, quantityDirty, chanceDirty, chanceValid, controlsDisabled,
    supportsLocalAttributes, lockedOccurrenceIds, visible, canOpenDefinition, subtitle, header,
  };
  const commands = {
    save, loadInitial, setChanceRaw, saveChance, setQuantityRaw, setAttributesDraft,
    setAttributesInvalid, cancelEditing, openDeleteConfirmation, setEditing,
    recoverDelete, resolveRecovery, confirmDeleteEntry, setDefinitionDialogOpen,
  };
  const footer = (reportResult: (entry: CharacterCatalogEntryEnvelope) => boolean, exit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => catalog.resourceKind === 'character'
    ? !editing && <div className={styles.footer}>
      <ActionRow className={styles.footerActions} justify="end">
        <Button type="button" variant="secondary" disabled={busy || recovering || deleting} onClick={() => { void exit('close'); }}>Закрыть</Button>
      </ActionRow>
    </div>
    : <div className={styles.footer}>
      <div className={styles.footerLeft}>
        {!loading && !readError && !notFound && entry && !editing && catalog.canWrite && !readOnly && <Button type="button" variant="secondary" disabled={controlsDisabled || dirty || invalid || blockedDomains.size > 0 || deleteBlocked} onClick={openDeleteConfirmation}>Убрать у персонажа</Button>}
        {canOpenDefinition && <Button type="button" variant="secondary" onClick={() => { definitionChangedRef.current = false; setDefinitionDialogOpen(true); }}>{audience === 'gm' ? `Изменить ${definition?.kind === 'Skill' ? 'навык' : 'предмет'} в каталоге` : `Изменить мой ${definition?.kind === 'Skill' ? 'навык' : 'предмет'}`}</Button>}
      </div>
      <ActionRow className={styles.footerActions} justify="end">
        {!loading && !readError && !notFound && entry && editing
          ? <>
            <Button type="button" variant="secondary" disabled={busy || recovering || deleting || writeBlocked} onClick={cancelEditing}>Отменить изменения</Button>
            {catalog.canWrite && !readOnly && <Button type="button" disabled={controlsDisabled || !dirty} onClick={() => void save(entry => reportResult(entry))}>{busy ? 'Сохранение…' : 'Сохранить изменения'}</Button>}
          </>
          : <>
            <Button type="button" variant="secondary" disabled={busy || recovering || deleting} onClick={() => { void exit('close'); }}>Закрыть</Button>
            {!loading && !readError && !notFound && entry && catalog.canWrite && !catalog.permissionsPending && !readOnly && <Button type="button" onClick={() => setEditing(true)}>Изменить</Button>}
          </>}
      </ActionRow>
    </div>;
  const page = {
     descriptor: { key: targetKey, title: catalog.resourceKind === 'character' ? characterTitle.value : entry?.definition.name ?? 'Личная запись' },
    state,
    commands,
    requestExit: linkedHost
      ? (reason: CampaignPageExitReason) => linkedHost.requestExit(reason, () =>
        !busyRef.current && !recoveryBusyRef.current && !chanceBusyRef.current
        && !definitionDialogOpenRef.current && !pendingDelete && !confirmation.pending)
      : requestExit,
    isCurrent: () => mountedRef.current && liveTarget.current === targetKey && (!linkedHost || linkedHost.isCurrent()),
    resultless: false as const,
    continuation: (result: CharacterCatalogEntryEnvelope) => onCompletedRef.current?.(result),
    isResultValid: (result: CharacterCatalogEntryEnvelope) => result.record.id === entryId
      && result.record.campaignId === catalog.campaignId && result.record.characterId === catalog.characterId
      && result.definition.kind === catalog.kind,
    completionKey: (result: CharacterCatalogEntryEnvelope) => `${result.record.id}:${result.record.metadataRevision}:${result.localContentRevision}`,
    bindBody: ({ state: { entry, definitions, quantityRaw, chanceRaw, chanceBusy, attributesDraft, attributesInvalid, loading, readError, notFound, missingDraft, busy, recovering, deleting, failure, failureDomain, status, statusEvent, blockedDomains, recoverySnapshots, deleteBlocked, pendingDelete, editing, definitionDialogOpen, dirty, invalid, writeBlocked, quantityEditable, quantityDirty, chanceDirty, chanceValid, controlsDisabled, supportsLocalAttributes, lockedOccurrenceIds, visible, canOpenDefinition }, commands: { loadInitial, setChanceRaw, saveChance, setQuantityRaw, setAttributesDraft, setAttributesInvalid, cancelEditing, openDeleteConfirmation, setEditing, recoverDelete, resolveRecovery, confirmDeleteEntry, setDefinitionDialogOpen }, reportResult }) => {
    const openDefinition = () => {
      if (linkedHost) {
        if (entry && linkedHost.isCurrent()) linkedHost.openDefinition(entry);
        return;
      }
      definitionChangedRef.current = false;
      setDefinitionDialogOpen(true);
    };
    const characterTools: Tool[] = [];
    if (catalog.resourceKind === 'character') {
      if (canOpenDefinition) characterTools.push({
        id: 'open-catalog-definition',
        icon: 'view',
        label: 'Открыть определение',
        onClick: openDefinition,
      });
      if (!editing && entry && catalog.canWrite && !catalog.permissionsPending && !readOnly) {
        characterTools.push(EditTool(() => setEditing(true)));
        characterTools.push(DeleteTool(openDeleteConfirmation, {
          label: 'Убрать у персонажа',
          disabled: controlsDisabled || dirty || invalid || blockedDomains.size > 0 || deleteBlocked,
        }));
      }
      if (editing) {
        if (catalog.canWrite && !readOnly) {
          characterTools.push(SaveTool(() => void save(updated => reportResult(updated)), {
            label: 'Сохранить изменения',
            disabled: controlsDisabled || !dirty,
            busy,
          }));
        }
        characterTools.push(CancelTool(cancelEditing, {
          label: 'Отменить изменения',
          disabled: busy || recovering || deleting || writeBlocked,
        }));
      }
    }
    const characterDocument = visibleCharacterEntry
      ? characterOccurrenceDocument(visibleCharacterEntry, definitions, editing, supportsLocalAttributes, characterTools, characterTitle)
      : undefined;
    const beforeDocument = <>
      {loading && <StatePanel kind="loading">Загрузка личной записи…</StatePanel>}
      {!loading && Boolean(readError) && <>
        <ApiError error={readError} />
        <Button type="button" disabled={loading} onClick={() => void loadInitial()}>Повторить чтение</Button>
      </>}
      {!loading && notFound && <>
        <p role="status">Личная запись удалена или больше недоступна. Остальные записи персонажа не затронуты.</p>
        {missingDraft && <p role="alert">Черновик относится к отсутствующей записи и не может быть сохранён.</p>}
      </>}
    </>;
    const characterFields = <>
      {editing && entry?.definition.kind === 'Item' && <section className={styles.section}>
        <CharacterQuantityInput
          metadata={entry.definition}
          raw={quantityRaw}
          onRawChange={setQuantityRaw}
          required
          readOnly={!quantityEditable || readOnly || !catalog.canWrite}
          disabled={controlsDisabled}
          serverError={failureDomain === 'quantity' ? failure : undefined}
        />
      </section>}
      {editing && supportsLocalAttributes && entry && <section className={styles.section}>
        <h3>Характеристики</h3>
        <CharacterCatalogAttributes
          key={attributesEditorGeneration}
          definitions={definitions}
          sourceValues={entry.effectiveAttributes}
          values={attributesDraft}
          savedValues={attributesBaseline?.values ?? []}
          effectiveValues={entry.effectiveAttributes}
          lockedOccurrenceIds={lockedOccurrenceIds}
          readOnly={readOnly || !catalog.canWrite}
          disabled={controlsDisabled}
          onChange={setAttributesDraft}
          onValidityChange={setAttributesInvalid}
        />
      </section>}
    </>;
    const otherResourceContent = !loading && !readError && !notFound && entry && visible && catalog.resourceKind !== 'character'
      ? <div ref={contentRef} className={styles.content}>
        <p className={styles.description}>{entry.definitionDescription || 'Описание отсутствует.'}</p>
        {catalog.resourceKind === 'bestiary' && <section className={styles.section}>
          <Field label="Вероятность включения (%)" htmlFor={`${entryId}-chance`} getError={() => chanceDirty && !chanceValid ? 'Укажите процент от 0 до 100.' : undefined}>
            {props => <Input ref={chanceInputRef} variant="single-line" id={`${entryId}-chance`} type="number" min="0" max="100" step="any" value={chanceRaw} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={!editing || readOnly || !catalog.canWrite || chanceBusy || busy} onChange={event => setChanceRaw(event.target.value)} />}
          </Field>
          <p>Пустое значение означает гарантированное включение.</p>
          {editing && <Button type="button" disabled={!chanceDirty || controlsDisabled || chanceBusy || busy} busy={chanceBusy} onClick={() => void saveChance()}>Сохранить шанс</Button>}
        </section>}
        {entry.definition.kind === 'Item' && <section className={styles.section}>
          <CharacterQuantityInput
            metadata={entry.definition}
            raw={quantityRaw}
            onRawChange={setQuantityRaw}
            required
            readOnly={!editing || !quantityEditable || readOnly || !catalog.canWrite}
            disabled={editing && controlsDisabled}
            serverError={failureDomain === 'quantity' ? failure : undefined}
          />
        </section>}
        <section className={styles.section}>
          <h3>Характеристики</h3>
          {supportsLocalAttributes ? <CharacterCatalogAttributes
            key={attributesEditorGeneration}
            definitions={definitions}
            sourceValues={entry.effectiveAttributes}
            values={editing ? attributesDraft : entry.explicitAttributes}
            savedValues={editing ? attributesBaseline?.values ?? [] : entry.explicitAttributes}
            effectiveValues={entry.effectiveAttributes}
            lockedOccurrenceIds={lockedOccurrenceIds}
            readOnly={!editing || readOnly || !catalog.canWrite}
            disabled={editing && controlsDisabled}
            onChange={setAttributesDraft}
            onValidityChange={setAttributesInvalid}
          /> : <CatalogAttributeReadout definitions={definitions} values={entry.effectiveAttributes} />}
        </section>
      </div>
      : null;
    const afterDocument = <>
      {failure instanceof CampaignApiError && failure.status === 400 && failure.problem.code === 'stack_state_not_supported'
        ? <Notification kind="error" eventKey={failure}>Личные характеристики доступны только для навыков и предметов с количеством «Единичный».</Notification>
        : Boolean(failure) && !status && <ApiError error={failure} context="edit-write" />}
      {status && <Notification kind={failure ? 'warning' : 'info'} eventKey={`character-entry:${entryId}:${statusEvent}`}>{status}</Notification>}


      {deleteBlocked && !readOnly && <section>
        <h3>Проверка удаления</h3>
        <p>Удаление не будет повторено автоматически. Перечитайте запись; если она существует, удаление потребует нового явного подтверждения.</p>
        <Button type="button" disabled={recovering || busy || !catalog.canRead} onClick={() => void recoverDelete()}>Проверить запись</Button>
      </section>}

      {!loading && !readError && !notFound && !entry && !catalog.canRead && <StatePanel kind="error">Доступ к личной записи недоступен.</StatePanel>}
    {definitionDialogOpen && definition && <CatalogDefinitionDialog
      campaignId={catalog.campaignId}
      entryId={definition.id}
      initialMode={catalog.resourceKind === 'character' ? 'view' : 'edit'}
      initialKind={definition.kind}
      sheetFocusStyle
      canAdmin={canAdminDefinition}
      audience={audience}
      permissionsPending={definitionPermissionsPending}
      onSaved={(_metadata, _content, operationKey) => {
        if (catalog.resourceKind !== 'character' || !operationKey?.startsWith('recovery:')) definitionChangedRef.current = true;
      }}
      onForbidden={onDefinitionForbidden}
      onClose={() => {
        setDefinitionDialogOpen(false);
        if (definitionChangedRef.current) {
          definitionChangedRef.current = false;
          void loadInitial();
        }
      }}
    />}
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.scope === deleteScope)}
      decisionIdentity={pendingDelete}
      title="Удалить личную запись?"
      confirmLabel="Убрать у персонажа"
      disabled={deleting}
      onConfirm={confirmDeleteEntry}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
    {confirmation.dialog}
    </>;
    if (catalog.resourceKind === 'character') return <DocumentPage
      title={characterDocument?.summary.title ?? characterTitle}
      subtitle={characterDocument ? visibleCharacterSubtitle : undefined}
      document={characterDocument}
      fields={characterDocument ? { ref: contentRef, className: styles.content, after: characterFields } : undefined}
      beforeDocument={beforeDocument}
      renderHost={linkedHost?.renderDocumentHost}
      closeDisabled={busy || recovering || deleting || definitionDialogOpen || Boolean(pendingDelete) || confirmation.pending}
    >
      {afterDocument}
    </DocumentPage>;
    return <>
      {beforeDocument}
      {otherResourceContent}
      {afterDocument}
    </>;
  },
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CharacterCatalogEntryEnvelope>, 'instance'>;
  if (linkedHost) {
    const linkedPage = { ...page, instance: linkedHost.instance };
    return <CampaignPageBinding page={linkedPage} />;
  }
  return <CampaignModalPage
    page={page}
    isOpen
    openingKey={targetKey}
    title={catalog.resourceKind === 'character' ? characterTitle.value : header}
    showTitle={catalog.resourceKind !== 'character'}
    subtitle={catalog.resourceKind === 'character' ? undefined : subtitle}
    size="wide"
    dismissDisabled={busy || recovering || deleting || definitionDialogOpen || Boolean(pendingDelete) || confirmation.pending}
    footer={footer}
  />;
};

export default CharacterCatalogEntryDialog;
