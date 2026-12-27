import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActionRow, Badge, Button, Notification, StatePanel } from '@tdn/shared';
import type { Tool, DocumentModel, ReadObjectSummaryField } from '@tdn/shared';
import { useDirtyDraft, useWorkspace } from './Workspace';
import { CampaignMobileNavigatorContext, CampaignNavigatorContext, useCampaignWorkspace } from './Shell';
import { useResource } from './hooks';
import { CampaignApiError } from './api';
import type { MaterialKind, WorldMaterial, WorldMaterialBody, WorldMaterialCreateRequest, WorldMaterialCreateResult, WorldMaterialSecret } from './types';
import type { WorldMaterialRef } from './WorldMaterialRef';
import { materialLabels } from './materialLabels';
import { WorldErrorPanel } from './WorldErrorPanel';
import { ApiError } from './Feedback';
import { useConfirmation } from './useConfirmation';
import { isRecoverableWorldMaterialWrite, isWorldMaterialNotFound, useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import type { WorkspaceEditIntent } from './WorkspacePageRequest';
import { DocumentPage } from './DocumentPage';
import type { DocumentPageHost } from './DocumentPage';
import styles from './World.module.css';

export { WorldErrorPanel };

type WorldMetadataDraft = { title: string; description: string; tags: string[]; isPublished: boolean };
type PrivateMaterialFlow = {
  identity: string;
  baseline?: WorldMaterialSecret;
  draft?: string;
  failure?: unknown;
  checkFailure?: unknown;
  blocked?: boolean;
  verified?: boolean;
  saving?: boolean;
  checking?: boolean;
};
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
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagKeys, setTagKeys] = useState<string[]>([]);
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

  const disabled = busy || blocked || Boolean(createdMaterial);
  const document: DocumentModel = {
    summary: {
      title: { mode: 'edit', label: 'Название', raw: title, change: value => { setTitle(value); setTitleError(''); }, disabled, validation: titleError || undefined },
      description: { mode: 'edit', label: 'Описание', raw: description, change: setDescription, disabled },
      tags: {
        mode: 'edit',
        disabled,
        rows: tags.map((value, index) => ({
          key: tagKeys[index] ?? String(index),
          value,
          label: `Тег ${index + 1}`,
          validation: value.length === 0 ? 'Тег не может быть пустым. Введите значение или удалите поле.' : undefined,
          change: next => setTags(tags.map((tag, itemIndex) => itemIndex === index ? next : tag)),
          remove: () => {
            setTags(tags.filter((_, itemIndex) => itemIndex !== index));
            setTagKeys(tagKeys.filter((_, itemIndex) => itemIndex !== index));
          },
        })),
        add: () => {
          setTags([...tags, '']);
          setTagKeys([...tagKeys, crypto.randomUUID()]);
        },
      },
      tools: [
        { id: 'create', icon: 'add', label: 'Создать', variant: 'primary', disabled: !writeAllowed || busy || blocked || Boolean(createdMaterial) || hasEmptyTag, busy, onClick: () => void submit() },
        { id: 'cancel', icon: 'close', label: blocked ? 'Отказаться от проверки' : 'Отмена', variant: 'secondary', disabled: busy, onClick: cancel },
      ] satisfies readonly Tool[],
    },
    parameterGroups: [{
      key: 'publication',
      kind: 'service',
      fields: [{ key: 'isPublished', kind: 'checked', label: 'Открыть игрокам', value: { mode: 'edit', label: 'Открыть игрокам', raw: isPublished, change: setIsPublished, disabled } }],
    }],
    body: { mode: 'edit', text: body, change: setBody, disabled, label: `Текст: ${materialLabels[kind].createLabel}` },
    documents: [],
  };
  return <DocumentPage title={{ mode: 'read', value: materialLabels[kind].createTitle }} document={document}>
    <>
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
    </>
  </DocumentPage>;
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
  renderDocumentHost?: DocumentPageHost;
  initialMaterial?: WorldMaterial;
  initialBody?: WorldMaterialBody;
  initialEditRequested?: boolean;
  editIntent?: WorkspaceEditIntent;
  onEditIntentConsumed?: (intent: WorkspaceEditIntent) => void;
  onTitleResolved?: (title: string) => void;
}> = ({ material, shareAction, mode, scope, canWrite, permissionsLoading, onBack, hidePageBack = false, renderDocumentHost, initialMaterial, initialBody, initialEditRequested = false, editIntent, onEditIntentConsumed, onTitleResolved }) => {
  const { campaignId, kind, materialId } = material;
  const campaignNavigatorActive = useContext(CampaignNavigatorContext);
  const mobileCampaignNavigatorActive = useContext(CampaignMobileNavigatorContext);
  const confirmation = useConfirmation();
  const deletion = useWorldMaterialDeletion();
  const { publishMetadataChanged } = useMaterialMetadataChanges();
  const { api, sessionKey } = useWorkspace();
  const { reloadPermissions } = useCampaignWorkspace();
  const metadata = useResource(`${scope}:material:${materialId}`, () => api.getMaterial(campaignId, kind, materialId));
  const item = metadata.data;
  useEffect(() => { confirmation.cancel(); }, [scope, campaignId, kind, materialId]);
  useEffect(() => deletion.observe(material, metadata.setData), [campaignId, kind, materialId, metadata.setData, deletion.observe]);
  useEffect(() => () => deletion.cancel({ campaignId, kind, materialId }), [campaignId, kind, materialId, deletion.cancel]);
  const bodyCard = metadata.data ?? initialMaterial;
  const bodyEnabled = Boolean(bodyCard && (mode === 'gm' || bodyCard.isPublished));
  const body = useResource(`${scope}:body:${materialId}`, () => api.getMaterialBody(campaignId, kind, materialId), bodyEnabled);
  const [editing, setEditing] = useState(false);
  const [editRequested, setEditRequested] = useState(initialEditRequested);
  const [forbidden, setForbidden] = useState(false);
  const privateIdentity = `${scope}:${sessionKey}:${campaignId}:${kind}:${materialId}:${mode}`;
  const privateReadEnabled = mode === 'gm' && canWrite && !permissionsLoading && !forbidden && Boolean(item);
  const privateResource = useResource(
    `${privateIdentity}:secret`,
    () => api.getMaterialSecrets(campaignId, kind, materialId),
    privateReadEnabled,
  );
  const [privateFlow, setPrivateFlow] = useState<PrivateMaterialFlow>();
  const privateState = privateFlow?.identity === privateIdentity ? privateFlow : undefined;
  const privateBaseline = privateState?.baseline ?? privateResource.data;
  const privateDraft = privateState?.draft;
  const [metadataTagKeys, setMetadataTagKeys] = useState<string[]>([]);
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
  const [materialSaving, setMaterialSaving] = useState(false);
  const materialSaveBusyRef = useRef(false);
  const [saveNotice, setSaveNotice] = useState<{ key: number; message: string }>();
  const saveNoticeSequence = useRef(0);
  const [metadataTitleError, setMetadataTitleError] = useState('');
  const metadataFieldsRef = useRef<HTMLDivElement>(null);
  const metadataBusyRef = useRef(false);
  const bodyBusyRef = useRef(false);
  const privateBusyRef = useRef(false);
  const writeRevokedRef = useRef(false);
  const consumedWorkspaceEditIntent = useRef<string | undefined>(undefined);
  const metadataCheckBusyRef = useRef(false);
  const bodyCheckBusyRef = useRef(false);
  useEffect(() => {
    if (!metadata.loading && !metadata.error && !forbidden && item) onTitleResolved?.(item.title);
  }, [forbidden, item, metadata.error, metadata.loading, onTitleResolved]);
  const bodyData = body.data;
  const metadataDirty = Boolean(item && metadataDraft && !metadataDraftMatches(metadataDraft, item));
  const bodyDirty = Boolean(bodyData && bodyDraft !== undefined && bodyDraft !== bodyData.body);
  const secretDirty = Boolean(privateDraft !== undefined && privateBaseline && privateDraft !== (privateBaseline.body ?? ''));
  const secretHasDraft = secretDirty || Boolean(privateState?.blocked);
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
  deleteGuardsRef.current = { item, writeAllowed, blocked: deleteBlocked, saving: materialSaving || Boolean(privateState?.saving || privateState?.checking) };
  const privateIdentityRef = useRef(privateIdentity);
  privateIdentityRef.current = privateIdentity;
  const updatePrivateFlow = (update: Partial<PrivateMaterialFlow>) => setPrivateFlow(current => ({
    ...(current?.identity === privateIdentity ? current : { identity: privateIdentity }),
    ...update,
    identity: privateIdentity,
  }));
  const clearDirty = useDirtyDraft(`campaign-material-${scope}-${kind}-${materialId}`, editing && (metadataDirty || bodyDirty || secretHasDraft || metadataBlocked || bodyBlocked || metadataSaving || bodySaving || privateState?.saving || privateState?.checking || materialSaving) || deleteBlocked || deleteBusy);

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
    setForbidden(false);
    writeRevokedRef.current = false;
    setPrivateFlow(current => current?.identity === privateIdentity ? current : undefined);
  }, [privateIdentity]);
  useEffect(() => {
    if (!editing || !privateReadEnabled || !privateResource.data || privateState?.draft !== undefined) return;
    updatePrivateFlow({
      baseline: privateState?.baseline ?? privateResource.data,
      draft: privateResource.data.body ?? '',
    });
  }, [editing, privateIdentity, privateReadEnabled, privateResource.data, privateState?.baseline, privateState?.draft]);
  useEffect(() => {
    if (canWrite || permissionsLoading || privateFlow?.identity !== privateIdentity) return;
    setPrivateFlow(undefined);
  }, [canWrite, permissionsLoading, privateFlow?.identity, privateIdentity]);
  useEffect(() => {
    if (metadata.error instanceof CampaignApiError && metadata.error.status === 403) {
      writeRevokedRef.current = true;
      setForbidden(true);
      setPrivateFlow(undefined);
      reloadPermissions();
    }
  }, [metadata.error, reloadPermissions]);
  useEffect(() => {
    if (body.error instanceof CampaignApiError && body.error.status === 403) {
      writeRevokedRef.current = true;
      setForbidden(true);
      setPrivateFlow(undefined);
      reloadPermissions();
    }
  }, [body.error, reloadPermissions]);
  useEffect(() => {
    if (privateResource.error instanceof CampaignApiError && privateResource.error.status === 403) {
      writeRevokedRef.current = true;
      setForbidden(true);
      setPrivateFlow(undefined);
      reloadPermissions();
    }
  }, [privateResource.error, reloadPermissions]);

  const handleForbidden = (error: unknown) => {
    if (error instanceof CampaignApiError && error.status === 403) {
      writeRevokedRef.current = true;
      setForbidden(true);
      setPrivateFlow(undefined);
      reloadPermissions();
    }
  };
  useEffect(() => {
    if (
      deletionStatus?.failure instanceof CampaignApiError && deletionStatus.failure.status === 403
      || deletionStatus?.checkFailure instanceof CampaignApiError && deletionStatus.checkFailure.status === 403
    ) {
      writeRevokedRef.current = true;
      setForbidden(true);
      setPrivateFlow(undefined);
    }
  }, [deletionStatus?.checkFailure, deletionStatus?.failure]);

  const startEditing = () => {
    if (privateIdentityRef.current !== privateIdentity || !writeAllowed || !item || !bodyData) return;
    setMetadataTagKeys(item.tags.map(() => crypto.randomUUID()));
    setMetadataDraft(makeMetadataDraft(item));
    setBodyDraft(bodyData.body);
    setMetadataFailure(undefined);
    setBodyFailure(undefined);
    setMetadataTitleError('');
    if (privateReadEnabled && privateResource.data) {
      updatePrivateFlow({
        baseline: privateResource.data,
        draft: privateResource.data.body ?? '',
        failure: undefined,
        checkFailure: undefined,
        blocked: false,
        verified: false,
      });
    }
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
    if (metadataBusyRef.current || bodyBusyRef.current || privateBusyRef.current || materialSaveBusyRef.current) return;
    updatePrivateFlow({
      baseline: privateBaseline,
      draft: undefined,
      failure: undefined,
      checkFailure: undefined,
      blocked: false,
      verified: false,
    });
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
    if (metadataBusyRef.current || bodyBusyRef.current || privateBusyRef.current || materialSaveBusyRef.current) return;
    if (!metadataDirty && !bodyDirty && !secretHasDraft && !metadataBlocked && !bodyBlocked) { finishCancelEditing(); return; }
    confirmation.confirm({
      title: `Отменить изменения ${materialLabels[kind].entityLabel}?`,
      message: `Отменить несохранённые изменения и состояние восстановления ${materialLabels[kind].entityLabel}?`,
      confirmLabel: 'Отменить изменения',
      onConfirm: finishCancelEditing,
    });
  };

  const saveMetadata = async (): Promise<boolean> => {
    const identity = privateIdentity;
    if (privateIdentityRef.current !== identity) return false;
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
      if (privateIdentityRef.current !== identity) return false;
      metadata.setData(saved);
      publishMetadataChanged({ entity: 'world', ref: material, previousRevision: item.metadataRevision, metadata: saved });
      setMetadataDraft(makeMetadataDraft(saved));
      setMetadataBlocked(false);
      setMetadataVerified(false);
      setMetadataCheckFailure(undefined);
      return true;
    } catch (error) {
      if (privateIdentityRef.current !== identity) return false;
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
    const identity = privateIdentity;
    if (privateIdentityRef.current !== identity) return false;
    if (!bodyDirty) return true;
    if (!writeAllowed || writeRevokedRef.current || !bodyData || bodyDraft === undefined || bodyBlocked || bodyBusyRef.current) return false;
    bodyBusyRef.current = true;
    setBodySaving(true);
    setBodyFailure(undefined);
    try {
      const saved = await api.updateMaterialBody(campaignId, kind, materialId, { body: bodyDraft, expectedVersion: bodyData.bodyVersion });
      if (privateIdentityRef.current !== identity) return false;
      body.setData(saved);
      setBodyDraft(saved.body);
      setBodyBlocked(false);
      setBodyVerified(false);
      setBodyCheckFailure(undefined);
      return true;
    } catch (error) {
      if (privateIdentityRef.current !== identity) return false;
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

  const savePrivateBody = async (): Promise<boolean> => {
    if (!secretDirty) return true;
    const baseline = privateBaseline;
    const draft = privateDraft;
    const identity = privateIdentity;
    if (privateIdentityRef.current !== identity || !writeAllowed || !privateReadEnabled || !baseline || draft === undefined || privateState?.blocked || privateBusyRef.current) return false;
    privateBusyRef.current = true;
    updatePrivateFlow({ saving: true, failure: undefined, checkFailure: undefined });
    try {
      const saved = await api.updateMaterialSecrets(campaignId, kind, materialId, {
        body: draft,
        expectedVersion: baseline.bodyVersion,
      });
      if (privateIdentityRef.current !== identity) return false;
      privateResource.setData(saved);
      updatePrivateFlow({ baseline: saved, draft: undefined, blocked: false, verified: false });
      return true;
    } catch (error) {
      if (privateIdentityRef.current !== identity) return false;
      if (error instanceof CampaignApiError && error.status === 403) {
        handleForbidden(error);
      } else {
        updatePrivateFlow({
          failure: error,
          blocked: isRecoverableWorldMaterialWrite(error),
          verified: false,
        });
      }
      return false;
    } finally {
      privateBusyRef.current = false;
      if (privateIdentityRef.current === identity) updatePrivateFlow({ saving: false });
    }
  };

  const checkPrivateBody = async () => {
    if (privateIdentityRef.current !== privateIdentity || !privateReadEnabled || !privateState?.blocked || privateBusyRef.current) return;
    const identity = privateIdentity;
    privateBusyRef.current = true;
    updatePrivateFlow({ checking: true, checkFailure: undefined, verified: false });
    try {
      const latest = await api.getMaterialSecrets(campaignId, kind, materialId);
      if (privateIdentityRef.current !== identity) return;
      privateResource.setData(latest);
      const draft = privateDraft;
      const confirmed = draft !== undefined && latest.body === draft;
      updatePrivateFlow({
        baseline: latest,
        draft: confirmed ? undefined : draft,
        blocked: draft !== undefined && !confirmed,
        verified: draft !== undefined && !confirmed,
        failure: confirmed ? undefined : privateState.failure,
      });
      if (confirmed && !metadataDirty && !bodyDirty) {
        setEditing(false);
        setMetadataDraft(undefined);
        setBodyDraft(undefined);
        setSaveNotice(undefined);
      }
    } catch (error) {
      if (privateIdentityRef.current !== identity) return;
      if (error instanceof CampaignApiError && error.status === 403) handleForbidden(error);
      else updatePrivateFlow({ checkFailure: error });
    } finally {
      privateBusyRef.current = false;
      if (privateIdentityRef.current === identity) updatePrivateFlow({ checking: false });
    }
  };

  const continuePrivateBody = () => {
    if (!privateState?.verified) return;
    updatePrivateFlow({ blocked: false, verified: false, failure: undefined, checkFailure: undefined });
  };

  const saveMaterial = async () => {
    if (privateIdentityRef.current !== privateIdentity) return;
    if (!writeAllowed || materialSaveBusyRef.current || metadataSaving || bodySaving || privateBusyRef.current || metadataBlocked || bodyBlocked || privateState?.blocked || deleteBusy) return;
    const operationIdentity = privateIdentity;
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
    const secretChanged = secretDirty;
    let secretOk = !secretChanged;
    const hideFirst = Boolean(metadataDirty && item?.isPublished && metadataDraft && !metadataDraft.isPublished);
    const publishAfterBody = Boolean(metadataDirty && item && !item.isPublished && metadataDraft?.isPublished && bodyDirty);
    try {
      if (hideFirst) {
        metadataOk = await saveMetadata();
        if (privateIdentityRef.current !== operationIdentity) return;
        if (metadataOk && bodyDirty) {
          bodyOk = await saveBody();
          if (privateIdentityRef.current !== operationIdentity) return;
        }
      } else if (publishAfterBody) {
        bodyOk = await saveBody();
        if (privateIdentityRef.current !== operationIdentity) return;
        if (bodyOk) metadataOk = await saveMetadata();
        if (privateIdentityRef.current !== operationIdentity) return;
      } else {
        if (metadataDirty) metadataOk = await saveMetadata();
        if (privateIdentityRef.current !== operationIdentity) return;
        if (metadataOk && bodyDirty) bodyOk = await saveBody();
        if (privateIdentityRef.current !== operationIdentity) return;
      }
      if (metadataOk && bodyOk && secretChanged) secretOk = !writeRevokedRef.current && await savePrivateBody();
      if (privateIdentityRef.current !== operationIdentity) return;
      if (metadataOk && bodyOk && secretOk) {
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
       setSaveNotice({ key: saveNoticeSequence.current, message: savedAny && !publicRemaining && !secretOk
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
      return privateIdentityRef.current === privateIdentity
        && current.writeAllowed
        && !current.blocked
        && !current.saving
        && !materialSaveBusyRef.current
        && !privateBusyRef.current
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
  const createTitle: ReadObjectSummaryField = { mode: 'read', value: materialLabels[kind].createLabel };
  const renderPage = (title: ReadObjectSummaryField, children: React.ReactNode, titleAside?: React.ReactNode, actions?: React.ReactNode, closeDisabled = false) => <DocumentPage
    title={title}
    subtitle={materialLabels[kind].createLabel}
    titleAside={titleAside}
    actions={actions}
    closeDisabled={closeDisabled}
    renderHost={renderDocumentHost}
  >{children}</DocumentPage>;
  if (metadata.loading && !item) {
    return renderPage(createTitle, <StatePanel kind="loading">Загрузка {materialLabels[kind].entityLabel}…</StatePanel>, undefined, backAction, metadataSaving || bodySaving);
  }
  if (metadata.error && !item) {
    return renderPage(createTitle, <WorldErrorPanel error={metadata.error} onRetry={metadata.reload} />, undefined, backAction, metadataSaving || bodySaving);
  }
  if (!item || unavailableToPlayer) {
    return renderPage(createTitle, <StatePanel kind="empty">{materialLabels[kind].createLabel} недоступно или не найдено</StatePanel>, undefined, backAction, metadataSaving || bodySaving);
  }

  const titleAside = mode === 'gm' ? <ActionRow><Badge>{item.isPublished ? 'Открыт игрокам' : 'Закрыт'}</Badge></ActionRow> : undefined;
  const headerActions = <>
    {canShare ? shareAction : null}
    {backAction}
  </>;
  const documentTools: Tool[] = editing
    ? [
      { id: 'save', icon: 'check', label: 'Сохранить', variant: 'primary', busy: materialSaving, disabled: !writeAllowed || materialSaving || metadataSaving || bodySaving || privateBusyRef.current || (!metadataDirty && !bodyDirty && !secretHasDraft) || metadataBlocked || bodyBlocked || privateState?.blocked, onClick: () => void saveMaterial() },
      { id: 'cancel', icon: 'close', label: 'Отмена', variant: 'secondary', disabled: materialSaving || metadataSaving || bodySaving || privateBusyRef.current, onClick: cancelEditing },
    ]
    : mode === 'gm'
      ? [
        { id: 'edit', icon: 'edit', label: `Изменить ${materialLabels[kind].entityLabel}`, disabled: !writeAllowed || body.loading || !bodyData, onClick: startEditing },
        { id: 'delete', icon: 'delete', label: `Удалить ${materialLabels[kind].entityLabel}`, variant: 'danger', disabled: !writeAllowed || deleteBusy || deleteBlocked || materialSaving || privateBusyRef.current, onClick: openDeleteConfirmation },
      ]
      : [];
  const itemTitle: ReadObjectSummaryField = { mode: 'read', value: item.title };
  const document: DocumentModel = {
    summary: {
      title: editing && metadataDraft
        ? { mode: 'edit', label: 'Название', raw: metadataDraft.title, disabled: materialSaving || metadataSaving || !writeAllowed, validation: metadataTitleError || undefined, change: title => { setMetadataDraft(current => current ? { ...current, title } : current); setMetadataTitleError(''); } }
        : itemTitle,
      description: editing && metadataDraft
        ? { mode: 'edit', label: 'Описание', raw: metadataDraft.description, disabled: materialSaving || metadataSaving || !writeAllowed, change: description => setMetadataDraft(current => current ? { ...current, description } : current) }
        : { mode: 'read', value: item.description || (bodyData && !bodyData.body.trim() ? 'Описание отсутствует.' : '') },
      tags: editing && metadataDraft
        ? {
          mode: 'edit',
          disabled: materialSaving || metadataSaving || !writeAllowed,
          rows: metadataDraft.tags.map((value, index) => ({
            key: metadataTagKeys[index] ?? String(index),
            value,
            label: `Тег ${index + 1}`,
            validation: value.length === 0 ? 'Тег не может быть пустым. Введите значение или удалите поле.' : undefined,
            change: next => setMetadataDraft(current => current ? { ...current, tags: current.tags.map((tag, itemIndex) => itemIndex === index ? next : tag) } : current),
            remove: () => {
              setMetadataDraft(current => current ? { ...current, tags: current.tags.filter((_, itemIndex) => itemIndex !== index) } : current);
              setMetadataTagKeys(current => current.filter((_, itemIndex) => itemIndex !== index));
            },
          })),
          add: () => {
            setMetadataDraft(current => current ? { ...current, tags: [...current.tags, ''] } : current);
            setMetadataTagKeys(current => [...current, crypto.randomUUID()]);
          },
        }
        : { mode: 'read', items: item.tags.map((tag, index) => ({ key: `${index}:${tag}`, label: tag })) },
      tools: documentTools,
    },
    parameterGroups: editing && metadataDraft ? [{
      key: 'publication',
      kind: 'service',
      fields: [{ key: 'isPublished', kind: 'checked', label: 'Открыть игрокам', value: { mode: 'edit', label: 'Открыть игрокам', raw: metadataDraft.isPublished, disabled: materialSaving || metadataSaving || !writeAllowed, change: isPublished => setMetadataDraft(current => current ? { ...current, isPublished } : current) } }],
    }] : [],
    body: editing && bodyDraft !== undefined
      ? { mode: 'edit', text: bodyDraft, label: `Текст: ${materialLabels[kind].createLabel}`, disabled: materialSaving || bodySaving || !writeAllowed, change: setBodyDraft }
      : bodyData?.body.trim() ? { mode: 'read', text: bodyData.body } : undefined,
    documents: privateReadEnabled && privateResource.data ? [{
      key: 'private-text',
      document: {
        summary: {
          title: { mode: 'read', value: 'Только для ГМ' },
          tools: [],
        },
        parameterGroups: [],
        body: editing && privateDraft !== undefined
          ? { mode: 'edit', text: privateDraft, label: 'Секрет для ГМ', disabled: materialSaving || Boolean(privateState?.saving) || Boolean(privateState?.blocked) || !writeAllowed, change: draft => updatePrivateFlow({ draft }) }
          : privateResource.data.body !== null
            ? { mode: 'read', text: privateResource.data.body }
            : undefined,
        documents: [],
      },
    }] : [],
  };
  const beforeDocument = <>
      {mode === 'gm' && permissionsLoading && <StatePanel kind="info">Проверяются права записи. Команды управления временно заблокированы.</StatePanel>}
      {mode === 'gm' && !permissionsLoading && !writeAllowed && <StatePanel kind="info">Право записи недоступно. Черновик сохранён; команды управления заблокированы.</StatePanel>}
      {metadata.error && <WorldErrorPanel error={metadata.error} onRetry={metadata.reload} />}
      {body.loading && !bodyData && <StatePanel kind="loading">Загрузка текста…</StatePanel>}
      {body.error && <WorldErrorPanel error={body.error} onRetry={body.reload} />}
      {privateReadEnabled && privateResource.loading && !privateResource.data && <StatePanel kind="loading">Загрузка секрета…</StatePanel>}
      {privateReadEnabled && privateResource.error && <WorldErrorPanel error={privateResource.error} onRetry={privateResource.reload} />}
      {editing && saveNotice && <Notification kind="warning" eventKey={`${scope}:material-save:${saveNotice.key}`}>{saveNotice.message}</Notification>}
      {editing && metadataFailure && !saveNotice && <ApiError error={metadataFailure} context="edit-write" />}
      {editing && bodyFailure && !saveNotice && <ApiError error={bodyFailure} context="edit-write" />}
      {editing && privateState?.failure && !saveNotice && <ApiError error={privateState.failure} context="edit-write" />}
      {editing && metadataBlocked && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={metadataChecking} onClick={() => void checkMetadata()}>{metadataChecking ? 'Проверка…' : 'Проверить данные'}</Button>
        {metadataVerified && <Button type="button" size="small" variant="secondary" onClick={continueMetadata}>Продолжить с моим черновиком</Button>}
      </ActionRow>}>
        <>
          Результат записи свойств материала не подтверждён. Черновик сохранён; дальнейшая запись заблокирована до проверки.
          {metadataCheckFailure && <WorldErrorPanel error={metadataCheckFailure} />}
        </>
      </StatePanel>}
      {editing && bodyBlocked && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={bodyChecking} onClick={() => void checkBody()}>{bodyChecking ? 'Проверка…' : 'Проверить данные'}</Button>
        {bodyVerified && <Button type="button" size="small" variant="secondary" onClick={continueBody}>Продолжить с моим черновиком</Button>}
      </ActionRow>}>
        <>
          Результат записи текста не подтверждён. Черновик сохранён; дальнейшая запись заблокирована до проверки.
          {bodyCheckFailure && <WorldErrorPanel error={bodyCheckFailure} />}
        </>
      </StatePanel>}
      {editing && privateState?.blocked && <StatePanel kind="info" actions={<ActionRow>
        <Button type="button" size="small" disabled={Boolean(privateState.checking)} onClick={() => void checkPrivateBody()}>{privateState.checking ? 'Проверка…' : 'Проверить данные'}</Button>
        {privateState.verified && <Button type="button" size="small" variant="secondary" onClick={continuePrivateBody}>Продолжить с моим черновиком</Button>}
      </ActionRow>}>
        <>
          Результат записи секрета не подтверждён. Черновик сохранён; дальнейшая запись заблокирована до проверки.
          {privateState.checkFailure && <WorldErrorPanel error={privateState.checkFailure} />}
        </>
      </StatePanel>}
      {editing && privateState?.checkFailure && !privateState.blocked && <WorldErrorPanel error={privateState.checkFailure} />}
  </>;
  const afterDocument = <>
      {deleteBlocked && <StatePanel kind="info" actions={<ActionRow><Button type="button" size="small" disabled={deleteChecking} onClick={() => deletion.check(material)}>Проверить данные</Button></ActionRow>}>
        <>
          Результат удаления не подтверждён. {materialLabels[kind].createLabel} не считается удалённым; повторное удаление заблокировано до проверки.
          {deleteMissing && <StatePanel kind="empty">{materialLabels[kind].createLabel} недоступно или не найдено</StatePanel>}
          {deleteCheckFailure && !isWorldMaterialNotFound(deleteCheckFailure) && <WorldErrorPanel error={deleteCheckFailure} />}
        </>
      </StatePanel>}
      {deleteVerified && <Notification kind="info" eventKey={`${scope}:${String(item.metadataRevision)}:delete-checked`}>Карточка перечитана. Проверьте её перед отдельным запросом на удаление.</Notification>}
      {deleteFailure && !isWorldMaterialNotFound(deleteFailure) && <WorldErrorPanel error={deleteFailure} />}
    {confirmation.dialog}
  </>;
  return <DocumentPage
    title={itemTitle}
    subtitle={materialLabels[kind].createLabel}
    titleAside={titleAside}
    actions={headerActions}
    closeDisabled={materialSaving || metadataSaving || bodySaving || privateBusyRef.current || deleteBusy}
    renderHost={renderDocumentHost}
    document={document}
    documentViewProps={{ bodyHeight: editing ? 500 : 400, bodyClassName: styles.markdown }}
    beforeDocument={beforeDocument}
    fields={{ ref: metadataFieldsRef, className: styles.metadataFields }}
  >
    {afterDocument}
  </DocumentPage>;
};
