import React, { useCallback, useRef, useState } from 'react';
import { MaterialDetailHeading } from './MaterialDetailPage';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import type { CatalogDefinitionEditorProps } from './CatalogDefinitionEditor';
import type { MaterialDetailHost } from './MaterialDetailPage';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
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
  const state = {
    campaignId: props.campaignId,
    entryId: props.entryId,
    initialMode: props.initialMode,
    editIntent: props.editIntent,
    initialKind: props.initialKind,
    canAdmin: props.canAdmin,
    audience: props.audience,
    permissionsPending: props.permissionsPending,
    shareAction: props.shareAction,
    hidePageBack: props.hidePageBack,
    sheetFocusStyle: props.sheetFocusStyle,
  };
  const commands = {
    onClose: props.onClose,
    onForbidden: props.onForbidden,
    onTitleResolved: props.onTitleResolved,
    onEditIntentConsumed: props.onEditIntentConsumed,
  };
  const page = {
    descriptor: { key: targetKey, title: chrome.title },
    state,
    commands,
    requestExit: (reason: CampaignPageExitReason) => exitHandler.current?.(reason) ?? Promise.resolve('stayed' as const),
    isResultValid: (result: CatalogDefinitionResult) => Boolean(result.operationKey
      && result.metadata.campaignId === state.campaignId
      && result.metadata.kind === state.initialKind
      && (!state.entryId || result.metadata.id === state.entryId)
      && (!result.content || result.content.campaignId === state.campaignId && result.content.resourceId === result.metadata.id)),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit, reportResult }) => <CatalogDefinitionEditor
      campaignId={state.campaignId}
      entryId={state.entryId}
      initialMode={state.initialMode}
      editIntent={state.editIntent}
      initialKind={state.initialKind}
      canAdmin={state.canAdmin}
      audience={state.audience}
      permissionsPending={state.permissionsPending}
      shareAction={state.shareAction}
      hidePageBack={state.hidePageBack}
      sheetFocusStyle={state.sheetFocusStyle}
      onClose={commands.onClose}
      onForbidden={commands.onForbidden}
      onTitleResolved={commands.onTitleResolved}
      onEditIntentConsumed={commands.onEditIntentConsumed}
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
    continuation: (result: CatalogDefinitionResult) => props.onSaved(result.metadata, result.content, result.operationKey),
    completionKey: (result: CatalogDefinitionResult) => result.operationKey,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CatalogDefinitionResult>, 'instance'>;

  return <CampaignModalPage
    page={page}
    isOpen
    openingKey={targetKey}
    title={chrome.title}
    showTitle={false}
    size="wide"
    dismissDisabled={chrome.closeDisabled}
  />;
};

export default CatalogDefinitionDialog;
