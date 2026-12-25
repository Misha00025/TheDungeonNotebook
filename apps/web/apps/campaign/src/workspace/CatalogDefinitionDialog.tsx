import React, { useCallback, useRef, useState } from 'react';
import { MaterialDetailHeading } from './MaterialDetailPage';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import type { CatalogDefinitionEditorProps } from './CatalogDefinitionEditor';
import type { MaterialDetailHost } from './MaterialDetailPage';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';
import type { CatalogContentEnvelope, CatalogMetadata } from './catalogTypes';
import { useWorkspace } from './Workspace';

export type CatalogDefinitionDialogProps = Omit<
  CatalogDefinitionEditorProps,
  'presentation' | 'onSaved' | 'renderMaterialHost' | 'onExitRequestChange' | 'onModalRequestExit' | 'onModalChromeStateChange'
> & {
  onSaved: NonNullable<CatalogDefinitionEditorProps['onSaved']>;
};

type CatalogDefinitionResult = {
  readonly operationKey: string;
  readonly metadata: CatalogMetadata;
  readonly content?: CatalogContentEnvelope;
};

const renderModalChrome: MaterialDetailHost = parts => <>
  <MaterialDetailHeading title={parts.title} typeLabel={parts.typeLabel} titleAside={parts.titleAside} actions={parts.actions} />
  {parts.children}
</>;

const initialTitle = (entryId: string | undefined, kind: CatalogMetadata['kind']) =>
  entryId ? (kind === 'Item' ? 'Предмет' : 'Навык') : `Новый ${kind === 'Item' ? 'предмет' : 'навык'}`;

const CatalogDefinitionDialog: React.FC<CatalogDefinitionDialogProps> = props => {
  const { sessionKey } = useWorkspace();
  const targetKey = JSON.stringify([sessionKey, props.campaignId, props.entryId ?? `create:${props.initialKind}`, props.initialKind]);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const openingKey = useState(() => crypto.randomUUID())[0];
  const [chrome, setChrome] = useState(() => ({
    title: initialTitle(props.entryId, props.initialKind),
    closeDisabled: Boolean(props.permissionsPending),
  }));
  const exitHandler = useRef<((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined>(undefined);
  const registerExitHandler = useCallback((
    handler: ((reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>) | undefined,
    expected?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>,
  ) => {
    if (handler) exitHandler.current = handler;
    else if (!expected || exitHandler.current === expected) exitHandler.current = undefined;
  }, []);
  const updateChrome = useCallback((next: { title: string; closeDisabled: boolean }) => {
    setChrome(current => current.title === next.title && current.closeDisabled === next.closeDisabled ? current : next);
  }, []);
  const requestExit = (reason: CampaignPageExitReason) => {
    if (currentTarget.current !== targetKey) return Promise.resolve('stayed' as const);
    return exitHandler.current?.(reason) ?? Promise.resolve('stayed' as const);
  };
  const isCurrent = () => currentTarget.current === targetKey;
  const page = {
    descriptor: { key: targetKey, title: chrome.title },
    state: {
      campaignId: props.campaignId,
      entryId: props.entryId,
      initialKind: props.initialKind,
      canAdmin: props.canAdmin,
      audience: props.audience,
      permissionsPending: props.permissionsPending,
    },
    commands: { requestExit },
    requestExit,
    isCurrent,
    isResultValid: (result: CatalogDefinitionResult) => Boolean(result.operationKey
      && result.metadata.campaignId === props.campaignId
      && result.metadata.kind === props.initialKind
      && (!props.entryId || result.metadata.id === props.entryId)
      && (!result.content || result.content.campaignId === props.campaignId && result.content.resourceId === result.metadata.id)),
    resultless: false as const,
    body: (reportResult: (result: CatalogDefinitionResult) => void) => <CatalogDefinitionEditor
      {...props}
      presentation="modal"
      renderMaterialHost={renderModalChrome}
      onExitRequestChange={registerExitHandler}
      onModalRequestExit={requestExit}
      onModalChromeStateChange={updateChrome}
      onSaved={(metadata, content, operationKey) => reportResult({
        operationKey: operationKey ?? `saved:${metadata.id}:${metadata.metadataRevision}:${content?.contentRevision ?? ''}`,
        metadata,
        content,
      })}
    />,
    continuation: (result: CatalogDefinitionResult) => props.onSaved(result.metadata, result.content),
    completionKey: (result: CatalogDefinitionResult) => result.operationKey,
  };

  return <CampaignModalPage
    page={page}
    isOpen
    openingKey={`${targetKey}:${openingKey}`}
    title={chrome.title}
    showTitle={false}
    size="wide"
    dismissDisabled={chrome.closeDisabled}
  />;
};

export default CatalogDefinitionDialog;
