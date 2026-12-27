import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SearchToolbar, useAuth } from '@tdn/shared';
import type { Tool, CollectionViewModel, FeedbackModel } from '@tdn/shared';
import { Button, SearchableCardList, StatePanel } from './CampaignSheetUI';
import { useWorkspace } from './Workspace';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import CatalogAttributesDialog from './CatalogAttributesDialog';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import CatalogGroupsDialog from './CatalogGroupsDialog';
import CatalogSections from './CatalogSections';
import { buildCatalogBrowseModel, catalogSectionAtPath } from './catalogBrowseModel';
import type { CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogGroupConfigurationEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import type { DefinitionDialogState } from './CatalogDialogState';
import { useCatalogCreateDialog } from './CatalogCreate';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { useCatalogDirectory } from './CatalogDirectory';
import MaterialSearchLayout from './MaterialSearchLayout';
import { useCollectionGroupSearch } from './useCollectionGroupSearch';
import {
  catalogSectionCollectionView,
  useCatalogBrowseContent,
} from './catalogBrowsePresentation';

export { CatalogAttributeValuesEditor };

export type CatalogBrowserProps = {
  campaignId: number;
  kind: CatalogKind;
  audience: 'gm' | 'player';
  canManage?: boolean;
  permissionsPending?: boolean;
  onForbidden: () => void;
  onOpenDefinition?: (metadata: CatalogMetadata) => void;
  onAddDefinition?: (metadata: CatalogMetadata) => void;
  addDefinitionDisabled?: boolean;
  addDefinitionBusyId?: string;
  onCreateDefinition?: () => void;
  createDefinitionDisabled?: boolean;
  createDefinitionBusy?: boolean;
  onSelectEntry?: (metadata: CatalogMetadata) => void;
  selectionDisabled?: boolean;
  sheetFocusStyle?: boolean;
  searchLabel?: string;
  collectionRoot?: string[];
};

function collectSectionEntries(sections: ReturnType<typeof buildCatalogBrowseModel>['sections']): CatalogMetadata[] {
  return sections.flatMap(section => [...section.ownEntries, ...collectSectionEntries(section.children)]);
}

const CatalogBrowser: React.FC<CatalogBrowserProps> = ({
  campaignId,
  kind,
  audience,
  canManage: canManageProp = false,
  permissionsPending = false,
  onForbidden,
  onOpenDefinition,
  onAddDefinition,
  addDefinitionDisabled = false,
  addDefinitionBusyId,
  onCreateDefinition,
  createDefinitionDisabled = false,
  createDefinitionBusy = false,
  onSelectEntry,
  selectionDisabled = false,
  sheetFocusStyle = false,
  searchLabel = 'Поиск по названию',
  collectionRoot,
}) => {
  const { sessionKey } = useWorkspace();
  const auth = useAuth();
  const identity = `${sessionKey}:${campaignId}:${kind}`;
  const directoryScope = `${sessionKey}:${campaignId}:${audience}:${kind}`;
  const isReference = Boolean(onOpenDefinition);
  const { searchFor } = useCollectionGroupSearch(`${directoryScope}:${isReference ? 'reference' : 'directory'}`);
  const standaloneSearch = collectionRoot
    ? searchFor(JSON.stringify(collectionRoot), searchLabel, searchLabel)
    : undefined;
  const canManage = audience === 'gm' && !permissionsPending && canManageProp;
  const canKeepManagementDialogs = audience === 'gm' && (permissionsPending || canManage) && !onSelectEntry && !onOpenDefinition;
  const createDialog = useCatalogCreateDialog();

  const [search, setSearch] = useState('');
  const [localDefinitionDialog, setLocalDefinitionDialog] = useState<DefinitionDialogState>();
  const definitionDialog = createDialog ? createDialog.dialog : localDefinitionDialog;
  const setDefinitionDialog = createDialog ? createDialog.setDialog : setLocalDefinitionDialog;
  const [attributesOpen, setAttributesOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [previewVersions, setPreviewVersions] = useState<Record<string, number>>({});
  const directory = useCatalogDirectory({ scope: directoryScope, campaignId, kind, isolated: Boolean(onOpenDefinition || onSelectEntry) });
  const rootCatalog = directory.catalog;
  const summaries = directory.groups;
  const schema = directory.schema;
  const memberships = directory.memberships;
  const schemaRevision = String(schema.data?.contentRevision ?? '');
  const schemaForbidden = schema.error instanceof CampaignApiError
    && (schema.error.status === 403 || schema.error.status === 404);
  const summariesForbidden = summaries.error instanceof CampaignApiError
    && (summaries.error.status === 403 || summaries.error.status === 404);
  const groups = summariesForbidden ? [] : summaries.data?.groups ?? [];

  useEffect(() => {
    if (!canKeepManagementDialogs) {
      setAttributesOpen(false);
      setGroupsOpen(false);
    }
  }, [canKeepManagementDialogs]);
  const rootCatalogForbidden = rootCatalog.error instanceof CampaignApiError
    && (rootCatalog.error.status === 403 || rootCatalog.error.status === 404);
  const model = useMemo(() => rootCatalog.data && !rootCatalogForbidden
    ? buildCatalogBrowseModel({
      rootCatalog: rootCatalog.data,
      groups,
      memberships: memberships.data ?? [],
      kind,
      search: collectionRoot ? '' : search,
      summariesReady: Boolean(summaries.data) && !summaries.error,
      membershipsReady: Boolean(memberships.data) && !memberships.error && !summaries.error,
      preserveEmptyPath: collectionRoot,
    })
    : undefined,
  [rootCatalog.data, rootCatalogForbidden, groups, memberships.data, memberships.error, kind, search, summaries.data, summaries.error, collectionRoot]);

  const contentKey = useCallback((entry: CatalogMetadata) =>
    `${directoryScope}:${schemaRevision}:${entry.id}:${String(entry.metadataRevision)}:${previewVersions[entry.id] ?? 0}`,
  [directoryScope, schemaRevision, previewVersions]);
  const selectedSection = collectionRoot && model
    ? catalogSectionAtPath(model.sections, collectionRoot)
    : undefined;
  const referenceSections = collectionRoot ? selectedSection ? [selectedSection] : [] : model?.sections ?? [];
  const referenceQuery = standaloneSearch?.query ?? search;
  const referenceEntries = useMemo(() => collectSectionEntries(referenceSections), [referenceSections]);
  const contentTargets = useMemo(() => isReference
    ? referenceEntries.map(entry => ({ entry, key: contentKey(entry) }))
    : [], [contentKey, isReference, referenceEntries]);
  const browseContent = useCatalogBrowseContent(directoryScope, contentTargets, directory.loadContent);

  const editEntry = (entry: CatalogMetadata) => setDefinitionDialog({ entryId: entry.id, initialKind: entry.kind, initialMode: 'edit' });
  const canEditEntry = (entry: CatalogMetadata) => !onSelectEntry && !onOpenDefinition && !permissionsPending
    && (canManage || entry.creatorUserId !== null && entry.creatorUserId === Number(auth.userId));
  const acceptSavedMetadata = (saved: CatalogMetadata, content?: CatalogContentEnvelope) => {
    setPreviewVersions(current => ({ ...current, [saved.id]: (current[saved.id] ?? 0) + 1 }));
    directory.acceptMetadata(saved, content);
  };
  const acceptSavedSchema = (result: CatalogAttributeSchemaEnvelope) => {
    setPreviewVersions({});
    directory.acceptSchema(result);
  };

  const retryMembership = () => directory.invalidateMemberships();
  const definitions = schemaForbidden ? undefined : schema.data?.data.definitions;
  const attributeSchemaLoading = schema.loading && !schema.data && !schema.error;
  const referenceSearch = standaloneSearch ?? { label: searchLabel, placeholder: searchLabel, query: search, change: setSearch };
  const referenceGroups: CollectionViewModel[] = referenceSections.map(section => catalogSectionCollectionView(section, {
    rootQuery: collectionRoot ? referenceQuery : '',
    searchLabel,
    searchFor,
    contentValues: browseContent.values,
    contentKey,
    definitions,
    attributeSchemaLoading,
    showVisibility: audience === 'gm',
    openDefinition: entry => onOpenDefinition?.(entry),
    addDefinition: onAddDefinition,
    addDefinitionDisabled,
    addDefinitionBusyId,
    selectEntry: onSelectEntry,
    selectionDisabled,
    retryContent: entry => browseContent.retry({ entry, key: contentKey(entry) }),
    retryMembership: retryMembership,
  }, collectionRoot?.slice(0, -1)));
  const selectedHasEntries = selectedSection ? collectSectionEntries([selectedSection]).length > 0 : false;
  const selectedHasUnresolved = selectedSection
    ? (() => {
        const unresolved = (section: NonNullable<typeof selectedSection>): boolean => section.state !== 'ready' || section.children.some(unresolved);
        return unresolved(selectedSection);
      })()
    : !summaries.data && !summaries.error || Boolean(memberships.loading);
  const selectedNoMatches = Boolean(collectionRoot && selectedSection && selectedHasEntries
    && referenceQuery.trim() && referenceGroups[0]?.state.kind === 'noMatches' && !selectedHasUnresolved);
  const referenceState = rootCatalogForbidden
    ? {
        kind: 'failed' as const,
        failure: {
          id: 'catalog-root-failure',
          tone: 'error' as const,
          message: rootCatalogForbidden ? 'Каталог недоступен.' : 'Не удалось загрузить каталог.',
          retry: { id: 'retry-catalog-root', icon: 'undo' as const, label: 'Повторить загрузку каталога', onClick: rootCatalog.reload },
        },
      }
    : rootCatalog.error && !rootCatalog.data
      ? {
          kind: 'failed' as const,
          failure: {
            id: 'catalog-root-failure',
            tone: 'error' as const,
            message: 'Не удалось загрузить каталог.',
            retry: { id: 'retry-catalog-root', icon: 'undo' as const, label: 'Повторить загрузку каталога', onClick: rootCatalog.reload },
          },
        }
      : rootCatalog.loading && !rootCatalog.data
        ? { kind: 'loading' as const, message: 'Загрузка каталога…' }
      : collectionRoot
        ? selectedNoMatches
          ? { kind: 'noMatches' as const, message: 'Ничего не найдено.', refreshing: rootCatalog.loading || summaries.loading || memberships.loading }
          : selectedSection && !selectedHasEntries && !selectedHasUnresolved
            ? { kind: 'empty' as const, message: 'В этой группе нет записей.', refreshing: rootCatalog.loading || summaries.loading || memberships.loading }
            : selectedSection
              ? { kind: 'ready' as const, refreshing: rootCatalog.loading || summaries.loading || memberships.loading }
              : summaries.error && !summaries.data
                ? {
                    kind: 'failed' as const,
                    failure: {
                      id: 'catalog-groups-failure',
                      tone: 'error' as const,
                      message: 'Не удалось загрузить группы каталога.',
                      retry: { id: 'retry-catalog-groups', icon: 'undo' as const, label: 'Повторить загрузку групп', onClick: summaries.reload },
                    },
                  }
              : { kind: 'loading' as const, message: 'Загрузка группы каталога…' }
      : model?.noMatches
        ? {
            kind: search.trim() ? 'noMatches' as const : 'empty' as const,
            message: search.trim() ? 'Ничего не найдено.' : 'Каталог пуст.',
            refreshing: rootCatalog.loading || summaries.loading || memberships.loading,
          }
        : model && model.sections.length === 0 && model.ungroupedState === 'loading'
          ? { kind: 'loading' as const, message: summaries.loading ? 'Загрузка групп каталога…' : 'Проверка принадлежности записей к группам…' }
          : model
            ? { kind: 'ready' as const, refreshing: rootCatalog.loading || summaries.loading || memberships.loading }
            : { kind: 'loading' as const, message: 'Загрузка каталога…' };
  const referenceFeedback: FeedbackModel[] = [
    ...(rootCatalog.error && rootCatalog.data && !rootCatalogForbidden ? [{
      id: 'catalog-root-refresh-failure',
      tone: 'error' as const,
      message: 'Не удалось обновить каталог. Показаны ранее загруженные данные.',
      retry: { id: 'retry-catalog-root', icon: 'undo' as const, label: 'Повторить загрузку каталога', onClick: rootCatalog.reload },
    }] : []),
    ...(summaries.error ? [{
      id: 'catalog-groups-failure',
      tone: 'error' as const,
      message: 'Не удалось загрузить группы каталога.',
      retry: { id: 'retry-catalog-groups', icon: 'undo' as const, label: 'Повторить загрузку групп', onClick: summaries.reload },
    }] : []),
    ...(schema.error ? [{
      id: 'catalog-schema-failure',
      tone: 'error' as const,
      message: 'Не удалось загрузить характеристики каталога.',
      retry: { id: 'retry-catalog-schema', icon: 'undo' as const, label: 'Повторить загрузку характеристик', onClick: schema.reload },
    }] : []),
    ...(model?.ungroupedState === 'loading' && model.sections.length > 0 ? [{
      id: 'catalog-memberships-loading',
      tone: 'info' as const,
      message: 'Проверяется принадлежность записей к группам.',
    }] : []),
    ...(model?.ungroupedState === 'unavailable' && memberships.data?.some(result => result.error) ? [{
      id: 'catalog-memberships-unavailable',
      tone: 'error' as const,
      message: 'Не удалось определить, какие записи не входят в группы.',
      retry: { id: 'retry-catalog-memberships', icon: 'undo' as const, label: 'Повторить загрузку групп', onClick: retryMembership },
    }] : []),
  ];
  const managementTools: Tool[] = [
    ...(!onSelectEntry && !onOpenDefinition && canManage ? [
      { id: 'catalog-attributes', icon: 'edit' as const, label: 'Атрибуты каталога', onClick: () => setAttributesOpen(true) },
      { id: 'catalog-groups', icon: 'sort' as const, label: 'Группы каталога', onClick: () => setGroupsOpen(true) },
    ] : []),
    ...(!onSelectEntry && !onOpenDefinition && canManage && createDialog ? [{
      id: 'create-catalog-definition',
      icon: 'add' as const,
      label: kind === 'Item' ? 'Создать предмет' : 'Создать навык',
      variant: 'primary' as const,
      onClick: () => createDialog.setDialog({ initialKind: kind }),
    }] : []),
    ...(!onSelectEntry && onCreateDefinition ? [{
      id: 'create-and-add-definition',
      icon: 'add' as const,
      label: kind === 'Item' ? 'Создать предмет и добавить' : 'Создать навык и добавить',
      variant: 'primary' as const,
      disabled: createDefinitionDisabled,
      busy: createDefinitionBusy,
      onClick: onCreateDefinition,
    }] : []),
  ];
  const referenceCollection: CollectionViewModel = collectionRoot && selectedSection && referenceGroups[0]
    ? {
        ...referenceGroups[0],
        search: referenceSearch,
        tools: managementTools,
        state: referenceState,
        feedback: [...(referenceGroups[0].feedback ?? []), ...referenceFeedback],
      }
    : {
        id: `catalog-reference:${directoryScope}`,
        title: kind === 'Item' ? 'Предметы' : 'Навыки',
        search: referenceSearch,
        tools: managementTools,
        state: referenceState,
        feedback: referenceFeedback,
        entries: [],
        groups: referenceGroups,
      };
  const selectionToolbar = onSelectEntry
    ? <CampaignSearchToolbar
        sticky={false}
        search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': searchLabel, placeholder: searchLabel }}
        sheetFocusStyle={sheetFocusStyle}
      />
    : <SearchToolbar search={referenceSearch} tools={managementTools} />;
  const rootEntriesUnavailable = rootCatalogForbidden ? undefined : rootCatalog.data;

  return <>
    {isReference ? <MaterialSearchLayout>
      <SearchableCardList collection={referenceCollection} />
    </MaterialSearchLayout> : <>
      <MaterialSearchLayout>
        {selectionToolbar}
        {Boolean(rootCatalog.error) && <ApiError error={rootCatalog.error} onRetry={rootCatalog.reload} />}
        {Boolean(summaries.error) && <ApiError error={summaries.error} onRetry={summaries.reload} />}
        {Boolean(schema.error) && <ApiError error={schema.error} onRetry={schema.reload} />}
        {summaries.loading && !summaries.data && <StatePanel kind="loading">Загрузка групп каталога…</StatePanel>}
        {rootCatalog.loading && !rootEntriesUnavailable && <StatePanel kind="loading">Загрузка каталога…</StatePanel>}
        {!rootEntriesUnavailable && !rootCatalog.loading && !rootCatalog.error && <StatePanel kind="error">Каталог недоступен.</StatePanel>}
        {model && <>
          {model.ungroupedState === 'loading' && summaries.data && <StatePanel kind="loading">Проверка принадлежности записей к группам…</StatePanel>}
          {model.ungroupedState === 'unavailable' && (memberships.data?.some(result => result.error)
            ? <><StatePanel kind="error">Не удалось определить, какие записи не входят в группы.</StatePanel><Button size="small" variant="ghost" type="button" onClick={retryMembership}>Повторить загрузку групп</Button></>
            : summaries.error ? null : <StatePanel kind="loading">Загрузка групп каталога…</StatePanel>)}
          {model.noMatches && !rootCatalog.error && <StatePanel kind="empty">Ничего не найдено</StatePanel>}
          <CatalogSections
            key={identity}
            sections={model.sections}
            onEditEntry={editEntry}
            canEditEntry={canEditEntry}
            onSelectEntry={onSelectEntry}
            selectionDisabled={selectionDisabled}
            onRetryMembership={retryMembership}
            definitions={definitions}
            attributeSchemaLoading={attributeSchemaLoading}
            showVisibility={audience === 'gm'}
            loadContent={directory.loadContent}
            previewScope={`${identity}:${schemaRevision}`}
            previewVersions={previewVersions}
          />
        </>}
      </MaterialSearchLayout>
    </>}
    {definitionDialog && (definitionDialog.entryId || !createDialog) && <CatalogDefinitionDialog key={`${identity}:${definitionDialog.entryId ?? `new-${definitionDialog.initialKind}`}`} campaignId={campaignId} entryId={definitionDialog.entryId} initialMode={definitionDialog.initialMode} initialKind={definitionDialog.initialKind} canAdmin={canManage} audience={audience} permissionsPending={permissionsPending} onClose={() => setDefinitionDialog(undefined)} onSaved={acceptSavedMetadata} onForbidden={onForbidden} />}
    {canKeepManagementDialogs && attributesOpen && <CatalogAttributesDialog key={`${identity}:attributes`} campaignId={campaignId} kind={kind} canManage={canManage} permissionsPending={permissionsPending} onClose={() => setAttributesOpen(false)} onSaved={acceptSavedSchema} onForbidden={onForbidden} />}
    {canKeepManagementDialogs && groupsOpen && <CatalogGroupsDialog key={`${identity}:groups`} campaignId={campaignId} kind={kind} canManage={canManage} permissionsPending={permissionsPending} onClose={() => setGroupsOpen(false)} onSaved={(result: CatalogGroupConfigurationEnvelope) => directory.updateGroups(result.data.groups.map(({ id, title, parentId }) => ({ id, title, parentId })), result.contentRevision)} onForbidden={onForbidden} />}
  </>;
};

export default CatalogBrowser;
