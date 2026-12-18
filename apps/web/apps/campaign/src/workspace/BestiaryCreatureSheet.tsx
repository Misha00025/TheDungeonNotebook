import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, IconButton, Input, List, ModalPortal, Notification, StatePanel } from './CampaignSheetUI';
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
import InlineValueEditor from './InlineValueEditor';
import { parseFieldValue, validateFieldValue, ValueInput } from './ValueInput';
import { LosslessNumber, compareNumber } from 'lossless-json';
import type { CharacterContentEnvelope, ComputedSheet, CreatureBaseField, CreatureFieldRule, FieldReference, JsonValue, Revision } from './types';
import styles from './CharacterSheet.module.css';

type Props = {
  campaignId: number;
  creatureId: string;
  onTitleResolved?: (title: string) => void;
  closePage?: () => void;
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

const BestiaryCreatureSheet: React.FC<Props> = ({ campaignId, creatureId, onTitleResolved, closePage }) => {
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
  const pendingContentWrite = useRef<Promise<boolean> | undefined>(undefined);
  const pendingFieldWrite = useRef<Promise<boolean> | undefined>(undefined);
  const saveRangeRef = useRef<() => Promise<boolean>>(async () => true);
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
  const pendingMetadataWrite = useRef<{ scope: string; promise: Promise<boolean> } | undefined>(undefined);
  fieldDraftsRef.current = fieldDrafts;
  metadataDraftRef.current = metadataDraft;
  metadataOpenRef.current = metadataOpen;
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
  const saveMetadata = async (): Promise<boolean> => {
    const pending = pendingMetadataWrite.current;
    if (pending) return pending.scope === scope ? pending.promise : false;
    const current = metadata.data;
    const name = metadataDraftRef.current;
    const targetScope = scope;
    if (!current || !name.trim() || metadataBusyRef.current || metadataBlockedRef.current) return false;
    if (name === current.name) {
      setMetadataOpen(false);
      return true;
    }
    metadataBusyRef.current = true;
    setMetadataBusy(true);
    setMetadataError(undefined);
    let write!: { scope: string; promise: Promise<boolean> };
    const operation = async (): Promise<boolean> => {
      try {
        const saved = await api.putBestiaryCreature(campaignId, creatureId, { name: name.trim(), expectedRevision: current.metadataRevision });
        if (scopeRef.current !== targetScope) return false;
        metadata.setData(saved);
        setMetadataDraft(saved.name);
        setServerMetadataSnapshot(undefined);
        setMetadataBlocked(false);
        setMetadataOpen(false);
        bestiaryDirectory?.reload();
        onTitleResolved?.(saved.name);
        editorStateRef.current = {
          ...editorStateRef.current!,
          metadataOpen: false,
          metadataDirty: false,
          metadataInvalid: false,
          metadataBlocked: false,
        };
        return true;
      } catch (error) {
        if (scopeRef.current === targetScope) {
          setMetadataError(error);
          if (error instanceof CampaignApiError && (error.conflict || error.unknownOutcome || error.status === 0)) setMetadataBlocked(true);
        }
        return false;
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
    if (pendingFieldWrite.current) return pendingFieldWrite.current;
    if (!canWriteSharedContent() || fieldBusyRef.current || contentBusyRef.current) return false;
    const targetScope = scope;
    const pending = runContentWrite({
      lock: contentBusyRef,
      isActive: () => scopeRef.current === targetScope,
      getRevision: () => revisionRef.current,
      operation: expectedRevision => rule
        ? api.putBestiaryCreatureBaseValue(campaignId, creatureId, fieldId, { ...rule, expectedRevision })
        : api.resetBestiaryCreatureBaseValue(campaignId, creatureId, fieldId, expectedRevision),
      onStarted: () => { fieldBusyRef.current = true; setFieldBusy(true); setContentError(undefined); },
      onConfirmed: saved => {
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
    return pending;
  };
  const saveFieldDraft = async (fieldId: string): Promise<boolean> => {
    const field = sheet.data?.baseFields.find(candidate => candidate.id === fieldId);
    const draft = fieldDraftsRef.current[fieldId];
    if (!field || !draft) return false;
    const typeField = { valueType: field.valueType, options: field.options };
    const numeric = field.valueType === 'Integer' || field.valueType === 'Number';
    if (draft.mode === 'unset') return saveFieldRule(fieldId, null);
    if (draft.mode === 'range' && numeric) {
      try {
        const min = new LosslessNumber(draft.min);
        const max = new LosslessNumber(draft.max);
        if (validateFieldValue(typeField, min, draft.min) || validateFieldValue(typeField, max, draft.max) || compareNumber(String(min), String(max)) > 0) return false;
        return saveFieldRule(fieldId, { range: { min, max } });
      } catch { return false; }
    }
    try {
      const value = parseFieldValue(typeField, draft.value);
      if (validateFieldValue(typeField, value, draft.value)) return false;
      return saveFieldRule(fieldId, { value });
    } catch { return false; }
  };
  const saveAllDrafts = async () => {
    if (!canWriteSharedContent()) return false;
    const state = editorStateRef.current;
    if (state?.metadataBlocked || state?.metadataInvalid) return false;
    if (state?.metadataDirty && !await saveMetadata()) return false;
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
  const closeRange = () => {
    if (!rangeField || !rangeDraft || !rangeDirty) { setRangeDraft(undefined); setRangeFieldId(undefined); return; }
    confirmation.confirm({
      title: 'Отменить диапазон?',
      message: 'Отменить несохранённый диапазон?',
      confirmLabel: 'Отменить изменения',
      onConfirm: () => {
        if (fieldBusyRef.current) return;
        setRangeDraft(undefined);
        setRangeFieldId(undefined);
      },
    });
  };
  const saveRange = async (): Promise<boolean> => {
    if (!rangeField || !rangeDraft || !rangeDirty) { setRangeDraft(undefined); setRangeFieldId(undefined); return true; }
    const typeField = { valueType: rangeField.valueType, options: rangeField.options };
    try {
      const min = new LosslessNumber(rangeDraft.min);
      const max = new LosslessNumber(rangeDraft.max);
      if (validateFieldValue(typeField, min, rangeDraft.min) || validateFieldValue(typeField, max, rangeDraft.max) || compareNumber(String(min), String(max)) > 0) return false;
      if (await saveFieldRule(rangeField.id, { range: { min, max } })) {
        setRangeDraft(undefined);
        setRangeFieldId(undefined);
        return true;
      }
      return false;
    } catch { return false; }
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
    serverSnapshot={serverContentSnapshot}
    serverSnapshotError={snapshotError}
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

  if (metadataInaccessible) return section(<ApiError error={metadata.error} onRetry={metadata.reload} />);
  if (sheetInaccessible) return section(<ApiError error={sheet.error} onRetry={sheet.reload} />);
  if (metadata.error && !metadata.data) return section(<ApiError error={metadata.error} onRetry={metadata.reload} />);
  if (metadata.loading && !metadata.data) return section(<StatePanel kind="loading">Загрузка существа…</StatePanel>, true);
  if (!metadata.data) return section(<StatePanel kind="loading">Загрузка существа…</StatePanel>, true);
  if (sheet.error && !sheet.data) return section(<ApiError error={sheet.error} onRetry={sheet.reload} />);
  if (sheet.loading && !sheet.data) return section(<StatePanel kind="loading">Загрузка листа существа…</StatePanel>, true);
  if (!sheet.data || !statsSheet) return section(<StatePanel kind="loading">Загрузка листа существа…</StatePanel>, true);

  const deleteCreature = () => confirmation.confirm({
    title: 'Удалить существо?',
    message: `Удалить «${metadata.data!.name}» из бестиария?`,
    confirmLabel: 'Удалить существо',
    confirmVariant: 'danger',
    onConfirm: async () => {
      if (contentBusyRef.current || fieldBusyRef.current || pendingContentWrite.current || pendingFieldWrite.current) return;
      try {
        await api.deleteBestiaryCreature(campaignId, creatureId, metadata.data!.metadataRevision);
        bestiaryDirectory?.reload();
        closePage?.();
      } catch (error) { setMetadataError(error); }
    },
  });
  const checkCreatureAfterDelete = async () => {
    try {
      metadata.setData(await api.getBestiaryCreature(campaignId, creatureId));
      setMetadataError(undefined);
    }
    catch (error) {
      if ((error as { status?: number }).status === 404) {
        bestiaryDirectory?.reload();
        closePage?.();
      } else setMetadataError(error);
    }
  };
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
    {metadataError && !metadataOpen && <ApiError error={metadataError} onRetry={() => void checkCreatureAfterDelete()} />}
    {(contentError || contentBlocked || snapshotError) && <section aria-label="Состояние сохранения">
      <>
      {contentError && <ApiError error={contentError} />}
      {contentBlocked && <Notification kind="warning" eventKey={`${scope}:${String(revisionRef.current ?? '')}`}>Лист изменился на сервере. Черновики сохранены; сначала проверьте актуальные данные.</Notification>}
      {snapshotError && <ApiError error={snapshotError} />}
      {contentBlocked && <ActionRow>
        <Button type="button" disabled={checking || contentBusy || fieldBusy} onClick={() => void checkServerContent()}>Проверить серверные данные</Button>
        {serverContentSnapshot && serverSheetSnapshot && <Button type="button" disabled={checking || contentBusy || fieldBusy} onClick={() => useServerRevision(serverContentSnapshot.contentRevision)}>Использовать ревизию, сохранив черновик</Button>}
        {serverContentSnapshot && <Button type="button" variant="secondary" disabled={checking || contentBusy || fieldBusy} onClick={() => loadServerContent(serverContentSnapshot)}>Загрузить серверную версию</Button>}
      </ActionRow>}
      </>
    </section>}
    <CharacterSheetComposition
    mode="gm"
    showContentTab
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
         setMetadataOpen(true);
       }} />
      <Button type="button" size="small" variant="danger-ghost" disabled={metadataBusy || contentBusy || fieldBusy || bestiaryDirectory?.getEditor(creatureId)?.hasDraft()} onClick={deleteCreature}>Удалить существо</Button>
      <Button type="button" size="small" variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent('tdn:create-character-from-creature', { detail: { creatureId } }))}>Создать персонажа</Button>
    </>}
    headerFeedback={presentation.error ? <ApiError error={presentation.error} onRetry={presentation.reload} /> : null}
    />
    <ModalPortal isOpen={metadataOpen} title="Переименовать существо" onClose={cancelMetadata} dismissDisabled={metadataBusy || Boolean(pendingMetadataWrite.current) || confirmation.pending} footer={<ActionRow justify="end">
      <>
      <Button type="button" variant="secondary" disabled={metadataBusy} onClick={cancelMetadata}>Отмена</Button>
      <Button type="button" disabled={!metadataDraft.trim() || metadataBusy || metadataBlocked} busy={metadataBusy} onClick={() => void saveMetadata()}>Сохранить</Button>
      </>
    </ActionRow>}>
      <List layout="vertical" stretch>
        <>
        <NameField sheet id={`${scope}-name`} label="Имя" autoFocus required value={metadataDraft} disabled={metadataBusy} onChange={setMetadataDraft} />
        {metadataError && <ApiError error={metadataError} onRetry={() => void (metadataBlocked ? checkServerMetadata() : saveMetadata())} />}
        {metadataBlocked && <p role="status">Имя изменилось на сервере или результат записи не подтверждён. Черновик сохранён; сначала проверьте актуальные данные.</p>}
        {serverMetadataSnapshot && <ActionRow>
          <Button type="button" disabled={metadataBusy} onClick={useServerMetadataRevision}>Использовать актуальную ревизию</Button>
          <Button type="button" variant="secondary" disabled={metadataBusy} onClick={loadServerMetadata}>Загрузить серверное имя</Button>
        </ActionRow>}
        {metadataBlocked && !serverMetadataSnapshot && <Button type="button" variant="secondary" disabled={metadataBusy} onClick={() => void checkServerMetadata()}>Проверить серверное имя</Button>}
        </>
      </List>
    </ModalPortal>
    <ModalPortal isOpen={Boolean(rangeField && rangeDraft)} title={rangeField?.title ?? 'Диапазон'} onClose={closeRange} dismissDisabled={fieldBusy || confirmation.pending} footer={<ActionRow justify="end">
      <>
      {rangeSaved && <Button type="button" variant="secondary" disabled={fieldBusy || contentBlocked} onClick={async () => {
        if (await saveFieldRule(rangeField!.id, null)) { setRangeDraft(undefined); setRangeFieldId(undefined); }
      }}>Сбросить</Button>}
      <Button type="button" variant="secondary" disabled={fieldBusy} onClick={closeRange}>Отмена</Button>
      <Button type="button" disabled={fieldBusy || contentBlocked || !rangeDirty} busy={fieldBusy} onClick={() => void saveRange()}>Сохранить</Button>
      </>
    </ActionRow>}>
      {rangeField && rangeDraft && <>
        <List layout="vertical" stretch>
          <>
          <Field label="Минимум" htmlFor={`${scope}-range-min`}><Input variant="single-line" id={`${scope}-range-min`} inputMode="decimal" value={rangeDraft.min} disabled={fieldBusy} onChange={event => setRangeDraft(current => ({ ...(current ?? { min: '', max: '' }), min: event.target.value }))} /></Field>
          <Field label="Максимум" htmlFor={`${scope}-range-max`}><Input variant="single-line" id={`${scope}-range-max`} inputMode="decimal" value={rangeDraft.max} disabled={fieldBusy} onChange={event => setRangeDraft(current => ({ ...(current ?? { min: '', max: '' }), max: event.target.value }))} /></Field>
          {contentError && <ApiError error={contentError} />}
          {contentBlocked && <p role="status">Лист изменился на сервере. Черновик диапазона сохранён; сначала проверьте актуальные данные.</p>}
          </>
        </List>
      </>}
    </ModalPortal>
    {confirmation.dialog}
    </>
  </PresentationCatalogProvider>, sheet.loading || metadata.loading);
};

export default BestiaryCreatureSheet;
