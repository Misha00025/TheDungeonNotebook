import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, Field, Input, Notification, Select, StatePanel } from '@tdn/shared';
import type { NotificationKind } from '@tdn/shared';
import type { ComputedSheet, JsonValue, PresentationEnvelope, Revision, TemplateContentEnvelope, ViewContentEnvelope, ViewMetadata, VirtualFieldsEnvelope } from './types';
import { useWorkspace, useDirtyDraft, useDirtyState } from './Workspace';
import { CampaignApiError } from './api';
import { useCampaignWorkspace } from './Shell';
import { normalizeRoots, readLocalDraft, readPages, readSurfaceAssignment, readViewSurface, removeLocalDraft, writeLocalDraft, writeViewSurface } from './presentationModel';
import type { LocalDraft, LocalDraftScope, PresentationNode, PresentationSurface } from './presentationModel';
import PresentationEditor from './PresentationEditor';
import { stringifyJson } from './json';
import { ApiError } from './Feedback';
import { PresentationCatalogProvider } from './PresentationCatalog';
import ConfirmationDialog from './ConfirmationDialog';
import { useConfirmation } from './useConfirmation';
import styles from './ViewEditor.module.css';

type ViewSnapshot = { metadata: ViewMetadata; content: ViewContentEnvelope; roots: PresentationNode[]; legacy: boolean };
type ContentAttempt = { roots: PresentationNode[] };
type MetaAttempt = { name: string };
type SurfaceAttempt = { surface: PresentationSurface };
type DraftOffer = { status: 'available'; draft: LocalDraft } | { status: 'error'; message: string };

const sameRevision = (left: unknown, right: unknown) => String(left) === String(right);
const uncertain = (error: unknown) => error instanceof CampaignApiError && (error.conflict || error.unknownOutcome);
const hasWidget = (roots: ViewContentEnvelope['data']['roots']): boolean => roots.some(node => node.kind === 'widget' || hasWidget(node.children));
const sameRoots = (left: PresentationNode[], right: PresentationNode[]) => stringifyJson(left) === stringifyJson(right);

function sampleSheet(template: TemplateContentEnvelope, virtuals: VirtualFieldsEnvelope | undefined): ComputedSheet {
  const content = template.data;
  const metadata = Array.isArray(content.virtualFields) && content.virtualFields.length > 0 ? content.virtualFields : virtuals?.virtualFields ?? [];
  return {
    contentRevision: template.contentRevision,
    templateContentRevision: template.contentRevision,
    description: content.description,
    baseFields: content.baseFields.map(field => ({ id: field.id, key: field.key, title: field.title, description: field.description, valueType: field.valueType, typeRevision: field.typeRevision, options: field.options, effectiveValue: null, isExplicit: false })),
    formulaContentRevisions: [],
    virtualFields: metadata.map(field => ({ id: field.id, key: field.key, title: field.title, description: field.description, resultType: field.resultType, value: null, diagnostic: null })),
  };
}

function SectionLoading({ loading, children }: React.PropsWithChildren<{ loading: boolean }>) {
  return <div className={styles.sectionBody} aria-busy={loading}>
    {children}
  </div>;
}

const ViewEditor: React.FC<{ campaignId: number; viewId: string; canWrite: boolean; permissionsLoading: boolean; sessionKey: string; initialSurface?: PresentationSurface; focusSurface?: Exclude<PresentationSurface, 'page'>; onMetadataChange?: (metadata: ViewMetadata) => void; onDeleted?: (viewId: string) => void; onRefreshList?: () => void }> = ({ campaignId, viewId, canWrite, permissionsLoading, sessionKey, initialSurface, focusSurface, onMetadataChange, onDeleted, onRefreshList }) => {
  const confirmation = useConfirmation();
  const { api } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const globalDirty = useDirtyState();
  const nameInputId = useId();
  const previewSelectId = useId();
  const surfaceSelectId = useId();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>();
  const [snapshot, setSnapshot] = useState<ViewSnapshot>();
  const [name, setName] = useState('');
  const [baselineName, setBaselineName] = useState('');
  const [metadataRevision, setMetadataRevision] = useState<Revision>(0);
  const [roots, setRoots] = useState<PresentationNode[]>([]);
  const [baselineRoots, setBaselineRoots] = useState<PresentationNode[]>([]);
  const [surface, setSurface] = useState<PresentationSurface>('page');
  const [surfaceFocus, setSurfaceFocus] = useState<Exclude<PresentationSurface, 'page'> | undefined>(focusSurface);
  const [baselineSurface, setBaselineSurface] = useState<PresentationSurface>('page');
  const [presentation, setPresentation] = useState<PresentationEnvelope>();
  const [contentRevision, setContentRevision] = useState<Revision>(0);
  const [legacyConversion, setLegacyConversion] = useState(false);
  const [metadataBlocked, setMetadataBlocked] = useState(false);
  const [contentBlocked, setContentBlocked] = useState(false);
  const [surfaceBlocked, setSurfaceBlocked] = useState(false);
  const [metadataAttempt, setMetadataAttempt] = useState<MetaAttempt>();
  const [contentAttempt, setContentAttempt] = useState<ContentAttempt>();
  const [surfaceAttempt, setSurfaceAttempt] = useState<SurfaceAttempt>();
  const [metadataServer, setMetadataServer] = useState<ViewMetadata>();
  const [contentServer, setContentServer] = useState<ViewSnapshot>();
  const [surfaceServer, setSurfaceServer] = useState<PresentationEnvelope>();
  const snapshotRef = useRef(snapshot);
  const metadataServerRef = useRef(metadataServer);
  const contentServerRef = useRef(contentServer);
  const surfaceServerRef = useRef(surfaceServer);
  snapshotRef.current = snapshot;
  metadataServerRef.current = metadataServer;
  contentServerRef.current = contentServer;
  surfaceServerRef.current = surfaceServer;
  const [metadataError, setMetadataError] = useState<unknown>();
  const [contentError, setContentError] = useState<unknown>();
  const [surfaceError, setSurfaceError] = useState<unknown>();
  const [verifyError, setVerifyError] = useState<unknown>();
  const [metadataSaved, setMetadataSaved] = useState(false);
  const [contentSaved, setContentSaved] = useState(false);
  const [surfaceSaved, setSurfaceSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [deleteRecoveryError, setDeleteRecoveryError] = useState<unknown>();
  const [deleteMessage, setDeleteMessage] = useState('');
  const [deleteAbsent, setDeleteAbsent] = useState(false);
  const deleteLock = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<{ scope: string; viewId: string; revision: Revision; name: string; warning: string }>();
  const [forbidden, setForbidden] = useState(false);
  const [characters, setCharacters] = useState<{ id: string; name: string }[]>([]);
  const [charactersError, setCharactersError] = useState<unknown>();
  const [characterId, setCharacterId] = useState('');
  const [characterSheet, setCharacterSheet] = useState<ComputedSheet>();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<unknown>();
  const [templateSheet, setTemplateSheet] = useState<ComputedSheet>();
  const [draftOffer, setDraftOffer] = useState<DraftOffer>();
  const draftOfferRef = useRef(draftOffer);
  draftOfferRef.current = draftOffer;
  const [draftMessage, setDraftMessage] = useState('');
  const [draftMessageKind, setDraftMessageKind] = useState<NotificationKind>('info');
  const previewGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const writeLock = useRef(false);
  const verifyLock = useRef(false);
  const characterListLock = useRef(false);
  const characterListGeneration = useRef(0);
  const mounted = useRef(true);
  const activeScope = `${sessionKey}:${campaignId}:${viewId}`;
  const scopeRef = useRef(activeScope);
  const campaignIdRef = useRef(campaignId);
  scopeRef.current = activeScope;
  campaignIdRef.current = campaignId;
  const scope = useMemo<LocalDraftScope>(() => ({ account: sessionKey, campaign: String(campaignId), view: viewId, schemaVersion: 1 }), [sessionKey, campaignId, viewId]);
  const writable = canWrite && !forbidden && !deleteBusy && !deleteBlocked;
  const writableRef = useRef(writable);
  const savingRef = useRef(saving);
  const checkingRef = useRef(checking);
  writableRef.current = writable;
  savingRef.current = saving;
  checkingRef.current = checking;
  const metadataDirty = name !== baselineName;
  const contentDirty = useMemo(() => !sameRoots(roots, baselineRoots), [roots, baselineRoots]);
  const surfaceDirty = surface !== baselineSurface;
  const contentSaveNeeded = contentDirty || legacyConversion;
  const canSaveMetadata = metadataDirty && !metadataBlocked && Boolean(name.trim());
  const canSaveContent = contentSaveNeeded && !contentBlocked;
  const canSaveSurface = surfaceDirty && !surfaceBlocked;
  const hasSaveableChanges = canSaveMetadata || canSaveContent || canSaveSurface;
  const dirty = metadataDirty || contentDirty || surfaceDirty;
  const clearEditorDirty = useDirtyDraft(`view-editor-${activeScope}`, dirty);

  const isCurrent = (scopeAtRequest: string, generation: number) => mounted.current && scopeRef.current === scopeAtRequest && loadGeneration.current === generation;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; loadGeneration.current += 1; previewGeneration.current += 1; characterListGeneration.current += 1; }; }, []);
  useEffect(() => { setSurfaceFocus(focusSurface); }, [focusSurface]);
  useEffect(() => { setPendingDelete(undefined); confirmation.cancel(); }, [activeScope]);

  useEffect(() => {
    let active = true;
    const generation = ++loadGeneration.current;
    const requestScope = activeScope;
    setLoading(true); setLoadError(undefined); setSnapshot(undefined); setDraftOffer(undefined);
    const readInitial = async () => {
      const [metadata, content, presentationResult, template, charactersResult] = await Promise.all([
        api.getView(campaignId, viewId),
        api.getViewContent(campaignId, viewId),
        api.getPresentation(campaignId),
        api.getTemplateContent(campaignId),
        api.listCharacters(campaignId).then(value => ({ value }), error => ({ error })),
      ]);
      let virtuals: VirtualFieldsEnvelope | undefined;
      if (!Array.isArray(template.data.virtualFields) || template.data.virtualFields.length === 0) virtuals = await api.getTemplateVirtualFields(campaignId);
      if (!active || !isCurrent(requestScope, generation)) return;
      const normalized = normalizeRoots(content.data.roots);
      const nextSnapshot = { metadata, content, roots: normalized, legacy: hasWidget(content.data.roots) };
      const serverSurface = readViewSurface(presentationResult, metadata.key);
      const initial = initialSurface ?? serverSurface;
      setPresentation(presentationResult); setSurface(initial); setBaselineSurface(serverSurface);
      setSnapshot(nextSnapshot); setName(metadata.name); setBaselineName(metadata.name); setMetadataRevision(metadata.metadataRevision);
      setRoots(normalized); setBaselineRoots(normalized); setContentRevision(content.contentRevision); setLegacyConversion(nextSnapshot.legacy);
       setMetadataBlocked(false); setContentBlocked(false); setSurfaceBlocked(false); setMetadataAttempt(undefined); setContentAttempt(undefined); setSurfaceAttempt(undefined); setMetadataServer(undefined); setContentServer(undefined); setSurfaceServer(undefined);
      setTemplateSheet(sampleSheet(template, virtuals));
      if ('value' in charactersResult) { setCharacters(charactersResult.value.map(item => ({ id: item.id, name: item.name }))); setCharactersError(undefined); }
      else { setCharacters([]); setCharactersError(charactersResult.error); }
      try {
        const stored = readLocalDraft(window.localStorage, scope);
        if (stored?.status === 'ok') setDraftOffer({ status: 'available', draft: stored.draft });
        else if (stored?.status === 'error') setDraftOffer({ status: 'error', message: stored.message });
      } catch { setDraftOffer({ status: 'error', message: 'Локальное хранилище недоступно.' }); }
    };
    readInitial().then(() => { if (active && isCurrent(requestScope, generation)) setLoading(false); }, error => { if (active && isCurrent(requestScope, generation)) { setLoadError(error); setLoading(false); } });
    return () => { active = false; if (loadGeneration.current === generation) loadGeneration.current += 1; previewGeneration.current += 1; };
  }, [api, campaignId, viewId, attempt, sessionKey, scope, activeScope]);

  const recordForbidden = (failure: unknown) => {
    if (failure instanceof CampaignApiError && failure.status === 403) { setForbidden(true); return true; }
    return false;
  };
  const save = async () => {
    if (!writable || saving || checking || writeLock.current || verifyLock.current || !hasSaveableChanges) return;
    writeLock.current = true;
    const requestScope = activeScope;
    const generation = loadGeneration.current;
    setSaving(true); setMetadataError(undefined); setContentError(undefined); setSurfaceError(undefined); setMetadataSaved(false); setContentSaved(false); setSurfaceSaved(false);
    const submittedName = name.trim();
    const submittedRoots = roots;
    const submittedSurface = surface;
    let writeRevoked = false;
    try {
      if (canSaveMetadata && writable) {
        try {
          const result = await api.renameView(campaignId, viewId, { name: submittedName, expectedRevision: metadataRevision });
          if (!isCurrent(requestScope, generation)) return;
          setBaselineName(result.name); setName(current => current === submittedName ? result.name : current); setMetadataRevision(result.metadataRevision); setSnapshot(current => current ? { ...current, metadata: result } : current); setMetadataBlocked(false); setMetadataAttempt(undefined); setMetadataServer(undefined); setMetadataSaved(true); onMetadataChange?.(result);
        } catch (failure) {
          if (!isCurrent(requestScope, generation)) return;
          setMetadataError(failure); writeRevoked = recordForbidden(failure);
          if (uncertain(failure)) { setMetadataBlocked(true); setMetadataAttempt({ name: submittedName }); }
        }
      }
      if (!isCurrent(requestScope, generation)) return;
      if (canSaveContent && writable && !writeRevoked) {
        try {
          const result = await api.putViewContent(campaignId, viewId, { roots: submittedRoots, expectedRevision: contentRevision });
          if (!isCurrent(requestScope, generation)) return;
          const normalized = normalizeRoots(result.data.roots);
          const legacy = hasWidget(result.data.roots);
          setBaselineRoots(normalized); setRoots(current => sameRoots(current, submittedRoots) ? normalized : current); setContentRevision(result.contentRevision); setLegacyConversion(legacy); setSnapshot(current => current ? { ...current, content: result, roots: normalized, legacy } : current); setContentBlocked(false); setContentAttempt(undefined); setContentServer(undefined); setContentSaved(true);
        } catch (failure) {
          if (!isCurrent(requestScope, generation)) return;
          setContentError(failure); writeRevoked = recordForbidden(failure);
          if (uncertain(failure)) { setContentBlocked(true); setContentAttempt({ roots: submittedRoots }); }
        }
      }
      if (canSaveSurface && writable && !writeRevoked && presentation) {
        try {
          const body = writeViewSurface(presentation, snapshot!.metadata.key, submittedSurface);
          const result = await api.putPresentation(campaignId, { expectedRevision: presentation.contentRevision, defaults: body.defaults, contextParams: body.contextParams });
          if (!isCurrent(requestScope, generation)) return;
          setPresentation(result); setBaselineSurface(submittedSurface); setSurface(current => current === submittedSurface ? submittedSurface : current); setSurfaceBlocked(false); setSurfaceAttempt(undefined); setSurfaceServer(undefined); setSurfaceSaved(true);
        } catch (failure) {
          if (!isCurrent(requestScope, generation)) return;
          setSurfaceError(failure); writeRevoked = recordForbidden(failure);
          if (uncertain(failure)) { setSurfaceBlocked(true); setSurfaceAttempt({ surface: submittedSurface }); }
        }
      }
    } finally { writeLock.current = false; if (isCurrent(requestScope, generation)) setSaving(false); }
  };

  const readLatestMetadata = async (requestScope: string, generation: number) => {
    try {
      const latest = await api.getView(campaignId, viewId);
      if (!isCurrent(requestScope, generation)) return;
      onMetadataChange?.(latest);
      const submitted = metadataAttempt;
      setSnapshot(current => current ? { ...current, metadata: latest } : current);
      if (submitted && latest.name === submitted.name) {
         setBaselineName(latest.name); setName(current => current === submitted.name ? latest.name : current); setMetadataRevision(latest.metadataRevision); setSnapshot(current => current ? { ...current, metadata: latest } : current); setMetadataBlocked(false); setMetadataAttempt(undefined); setMetadataServer(undefined); setMetadataError(undefined); setMetadataSaved(true);
      } else setMetadataServer(latest);
    } catch (failure) { if (isCurrent(requestScope, generation)) { setVerifyError(failure); recordForbidden(failure); } }
  };
  const readLatestContent = async (requestScope: string, generation: number) => {
    try {
      const latest = await api.getViewContent(campaignId, viewId);
      if (!isCurrent(requestScope, generation)) return;
      const normalized = normalizeRoots(latest.data.roots);
      const latestSnapshot: ViewSnapshot = { metadata: snapshot!.metadata, content: latest, roots: normalized, legacy: hasWidget(latest.data.roots) };
      setSnapshot(current => current ? { ...current, content: latest, roots: normalized, legacy: latestSnapshot.legacy } : current);
      if (contentAttempt && !hasWidget(latest.data.roots) && sameRoots(normalized, contentAttempt.roots)) {
        setBaselineRoots(normalized); setRoots(current => sameRoots(current, contentAttempt.roots) ? normalized : current); setContentRevision(latest.contentRevision); setLegacyConversion(false); setContentBlocked(false); setContentAttempt(undefined); setContentServer(undefined); setContentError(undefined); setContentSaved(true);
      } else setContentServer(latestSnapshot);
    } catch (failure) { if (isCurrent(requestScope, generation)) { setVerifyError(failure); recordForbidden(failure); } }
  };
  const readLatestSurface = async (requestScope: string, generation: number) => {
    try {
      const latest = await api.getPresentation(campaignId);
      if (!isCurrent(requestScope, generation)) return;
      setPresentation(latest);
      const attempted = surfaceAttempt;
      const raw = latest.contextParams[`view_${snapshot!.metadata.key}`];
      const descriptor = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, JsonValue>).editorSurface : undefined;
      if (attempted && descriptor === attempted.surface) {
        setBaselineSurface(attempted.surface); setSurface(current => current === attempted.surface ? attempted.surface : current); setSurfaceBlocked(false); setSurfaceAttempt(undefined); setSurfaceServer(undefined); setSurfaceError(undefined); setSurfaceSaved(true);
      } else setSurfaceServer(latest);
    } catch (failure) { if (isCurrent(requestScope, generation)) { setVerifyError(failure); recordForbidden(failure); } }
  };
  const verifySave = async () => {
    if (verifyLock.current || writeLock.current || saving || checking) return;
    verifyLock.current = true;
    const requestScope = activeScope;
    const generation = loadGeneration.current;
    setChecking(true);
    setVerifyError(undefined);
    try { await Promise.all([metadataBlocked ? readLatestMetadata(requestScope, generation) : Promise.resolve(), contentBlocked ? readLatestContent(requestScope, generation) : Promise.resolve(), surfaceBlocked ? readLatestSurface(requestScope, generation) : Promise.resolve()]); }
    finally { verifyLock.current = false; if (isCurrent(requestScope, generation)) setChecking(false); }
  };
  const loadServerMetadata = () => {
    const target = metadataServer;
    if (!target) return;
    const apply = () => {
      const current = metadataServerRef.current;
      if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current
        || !current || current.id !== target.id || current.campaignId !== target.campaignId
        || !sameRevision(current.metadataRevision, target.metadataRevision)) return;
      setName(target.name); setBaselineName(target.name); setMetadataRevision(target.metadataRevision); setSnapshot(currentSnapshot => currentSnapshot ? { ...currentSnapshot, metadata: target } : currentSnapshot); setMetadataBlocked(false); setMetadataAttempt(undefined); setMetadataServer(undefined); setMetadataError(undefined); setMetadataSaved(false);
    };
    if (!metadataDirty) { apply(); return; }
    confirmation.confirm({ title: 'Загрузить серверное название?', message: 'Заменить несохранённое название серверной версией?', confirmLabel: 'Загрузить серверную версию', confirmVariant: 'primary', onConfirm: apply });
  };
  const useMetadataAsBase = () => {
    const target = metadataServer;
    if (!target) return;
    confirmation.confirm({
      title: 'Принять ревизию названия как основу?',
      message: 'Сохранить название и использовать актуальную серверную ревизию как основу? Следующее сохранение сможет заменить серверное название.',
      confirmLabel: 'Использовать ревизию как основу',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = metadataServerRef.current;
        if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current
          || !current || current.id !== target.id || !sameRevision(current.metadataRevision, target.metadataRevision)) return;
        setBaselineName(target.name); setMetadataRevision(target.metadataRevision); setSnapshot(currentSnapshot => currentSnapshot ? { ...currentSnapshot, metadata: target } : currentSnapshot); setMetadataBlocked(false); setMetadataAttempt(undefined); setMetadataServer(undefined); setMetadataError(undefined); setMetadataSaved(false);
      },
    });
  };
  const loadServerContent = () => {
    const target = contentServer;
    if (!target) return;
    const apply = () => {
      const current = contentServerRef.current;
      if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current
        || !current || current.metadata.id !== target.metadata.id
        || !sameRevision(current.content.contentRevision, target.content.contentRevision)) return;
      setRoots(target.roots); setBaselineRoots(target.roots); setContentRevision(target.content.contentRevision); setLegacyConversion(target.legacy); setSnapshot(currentSnapshot => currentSnapshot ? { ...currentSnapshot, content: target.content, roots: target.roots, legacy: target.legacy } : target); setContentBlocked(false); setContentAttempt(undefined); setContentServer(undefined); setContentError(undefined); setContentSaved(false);
    };
    if (!contentDirty) { apply(); return; }
    confirmation.confirm({ title: 'Загрузить серверное дерево?', message: 'Заменить несохранённое дерево серверной версией?', confirmLabel: 'Загрузить серверную версию', confirmVariant: 'primary', onConfirm: apply });
  };
  const useContentAsBase = () => {
    const target = contentServer;
    if (!target) return;
    confirmation.confirm({
      title: 'Принять ревизию дерева как основу?',
      message: 'Сохранить дерево и использовать актуальную серверную ревизию как основу? Следующее сохранение сможет заменить серверное дерево.',
      confirmLabel: 'Использовать ревизию как основу',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = contentServerRef.current;
        if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current
          || !current || current.metadata.id !== target.metadata.id
          || !sameRevision(current.content.contentRevision, target.content.contentRevision)) return;
        setBaselineRoots(target.roots); setContentRevision(target.content.contentRevision); setLegacyConversion(target.legacy); setSnapshot(currentSnapshot => currentSnapshot ? { ...currentSnapshot, content: target.content, roots: target.roots, legacy: target.legacy } : target); setContentBlocked(false); setContentAttempt(undefined); setContentServer(undefined); setContentError(undefined); setContentSaved(false);
      },
    });
  };
  const loadServerSurface = () => {
    const target = surfaceServer;
    const targetSnapshot = snapshot;
    const targetScope = scopeRef.current;
    const targetCampaignId = campaignId;
    if (!target || !targetSnapshot) return;
    const apply = () => {
      const current = surfaceServerRef.current;
      const currentSnapshot = snapshotRef.current;
      if (!mounted.current || scopeRef.current !== targetScope || campaignIdRef.current !== targetCampaignId || !writableRef.current || savingRef.current || checkingRef.current
        || !current || !currentSnapshot || currentSnapshot.metadata.id !== targetSnapshot.metadata.id
        || !sameRevision(current.contentRevision, target.contentRevision)) return;
      const serverSurface = readViewSurface(target, targetSnapshot.metadata.key);
      setPresentation(target); setSurface(serverSurface); setBaselineSurface(serverSurface); setSurfaceBlocked(false); setSurfaceAttempt(undefined); setSurfaceServer(undefined); setSurfaceError(undefined); setSurfaceSaved(false);
    };
    if (!surfaceDirty) { apply(); return; }
    confirmation.confirm({ title: 'Загрузить серверный формат?', message: 'Заменить несохранённый формат серверной версией?', confirmLabel: 'Загрузить серверную версию', confirmVariant: 'primary', onConfirm: apply });
  };
  const useSurfaceAsBase = () => {
    const target = surfaceServer;
    const targetSnapshot = snapshot;
    const targetScope = scopeRef.current;
    const targetCampaignId = campaignId;
    if (!target || !targetSnapshot) return;
    confirmation.confirm({
      title: 'Принять ревизию формата как основу?',
      message: 'Оставить выбранный формат и использовать актуальную серверную версию как основу? Следующее сохранение сможет заменить серверный формат.',
      confirmLabel: 'Использовать ревизию как основу',
      confirmVariant: 'primary',
      onConfirm: () => {
        const current = surfaceServerRef.current;
        const currentSnapshot = snapshotRef.current;
        if (!mounted.current || scopeRef.current !== targetScope || campaignIdRef.current !== targetCampaignId || !writableRef.current || savingRef.current || checkingRef.current
          || !current || !currentSnapshot || currentSnapshot.metadata.id !== targetSnapshot.metadata.id
          || !sameRevision(current.contentRevision, target.contentRevision)) return;
        setPresentation(target); setBaselineSurface(readViewSurface(target, targetSnapshot.metadata.key)); setSurfaceBlocked(false); setSurfaceAttempt(undefined); setSurfaceServer(undefined); setSurfaceError(undefined); setSurfaceSaved(false);
      },
    });
  };

  const saveLocal = () => {
    try {
      const draft: LocalDraft = { ...scope, roots, name, surface, baseContentRevision: contentRevision, baseMetadataRevision: metadataRevision };
      writeLocalDraft(window.localStorage, draft); setDraftOffer({ status: 'available', draft }); setDraftMessage('Локальный черновик сохранён.'); setDraftMessageKind('success');
    } catch { setDraftMessage('Не удалось сохранить локальный черновик.'); setDraftMessageKind('warning'); }
  };
  const restoreLocal = () => {
    const targetOffer = draftOffer;
    const targetSnapshot = snapshot;
    if (!targetOffer || targetOffer.status !== 'available' || !targetSnapshot) return;
    const apply = () => {
      const currentOffer = draftOfferRef.current;
      const currentSnapshot = snapshotRef.current;
      if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current
        || currentOffer !== targetOffer || currentOffer.status !== 'available' || !currentSnapshot
        || currentSnapshot.metadata.id !== targetSnapshot.metadata.id
        || !sameRevision(currentSnapshot.metadata.metadataRevision, targetSnapshot.metadata.metadataRevision)
        || !sameRevision(currentSnapshot.content.contentRevision, targetSnapshot.content.contentRevision)) return;
      const restored = targetOffer.draft;
      const contentMismatch = !sameRevision(restored.baseContentRevision, currentSnapshot.content.contentRevision);
      const metadataMismatch = !sameRevision(restored.baseMetadataRevision, currentSnapshot.metadata.metadataRevision);
      setMetadataRevision(restored.baseMetadataRevision); setContentRevision(restored.baseContentRevision);
      setMetadataAttempt(undefined); setContentAttempt(undefined);
      setMetadataServer(metadataMismatch ? currentSnapshot.metadata : undefined); setContentServer(contentMismatch ? currentSnapshot : undefined);
      setMetadataBlocked(metadataMismatch); setContentBlocked(contentMismatch); setMetadataError(undefined); setContentError(undefined); setVerifyError(undefined);
      setRoots(restored.roots); setName(restored.name); setSurface(restored.surface ?? baselineSurface); setContentSaved(false); setMetadataSaved(false); setSurfaceSaved(false); setDraftMessage('Локальный черновик восстановлен; на сервер ничего не отправлено.');
      setDraftMessageKind('info');
    };
    if (!dirty) { apply(); return; }
    confirmation.confirm({
      title: 'Восстановить локальный черновик?',
      message: 'Заменить текущие несохранённые изменения локальным черновиком?',
      confirmLabel: 'Восстановить черновик',
      onConfirm: apply,
    });
  };
  const deleteLocal = () => {
    try { removeLocalDraft(window.localStorage, scope); setDraftOffer(undefined); setDraftMessage('Локальный черновик удалён.'); setDraftMessageKind('info'); }
    catch { setDraftMessage('Не удалось удалить локальный черновик.'); setDraftMessageKind('warning'); }
  };
  const selectCharacter = (id: string) => {
    setCharacterId(id); setPreviewError(undefined); setCharacterSheet(undefined); const generation = ++previewGeneration.current;
    if (!id) { setPreviewLoading(false); return; }
    const requestScope = activeScope;
    setPreviewLoading(true);
    api.getComputedSheet(campaignId, id).then(sheet => {
      if (mounted.current && previewGeneration.current === generation && scopeRef.current === requestScope) setCharacterSheet(sheet);
    }, failure => { if (mounted.current && previewGeneration.current === generation && scopeRef.current === requestScope) setPreviewError(failure); }).finally(() => { if (mounted.current && previewGeneration.current === generation && scopeRef.current === requestScope) setPreviewLoading(false); });
  };
  const retryCharacters = () => {
    if (characterListLock.current) return;
    characterListLock.current = true; setCharactersError(undefined);
    const generation = ++characterListGeneration.current; const requestScope = activeScope;
    api.listCharacters(campaignId).then(items => { if (mounted.current && characterListGeneration.current === generation && scopeRef.current === requestScope) setCharacters(items.map(item => ({ id: item.id, name: item.name }))); }, failure => { if (mounted.current && characterListGeneration.current === generation && scopeRef.current === requestScope) setCharactersError(failure); }).finally(() => { if (characterListGeneration.current === generation && scopeRef.current === requestScope) characterListLock.current = false; });
  };
  const reconcileDelete = async () => {
    if (!deleteBlocked || deleteBusy) return;
    setDeleteBusy(true); setDeleteRecoveryError(undefined);
    try {
      const latest = await api.getView(campaignId, viewId);
      setMetadataRevision(latest.metadataRevision);
      setSnapshot(current => current ? { ...current, metadata: latest } : current);
      onMetadataChange?.(latest);
      setDeleteBlocked(false);
      setDeleteAbsent(false);
      setDeleteMessage('Отображение найдено. Черновики сохранены; для удаления подтвердите действие заново.');
    } catch (failure) {
      setDeleteRecoveryError(failure);
      if (failure instanceof CampaignApiError && failure.status === 403) reloadPermissions();
      if (failure instanceof CampaignApiError && failure.status === 404) {
        setDeleteBlocked(true);
        setDeleteAbsent(true);
        setDeleteMessage('Отображение сейчас отсутствует или недоступно. Результат исходного запроса не подтверждён; обновите список.');
      }
    } finally { setDeleteBusy(false); }
  };
  const openDeleteViewConfirmation = () => {
    if (!snapshot || !writable || permissionsLoading || globalDirty || loading || saving || checking || deleteLock.current || deleteBlocked || metadataBlocked || contentBlocked || surfaceBlocked || !snapshot.metadata.metadataRevision) return;
    const warning = `Удалить сохранённое отображение «${snapshot.metadata.name}» вместе с его содержимым и сведениями? Назначения не изменяются. Если отображение выбрано назначением по умолчанию, сервер откажет в удалении. ${draftOffer?.status === 'available' ? 'Найденный локальный черновик останется в браузере.' : ''}`;
    setPendingDelete({ scope: activeScope, viewId, revision: snapshot.metadata.metadataRevision, name: snapshot.metadata.name, warning });
  };
  const deleteView = async (target: NonNullable<typeof pendingDelete>) => {
    if (
      !mounted.current
      || target.scope !== activeScope
      || target.viewId !== viewId
      || !snapshot
      || snapshot.metadata.id !== target.viewId
      || !sameRevision(snapshot.metadata.metadataRevision, target.revision)
      || !sameRevision(metadataRevision, target.revision)
      || !writable
      || permissionsLoading
      || globalDirty
      || loading
      || saving
      || checking
      || deleteLock.current
      || deleteBlocked
      || metadataBlocked
      || contentBlocked
      || surfaceBlocked
    ) return;
    deleteLock.current = true; setDeleteBusy(true); setDeleteMessage(''); setDeleteRecoveryError(undefined);
    try {
      await api.deleteView(campaignId, viewId, snapshot.metadata.metadataRevision);
      clearEditorDirty();
      onDeleted?.(viewId);
    } catch (failure) {
      if (failure instanceof CampaignApiError && failure.status === 403) {
        setForbidden(true);
        reloadPermissions();
        setDeleteMessage('Удаление не выполнено: доступ изменился.');
      } else if (failure instanceof CampaignApiError && failure.problem.code === 'view_in_use') {
        setDeleteMessage('Отображение выбрано назначением по умолчанию. Удаление отклонено; назначение не изменено. Измените назначение отдельно.');
      } else {
        const apiError = failure instanceof CampaignApiError ? failure : undefined;
        const needsReconcile = !apiError || apiError.status === 0 || apiError.status === 404 || apiError.status === 409 || apiError.unknownOutcome || apiError.status === 502 || apiError.status === 504 || apiError.problem.code === 'deletion_outcome_unknown';
        setDeleteBlocked(needsReconcile);
        if (apiError?.status === 404) {
          setDeleteAbsent(true);
          setDeleteMessage('Отображение сейчас отсутствует или недоступно. Нельзя подтвердить, связано ли это с текущим запросом. Перечитайте состояние; повторное удаление заблокировано.');
        } else if (apiError?.unknownOutcome || apiError?.status === 0 || apiError?.status === 502 || apiError?.status === 504 || apiError?.problem.code === 'deletion_outcome_unknown') {
          setDeleteMessage('Результат удаления неизвестен. Перечитайте отображение; повторное удаление заблокировано.');
        } else if (apiError?.status === 409 && apiError.problem.code === 'revision_conflict') {
          setDeleteMessage('Отображение изменилось после загрузки. Перечитайте его перед новым подтверждением; повторное удаление заблокировано.');
        } else if (apiError?.status === 409) {
          setDeleteMessage('Удаление отклонено из-за конфликта. Перечитайте отображение; повторное удаление заблокировано.');
        } else {
          setDeleteMessage('Удаление не выполнено. Отображение и его назначения не изменены.');
        }
      }
    } finally { deleteLock.current = false; setDeleteBusy(false); }
  };
  const confirmDeleteView = () => {
    const target = pendingDelete;
    if (
      !target
      || target.scope !== activeScope
      || target.viewId !== viewId
      || !snapshot
      || snapshot.metadata.id !== target.viewId
      || !sameRevision(snapshot.metadata.metadataRevision, target.revision)
      || !sameRevision(metadataRevision, target.revision)
      || !writable
      || permissionsLoading
      || globalDirty
      || loading
      || saving
      || checking
      || deleteLock.current
      || deleteBlocked
      || metadataBlocked
      || contentBlocked
      || surfaceBlocked
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void deleteView(target);
  };
  const effectiveSheet = characterId ? characterSheet : templateSheet;
  const previewName = characterId ? characters.find(character => character.id === characterId)?.name ?? 'Имя персонажа' : 'Имя персонажа';
  const previewDescription = characterId ? effectiveSheet?.description ?? 'Описание персонажа' : 'Описание персонажа';
  const activeUses = snapshot && presentation ? [
    ...(['header', 'card'] as const).filter(item => readSurfaceAssignment(presentation, item) === snapshot.metadata.key).map(item => item === 'header' ? 'Шапка персонажа' : 'Карточка персонажа'),
    ...readPages(presentation).filter(page => page.viewKey === snapshot.metadata.key).map(page => `Страница персонажа «${page.title}»`),
  ] : [];
  const handleRootsChange = useCallback((next: PresentationNode[]) => { setRoots(next); setContentSaved(false); }, []);
  const loadErrorAction = <Button variant="secondary" type="button" onClick={() => setAttempt(value => value + 1)}>Повторить загрузку</Button>;

  return <section className={styles.section} aria-label="Редактор отображения">
    <SectionLoading loading={loading}>
      {Boolean(loadError) && <><ApiError error={loadError} /><div className={styles.recovery}>{loadErrorAction}</div></>}
      {!snapshot && loading && <StatePanel kind="loading">Загрузка раздела…</StatePanel>}
      {snapshot ? <>
        {snapshot.legacy && <Notification kind="info" eventKey={`legacy:${viewId}`}>Старый формат виджета будет переведён в текущий при явном сохранении. Исходные настройки сохранены в модели отображения.</Notification>}
        {draftOffer?.status === 'available' && <div className={styles.draftOffer}><p>Найден локальный черновик.</p><ActionRow><Button type="button" disabled={!writable || saving} onClick={restoreLocal}>Восстановить локальный черновик</Button><Button variant="secondary" type="button" disabled={!writable || saving} onClick={deleteLocal}>Удалить локальный черновик</Button></ActionRow></div>}
        {draftOffer?.status === 'error' && <Notification kind="warning" eventKey={draftOffer.message}>{draftOffer.message}</Notification>}
        {draftMessage && <Notification kind={draftMessageKind} eventKey={draftMessage}>{draftMessage}</Notification>}
        <div className={styles.editorControls}>
            <Field label="Название" htmlFor={nameInputId}><Input variant="single-line" id={nameInputId} value={name} disabled={!writable || saving} onChange={event => { setName(event.target.value); setMetadataSaved(false); }} /></Field>
            <Field label="Предпросмотр" htmlFor={previewSelectId}><Select variant="single-line" id={previewSelectId} value={characterId} disabled={!templateSheet} onChange={event => selectCharacter(event.target.value)}><option value="">Образец на основе шаблона</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</Select></Field>
             <Field label="Назначение" htmlFor={surfaceSelectId}><Select variant="single-line" id={surfaceSelectId} value={surface} disabled={!writable || saving} onChange={event => { setSurface(event.target.value as PresentationSurface); setSurfaceFocus(undefined); setSurfaceSaved(false); }}><option value="page">Страница персонажа</option><option value="header">Шапка персонажа</option><option value="card">Карточка персонажа</option></Select></Field>
        </div>
        {(Boolean(characterId && previewError) || Boolean(charactersError)) && <div className={styles.previewDiagnostics}>
           {Boolean(characterId && previewError) && <><ApiError error={previewError} /><Button variant="secondary" type="button" disabled={previewLoading} onClick={() => selectCharacter(characterId)}>Повторить предпросмотр</Button></>}
           {Boolean(charactersError) && <><ApiError error={charactersError} onRetry={retryCharacters} /><Button variant="secondary" type="button" onClick={retryCharacters}>Повторить загрузку персонажей</Button></>}
        </div>}
          {activeUses.length > 0 && <p className={styles.surfaceUsage}>Используется в: {activeUses.join(', ')}. Сохранение содержимого отображения изменит все эти места.</p>}
         {focusSurface && <p className={styles.surfaceUsage}>Открыто из назначения «{focusSurface === 'header' ? 'Шапка персонажа' : 'Карточка персонажа'}». Формат рабочего макета настраивается отдельно от самого назначения.</p>}
         {templateSheet ? <div className={styles.previewCanvasSection} aria-busy={previewLoading}>
             <PresentationCatalogProvider campaignId={campaignId} characterId={characterId} canRead={Boolean(characterId) && !previewError} canWrite={false} permissionsPending={previewLoading || !characterId || Boolean(previewError)} audience="gm" characterName={previewName} preview>
               <PresentationEditor roots={roots} onChange={handleRootsChange} sheet={effectiveSheet} choicesSheet={templateSheet} sample={!characterId} disabled={!writable || saving} surface={surfaceFocus ?? surface} previewName={previewName} previewDescription={previewDescription} campaignId={campaignId} />
             </PresentationCatalogProvider>
        </div> : null}
         {Boolean(metadataError) && <ApiError error={metadataError} onRetry={!metadataBlocked ? () => void save() : undefined} />}{Boolean(contentError) && <ApiError error={contentError} onRetry={!contentBlocked ? () => void save() : undefined} />}{Boolean(surfaceError) && <ApiError error={surfaceError} onRetry={!surfaceBlocked ? () => void save() : undefined} />}{Boolean(verifyError) && <ApiError error={verifyError} onRetry={() => void verifySave()} />}
         {(metadataBlocked || contentBlocked || surfaceBlocked) && <div className={styles.conflictPanel}>
           <Notification kind="warning" eventKey={`${metadataBlocked}:${contentBlocked}:${surfaceBlocked}:${String(metadataServer?.metadataRevision ?? contentServer?.content.contentRevision ?? surfaceServer?.contentRevision ?? '')}`}>Запись заблокирована до проверки версии. Черновая работа сохранена.</Notification>
           <Button variant="secondary" type="button" disabled={saving || checking || deleteBusy} onClick={() => void verifySave()}>Проверить сохранение</Button>
           {metadataServer ? <div className={styles.serverChoice}><p>Серверное название: {metadataServer.name}</p><ActionRow><Button type="button" disabled={!writable || saving || checking} onClick={loadServerMetadata}>Загрузить серверную версию</Button><Button variant="secondary" type="button" disabled={!writable || saving || checking} onClick={useMetadataAsBase}>Использовать актуальную версию как основу</Button></ActionRow></div> : null}
            {contentServer ? <div className={styles.serverChoice}><p>Серверное дерево содержит {contentServer.roots.length} корневых компонентов.</p><ActionRow><Button type="button" disabled={!writable || saving || checking} onClick={loadServerContent}>Загрузить серверную версию</Button><Button variant="secondary" type="button" disabled={!writable || saving || checking} onClick={useContentAsBase}>Использовать актуальную версию как основу</Button></ActionRow></div> : null}
            {surfaceServer ? <div className={styles.serverChoice}><p>Серверный формат: {readViewSurface(surfaceServer, snapshot.metadata.key) === 'page' ? 'Страница персонажа' : readViewSurface(surfaceServer, snapshot.metadata.key) === 'header' ? 'Шапка персонажа' : 'Карточка персонажа'}.</p><ActionRow><Button type="button" disabled={!writable || saving || checking} onClick={loadServerSurface}>Загрузить серверную версию</Button><Button variant="secondary" type="button" disabled={!writable || saving || checking} onClick={useSurfaceAsBase}>Использовать актуальную версию как основу</Button></ActionRow></div> : null}
         </div>}
         {deleteMessage && <Notification kind={deleteBlocked ? 'warning' : 'info'} eventKey={deleteMessage}>{deleteMessage}</Notification>}
          {deleteBlocked && <div className={styles.recovery}>
            {Boolean(deleteRecoveryError) && <ApiError error={deleteRecoveryError} />}
            {deleteAbsent && <Button type="button" variant="secondary" disabled={deleteBusy} onClick={onRefreshList}>Обновить список отображений</Button>}
            <Button type="button" variant="secondary" disabled={deleteBusy} busy={deleteBusy} onClick={() => void reconcileDelete()}>Перечитать отображение</Button>
         </div>}
         <ActionRow>
          <Button type="button" busy={saving} disabled={!writable || saving || checking || !hasSaveableChanges} onClick={() => void save()}>Сохранить</Button>
            <Button variant="secondary" type="button" disabled={!writable || saving || checking || !dirty} onClick={() => confirmation.confirm({
              title: 'Отменить изменения?',
              message: 'Отменить только ещё не сохранённые изменения?',
              confirmLabel: 'Отменить изменения',
              onConfirm: () => {
                if (!mounted.current || scopeRef.current !== activeScope || !writableRef.current || savingRef.current || checkingRef.current || !dirty) return;
                setName(baselineName); setRoots(baselineRoots); setSurface(baselineSurface); setMetadataSaved(false); setContentSaved(false); setSurfaceSaved(false);
              },
            })}>Отменить изменения</Button>
           <Button variant="secondary" type="button" disabled={!writable || saving} onClick={saveLocal}>Сохранить локальный черновик</Button>
              <Button type="button" variant="danger" disabled={!writable || permissionsLoading || globalDirty || loading || saving || checking || deleteBusy || deleteBlocked || metadataBlocked || contentBlocked || surfaceBlocked} busy={deleteBusy} aria-label={`Удалить отображение ${snapshot.metadata.name}`} onClick={openDeleteViewConfirmation}>{deleteBusy ? 'Удаление…' : 'Удалить отображение'}</Button>
        </ActionRow>
         {metadataSaved && <Notification kind="success" eventKey={`meta:${String(metadataRevision)}`}>Название сохранено отдельно.</Notification>}
         {contentSaved && <Notification kind="success" eventKey={`content:${String(contentRevision)}`}>Содержимое сохранено отдельно.</Notification>}
         {surfaceSaved && <Notification kind="success" eventKey={`surface:${surface}`}>Формат рабочего макета сохранён отдельно.</Notification>}
      </> : null}
    </SectionLoading>
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.scope === activeScope)}
      title={`Удалить сохранённое отображение «${pendingDelete?.name ?? ''}»?`}
      confirmLabel="Удалить отображение"
      disabled={deleteBusy}
      onConfirm={confirmDeleteView}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
    {confirmation.dialog}
  </section>;
};

export default ViewEditor;
