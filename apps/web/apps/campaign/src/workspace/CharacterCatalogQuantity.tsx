import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, DataTableActions, DataTableNote, DataTableStack, FieldFeedback, IconButton } from './CampaignSheetUI';
import { SheetInput as Input } from './CharacterSheetControls';
import { compareNumber } from 'lossless-json';
import Decimal from 'decimal.js';
import type { JsonNumber } from './types';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import { CampaignApiError } from './api';
import { characterEntryFromBestiaryChoice, useCharacterCatalog } from './CharacterCatalogContext';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { characterQuantityToRaw, validateCharacterQuantity } from './characterCatalogModel';
import type { CharacterQuantityIssue } from './characterCatalogModel';
import { ApiError } from './Feedback';
import EditableValue from './EditableValue';
import styles from './CharacterCatalogQuantity.module.css';

export type CharacterCatalogQuantityProps = {
  entry: CharacterCatalogEntryEnvelope;
  readOnly?: boolean;
  preview?: boolean;
  presentation?: 'table' | 'card';
  onStateChange: (id: string, active: boolean) => void;
  onSaved?: (updated: CharacterCatalogEntryEnvelope) => void;
};

const issueMessages: Record<CharacterQuantityIssue, string> = {
  required: 'Введите число.',
  invalid_number: 'Введите число.',
  whole_required: 'Нужно целое число.',
  negative_not_allowed: 'Отрицательное запрещено.',
  invalid_definition: 'Формат количества недоступен.',
};

const canEditPolicy = (entry: CharacterCatalogEntryEnvelope) => entry.definition.kind === 'Item'
  && (entry.definition.quantityUnit === 'Whole' || entry.definition.quantityUnit === 'Fractional');

const quantityDisplay = (entry: CharacterCatalogEntryEnvelope) => {
  const raw = characterQuantityToRaw(entry.record.quantity);
  if (entry.definition.quantityUnit !== 'Whole' || !raw) return raw;
  const decimal = new Decimal(raw);
  return decimal.isInteger() ? decimal.toFixed(0) : raw;
};

const CharacterCatalogQuantity: React.FC<CharacterCatalogQuantityProps> = ({ entry, readOnly = false, preview = false, presentation = 'table', onStateChange, onSaved }) => {
  const catalog = useCharacterCatalog();
  const bestiary = useBestiaryDirectory();
  const { api, sessionKey } = useWorkspace();
  const id = useId();
  const editorRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const blockedRef = useRef(false);
  const armedRef = useRef(false);
  const baselineRef = useRef<CharacterCatalogEntryEnvelope | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryEntry, setRecoveryEntry] = useState<CharacterCatalogEntryEnvelope>();
  const [recoveryError, setRecoveryError] = useState<unknown>();
  const [failure, setFailure] = useState<unknown>();
  const [unavailable, setUnavailable] = useState(false);
  const editingRef = useRef(editing);
  const rawRef = useRef(raw);
  const idleWaiters = useRef<(() => void)[]>([]);
  const saveRef = useRef<(nextRaw?: string) => Promise<void>>(async () => {});
  editingRef.current = editing;
  rawRef.current = raw;
  const writable = catalog.canWrite && !catalog.permissionsPending && !readOnly && !preview;
  const policyEntry = baselineRef.current ?? entry;
  const draftRaw = editing ? raw : characterQuantityToRaw(entry.record.quantity);
  const valid = validateCharacterQuantity(draftRaw, {
    kind: 'Item',
    quantityUnit: policyEntry.definition.quantityUnit,
    allowNegative: policyEntry.definition.allowNegative,
  });
  const baselineRaw = characterQuantityToRaw(baselineRef.current?.record.quantity);
  const quantityDirty = Boolean(editing && baselineRef.current && (valid.issue || valid.value === undefined
    ? draftRaw !== baselineRaw
    : valid.value === null
      ? baselineRef.current.record.quantity !== null
      : baselineRef.current.record.quantity === null
        || compareNumber(String(valid.value), String(baselineRef.current.record.quantity)) !== 0));
  const active = quantityDirty || busy || blocked;
  const owner = `character-catalog-quantity-${sessionKey}-${catalog.campaignId}-${catalog.characterId}-${entry.record.id}-${id}`;
  const statusId = `${id}-quantity-status`;

  useDirtyDraft(owner, active);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onStateChange(entry.record.id, false);
    };
  }, [entry.record.id, onStateChange]);

  useEffect(() => {
    onStateChange(entry.record.id, active);
  }, [entry.record.id, active, onStateChange]);

  const begin = (initialRaw = quantityDisplay(entry)) => {
    if (!writable || !canEditPolicy(entry) || baselineRef.current) return;
    baselineRef.current = entry;
    setRaw(initialRaw);
    setFailure(undefined);
    setRecoveryError(undefined);
    setRecoveryEntry(undefined);
    setUnavailable(false);
    setEditing(true);
    armedRef.current = true;
  };

  const cancel = () => {
    if (busyRef.current || blockedRef.current && !unavailable) return;
    setEditing(false);
    setBlocked(false);
    blockedRef.current = false;
    setFailure(undefined);
    setRecoveryError(undefined);
    setRecoveryEntry(undefined);
    setUnavailable(false);
    baselineRef.current = undefined;
  };

  const unchanged = () => {
    const baseline = baselineRef.current;
    if (!baseline || valid.issue || valid.value === undefined) return false;
    if (valid.value === null || baseline.record.quantity === null) return valid.value === baseline.record.quantity;
    return compareNumber(String(valid.value), String(baseline.record.quantity)) === 0;
  };

  const save = async (nextRaw?: string) => {
    const baseline = baselineRef.current;
    if (!baseline || busyRef.current || blockedRef.current || !writable || !canEditPolicy(baseline)) return;
    const saveRaw = nextRaw ?? raw;
    const saveValidation = nextRaw === undefined ? valid : validateCharacterQuantity(saveRaw, {
      kind: 'Item',
      quantityUnit: baseline.definition.quantityUnit,
      allowNegative: baseline.definition.allowNegative,
    });
    const saveDirty = saveValidation.issue || saveValidation.value === undefined
      ? saveRaw !== characterQuantityToRaw(baseline.record.quantity)
      : saveValidation.value === null
        ? baseline.record.quantity !== null
        : baseline.record.quantity === null
          || compareNumber(String(saveValidation.value), String(baseline.record.quantity)) !== 0;
    if (!saveDirty) {
      setEditing(false);
      baselineRef.current = undefined;
      return;
    }
    if (saveValidation.issue || saveValidation.value === undefined || saveValidation.value === null) return;
    if (nextRaw === undefined && unchanged()) {
      setEditing(false);
      baselineRef.current = undefined;
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const updated = await catalog.runWrite(async () => catalog.resourceKind === 'bestiary'
        ? characterEntryFromBestiaryChoice(await api.putBestiaryCreatureChoiceQuantity(catalog.campaignId, catalog.characterId, baseline.record.id, {
          expectedRevision: baseline.record.metadataRevision,
          quantity: saveValidation.value as JsonNumber,
        }))
        : await api.putCharacterEntryQuantity(catalog.campaignId, catalog.characterId, baseline.record.id, {
          expectedRevision: baseline.record.metadataRevision,
          quantity: saveValidation.value as JsonNumber,
        }));
      if (!mountedRef.current) return;
      catalog.upsert(updated);
      onSaved?.(updated);
      baselineRef.current = undefined;
      setEditing(false);
      setFailure(undefined);
    } catch (error) {
      if (!mountedRef.current) return;
      setFailure(error);
      const status = (error as { status?: number })?.status;
      const unknown = error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0) || status === 409 || status === 0;
      if (unknown) {
        blockedRef.current = true;
        setBlocked(true);
      }
      if (status === 404) {
        blockedRef.current = true;
        setBlocked(true);
        setUnavailable(true);
      }
      if (status === 403) catalog.reportAccessFailure(error);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
      idleWaiters.current.splice(0).forEach(resolve => resolve());
    }
  };
  saveRef.current = save;
  useEffect(() => {
    if (catalog.resourceKind !== 'bestiary') return;
    return bestiary?.registerEditor(catalog.characterId, {
      hasDraft: () => {
        const baseline = baselineRef.current;
        if (!baseline) return busyRef.current || blockedRef.current;
        const current = validateCharacterQuantity(rawRef.current, {
          kind: 'Item',
          quantityUnit: baseline.definition.quantityUnit,
          allowNegative: baseline.definition.allowNegative,
        });
        return busyRef.current || blockedRef.current || editingRef.current && (current.issue !== undefined || current.value === undefined
          ? rawRef.current !== characterQuantityToRaw(baseline.record.quantity)
          : current.value === null
            ? baseline.record.quantity !== null
            : baseline.record.quantity === null || compareNumber(String(current.value), String(baseline.record.quantity)) !== 0);
      },
      waitForIdle: async () => { if (busyRef.current) await new Promise<void>(resolve => idleWaiters.current.push(resolve)); },
      save: async () => {
        await saveRef.current();
        return !baselineRef.current && !blockedRef.current;
      },
      focusProblem: () => editorRef.current?.focus(),
    }, `quantity-${catalog.kind}-${entry.record.id}`);
  }, [bestiary, catalog.resourceKind, catalog.characterId, catalog.kind, entry.record.id]);

  const reconcile = async () => {
    if (busyRef.current || recoveryBusy || !blockedRef.current) return;
    busyRef.current = true;
    setRecoveryBusy(true);
    setRecoveryError(undefined);
    setUnavailable(false);
    try {
      const latest = catalog.resourceKind === 'bestiary'
        ? characterEntryFromBestiaryChoice(await api.getBestiaryCreatureChoice(catalog.campaignId, catalog.characterId, 'Item', entry.record.id))
        : await api.getCharacterEntry(catalog.campaignId, 'Item', catalog.characterId, entry.record.id);
      if (!mountedRef.current) return;
      setRecoveryEntry(latest);
    } catch (error) {
      if (!mountedRef.current) return;
      setRecoveryError(error);
      if ((error as { status?: number })?.status === 404) setUnavailable(true);
      if ((error as { status?: number })?.status === 403) catalog.reportAccessFailure(error);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setRecoveryBusy(false);
    }
  };

  const useLatest = () => {
    if (!recoveryEntry || busyRef.current) return;
    catalog.upsert(recoveryEntry);
    baselineRef.current = undefined;
    setRaw(characterQuantityToRaw(recoveryEntry.record.quantity));
    setRecoveryEntry(undefined);
    setBlocked(false);
    blockedRef.current = false;
    setEditing(false);
    setFailure(undefined);
  };

  const keepDraft = () => {
    if (!recoveryEntry || busyRef.current) return;
    catalog.upsert(recoveryEntry);
    baselineRef.current = recoveryEntry;
    setRecoveryEntry(undefined);
    setBlocked(false);
    blockedRef.current = false;
    setFailure(undefined);
    armedRef.current = false;
  };

  const adjust = (delta: -1 | 1) => {
    if (busyRef.current || blockedRef.current || !writable || !canEditPolicy(entry)) return;
    const currentRaw = editing ? raw : characterQuantityToRaw(entry.record.quantity);
    const current = validateCharacterQuantity(currentRaw, {
      kind: 'Item',
      quantityUnit: entry.definition.quantityUnit,
      allowNegative: entry.definition.allowNegative,
    });
    if (current.issue || current.value === undefined || current.value === null) return;
    const nextRaw = new Decimal(String(current.value)).plus(delta).toString();
    if (!entry.definition.allowNegative && new Decimal(nextRaw).isNegative()) return;
    if (!baselineRef.current) baselineRef.current = entry;
    setRaw(nextRaw);
    setEditing(true);
    armedRef.current = true;
    void save(nextRaw);
  };

  const displayed = entry.definition.quantityUnit === 'Single' ? '1' : quantityDisplay(entry) || '—';
  if (!editing && ((!writable && presentation !== 'card') || !canEditPolicy(entry))) return <span>{displayed}</span>;
  const sizingEntry = baselineRef.current ?? entry;
  const sizingDisplay = sizingEntry.definition.quantityUnit === 'Single' ? '1' : quantityDisplay(sizingEntry) || '—';
  const quantitySlotClass = entry.definition.quantityUnit === 'Whole' ? styles.whole
    : entry.definition.quantityUnit === 'Fractional' ? styles.fractional : styles.single;

  const newPolicyCanEdit = canEditPolicy(policyEntry);
  const validationMessage = quantityDirty && valid.issue ? issueMessages[valid.issue] : undefined;
  const operationMessage = validationMessage ? undefined : blocked ? 'Требуется сверка с сервером.' : failure ? failure instanceof CampaignApiError && failure.status === 403 ? 'Право записи недоступно.' : failure instanceof CampaignApiError && failure.status === 404 ? 'Запись недоступна.' : 'Не удалось сохранить количество.' : undefined;

  const input = <EditableValue mode="control" focusStyle touchCue className={`${styles.quantityControl} ${quantitySlotClass}`}>
        <div className={styles.quantityValue}>
          <span className={styles.measure} aria-hidden="true">{presentation === 'card' && editing ? raw || sizingDisplay : sizingDisplay}</span>
          <FieldFeedback getError={() => validationMessage}>{feedback => <Input className={styles.quantityInput} variant={presentation === 'card' ? 'single-line' : 'embedded'} controlSize={presentation === 'card' ? 'compact' : 'default'} ref={feedback.ref} aria-label={`Количество: ${entry.definition.name}`} aria-describedby={[feedback['aria-describedby'], operationMessage ? statusId : undefined].filter(Boolean).join(' ') || undefined} inputMode="decimal" value={editing ? raw : quantityDisplay(entry)} disabled={busy || !writable || !newPolicyCanEdit || blocked} aria-invalid={Boolean(feedback['aria-invalid'] || operationMessage) || undefined} onFocus={() => {
        if (!editing) begin();
        else armedRef.current = true;
      }} onChange={event => {
        if (!editing || !baselineRef.current) begin(event.target.value);
        else setRaw(event.target.value);
        setFailure(undefined);
        armedRef.current = true;
      }} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); void save(); }
        if (event.key === 'Escape' && !blockedRef.current && !busyRef.current) { event.preventDefault(); cancel(); }
      }} onBlur={event => {
        if (event.relatedTarget instanceof Node && editorRef.current?.contains(event.relatedTarget) || blockedRef.current || busyRef.current || !armedRef.current) return;
        if (quantityDirty) void save();
        else {
          setEditing(false);
          baselineRef.current = undefined;
        }
      }} />}</FieldFeedback>
        </div>
      </EditableValue>;

  return <DataTableStack>
    <DataTableActions ref={editorRef} className={`${styles.quantityActions} ${presentation === 'card' ? styles.cardQuantityActions : ''}`} onMouseDown={event => {
      if ((event.target as HTMLElement).closest(presentation === 'card' ? 'button' : 'button[aria-label="Отменить изменение количества"]')) event.preventDefault();
    }}>
      {presentation === 'card' && canEditPolicy(entry) && <Button className={styles.cardQuantityButton} type="button" size="small" variant="ghost" aria-label={`Уменьшить количество: ${entry.definition.name}`} disabled={!writable || busy || blocked || Boolean(validateCharacterQuantity(editing ? raw : characterQuantityToRaw(entry.record.quantity), { kind: 'Item', quantityUnit: entry.definition.quantityUnit, allowNegative: entry.definition.allowNegative }).issue) || (!entry.definition.allowNegative && new Decimal(editing ? raw : characterQuantityToRaw(entry.record.quantity) || '0').isZero())} onClick={() => adjust(-1)}>−</Button>}
      {input}
      {presentation === 'card' && canEditPolicy(entry) && <Button className={styles.cardQuantityButton} type="button" size="small" variant="ghost" aria-label={`Увеличить количество: ${entry.definition.name}`} disabled={!writable || busy || blocked || Boolean(validateCharacterQuantity(editing ? raw : characterQuantityToRaw(entry.record.quantity), { kind: 'Item', quantityUnit: entry.definition.quantityUnit, allowNegative: entry.definition.allowNegative }).issue)} onClick={() => adjust(1)}>+</Button>}
      {presentation !== 'card' && quantityDirty && !blocked
        ? <IconButton icon="close" size="small" variant="secondary" title="Отменить изменение количества" ariaLabel="Отменить изменение количества" disabled={busy} onClick={cancel} />
        : presentation !== 'card' && <span className={styles.cancelSpacer} aria-hidden="true" />}
    </DataTableActions>
    {(busy || operationMessage) && <DataTableNote id={statusId} role="status">{busy ? 'Сохранение…' : operationMessage}</DataTableNote>}
    {!newPolicyCanEdit && <DataTableStack><DataTableNote>Формат количества изменился. Черновик нельзя сохранить.</DataTableNote><DataTableActions><Button type="button" size="small" variant="secondary" disabled={blocked || busy} onClick={cancel}>Отменить черновик</Button></DataTableActions></DataTableStack>}
    {blocked && <DataTableStack>
      {unavailable && <DataTableNote>Запись недоступна; черновик сохранён до отмены.</DataTableNote>}
      {Boolean(recoveryError) && !unavailable && <ApiError error={recoveryError} />}
      {Boolean(recoveryError) && <Button type="button" size="small" variant="secondary" disabled={recoveryBusy} onClick={() => void reconcile()}>Повторить сверку</Button>}
      {!unavailable && !recoveryEntry && !recoveryError && <Button type="button" size="small" variant="secondary" disabled={recoveryBusy} onClick={() => void reconcile()}>{recoveryBusy ? 'Сверка…' : 'Сверить'}</Button>}
      {recoveryEntry && <>
        <DataTableNote>На сервере: {quantityDisplay(recoveryEntry) || '—'}; черновик: {raw || '—'}</DataTableNote>
        <Button type="button" size="small" variant="secondary" onClick={useLatest}>Использовать актуальное</Button>
        <Button type="button" size="small" variant="secondary" onClick={keepDraft}>Оставить черновик</Button>
      </>}
      {unavailable && <Button type="button" size="small" variant="secondary" onClick={cancel}>Отменить черновик</Button>}
    </DataTableStack>}
  </DataTableStack>;
};

export default CharacterCatalogQuantity;
