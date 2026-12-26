import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, IconButton, Input, List, Notification, StatePanel } from './CampaignSheetUI';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import { ApiError } from './Feedback';
import CharacterSheetComposition from './CharacterSheetComposition';
import CharacterStatsTable from './CharacterStatsTable';
import CharacterContent from './CharacterContent';
import CharacterPresentation from './CharacterPresentation';
import { readPages, surfaceContextKeys } from './presentationModel';
import NameField from './NameField';
import { useConfirmation } from './useConfirmation';
import { PresentationCatalogProvider } from './PresentationCatalog';
import CharacterCatalogPanel from './CharacterCatalogPanel';
import { CharacterCatalogScope } from './CharacterCatalogContext';
import { useBestiaryDirectory } from './BestiaryDirectory';
import { runContentWrite } from './runContentWrite';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import InlineValueEditor from './InlineValueEditor';
import { parseFieldValue, validateFieldValue, ValueInput } from './ValueInput';
import { LosslessNumber, compareNumber } from 'lossless-json';
import type { CharacterContentEnvelope, ComputedSheet, CreatureBaseField, CreatureFieldRule, FieldReference, JsonValue, Revision } from './types';
import styles from './CharacterSheet.module.css';

type Props = {
  campaignId: number;
  creatureId: string;
  onTitleResolved?: (title: string) => void;
};

type BestiaryFieldDraft = { mode: 'value' | 'range' | 'unset'; value: string; min: string; max: string };
const rawFromValue = (valueType: CreatureBaseField['valueType'], value: JsonValue) =>
  valueType === 'MultiChoice' && Array.isArray(value) ? value.join('\u001f') : String(value);

type BestiaryFieldRuleEditorProps = {
  field: CreatureBaseField;
  draft: BestiaryFieldDraft;
  display: React.ReactNode;
  label: string;
  disabled: boolean;
  onDraftChange: (patch: Partial<BestiaryFieldDraft>) => void;
  onCommit: () => void;
  onCancel: () => void;
};

const BestiaryFieldRuleEditor: React.FC<BestiaryFieldRuleEditorProps> = ({
  field, draft, display, label, disabled, onDraftChange, onCommit, onCancel,
}) => {
  const typeField = { valueType: field.valueType, options: field.options };
  let valueForInput: JsonValue = field.effectiveValue;
  try { valueForInput = parseFieldValue(typeField, draft.value); } catch {}
  const numeric = field.valueType === 'Integer' || field.valueType === 'Number';
  return <InlineValueEditor display={display} label={label} disabled={disabled} onCommit={onCommit} onCancel={onCancel}
    accessory={numeric && <IconButton icon="edit" size="small" variant="ghost" title={`Диапазон: ${label}`} ariaLabel={`Диапазон: ${label}`} disabled={disabled} onClick={() => onDraftChange({ mode: 'range' })} />}>
      <ValueInput field={typeField} value={valueForInput} label={label} compact
        controlledNumericDraft={numeric ? draft.value : undefined}
        onRawChange={numeric ? value => onDraftChange({ value, mode: 'value' }) : undefined}
        onChange={value => onDraftChange({ value: rawFromValue(field.valueType, value), mode: 'value' })} />
  </InlineValueEditor>;
};

const isInaccessible = (error: unknown) => {
  const status = (error as CampaignApiError | undefined)?.status;
  return status === 403 || status === 404;
};

const BestiaryCreatureSheet: React.FC<Props> = ({ campaignId, creatureId, onTitleResolved }) => {
  const { api, sessionKey } = useWorkspace();
  const bestiaryDirectory = useBestiaryDirectory();
  const confirmation = useConfirmation();
  const [activeTabId, setActiveTabId] = useState('all-stats');
  const scope = `${sessionKey}:${campaignId}:bestiary:${creatureId}`;
  const metadata = useResource(`${scope}:metadata`, () => api.getBestiaryCreature(campaignId, creatureId));
  const sheet = useResource(`${scope}:sheet`, () => api.getBestiaryCreatureSheet(campaignId, creatureId));
  const presentation = useResource(`${scope}:presentation`, () => api.getPresentation(campaignId));
  const content = useResource<CharacterContentEnvelope>(`${scope}:content`, () => api.getBestiaryCreatureContent(campaignId, creatureId));
  const [metadataDraft, setMetadataDraft] = useState('');
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [metadataError, setMetadataError] = useState<unknown>();
  const [metadataBusy, setMetadataBusy] = useState(false);
  const [metadataBlocked, setMetadataBlocked] = useState(false);
  const [metadataOpening, setMetadataOpening] = useState<string>();
  const metadataOpeningRef = useRef<string | undefined>(undefined);
  const [serverMetadataSnapshot, setServerMetadataSnapshot] = useState<import('./types').BestiaryCreature>();
  const [contentDraft, setContentDraft] = useState('');
  const [contentEditing, setContentEditing] = useState(false);
  const [contentError, setContentError] = useState<unknown>();
  const [contentBlocked, setContentBlocked] = useState(false);
  const [contentBusy, setContentBusy] = useState(false);
  const [serverContentSnapshot, setServerContentSnapshot] = useState<CharacterContentEnvelope>();
  const [serverSheetSnapshot, setServerSheetSnapshot] = useState<import('./types').CreatureSheetEnvelope>();
  const [snapshotError, setSnapshotError] = useState<unknown>();
  const [checking, setChecking] = useState(false);
  const contentBusyRef = useRef(false);
  const fieldBusyRef = useRef(false);
  const contentBlockedRef = useRef(contentBlocked);
  const [fieldBusy, setFieldBusy] = useState(false);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, BestiaryFieldDraft>>({});
  const [rangeFieldId, setRangeFieldId] = useState<string>();
  const [rangeDraft, setRangeDraft] = useState<{ min: string; max: string }>();
  const [rangeOpening, setRangeOpening] = useState<string>();
  const rangeOpeningRef = useRef<string | undefined>(undefined);
  const pendingContentWrite = useRef<Promise<boolean> | undefined>(undefined);
  const pendingFieldWrite = useRef<Promise<boolean> | undefined>(undefined);
  const saveRangeRef = useRef<() => Promise<unknown>>(async () => true);
  const editorStateRef = useRef<{
    editing: boolean;
    draft: string;
    baseline: string;
    fieldDrafts: boolean;
    metadataOpen: boolean;
    metadataDirty: boolean;
    metadataInvalid: boolean;
    metadataBlocked: boolean;
  } | undefined>(undefined);
  const fieldDraftsRef = useRef(fieldDrafts);
  const revisionRef = useRef<Revision | undefined>(undefined);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const metadataDraftRef = useRef(metadataDraft);
  const metadataOpenRef = useRef(metadataOpen);
  const metadataBlockedRef = useRef(false);
  const metadataBusyRef = useRef(false);
  const pendingMetadataWrite = useRef<{ scope: string; promise: Promise<import('./types').BestiaryCreature | undefined> } | undefined>(undefined);
  fieldDraftsRef.current = fieldDrafts;
  metadataDraftRef.current = metadataDraft;
  metadataOpenRef.current = metadataOpen;
  metadataOpeningRef.current = metadataOpening;
  rangeOpeningRef.current = rangeOpening;
  metadataBlockedRef.current = metadataBlocked;
  contentBlockedRef.current = contentBlocked;
  const metadataDirty = Boolean(metadata.data && metadataOpen && metadataDraft !== metadata.data.name);
  const metadataInvalid = metadataDirty && !metadataDraft.trim();
  const rangeBaseline = rangeFieldId ? sheet.data?.baseFields.find(field => field.id === rangeFieldId)?.rule?.range : undefined;
  const rangeDirty = Boolean(rangeFieldId && rangeDraft && (
    rangeDraft.min !== (rangeBaseline ? String(rangeBaseline.min) : '')
    || rangeDraft.max !== (rangeBaseline ? String(rangeBaseline.max) : '')
  ));
  editorStateRef.current = {
    editing: contentEditing,
    draft: contentDraft,
    baseline: content.data?.body ?? '',
    fieldDrafts: Object.keys(fieldDrafts).length > 0 || rangeDirty,
    metadataOpen,
    metadataDirty,
    metadataInvalid,
    metadataBlocked,
  };
  useDirtyDraft(
    `bestiary-sheet-${scope}`,
    metadataDirty || metadataBlocked || contentEditing && contentDraft !== (content.data?.body ?? '') || Object.keys(fieldDrafts).length > 0 || rangeDirty,
  );
  const metadataInaccessible = isInaccessible(metadata.error);
  const sheetInaccessible = isInaccessible(sheet.error);

  useEffect(() => {
    if (metadata.data && !metadataInaccessible && !sheetInaccessible) onTitleResolved?.(metadata.data.name);
  }, [metadata.data, metadataInaccessible, onTitleResolved, sheetInaccessible]);
  useEffect(() => {
    if (revisionRef.current === undefined && sheet.data) revisionRef.current = sheet.data.contentRevision;
  }, [sheet.data]);

  const statsSheet = useMemo<ComputedSheet | undefined>(() => sheet.data && ({
    ...sheet.data,
    formulaContentRevisions: [],
    virtualFields: [],
  }), [sheet.data]);
  const pages = useMemo(() => presentation.data ? readPages(presentation.data) : [], [presentation.data]);
  const onVisibleFieldsChange = useCallback((_ids: string[]) => {}, []);
  const setSharedContentBlocked = (blocked: boolean) => {
    contentBlockedRef.current = blocked;
    setContentBlocked(blocked);
  };
  const canWriteSharedContent = () => !contentBlockedRef.current;
  const saveContent = async (): Promise<boolean> => {
    if (pendingContentWrite.current) return pendingContentWrite.current;
    if (!canWriteSharedContent() || !contentEditing || contentBusyRef.current || fieldBusyRef.current || !contentDraft.trim()) return false;
    const targetScope = scope;
    const pending = runContentWrite({
      lock: contentBusyRef,
      isActive: () => scopeRef.current === targetScope,
      getRevision: () => revisionRef.current,
      operation: expectedRevision => api.putBestiaryCreatureContent(campaignId, creatureId, { body: contentDraft, expectedRevision }),
      onStarted: () => { setContentBusy(true); setContentError(undefined); },
      onConfirmed: saved => {
        revisionRef.current = saved.contentRevision;
        content.setData(saved);
        sheet.reload();
        setSharedContentBlocked(false);
        setContentEditing(false);
        if (editorStateRef.current) {
          editorStateRef.current = {
            ...editorStateRef.current,
            editing: false,
            draft: saved.body ?? '',
            baseline: saved.body ?? '',
          };
        }
      },
      onFailed: error => {
        setContentError(error);
        if (error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0)) setSharedContentBlocked(true);
      },
      onFinished: () => { setContentBusy(false); },
    }).finally(() => {
      pendingContentWrite.current = undefined;
    });
    pendingContentWrite.current = pending;
    return pending;
  };
  const saveContentRef = useRef<() => Promise<boolean>>(async () => false);
  const saveMetadata = async (): Promise<import('./types').BestiaryCreature | undefined> => {
    const pending = pendingMetadataWrite.current;
    if (pending) return undefined;
    const current = metadata.data;
    const name = metadataDraftRef.current;
    const targetScope = scope;
    if (!current || !name.trim() || metadataBusyRef.current || metadataBlockedRef.current) return undefined;
    if (name === current.name) {
      return current;
    }
    metadataBusyRef.current = true;
    setMetadataBusy(true);
    setMetadataError(undefined);
    let write!: { scope: string; promise: Promise<import('./types').BestiaryCreature | undefined> };
    const operation = async (): Promise<import('./types').BestiaryCreature | undefined> => {
      try {
        const saved = await api.putBestiaryCreature(campaignId, creatureId, { name: name.trim(), expectedRevision: current.metadataRevision });
        if (scopeRef.current !== targetScope) return undefined;
        metadata.setData(saved);
        return saved;
      } catch (error) {
        if (scopeRef.current === targetScope) {
          setMetadataError(error);
          if (error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0)) setMetadataBlocked(true);
        }
        return undefined;
      } finally {
        if (pendingMetadataWrite.current === write) {
          pendingMetadataWrite.current = undefined;
          metadataBusyRef.current = false;
          if (scopeRef.current === targetScope) setMetadataBusy(false);
        }
      }
    };
    write = { scope: targetScope, promise: operation() };
    pendingMetadataWrite.current = write;
    return write.promise;
  };
  const finishMetadataSave = (saved: import('./types').BestiaryCreature) => {
    setMetadataDraft(saved.name);
    setServerMetadataSnapshot(undefined);
    setMetadataBlocked(false);
    setMetadataOpen(false);
    setMetadataOpening(undefined);
    bestiaryDirectory?.reload();
    onTitleResolved?.(saved.name);
    if (editorStateRef.current) editorStateRef.current = {
      ...editorStateRef.current,
      metadataOpen: false,
      metadataDirty: false,
      metadataInvalid: false,
      metadataBlocked: false,
    };
  };
  const checkServerMetadata = async () => {
    const targetScope = scope;
    try {
      const current = await api.getBestiaryCreature(campaignId, creatureId);
      if (scopeRef.current === targetScope) setServerMetadataSnapshot(current);
    } catch (error) {
      if (scopeRef.current === targetScope) setMetadataError(error);
    }
  };
  const useServerMetadataRevision = () => {
    if (!serverMetadataSnapshot) return;
    metadata.setData(serverMetadataSnapshot);
    setServerMetadataSnapshot(undefined);
    setMetadataBlocked(false);
    setMetadataError(undefined);
  };
  const loadServerMetadata = () => confirmation.confirm({
    title: 'Загрузить серверное имя?',
    message: 'Заменить введённое имя серверным?',
    confirmLabel: 'Загрузить серверное имя',
    confirmVariant: 'primary',
    onConfirm: () => {
      if (!serverMetadataSnapshot) return;
      metadata.setData(serverMetadataSnapshot);
      setMetadataDraft(serverMetadataSnapshot.name);
      setServerMetadataSnapshot(undefined);
      setMetadataBlocked(false);
      setMetadataError(undefined);
    },
  });
  const cancelMetadata = () => {
    if (metadataBusyRef.current || pendingMetadataWrite.current) return;
    if (!metadataDirty && !metadataBlocked) { setMetadataOpen(false); return; }
    const targetScope = scope;
    confirmation.confirm({
      title: 'Отменить переименование?',
      message: 'Отменить несохранённое имя существа?',
      confirmLabel: 'Отменить изменения',
      onConfirm: () => {
        if (scopeRef.current !== targetScope || metadataBusyRef.current) return;
        setMetadataDraft(metadata.data?.name ?? '');
        setMetadataOpen(false);
        setMetadataBlocked(false);
        setMetadataError(undefined);
        setServerMetadataSnapshot(undefined);
      },
    });
  };
  const checkServerContent = async () => {
    if (checking) return;
    setChecking(true);
    setSnapshotError(undefined);
    try {
      const [freshContent, freshSheet] = await Promise.all([
        api.getBestiaryCreatureContent(campaignId, creatureId),
        api.getBestiaryCreatureSheet(campaignId, creatureId),
      ]);
      setServerContentSnapshot(freshContent);
      setServerSheetSnapshot(freshSheet);
    } catch (error) { setSnapshotError(error); }
    finally { setChecking(false); }
  };
  const useServerRevision = (revision: Revision) => {
    if (!serverContentSnapshot || !serverSheetSnapshot
      || String(serverContentSnapshot.contentRevision) !== String(revision)
      || String(serverSheetSnapshot.contentRevision) !== String(revision)
      || contentBusyRef.current || fieldBusyRef.current) return;
    revisionRef.current = revision;
    sheet.setData(serverSheetSnapshot);
    content.setData(serverContentSnapshot);
    setServerContentSnapshot(undefined);
    setServerSheetSnapshot(undefined);
    setSharedContentBlocked(false);
    setContentError(undefined);
    setSnapshotError(undefined);
  };
  const loadServerContent = (envelope: CharacterContentEnvelope) => confirmation.confirm({
    title: 'Загрузить серверную версию?',
    message: 'Заменить черновик серверным текстом?',
    confirmLabel: 'Загрузить серверную версию',
    confirmVariant: 'primary',
    onConfirm: () => {
      if (contentBusyRef.current || fieldBusyRef.current || !serverSheetSnapshot
        || String(serverSheetSnapshot.contentRevision) !== String(envelope.contentRevision)) return;
      revisionRef.current = envelope.contentRevision;
      sheet.setData(serverSheetSnapshot);
      content.setData(envelope);
      setContentDraft(envelope.body ?? '');
      setContentEditing(false);
      setServerContentSnapshot(undefined);
      setServerSheetSnapshot(undefined);
      setSharedContentBlocked(false);
      setContentError(undefined);
      setSnapshotError(undefined);
    },
  });
  const saveFieldRule = async (fieldId: string, rule: CreatureFieldRule | null) => {
    if (pendingFieldWrite.current) return undefined;
    if (!canWriteSharedContent() || fieldBusyRef.current || contentBusyRef.current) return undefined;
    const targetScope = scope;
    let confirmed: import('./types').CreatureSheetEnvelope | undefined;
    const pending = runContentWrite({
      lock: contentBusyRef,
      isActive: () => scopeRef.current === targetScope,
      getRevision: () => revisionRef.current,
      operation: expectedRevision => rule
        ? api.putBestiaryCreatureBaseValue(campaignId, creatureId, fieldId, { ...rule, expectedRevision })
        : api.resetBestiaryCreatureBaseValue(campaignId, creatureId, fieldId, expectedRevision),
      onStarted: () => { fieldBusyRef.current = true; setFieldBusy(true); setContentError(undefined); },
      onConfirmed: saved => {
        confirmed = saved;
        revisionRef.current = saved.contentRevision;
        sheet.setData(saved);
        setContentError(undefined);
        setSharedContentBlocked(false);
        const next = { ...fieldDraftsRef.current };
        delete next[fieldId];
        fieldDraftsRef.current = next;
        if (editorStateRef.current) editorStateRef.current = { ...editorStateRef.current, fieldDrafts: Object.keys(next).length > 0 };
        setFieldDrafts(next);
      },
      onFailed: error => { setContentError(error); setSharedContentBlocked(true); },
      onFinished: () => { fieldBusyRef.current = false; setFieldBusy(false); },
    }).finally(() => { pendingFieldWrite.current = undefined; });
    pendingFieldWrite.current = pending;
    return await pending ? confirmed : undefined;
  };
  const saveFieldDraft = async (fieldId: string): Promise<boolean> => {
    const field = sheet.data?.baseFields.find(candidate => candidate.id === fieldId);
    const draft = fieldDraftsRef.current[fieldId];
    if (!field || !draft) return false;
    const typeField = { valueType: field.valueType, options: field.options };
    const numeric = field.valueType === 'Integer' || field.valueType === 'Number';
    if (draft.mode === 'unset') return Boolean(await saveFieldRule(fieldId, null));
    if (draft.mode === 'range' && numeric) {
      try {
        const min = new LosslessNumber(draft.min);
        const max = new LosslessNumber(draft.max);
        if (validateFieldValue(typeField, min, draft.min) || validateFieldValue(typeField, max, draft.max) || compareNumber(String(min), String(max)) > 0) return false;
        return Boolean(await saveFieldRule(fieldId, { range: { min, max } }));
      } catch { return false; }
    }
    try {
      const value = parseFieldValue(typeField, draft.value);
      if (validateFieldValue(typeField, value, draft.value)) return false;
      return Boolean(await saveFieldRule(fieldId, { value }));
    } catch { return false; }
  };
  const saveAllDrafts = async () => {
    if (!canWriteSharedContent()) return false;
    const state = editorStateRef.current;
    if (state?.metadataBlocked || state?.metadataInvalid) return false;
    if (state?.metadataDirty) {
      const saved = await saveMetadata();
      if (!saved) return false;
      finishMetadataSave(saved);
    }
    if (state?.editing && state.draft !== state.baseline && !await saveContentRef.current()) return false;
    if (rangeFieldId && rangeDraft && !await saveRangeRef.current()) return false;
    for (const fieldId of Object.keys(fieldDraftsRef.current)) {
      if (!await saveFieldDraft(fieldId)) return false;
    }
    return true;
  };
  const saveAllDraftsRef = useRef(saveAllDrafts);
  saveContentRef.current = saveContent;
  saveAllDraftsRef.current = saveAllDrafts;
  useEffect(() => bestiaryDirectory?.registerEditor(creatureId, {
    hasDraft: () => Boolean(editorStateRef.current && (
      editorStateRef.current.metadataDirty
      || editorStateRef.current.metadataInvalid
      || editorStateRef.current.metadataBlocked
      || editorStateRef.current.metadataOpen && metadataBusyRef.current
      || pendingMetadataWrite.current
      || editorStateRef.current.editing && editorStateRef.current.draft !== editorStateRef.current.baseline
      || editorStateRef.current.fieldDrafts
      || contentBlockedRef.current
    )),
    waitForIdle: async () => {
      if (pendingMetadataWrite.current && !await pendingMetadataWrite.current.promise) return false;
      if (pendingContentWrite.current && !await pendingContentWrite.current) return false;
      if (pendingFieldWrite.current && !await pendingFieldWrite.current) return false;
      return true;
    },
    save: () => saveAllDraftsRef.current(),
    focusProblem: () => {
      if (editorStateRef.current?.metadataDirty || editorStateRef.current?.metadataInvalid || editorStateRef.current?.metadataBlocked) {
        setMetadataOpen(true);
        if (metadataOpenRef.current) document.getElementById(`${scope}-name`)?.focus();
        return;
      }
      setActiveTabId(editorStateRef.current?.fieldDrafts ? 'all-stats' : 'content');
    },
  }, 'sheet'), [bestiaryDirectory, creatureId, scope]);
  const renderValue = (reference: FieldReference, label: string, fallback?: React.ReactNode) => {
    if (reference.kind !== 'Base' || !reference.fieldId || !sheet.data) return undefined;
    const field = sheet.data.baseFields.find(candidate => candidate.id === reference.fieldId);
    if (!field) return fallback;
    const rule = field.rule;
    const authoredValue = rule && rule.range !== undefined
      ? `${rule.range.min}–${rule.range.max}`
      : rule && rule.value !== undefined
        ? String(rule.value)
        : undefined;
    const shown = field.ruleStatus === 'incompatible'
      ? <>Несовместимое правило: {authoredValue}</>
      : authoredValue ?? fallback;
    const draft: BestiaryFieldDraft = fieldDrafts[field.id] ?? {
      mode: 'value',
      value: rule && rule.value !== undefined ? rawFromValue(field.valueType, rule.value) : rawFromValue(field.valueType, field.effectiveValue),
      min: rule && rule.range !== undefined ? String(rule.range.min) : '',
      max: rule && rule.range !== undefined ? String(rule.range.max) : '',
    };
    const setDraft = (patch: Partial<typeof draft>) => {
      if (patch.mode === 'range') {
        if (!rangeDraft) setRangeOpening(crypto.randomUUID());
        setRangeDraft(current => current ?? { min: rule?.range ? String(rule.range.min) : '', max: rule?.range ? String(rule.range.max) : '' });
        setRangeFieldId(field.id);
      } else setFieldDrafts(current => ({ ...current, [field.id]: { ...draft, ...patch } }));
    };
    const disabled = fieldBusy || contentBusy || contentBlocked || !canWriteSharedContent();
    return <BestiaryFieldRuleEditor
      field={field}
      draft={draft}
      display={shown}
      label={label}
      disabled={disabled}
      onDraftChange={setDraft}
      onCommit={() => {
        if (!disabled && Object.prototype.hasOwnProperty.call(fieldDraftsRef.current, field.id)) void saveFieldDraft(field.id);
      }}
      onCancel={() => {
        const next = { ...fieldDraftsRef.current };
        delete next[field.id];
        fieldDraftsRef.current = next;
        setFieldDrafts(next);
      }}
    />;
  };
  const rangeField = rangeFieldId ? sheet.data?.baseFields.find(field => field.id === rangeFieldId) : undefined;
  const rangeSaved = rangeField?.rule?.range;
  const finishMetadataClose = () => {
    if (metadataBusyRef.current || pendingMetadataWrite.current) return false;
    setMetadataDraft(metadata.data?.name ?? '');
    setMetadataOpen(false);
    setMetadataOpening(undefined);
    setMetadataBlocked(false);
    setMetadataError(undefined);
    setServerMetadataSnapshot(undefined);
    return true;
  };
  const metadataPageCurrent = (opening: string, targetScope: string) =>
    scopeRef.current === targetScope && metadataOpeningRef.current === opening && metadataOpenRef.current;
  const requestMetadataExit = (opening: string, targetScope: string, _reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!metadataPageCurrent(opening, targetScope) || metadataBusyRef.current || pendingMetadataWrite.current) return Promise.resolve('stayed');
    if (!metadataDirty && !metadataBlocked) return Promise.resolve(finishMetadataClose() ? 'left' : 'stayed');
    return new Promise(resolve => {
      const accepted = confirmation.confirm({
        title: 'Отменить переименование?',
        message: 'Отменить несохранённое имя существа?',
        confirmLabel: 'Отменить изменения',
        onConfirm: () => resolve(metadataPageCurrent(opening, targetScope) && finishMetadataClose() ? 'left' : 'stayed'),
        onCancel: () => resolve('stayed'),
      });
      if (!accepted) resolve('stayed');
    });
  };
  const finishRangeClose = () => {
    if (fieldBusyRef.current) return false;
    setRangeDraft(undefined);
    setRangeFieldId(undefined);
    setRangeOpening(undefined);
    return true;
  };
  const rangePageCurrent = (opening: string, targetScope: string, fieldId: string) =>
    scopeRef.current === targetScope && rangeOpeningRef.current === opening && rangeFieldId === fieldId;
  const requestRangeExit = (opening: string, targetScope: string, fieldId: string, _reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!rangePageCurrent(opening, targetScope, fieldId) || fieldBusyRef.current) return Promise.resolve('stayed');
    if (!rangeDirty) return Promise.resolve(finishRangeClose() ? 'left' : 'stayed');
    return new Promise(resolve => {
      const accepted = confirmation.confirm({
        title: 'Отменить диапазон?',
        message: 'Отменить несохранённый диапазон?',
        confirmLabel: 'Отменить изменения',
        onConfirm: () => resolve(rangePageCurrent(opening, targetScope, fieldId) && finishRangeClose() ? 'left' : 'stayed'),
        onCancel: () => resolve('stayed'),
      });
      if (!accepted) resolve('stayed');
    });
  };
  const saveRange = async (): Promise<{ fieldId: string; opening: string; sheet: import('./types').CreatureSheetEnvelope } | undefined> => {
    if (!rangeField || !rangeDraft || !rangeOpening || !rangeDirty) return undefined;
    const opening = rangeOpening;
    const targetScope = scope;
    const fieldId = rangeField.id;
    const typeField = { valueType: rangeField.valueType, options: rangeField.options };
    try {
      const min = new LosslessNumber(rangeDraft.min);
      const max = new LosslessNumber(rangeDraft.max);
      if (validateFieldValue(typeField, min, rangeDraft.min) || validateFieldValue(typeField, max, rangeDraft.max) || compareNumber(String(min), String(max)) > 0) return undefined;
      if (!rangePageCurrent(opening, targetScope, fieldId) || !canWriteSharedContent() || fieldBusyRef.current || contentBusyRef.current) return undefined;
      const saved = await saveFieldRule(fieldId, { range: { min, max } });
      return saved && rangePageCurrent(opening, targetScope, fieldId) ? { fieldId, opening, sheet: saved } : undefined;
    } catch { return undefined; }
  };
  saveRangeRef.current = saveRange;
  const statsContent = activeTabId === 'all-stats' && statsSheet
    ? <>
      <CharacterStatsTable sheet={statsSheet} renderValue={renderValue} onVisibleFieldsChange={onVisibleFieldsChange} />
      {sheet.data?.unavailableRules.length ? <section aria-label="Недоступные правила"><h3>Недоступные правила</h3>
        {sheet.data.unavailableRules.map(item => <ActionRow key={item.fieldId}>
          <span>—</span>
          <Button type="button" size="small" variant="secondary" disabled={fieldBusy} onClick={() => void saveFieldRule(item.fieldId, null)}>Удалить правило</Button>
        </ActionRow>)}
      </section> : null}
    </>
    : undefined;
  const contentPanel = <CharacterContent
    entityLabel="существе"
    envelope={content.data}
    loading={content.loading}
    error={contentError ?? content.error}
    onRetry={() => content.reload()}
    canWrite
    busy={contentBusy}
    blocked={contentBlocked}
    editing={contentEditing}
    draft={contentDraft}
    onDraftChange={setContentDraft}
    onEdit={() => { setContentDraft(content.data?.body ?? ''); setContentEditing(true); }}
    onSave={() => void saveContent()}
    onCancel={() => {
      const cancel = () => {
        setContentEditing(false);
        setContentDraft(content.data?.body ?? '');
      };
      if (contentDraft === (content.data?.body ?? '')) { cancel(); return; }
      const targetScope = scope;
      confirmation.confirm({
        title: 'Отменить редактирование текста?',
        message: 'Отменить несохранённый текст?',
        confirmLabel: 'Отменить изменения',
        onConfirm: () => { if (scopeRef.current === targetScope && !contentBusyRef.current) cancel(); },
      });
    }}
    onDelete={() => confirmation.confirm({ title: 'Удалить описание?', message: 'Удалить описание существа?', confirmLabel: 'Удалить', confirmVariant: 'danger', onConfirm: async () => {
      if (!canWriteSharedContent() || contentBusyRef.current || fieldBusyRef.current) return;
      const expectedRevision = revisionRef.current;
      if (expectedRevision === undefined) return;
      try {
        const saved = await api.deleteBestiaryCreatureContent(campaignId, creatureId, expectedRevision);
        revisionRef.current = saved.contentRevision;
        content.setData(saved);
        sheet.reload();
        setContentEditing(false);
        setContentDraft('');
        setContentError(undefined);
        setSharedContentBlocked(false);
      } catch (error) { setContentError(error); setSharedContentBlocked(true); }
    } })}
    serverSnapshot={undefined}
    serverSnapshotError={undefined}
    checking={checking}
    onCheck={() => void checkServerContent()}
    onUseServerAsBase={useServerRevision}
    onLoadServer={loadServerContent}
  />;
  const inventoryPanel = <CharacterCatalogScope kind="Item"><CharacterCatalogPanel kind="Item" includeGroups audience="gm" characterName={metadata.data?.name} /></CharacterCatalogScope>;
  const skillsPanel = <CharacterCatalogScope kind="Skill"><CharacterCatalogPanel kind="Skill" includeGroups audience="gm" characterName={metadata.data?.name} /></CharacterCatalogScope>;
  const activeContent = <>
    {activeTabId === 'all-stats' && statsContent}
    {activeTabId === 'content' && contentPanel}
    {pages.some(page => page.key === activeTabId) && statsSheet && activeTabId
      ? <CharacterPresentation campaignId={campaignId} characterId={creatureId} pageKey={activeTabId} surface="page" sheet={statsSheet} conditionSheet={statsSheet} renderValue={renderValue} />
      : null}
    <div hidden={activeTabId !== 'inventory'}>{inventoryPanel}</div>
    <div hidden={activeTabId !== 'skills'}>{skillsPanel}</div>
  </>;
  const headerViewKey = presentation.data?.defaults.character_header;
  const configuredHeader = headerViewKey && statsSheet ? {
    content: <CharacterPresentation campaignId={campaignId} characterId={creatureId} pageKey={surfaceContextKeys.header} surface="header" sheet={statsSheet} conditionSheet={statsSheet} renderValue={renderValue} />,
  } : undefined;
  const internalContentScope = `${scope}:local-tabs`;
  const section = (children: React.ReactNode, busy = false) => <section className={styles.sheetSection} aria-busy={busy}>{children}</section>;
  const metadataExit = metadataOpening
    ? (reason: CampaignPageExitReason) => requestMetadataExit(metadataOpening, scope, reason)
    : undefined;
  const rangeExit = rangeField && rangeOpening
    ? (reason: CampaignPageExitReason) => requestRangeExit(rangeOpening, scope, rangeField.id, reason)
    : undefined;
  const metadataPageState = { creatureId, metadataDraft, metadataError, busy: metadataBusy, blocked: metadataBlocked };
  const metadataPageCommands = { setMetadataDraft };
  const metadataPage = metadataOpen && metadataOpening ? {
    descriptor: { key: `${scope}:rename`, title: 'Переименовать существо' },
    state: metadataPageState,
    commands: metadataPageCommands,
    requestExit: metadataExit!,
    isCurrent: () => metadataPageCurrent(metadataOpening, scope),
    isResultValid: (result: import('./types').BestiaryCreature) =>
      result.id === creatureId && metadataPageCurrent(metadataOpening, scope),
    resultless: false as const,
    bindBody: ({ state: { metadataDraft, metadataError, busy }, commands: { setMetadataDraft } }) => <List layout="vertical" stretch>
      <>
      <NameField sheet id={`${scope}-name`} label="Имя" autoFocus required value={metadataDraft} disabled={busy} onChange={setMetadataDraft} />
      {metadataError && <ApiError error={metadataError} />}
      </>
    </List>,
    continuation: (result: import('./types').BestiaryCreature) => {
      if (!metadataPageCurrent(metadataOpening, scope) || result.id !== creatureId) return;
      finishMetadataSave(result);
    },
  } satisfies Omit<ResultCampaignPage<typeof metadataPageState, typeof metadataPageCommands, import('./types').BestiaryCreature>, 'instance'> : undefined;
  const rangePageState = { creatureId, fieldId: rangeField?.id, rangeDraft: rangeDraft!, contentError, busy: fieldBusy, blocked: contentBlocked };
  const rangePageCommands = { setRangeDraft };
  const rangePage = rangeField && rangeDraft && rangeOpening ? {
    descriptor: { key: `${scope}:range:${rangeField.id}`, title: rangeField.title ?? 'Диапазон' },
    state: rangePageState,
    commands: rangePageCommands,
    requestExit: rangeExit!,
    isCurrent: () => rangePageCurrent(rangeOpening, scope, rangeField.id),
    isResultValid: (result: { fieldId: string; opening: string; sheet: import('./types').CreatureSheetEnvelope; reset: boolean }) =>
      result.fieldId === rangeField.id && result.opening === rangeOpening && rangePageCurrent(rangeOpening, scope, rangeField.id),
    resultless: false as const,
    bindBody: ({ state: { rangeDraft, contentError, busy }, commands: { setRangeDraft } }) => <>
      <List layout="vertical" stretch>
        <>
        <Field label="Минимум" htmlFor={`${scope}-range-min`}><Input variant="single-line" id={`${scope}-range-min`} inputMode="decimal" value={rangeDraft.min} disabled={busy} onChange={event => setRangeDraft(current => ({ ...(current ?? { min: '', max: '' }), min: event.target.value }))} /></Field>
        <Field label="Максимум" htmlFor={`${scope}-range-max`}><Input variant="single-line" id={`${scope}-range-max`} inputMode="decimal" value={rangeDraft.max} disabled={busy} onChange={event => setRangeDraft(current => ({ ...(current ?? { min: '', max: '' }), max: event.target.value }))} /></Field>
        {contentError && <ApiError error={contentError} context="edit-write" />}
        </>
      </List>
    </>,
    continuation: (result: { fieldId: string; opening: string; sheet: import('./types').CreatureSheetEnvelope; reset: boolean }) => {
      if (result.fieldId === rangeField.id && result.opening === rangeOpening && rangePageCurrent(rangeOpening, scope, rangeField.id)) finishRangeClose();
    },
  } satisfies Omit<ResultCampaignPage<typeof rangePageState, typeof rangePageCommands, { fieldId: string; opening: string; sheet: import('./types').CreatureSheetEnvelope; reset: boolean }>, 'instance'> : undefined;
  const metadataFooter = (reportResult: (result: import('./types').BestiaryCreature) => boolean, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => <ActionRow justify="end">
    <>
      <Button type="button" variant="secondary" disabled={metadataBusy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
      <Button type="button" disabled={!metadataDraft.trim() || metadataBusy || metadataBlocked} busy={metadataBusy} onClick={async () => {
        const result = await saveMetadata();
        if (result) reportResult(result);
      }}>Сохранить</Button>
    </>
  </ActionRow>;
  const rangeFooter = (reportResult: (result: { fieldId: string; opening: string; sheet: import('./types').CreatureSheetEnvelope; reset: boolean }) => boolean, requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) => <ActionRow justify="end">
    <>
        {rangeSaved && <Button type="button" variant="secondary" disabled={fieldBusy || contentBlocked} onClick={async () => {
          const field = rangeField;
          const opening = rangeOpening;
          if (!field || !opening || !rangePageCurrent(opening, scope, field.id) || !canWriteSharedContent() || fieldBusyRef.current) return;
          const saved = await saveFieldRule(field.id, null);
          if (saved) reportResult({ fieldId: field.id, opening, sheet: saved, reset: true });
        }}>Сбросить</Button>}
        <Button type="button" variant="secondary" disabled={fieldBusy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
        <Button type="button" disabled={fieldBusy || contentBlocked || !rangeDirty} busy={fieldBusy} onClick={async () => {
          const result = await saveRange();
          if (result) reportResult({ ...result, reset: false });
        }}>Сохранить</Button>
    </>
  </ActionRow>;

  if (metadataInaccessible) return section(<ApiError error={metadata.error} onRetry={metadata.reload} />);
  if (sheetInaccessible) return section(<ApiError error={sheet.error} onRetry={sheet.reload} />);
  if (metadata.error && !metadata.data) return section(<ApiError error={metadata.error} onRetry={metadata.reload} />);
  if (metadata.loading && !metadata.data) return section(<StatePanel kind="loading">Загрузка существа…</StatePanel>, true);
  if (!metadata.data) return section(<StatePanel kind="loading">Загрузка существа…</StatePanel>, true);
  if (sheet.error && !sheet.data) return section(<ApiError error={sheet.error} onRetry={sheet.reload} />);
  if (sheet.loading && !sheet.data) return section(<StatePanel kind="loading">Загрузка листа существа…</StatePanel>, true);
  if (!sheet.data || !statsSheet) return section(<StatePanel kind="loading">Загрузка листа существа…</StatePanel>, true);

  return section(<PresentationCatalogProvider
    campaignId={campaignId}
    characterId={creatureId}
    resourceKind="bestiary"
    canRead
    canWrite
    audience="gm"
    characterName={metadata.data.name}
  >
    <>
    {metadataError && !metadataOpen && <ApiError error={metadataError} />}
    {contentError && !rangeDraft && <ApiError error={contentError} context="edit-write" />}
    {snapshotError && <ApiError error={snapshotError} />}
    <CharacterSheetComposition
    mode="gm"
    showContentTab
    entityLabel="существе"
    pagesLabel="существа"
    pages={pages}
    activeTabId={activeTabId}
    onSelect={setActiveTabId}
    internalContentScope={internalContentScope}
    content={activeContent}
    title={metadata.data.name}
    configuredHeader={configuredHeader}
    identityActions={<>
       <IconButton icon="edit" title="Переименовать существо" ariaLabel="Переименовать существо" size="small" variant="ghost" onClick={() => {
         setMetadataDraft(metadata.data!.name);
         setMetadataError(undefined);
         setMetadataBlocked(false);
         setServerMetadataSnapshot(undefined);
          setMetadataOpening(crypto.randomUUID());
          setMetadataOpen(true);
       }} />
    </>}
    headerFeedback={presentation.error ? <ApiError error={presentation.error} onRetry={presentation.reload} /> : null}
    />
    {metadataPage && <CampaignModalPage page={metadataPage} isOpen openingKey={`${scope}:${metadataOpening}`} title="Переименовать существо" dismissDisabled={metadataBusy || Boolean(pendingMetadataWrite.current) || confirmation.pending} footer={metadataFooter} />}
    {rangePage && <CampaignModalPage page={rangePage} isOpen openingKey={`${scope}:${rangeOpening}`} title={rangePage.descriptor.title} dismissDisabled={fieldBusy || confirmation.pending} footer={rangeFooter} />}
    {confirmation.dialog}
    </>
  </PresentationCatalogProvider>, sheet.loading || metadata.loading);
};

export default BestiaryCreatureSheet;
