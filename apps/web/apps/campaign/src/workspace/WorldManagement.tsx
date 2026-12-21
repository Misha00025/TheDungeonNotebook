import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { ActionRow, Badge, Button, Checkbox, Field, FieldFeedback, FieldSet, IconButton, Input, List, MarkdownEditor, MarkdownViewer, Notification, Panel, StatePanel, Textarea, Toolbar } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignMobileNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import type { MaterialKind, WorldMaterial, WorldMaterialBody, WorldMaterialCreateRequest, WorldMaterialCreateResult } from './types';
import type { WorldMaterialRef } from './WorldMaterialRef';
import { materialLabels } from './materialLabels';
import { WorldErrorPanel } from './WorldErrorPanel';
import { ApiError } from './Feedback';
import WorldMaterialSecrets from './WorldMaterialSecrets';
import { useConfirmation } from './useConfirmation';
import { isRecoverableWorldMaterialWrite, isWorldMaterialNotFound, useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import type { WorkspaceEditIntent } from './WorkspacePageRequest';
import { MaterialDetailPage } from './MaterialDetailPage';
import type { MaterialDetailHost } from './MaterialDetailPage';
import styles from './World.module.css';

export { WorldErrorPanel };

type WorldMetadataDraft = { title: string; description: string; tags: string[]; isPublished: boolean };
const makeMetadataDraft = (material: WorldMaterial): WorldMetadataDraft => ({
  title: material.title,
  description: material.description,
  tags: [...material.tags],
  isPublished: material.isPublished,
});
const sameTags = (left: string[], right: string[]) => left.length === right.length && left.every((tag, index) => tag === right[index]);
const metadataDraftMatches = (draft: WorldMetadataDraft, material: WorldMaterial) =>
  draft.title === material.title
  && draft.description === material.description
  && sameTags(draft.tags, material.tags)
  && draft.isPublished === material.isPublished;

const WorldTagsEditor: React.FC<{
  idPrefix: string;
  tags: string[];
  disabled: boolean;
  onChange: (tags: string[]) => void;
}> = ({ idPrefix, tags, disabled, onChange }) => <FieldSet legend="Теги" className={styles.tagEditor}>
  {tags.length > 0 && <List layout="vertical" gap="small" stretch className={styles.tagList}>
    {tags.map((tag, index) => {
      const id = `${idPrefix}-tag-${index}`;
      return <ActionRow key={index} className={styles.tagRow}>
        <FieldFeedback getError={() => tag.length === 0 ? 'Тег не может быть пустым. Введите значение или удалите поле.' : undefined}>{feedback => <Input ref={feedback.ref} variant="single-line" id={id} aria-label={`Тег ${index + 1}`} aria-describedby={feedback['aria-describedby']} value={tag} disabled={disabled} aria-invalid={feedback['aria-invalid']} onChange={event => onChange(tags.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} />}</FieldFeedback>
        <IconButton icon="delete" title={`Удалить тег ${index + 1}`} ariaLabel={`Удалить тег ${index + 1}`} size="small" variant="secondary" disabled={disabled} onClick={() => onChange(tags.filter((_, itemIndex) => itemIndex !== index))} />
      </ActionRow>;
    })}
  </List>}
  <ActionRow><Button type="button" size="small" variant="secondary" disabled={disabled} onClick={() => onChange([...tags, ''])}>Добавить тег</Button></ActionRow>
</FieldSet>;

const WorldTagsDisplay: React.FC<{ tags: string[] }> = ({ tags }) => tags.length > 0
  ? <FieldSet legend="Теги"><List layout="horizontal" gap="small">{tags.map((tag, index) => <Badge key={`${index}:${tag}`}>{tag}</Badge>)}</List></FieldSet>
  : null;
export const CreateWorldMaterialPage: React.FC<{
  campaignId: number;
  kind: MaterialKind;
  scope: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  onCancel: () => void;
  onCreated: (material: WorldMaterial, body?: WorldMaterialBody) => void;
}> = ({ campaignId, kind, scope, canWrite, permissionsLoading, onCancel, onCreated }) => {
  const { api } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const [requestId] = useState(() => crypto.randomUUID());
  const retryRequestRef = useRef<WorldMaterialCreateRequest | undefined>(undefined);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const titleId = useId();
  const descriptionId = useId();
  const tagsId = useId();
  const bodyId = useId();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [isPublished, setIsPublished] = useState(false);
  const [createdMaterial, setCreatedMaterial] = useState<WorldMaterial>();
  const [createdBodyVersion, setCreatedBodyVersion] = useState('');
  const [publicationRecovery, setPublicationRecovery] = useState<'check' | 'ready'>();
  const [publicationFailure, setPublicationFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [checkFailure, setCheckFailure] = useState<unknown>();
  const [titleError, setTitleError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const dirty = Boolean(title || description || tags.length > 0 || body || blocked || createdMaterial);
  const hasEmptyTag = tags.some(tag => tag.length === 0);
  const clearDirty = useDirtyDraft(`campaign-material-create-${scope}-${requestId}`, dirty || busy);
  const writeAllowed = canWrite && !permissionsLoading && !forbidden;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    if (!permissionsLoading && canWrite) setForbidden(false);
  }, [canWrite, permissionsLoading]);

  const cancel = () => {
    if (busyRef.current) return;
    onCancel();
  };

  const checkCreation = async () => {
    if (!blocked || !writeAllowed || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setCheckFailure(undefined);
    try {
      if (!retryRequestRef.current) return;
      const created = await api.createMaterial(campaignId, kind, retryRequestRef.current);
      const material = created.material;
      if (mountedRef.current) {
        if (isPublished && !material.isPublished) {
          setCreatedMaterial(material);
          setCreatedBodyVersion('');
          setBlocked(false);
          setFailure(undefined);
          setPublicationFailure(undefined);
          try {
            const published = await api.updateMaterial(campaignId, kind, material.id, {
              title: material.title,
              description: material.description,
              tags: material.tags,
              isPublished: true,
              expectedRevision: material.metadataRevision,
            });
            if (mountedRef.current) {
              clearDirty();
              onCreated(published);
            }
          } catch (error) {
            if (mountedRef.current) {
              setPublicationFailure(error);
              setPublicationRecovery('check');
              if (error instanceof CampaignApiError && error.status === 403) {
                setForbidden(true);
                reloadPermissions();
              }
            }
          }
        } else {
          clearDirty();
          onCreated(material);
        }
      }
    } catch (error) {
      if (mountedRef.current) {
        setCheckFailure(error);
        if (error instanceof CampaignApiError && error.status === 403) {
          setForbidden(true);
          reloadPermissions();
        }
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const checkPublication = async () => {
    if (!createdMaterial || publicationRecovery !== 'check' || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setCheckFailure(undefined);
    try {
      const latest = await api.getMaterial(campaignId, kind, createdMaterial.id);
      if (!mountedRef.current) return;
      if (latest.isPublished) {
        clearDirty();
        onCreated(latest, createdBodyVersion ? { body, bodyVersion: createdBodyVersion } : undefined);
      } else {
        setCreatedMaterial(latest);
        setPublicationRecovery('ready');
      }
    } catch (error) {
      if (mountedRef.current) {
        setCheckFailure(error);
        if (error instanceof CampaignApiError && error.status === 403) {
          setForbidden(true);
          reloadPermissions();
        }
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const publishCreated = async () => {
    if (!createdMaterial || publicationRecovery !== 'ready' || !writeAllowed || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setPublicationFailure(undefined);
    try {
      const published = await api.updateMaterial(campaignId, kind, createdMaterial.id, {
        title: createdMaterial.title,
        description: createdMaterial.description,
        tags: createdMaterial.tags,
        isPublished: true,
        expectedRevision: createdMaterial.metadataRevision,
      });
      if (mountedRef.current) {
        clearDirty();
        onCreated(published, createdBodyVersion ? { body, bodyVersion: createdBodyVersion } : undefined);
      }
    } catch (error) {
      if (mountedRef.current) {
        setPublicationFailure(error);
        setPublicationRecovery('check');
        if (error instanceof CampaignApiError && error.status === 403) {
          setForbidden(true);
          reloadPermissions();
        }
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const submit = async () => {
    if (!writeAllowed || blocked || busyRef.current) return;
    if (!title.trim()) {
      setTitleError(`Введите название ${materialLabels[kind].entityLabel}.`);
      return;
    }
    if (hasEmptyTag) return;
    setTitleError('');
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const request: Parameters<typeof api.createMaterial>[2] = {
        requestId,
        title,
        description,
        tags,
        body,
      };
      retryRequestRef.current ??= request;
      const result: WorldMaterialCreateResult = await api.createMaterial(campaignId, kind, retryRequestRef.current);
      if (mountedRef.current) {
        if (isPublished) {
          setCreatedMaterial(result.material);
          setCreatedBodyVersion(result.bodyVersion);
          setBusy(true);
          try {
            const published = await api.updateMaterial(campaignId, kind, result.material.id, {
              title: result.material.title,
              description: result.material.description,
              tags: result.material.tags,
              isPublished: true,
              expectedRevision: result.material.metadataRevision,
            });
            if (mountedRef.current) {
              clearDirty();
              onCreated(published, { body, bodyVersion: result.bodyVersion });
            }
          } catch (error) {
            if (mountedRef.current) {
              setPublicationFailure(error);
              setPublicationRecovery('check');
              if (error instanceof CampaignApiError && error.status === 403) {
                setForbidden(true);
                reloadPermissions();
              }
            }
          }
          return;
        }
        clearDirty();
        onCreated(result.material, { body, bodyVersion: result.bodyVersion });
      }
    } catch (error) {
      if (mountedRef.current) {
        setFailure(error);
        if (isRecoverableWorldMaterialWrite(error)) setBlocked(true);
        else retryRequestRef.current = undefined;
        if (error instanceof CampaignApiError && error.status === 403) {
          setForbidden(true);
          reloadPermissions();
        }
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  return <Panel className={styles.createPage} title={materialLabels[kind].createTitle}>
      <>
          <div className={styles.createFields}>
            <Field label="Название" htmlFor={titleId} getError={() => titleError || undefined}>
              {({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid }) => <Input variant="single-line" id={id} aria-describedby={describedBy} aria-invalid={invalid} value={title} disabled={busy || blocked || Boolean(createdMaterial)} onChange={event => { setTitle(event.target.value); setTitleError(''); }} />}
            </Field>
            <Field label="Описание" htmlFor={descriptionId}>
              <Textarea variant="multiline" rows={6} id={descriptionId} value={description} disabled={busy || blocked || Boolean(createdMaterial)} onChange={event => setDescription(event.target.value)} />
            </Field>
          <WorldTagsEditor idPrefix={tagsId} tags={tags} disabled={busy || blocked || Boolean(createdMaterial)} onChange={setTags} />
          </div>
          <Field label="Открыть игрокам" htmlFor={`${bodyId}-published`}>
            <Checkbox id={`${bodyId}-published`} checked={isPublished} disabled={busy || blocked || Boolean(createdMaterial)} onChange={event => setIsPublished(event.target.checked)} />
          </Field>
          <MarkdownEditor id={bodyId} value={body} onChange={setBody} disabled={busy || blocked || Boolean(createdMaterial)} height={400} preview="edit" textareaProps={{ 'aria-label': `Текст: ${materialLabels[kind].createLabel}` }} />
        {!writeAllowed && <StatePanel kind="info">{permissionsLoading ? 'Проверяются права записи. Команды временно заблокированы.' : 'Право записи недоступно. Черновик сохранён.'}</StatePanel>}
        {blocked && <StatePanel kind="info" actions={<ActionRow><Button type="button" size="small" disabled={!writeAllowed || busy} onClick={() => void checkCreation()}>Повторить проверку создания</Button></ActionRow>}>
          Результат создания не подтверждён. Повторная команда использует исходный запрос и идентификатор операции.
        </StatePanel>}
        {failure && <WorldErrorPanel error={failure} />}
        {checkFailure && <WorldErrorPanel error={checkFailure} />}
        {createdMaterial && publicationRecovery && <StatePanel kind="info" actions={<ActionRow>
          {publicationRecovery === 'check'
            ? <Button type="button" size="small" disabled={busy} onClick={() => void checkPublication()}>Проверить публикацию</Button>
            : <Button type="button" size="small" disabled={!writeAllowed || busy} onClick={() => void publishCreated()}>Открыть игрокам</Button>}
        </ActionRow>}>
          Создание {materialLabels[kind].entityLabel} подтверждено, но публикация ещё не подтверждена. Содержимое сохранено; повторное создание не выполняется.
        </StatePanel>}
        {publicationFailure && <WorldErrorPanel error={publicationFailure} />}
        <ActionRow justify="end">
          {!blocked && !createdMaterial && <Button type="button" size="small" disabled={!writeAllowed || busy || hasEmptyTag} onClick={() => void submit()}>Создать</Button>}
          <Button variant="secondary" size="small" type="button" disabled={busy} onClick={cancel}>{blocked ? 'Отказаться от проверки' : 'Отмена'}</Button>
        </ActionRow>
      </>
  </Panel>;
};

export const WorldMaterialDetail: React.FC<{
  material: WorldMaterialRef;
  shareAction?: React.ReactNode;
  mode: 'gm' | 'player';
  scope: string;
  canWrite: boolean;
  permissionsLoading: boolean;
  onBack: () => void;
  hidePageBack?: boolean;
  renderMaterialHost?: MaterialDetailHost;
  initialMaterial?: WorldMaterial;
  initialBody?: WorldMaterialBody;
  initialEditRequested?: boolean;
  editIntent?: WorkspaceEditIntent;
  onEditIntentConsumed?: (intent: WorkspaceEditIntent) => void;
  onTitleResolved?: (title: string) => void;
}> = ({ material, shareAction, mode, scope, canWrite, permissionsLoading, onBack, hidePageBack = false, renderMaterialHost, initialMaterial, initialBody, initialEditRequested = false, editIntent, onEditIntentConsumed, onTitleResolved }) => {
  const { campaignId, kind, materialId } = material;
  const campaignNavigatorActive = useContext(CampaignNavigatorContext);
  const mobileCampaignNavigatorActive = useContext(CampaignMobileNavigatorContext);
  const confirmation = useConfirmation();
  const deletion = useWorldMaterialDeletion();
  const { publishMetadataChanged } = useMaterialMetadataChanges();
  const { api } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const metadata = useResource(`${scope}:material:${materialId}`, () => api.getMaterial(campaignId, kind, materialId));
  useEffect(() => { confirmation.cancel(); }, [scope, campaignId, kind, materialId]);
  useEffect(() => deletion.observe(material, metadata.setData), [campaignId, kind, materialId, metadata.setData, deletion.observe]);
  useEffect(() => () => deletion.cancel({ campaignId, kind, materialId }), [campaignId, kind, materialId, deletion.cancel]);
  const bodyCard = metadata.data ?? initialMaterial;
  const bodyEnabled = Boolean(bodyCard && (mode === 'gm' || bodyCard.isPublished));
  const body = useResource(`${scope}:body:${materialId}`, () => api.getMaterialBody(campaignId, kind, materialId), bodyEnabled);
  const [editing, setEditing] = useState(false);
  const [editRequested, setEditRequested] = useState(initialEditRequested);
  const [secretEditRequested, setSecretEditRequested] = useState(false);
  const [metadataDraft, setMetadataDraft] = useState<WorldMetadataDraft>();
  const [bodyDraft, setBodyDraft] = useState<string>();
  const [metadataFailure, setMetadataFailure] = useState<unknown>();
  const [bodyFailure, setBodyFailure] = useState<unknown>();
  const [metadataBlocked, setMetadataBlocked] = useState(false);
  const [bodyBlocked, setBodyBlocked] = useState(false);
  const [metadataCheckFailure, setMetadataCheckFailure] = useState<unknown>();
  const [bodyCheckFailure, setBodyCheckFailure] = useState<unknown>();
  const [metadataVerified, setMetadataVerified] = useState(false);
  const [bodyVerified, setBodyVerified] = useState(false);
  const [metadataChecking, setMetadataChecking] = useState(false);
  const [bodyChecking, setBodyChecking] = useState(false);
  const [metadataSaving, setMetadataSaving] = useState(false);
  const [bodySaving, setBodySaving] = useState(false);
  const [secretDirty, setSecretDirty] = useState(false);
  const [materialSaving, setMaterialSaving] = useState(false);
  const materialSaveBusyRef = useRef(false);
  const [saveNotice, setSaveNotice] = useState<{ key: number; message: string }>();
  const saveNoticeSequence = useRef(0);
  const secretActions = useRef<{ start: () => void; save: () => Promise<boolean>; cancel: () => void; isDirty: () => boolean } | undefined>(undefined);
  const [forbidden, setForbidden] = useState(false);
  const [metadataTitleError, setMetadataTitleError] = useState('');
  const metadataFieldsRef = useRef<HTMLDivElement>(null);
  const metadataBusyRef = useRef(false);
  const bodyBusyRef = useRef(false);
  const writeRevokedRef = useRef(false);
  const consumedWorkspaceEditIntent = useRef<string | undefined>(undefined);
  const metadataCheckBusyRef = useRef(false);
  const bodyCheckBusyRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const tagsId = useId();
  const publishedId = useId();
  const bodyId = useId();
  const item = metadata.data;
  useEffect(() => {
    if (!metadata.loading && !metadata.error && !forbidden && item) onTitleResolved?.(item.title);
  }, [forbidden, item, metadata.error, metadata.loading, onTitleResolved]);
  const bodyData = body.data;
  const metadataDirty = Boolean(item && metadataDraft && !metadataDraftMatches(metadataDraft, item));
  const bodyDirty = Boolean(bodyData && bodyDraft !== undefined && bodyDraft !== bodyData.body);
  const secretHasDraft = secretDirty || Boolean(secretActions.current?.isDirty());
  const hasEmptyMetadataTag = Boolean(metadataDraft?.tags.some(tag => tag.length === 0));
  const writeAllowed = mode === 'gm' && canWrite && !permissionsLoading && !forbidden;
  const unavailableToPlayer = mode === 'player' && item && !item.isPublished;
  const deletionStatus = deletion.statusFor(material);
  const deleteBusy = deletionStatus?.busy ?? false;
  const deleteBlocked = deletionStatus?.blocked ?? false;
  const deleteFailure = deletionStatus?.failure;
  const deleteCheckFailure = deletionStatus?.checkFailure;
  const deleteVerified = deletionStatus?.verified ?? false;
  const deleteChecking = deletionStatus?.checking ?? false;
  const deleteMissing = deletionStatus?.missing ?? false;
  const deleteGuardsRef = useRef<{ item?: WorldMaterial; writeAllowed: boolean; blocked: boolean; saving: boolean }>({
    item,
    writeAllowed,
    blocked: deleteBlocked,
    saving: false,
  });
  deleteGuardsRef.current = { item, writeAllowed, blocked: deleteBlocked, saving: materialSaving };
  const clearDirty = useDirtyDraft(`campaign-material-${scope}-${kind}-${materialId}`, editing && (metadataDirty || bodyDirty || secretHasDraft || metadataBlocked || bodyBlocked || metadataSaving || bodySaving || materialSaving) || deleteBlocked || deleteBusy);

  useEffect(() => {
    if (initialMaterial && !metadata.data) metadata.setData(initialMaterial);
  }, [initialMaterial, metadata.data, metadata.setData]);
  useEffect(() => {
    if (initialBody && !body.data) body.setData(initialBody);
  }, [initialBody, body.data, body.setData]);
  useEffect(() => {
    if (!permissionsLoading && canWrite) { setForbidden(false); writeRevokedRef.current = false; }
  }, [canWrite, permissionsLoading]);
  useEffect(() => {
    if (metadata.error instanceof CampaignApiError && metadata.error.status === 403) {
      setForbidden(true);
      reloadPermissions();
    }
  }, [metadata.error, reloadPermissions]);
  useEffect(() => {
    if (body.error instanceof CampaignApiError && body.error.status === 403) {
      setForbidden(true);
      reloadPermissions();
    }
  }, [body.error, reloadPermissions]);

  const handleForbidden = (error: unknown) => {
    if (error instanceof CampaignApiError && error.status === 403) {
      writeRevokedRef.current = true;
      setForbidden(true);
      reloadPermissions();
    }
  };
  useEffect(() => {
    if (
      deletionStatus?.failure instanceof CampaignApiError && deletionStatus.failure.status === 403
      || deletionStatus?.checkFailure instanceof CampaignApiError && deletionStatus.checkFailure.status === 403
    ) {
      setForbidden(true);
    }
  }, [deletionStatus?.checkFailure, deletionStatus?.failure]);

  const startEditing = () => {
    if (!writeAllowed || !item || !bodyData) return;
    setMetadataDraft(makeMetadataDraft(item));
    setBodyDraft(bodyData.body);
    setMetadataFailure(undefined);
    setBodyFailure(undefined);
    setMetadataTitleError('');
    setEditRequested(false);
    setEditing(true);
  };
  useEffect(() => {
    if (!editRequested || !writeAllowed || !item || !bodyData || editing) return;
    startEditing();
  }, [editRequested, writeAllowed, item, bodyData, editing, startEditing]);
  useEffect(() => {
    const intent = editIntent;
    if (!intent || consumedWorkspaceEditIntent.current === intent.token) return;
    const consume = () => {
      consumedWorkspaceEditIntent.current = intent.token;
      onEditIntentConsumed?.(intent);
    };
    if (editing) {
      consume();
      return;
    }
    if (metadataBusyRef.current || bodyBusyRef.current || deleteBusy || deleteBlocked || metadataBlocked || bodyBlocked) {
      consume();
      return;
    }
    if (permissionsLoading || metadata.loading || body.loading) return;
    if (!writeAllowed) {
      consume();
      return;
    }
    if (!item) {
      if (metadata.error instanceof CampaignApiError && [403, 404].includes(metadata.error.status)) consume();
      return;
    }
    if (unavailableToPlayer) {
      consume();
      return;
    }
    if (!bodyData) {
      if (body.error instanceof CampaignApiError && [403, 404].includes(body.error.status)) consume();
      return;
    }
    startEditing();
    consume();
  }, [
    body.data,
    body.error,
    body.loading,
    bodyData,
    canWrite,
    deleteBlocked,
    deleteBusy,
    editIntent?.token,
    editing,
    item,
    metadata.data,
    metadata.error,
    metadata.loading,
    metadataBlocked,
    mode,
    onEditIntentConsumed,
    permissionsLoading,
    startEditing,
    unavailableToPlayer,
    writeAllowed,
    bodyBlocked,
  ]);

  const finishCancelEditing = () => {
    if (metadataBusyRef.current || bodyBusyRef.current || materialSaveBusyRef.current) return;
    secretActions.current?.cancel();
    setSecretEditRequested(false);
    setSecretDirty(false);
    setMetadataDraft(undefined);
    setBodyDraft(undefined);
    setMetadataFailure(undefined);
    setBodyFailure(undefined);
    setMetadataCheckFailure(undefined);
    setBodyCheckFailure(undefined);
    setMetadataBlocked(false);
    setBodyBlocked(false);
    setMetadataVerified(false);
    setBodyVerified(false);
    setEditRequested(false);
    setEditing(false);
  };
  const cancelEditing = () => {
    if (metadataBusyRef.current || bodyBusyRef.current || materialSaveBusyRef.current) return;
    if (!metadataDirty && !bodyDirty && !secretHasDraft && !metadataBlocked && !bodyBlocked) { finishCancelEditing(); return; }
    confirmation.confirm({
      title: `Отменить изменения ${materialLabels[kind].entityLabel}?`,
      message: `Отменить несохранённые изменения и состояние восстановления ${materialLabels[kind].entityLabel}?`,
      confirmLabel: 'Отменить изменения',
      onConfirm: finishCancelEditing,
    });
  };

  const saveMetadata = async (): Promise<boolean> => {
    if (!metadataDirty) return true;
    if (!writeAllowed || writeRevokedRef.current || !item || !metadataDraft || metadataBlocked || metadataBusyRef.current) return false;
    if (hasEmptyMetadataTag) {
      metadataFieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return false;
    }
    if (!metadataDraft.title.trim()) {
      setMetadataTitleError(`Введите название ${materialLabels[kind].entityLabel}.`);
      return false;
    }
    setMetadataTitleError('');
    metadataBusyRef.current = true;
    setMetadataSaving(true);
    setMetadataFailure(undefined);
    try {
      const saved = await api.updateMaterial(campaignId, kind, materialId, {
        title: metadataDraft.title,
        description: metadataDraft.description,
        tags: metadataDraft.tags,
        isPublished: metadataDraft.isPublished,
        expectedRevision: item.metadataRevision,
      });
      metadata.setData(saved);
      publishMetadataChanged({ entity: 'world', ref: material, previousRevision: item.metadataRevision, metadata: saved });
      setMetadataDraft(makeMetadataDraft(saved));
      setMetadataBlocked(false);
      setMetadataVerified(false);
      setMetadataCheckFailure(undefined);
      return true;
    } catch (error) {
      setMetadataFailure(error);
      if (isRecoverableWorldMaterialWrite(error)) {
        setMetadataBlocked(true);
        setMetadataVerified(false);
      }
      handleForbidden(error);
      return false;
    } finally {
      metadataBusyRef.current = false;
      setMetadataSaving(false);
    }
  };

  const saveBody = async (): Promise<boolean> => {
    if (!bodyDirty) return true;
    if (!writeAllowed || writeRevokedRef.current || !bodyData || bodyDraft === undefined || bodyBlocked || bodyBusyRef.current) return false;
    bodyBusyRef.current = true;
    setBodySaving(true);
    setBodyFailure(undefined);
    try {
      const saved = await api.updateMaterialBody(campaignId, kind, materialId, { body: bodyDraft, expectedVersion: bodyData.bodyVersion });
      body.setData(saved);
      setBodyDraft(saved.body);
      setBodyBlocked(false);
      setBodyVerified(false);
      setBodyCheckFailure(undefined);
      return true;
    } catch (error) {
      setBodyFailure(error);
      if (isRecoverableWorldMaterialWrite(error)) {
        setBodyBlocked(true);
        setBodyVerified(false);
      }
      handleForbidden(error);
      return false;
    } finally {
      bodyBusyRef.current = false;
      setBodySaving(false);
    }
  };

  const saveMaterial = async () => {
    if (!writeAllowed || materialSaveBusyRef.current || metadataSaving || bodySaving || deleteBusy) return;
    if (hasEmptyMetadataTag) {
      metadataFieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    if (metadataDirty && !metadataDraft?.title.trim()) {
      setMetadataTitleError(`Введите название ${materialLabels[kind].entityLabel}.`);
      metadataFieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    materialSaveBusyRef.current = true;
    writeRevokedRef.current = false;
    setMaterialSaving(true);
    setSaveNotice(undefined);
    let metadataOk = !metadataDirty;
    let bodyOk = !bodyDirty;
    const secretChanged = secretDirty || Boolean(secretActions.current?.isDirty());
    let secretOk = !secretChanged;
    const hideFirst = Boolean(metadataDirty && item?.isPublished && metadataDraft && !metadataDraft.isPublished);
    const publishAfterBody = Boolean(metadataDirty && item && !item.isPublished && metadataDraft?.isPublished && bodyDirty);
    try {
      if (hideFirst) {
        metadataOk = await saveMetadata();
        if (metadataOk && bodyDirty) bodyOk = await saveBody();
      } else if (publishAfterBody) {
        bodyOk = await saveBody();
        if (bodyOk) metadataOk = await saveMetadata();
      } else {
        if (metadataDirty) metadataOk = await saveMetadata();
        if (bodyDirty) bodyOk = await saveBody();
      }
      if (secretChanged) secretOk = !writeRevokedRef.current && (await secretActions.current?.save() ?? false);
      if (metadataOk && bodyOk && secretOk) {
        setSecretEditRequested(false);
        setEditing(false);
        setMetadataDraft(undefined);
        setBodyDraft(undefined);
        setSaveNotice(undefined);
        return;
      }
      const remaining = [
        !metadataOk ? 'описание материала' : undefined,
        !bodyOk ? 'текст' : undefined,
        !secretOk ? 'секрет' : undefined,
      ].filter((value): value is string => Boolean(value));
      const savedAny = metadataDirty && metadataOk || bodyDirty && bodyOk || secretChanged && secretOk;
      const publicRemaining = !metadataOk && metadataDirty || !bodyOk && bodyDirty;
      saveNoticeSequence.current += 1;
      setSaveNotice({ key: saveNoticeSequence.current, message: !publicRemaining && !secretOk
        ? 'Материал сохранён. Не получилось записать секрет.'
        : savedAny ? `Материал сохранён частично. Не получилось записать: ${remaining.join(', ')}.`
          : `Не получилось записать: ${remaining.join(', ')}.` });
    } finally {
      materialSaveBusyRef.current = false;
      setMaterialSaving(false);
    }
  };

  const checkMetadata = async () => {
    if (!metadataBlocked || metadataCheckBusyRef.current) return;
    metadataCheckBusyRef.current = true;
    setMetadataChecking(true);
    setMetadataCheckFailure(undefined);
    setMetadataVerified(false);
    try {
      const latest = await api.getMaterial(campaignId, kind, materialId);
      metadata.setData(latest);
      setMetadataVerified(true);
    } catch (error) {
      setMetadataCheckFailure(error);
      handleForbidden(error);
    } finally {
      metadataCheckBusyRef.current = false;
      setMetadataChecking(false);
    }
  };

  const checkBody = async () => {
    if (!bodyBlocked || bodyCheckBusyRef.current) return;
    bodyCheckBusyRef.current = true;
    setBodyChecking(true);
    setBodyCheckFailure(undefined);
    setBodyVerified(false);
    try {
      const latest = await api.getMaterialBody(campaignId, kind, materialId);
      body.setData(latest);
      setBodyVerified(true);
    } catch (error) {
      setBodyCheckFailure(error);
      handleForbidden(error);
    } finally {
      bodyCheckBusyRef.current = false;
      setBodyChecking(false);
    }
  };

  const continueMetadata = () => {
    if (!metadataVerified) return;
    setMetadataBlocked(false);
    setMetadataVerified(false);
    setMetadataFailure(undefined);
    setMetadataCheckFailure(undefined);
  };

  const continueBody = () => {
    if (!bodyVerified) return;
    setBodyBlocked(false);
    setBodyVerified(false);
    setBodyFailure(undefined);
    setBodyCheckFailure(undefined);
  };

  const openDeleteConfirmation = () => {
    if (!item) return;
    const revision = item.metadataRevision;
    const canDelete = () => {
      const current = deleteGuardsRef.current;
      return current.writeAllowed
        && !current.blocked
        && !current.saving
        && !materialSaveBusyRef.current
        && Boolean(current.item)
        && current.item!.id === materialId
        && String(current.item!.metadataRevision) === String(revision)
        && !metadataBusyRef.current
        && !bodyBusyRef.current;
    };
    if (!canDelete()) return;
    deletion.request({
      ref: material,
      title: item.title,
      label: materialLabels[kind].entityLabel,
      revision,
      canDelete,
      onConfirmed: clearDirty,
      onLatest: metadata.setData,
    });
  };
  useEffect(() => deletion.registerOpenRequest(material, openDeleteConfirmation), [campaignId, kind, materialId, deletion.registerOpenRequest, openDeleteConfirmation]);

  const backAction = hidePageBack || (campaignNavigatorActive && (kind !== 'rules' || mobileCampaignNavigatorActive)) ? null : <Button type="button" size="small" variant="secondary" onClick={onBack}>К списку</Button>;
  const canShare = Boolean(shareAction && item && !metadata.loading && !metadata.error && !body.loading && !body.error
    && !forbidden && !unavailableToPlayer);
  const renderPage = (title: string, children: React.ReactNode, titleAside?: React.ReactNode, actions?: React.ReactNode, closeDisabled = false) => <MaterialDetailPage
    title={title}
    typeLabel={materialLabels[kind].createLabel}
    titleAside={titleAside}
    actions={actions}
    closeDisabled={closeDisabled}
    renderHost={renderMaterialHost}
  >{children}</MaterialDetailPage>;
  if (metadata.loading && !item) {
    return renderPage(materialLabels[kind].createLabel, <StatePanel kind="loading">Загрузка {materialLabels[kind].entityLabel}…</StatePanel>, undefined, backAction, metadataSaving || bodySaving);
  }
  if (metadata.error && !item) {
    return renderPage(materialLabels[kind].createLabel, <WorldErrorPanel error={metadata.error} onRetry={metadata.reload} />, undefined, backAction, metadataSaving || bodySaving);
  }
  if (!item || unavailableToPlayer) {
    return renderPage(materialLabels[kind].createLabel, <StatePanel kind="empty">{materialLabels[kind].createLabel} недоступно или не найдено</StatePanel>, undefined, backAction, metadataSaving || bodySaving);
  }

  const readBody = <>
    {!editing && item.tags.length > 0 && <WorldTagsDisplay tags={item.tags} />}
    {metadata.error && <WorldErrorPanel error={metadata.error} onRetry={metadata.reload} />}
    {body.loading && !bodyData && <StatePanel kind="loading">Загрузка текста…</StatePanel>}
    {body.error && <WorldErrorPanel error={body.error} onRetry={body.reload} />}
    {bodyData?.body.trim() && !editing && <MarkdownViewer value={bodyData.body} className={styles.markdown} />}
    {!editing && !metadata.error && !body.loading && !body.error && !item.description.trim() && !bodyData?.body.trim()
      && <p>Описание отсутствует.</p>}
  </>;
  const detailActions = <Toolbar><ActionRow justify="end">
    {canShare ? shareAction : null}
    {editing && <Button type="button" size="small" disabled={!writeAllowed || materialSaving || metadataSaving || bodySaving || (!metadataDirty && !bodyDirty && !secretHasDraft)} busy={materialSaving} onClick={() => void saveMaterial()}>Сохранить</Button>}
    {editing && <Button type="button" size="small" variant="secondary" disabled={materialSaving || metadataSaving || bodySaving} onClick={cancelEditing}>Отмена</Button>}
    {backAction}
  </ActionRow></Toolbar>;
  const titleAside = mode === 'gm' ? <ActionRow><Badge>{item.isPublished ? 'Открыт игрокам' : 'Закрыт'}</Badge></ActionRow> : undefined;
  const headerActions = editing ? detailActions : <ActionRow justify="end">
    {canShare ? shareAction : null}
    {mode === 'gm' && <>
      <IconButton icon="edit" title={`Изменить ${materialLabels[kind].entityLabel}`} ariaLabel={`Изменить ${materialLabels[kind].entityLabel}`} size="small" variant="ghost" disabled={!writeAllowed || body.loading || !bodyData} onClick={startEditing} />
      <IconButton icon="delete" title={`Удалить ${materialLabels[kind].entityLabel}`} ariaLabel={`Удалить ${materialLabels[kind].entityLabel}`} size="small" variant="danger" disabled={!writeAllowed || deleteBusy || deleteBlocked || materialSaving} onClick={openDeleteConfirmation} />
    </>}
    {backAction}
  </ActionRow>;
  const detail = <>
    {!editing && item.description.trim() && <section><p>{item.description}</p></section>}
      {mode === 'gm' && permissionsLoading && <StatePanel kind="info">Проверяются права записи. Команды управления временно заблокированы.</StatePanel>}
      {mode === 'gm' && !permissionsLoading && !writeAllowed && <StatePanel kind="info">Право записи недоступно. Черновик сохранён; команды управления заблокированы.</StatePanel>}
      <section>{readBody}</section>
      {editing && metadataDraft && bodyDraft !== undefined && <>
        {saveNotice && <Notification kind="warning" eventKey={`${scope}:material-save:${saveNotice.key}`}>{saveNotice.message}</Notification>}
        <Panel>
          <>
            <div ref={metadataFieldsRef} className={styles.metadataFields}>
              <Field label="Название" htmlFor={titleId} getError={() => metadataTitleError || undefined}>
                {({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid }) => <Input variant="single-line" id={id} aria-describedby={describedBy} aria-invalid={invalid} value={metadataDraft.title} disabled={materialSaving || metadataSaving} onChange={event => { setMetadataDraft(current => current ? { ...current, title: event.target.value } : current); setMetadataTitleError(''); }} />}
              </Field>
              <Field label="Описание" htmlFor={descriptionId}>
                <Textarea variant="multiline" rows={6} id={descriptionId} value={metadataDraft.description} disabled={materialSaving || metadataSaving} onChange={event => setMetadataDraft(current => current ? { ...current, description: event.target.value } : current)} />
              </Field>
              <WorldTagsEditor idPrefix={tagsId} tags={metadataDraft.tags} disabled={materialSaving || metadataSaving} onChange={tags => setMetadataDraft(current => current ? { ...current, tags } : current)} />
              <Field label="Открыть игрокам" htmlFor={publishedId}>
                <Checkbox id={publishedId} checked={metadataDraft.isPublished} disabled={materialSaving || metadataSaving} onChange={event => setMetadataDraft(current => current ? { ...current, isPublished: event.target.checked } : current)} />
              </Field>
            </div>
            {metadataFailure && !saveNotice && <ApiError error={metadataFailure} context="edit-write" />}
          </>
        </Panel>
        <Panel>
          <>
            <MarkdownEditor id={bodyId} value={bodyDraft} onChange={setBodyDraft} disabled={materialSaving || bodySaving} height={500} preview="edit" textareaProps={{ 'aria-label': `Текст: ${materialLabels[kind].createLabel}` }} />
            {bodyFailure && !saveNotice && <ApiError error={bodyFailure} context="edit-write" />}
          </>
        </Panel>
      </>}
      {deleteBlocked && <StatePanel kind="info" actions={<ActionRow><Button type="button" size="small" disabled={deleteChecking} onClick={() => deletion.check(material)}>Проверить данные</Button></ActionRow>}>
        <>
          Результат удаления не подтверждён. {materialLabels[kind].createLabel} не считается удалённым; повторное удаление заблокировано до проверки.
          {deleteMissing && <StatePanel kind="empty">{materialLabels[kind].createLabel} недоступно или не найдено</StatePanel>}
          {deleteCheckFailure && !isWorldMaterialNotFound(deleteCheckFailure) && <WorldErrorPanel error={deleteCheckFailure} />}
        </>
      </StatePanel>}
      {deleteVerified && <Notification kind="info" eventKey={`${scope}:${String(item.metadataRevision)}:delete-checked`}>Карточка перечитана. Проверьте её перед отдельным запросом на удаление.</Notification>}
      {deleteFailure && !isWorldMaterialNotFound(deleteFailure) && <WorldErrorPanel error={deleteFailure} />}
    {mode === 'gm' && <WorldMaterialSecrets
      key={`${scope}:secrets:${materialId}`}
      campaignId={campaignId}
      kind={kind}
      materialId={materialId}
      scope={scope}
      canWrite={canWrite}
      permissionsLoading={permissionsLoading}
      coordinated
      editingRequested={secretEditRequested}
      onDirtyChange={setSecretDirty}
      onRequestEdit={() => {
        if (editing) secretActions.current?.start();
        else { setSecretEditRequested(true); setEditRequested(true); }
      }}
      onActions={actions => { secretActions.current = actions; }}
    />}
    {confirmation.dialog}
  </>;
  return renderPage(item.title, detail, titleAside, headerActions, materialSaving || metadataSaving || bodySaving || deleteBusy);
};
