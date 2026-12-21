import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionRow, Button, IconButton, StatePanel } from './CampaignSheetUI';
import { useAuth } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import { ApiError } from './Feedback';
import { CampaignApiError } from './api';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import CatalogAttributesDialog from './CatalogAttributesDialog';
import CatalogDefinitionDialog from './CatalogDefinitionDialog';
import CatalogGroupsDialog from './CatalogGroupsDialog';
import CatalogSections from './CatalogSections';
import { buildCatalogBrowseModel } from './catalogBrowseModel';
import type { CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogGroupConfigurationEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import type { DefinitionDialogState } from './CatalogDialogState';
import { useCatalogCreateDialog } from './CatalogCreate';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { CatalogCreateAction } from './CatalogCreate';
import { useCatalogDirectory } from './CatalogDirectory';
import MaterialSearchLayout from './MaterialSearchLayout';

export { CatalogAttributeValuesEditor };

type SearchExpansion = { scope: string; searching: boolean; previousKeys: Set<string> };
export type CatalogBrowserProps = {
  campaignId: number;
  kind: CatalogKind;
  audience: 'gm' | 'player';
  canManage?: boolean;
  permissionsPending?: boolean;
  onForbidden: () => void;
  onSelectEntry?: (metadata: CatalogMetadata) => void;
  selectionDisabled?: boolean;
  sheetFocusStyle?: boolean;
  presentationOnly?: boolean;
  searchLabel?: string;
};

const CatalogBrowser: React.FC<CatalogBrowserProps> = ({ campaignId, kind, audience, canManage: canManageProp = false, permissionsPending = false, onForbidden, onSelectEntry, selectionDisabled = false, sheetFocusStyle = false, presentationOnly = false, searchLabel = 'Поиск по названию' }) => {
  const { sessionKey } = useWorkspace();
  const auth = useAuth();
  const identity = `${sessionKey}:${campaignId}:${kind}`;
  const browseScope = `${identity}:${kind}`;
  const directoryScope = `${sessionKey}:${campaignId}:${audience}:${kind}`;
  const canManage = audience === 'gm' && !permissionsPending && canManageProp;
  const canKeepManagementDialogs = audience === 'gm' && (permissionsPending || canManage) && !onSelectEntry;
  const createDialog = useCatalogCreateDialog();

  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<{ scope: string; keys: Set<string> }>({ scope: browseScope, keys: new Set() });
  const searchExpansion = useRef<SearchExpansion>({ scope: browseScope, searching: false, previousKeys: new Set() });
  const [localDefinitionDialog, setLocalDefinitionDialog] = useState<DefinitionDialogState>();
  const definitionDialog = createDialog ? createDialog.dialog : localDefinitionDialog;
  const setDefinitionDialog = createDialog ? createDialog.setDialog : setLocalDefinitionDialog;
  const [attributesOpen, setAttributesOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [previewVersions, setPreviewVersions] = useState<Record<string, number>>({});
  const directory = useCatalogDirectory({ scope: directoryScope, campaignId, kind, isolated: Boolean(onSelectEntry) || presentationOnly });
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
      search,
      summariesReady: Boolean(summaries.data) && !summaries.error,
      membershipsReady: Boolean(memberships.data) && !memberships.error && !summaries.error,
    })
    : undefined,
  [rootCatalog.data, rootCatalogForbidden, groups, memberships.data, memberships.error, kind, search, summaries.data, summaries.error]);

  const openKeys = expanded.scope === browseScope ? expanded.keys : new Set<string>();
  useEffect(() => {
    if (searchExpansion.current.scope !== browseScope) {
      searchExpansion.current = { scope: browseScope, searching: Boolean(search.trim()), previousKeys: new Set() };
    }
    if (search.trim() && model) {
      setExpanded(current => {
        const next = new Set(current.scope === browseScope ? current.keys : []);
        model.keysToOpenForSearch.forEach(key => next.add(key));
        return current.scope === browseScope && next.size === current.keys.size && [...next].every(key => current.keys.has(key))
          ? current
          : { scope: browseScope, keys: next };
      });
    }
  }, [browseScope, search, model?.keysToOpenForSearch]);

  const changeSearch = (value: string) => {
    const hasQuery = Boolean(value.trim());
    const current = searchExpansion.current.scope === browseScope
      ? searchExpansion.current
      : { scope: browseScope, searching: false, previousKeys: new Set<string>() };
    if (!hasQuery && current.searching) {
      setExpanded({ scope: browseScope, keys: new Set(current.previousKeys) });
      searchExpansion.current = { scope: browseScope, searching: false, previousKeys: new Set() };
    } else if (hasQuery && !current.searching) {
      searchExpansion.current = { scope: browseScope, searching: true, previousKeys: new Set(openKeys) };
    } else if (hasQuery) {
      searchExpansion.current = current;
    }
    setSearch(value);
  };

  const editEntry = (entry: CatalogMetadata) => setDefinitionDialog({ entryId: entry.id, initialKind: entry.kind, initialMode: 'edit' });
  const canEditEntry = (entry: CatalogMetadata) => !onSelectEntry && !permissionsPending
    && (canManage || entry.creatorUserId !== null && entry.creatorUserId === Number(auth.userId));
  const acceptSavedMetadata = (saved: CatalogMetadata, content?: CatalogContentEnvelope) => {
    setPreviewVersions(current => ({ ...current, [saved.id]: (current[saved.id] ?? 0) + 1 }));
    directory.acceptMetadata(saved, content);
  };

  const acceptSavedSchema = (result: CatalogAttributeSchemaEnvelope) => {
    setPreviewVersions({});
    directory.acceptSchema(result);
  };

  const allSectionsOpen = Boolean(model?.sectionKeys.length)
    && model!.sectionKeys.every(key => openKeys.has(key));
  const toggleAll = () => {
    if (!model) return;
    const keys = allSectionsOpen ? new Set<string>() : new Set(model.sectionKeys);
    setExpanded({ scope: browseScope, keys });
  };

  const rootEntriesUnavailable = rootCatalogForbidden ? undefined : rootCatalog.data;

  return <>
    <MaterialSearchLayout>
    <CampaignSearchToolbar
      sticky={!onSelectEntry}
      variant="presentation"
      search={{ searchTerm: search, onSearchChange: changeSearch, 'aria-label': searchLabel, placeholder: searchLabel }}
      sheetFocusStyle={sheetFocusStyle}
      actions={<>
        <IconButton icon={allSectionsOpen ? 'collapse-all' : 'expand-all'} size="small" variant="secondary" title={allSectionsOpen ? 'Свернуть всё' : 'Развернуть всё'} ariaLabel={allSectionsOpen ? 'Свернуть всё' : 'Развернуть всё'} disabled={!model?.sectionKeys.length} onClick={toggleAll} />
        {canManage && <>
          <IconButton icon="edit" size="small" variant="secondary" title="Атрибуты каталога" ariaLabel="Атрибуты каталога" onClick={() => setAttributesOpen(true)} />
          <IconButton icon="sort" size="small" variant="secondary" title="Группы каталога" ariaLabel="Группы каталога" onClick={() => setGroupsOpen(true)} />
        </>}
        {!onSelectEntry && <CatalogCreateAction label={kind === 'Item' ? 'Создать предмет' : 'Создать навык'} kind={kind} size="medium" />}
      </>}
    />
    {Boolean(rootCatalog.error) && <ApiError error={rootCatalog.error} onRetry={rootCatalog.reload} />}
    {Boolean(summaries.error) && <ApiError error={summaries.error} onRetry={summaries.reload} />}
    {Boolean(schema.error) && <ApiError error={schema.error} onRetry={schema.reload} />}
    {summaries.loading && !summaries.data && <StatePanel kind="loading">Загрузка групп каталога…</StatePanel>}
    {rootCatalog.loading && !rootEntriesUnavailable && <StatePanel kind="loading">Загрузка каталога…</StatePanel>}
    {!rootEntriesUnavailable && !rootCatalog.loading && !rootCatalog.error && <StatePanel kind="error">Каталог недоступен.</StatePanel>}
    {model && <>
      {model.ungroupedState === 'loading' && summaries.data && <StatePanel kind="loading">Проверка принадлежности записей к группам…</StatePanel>}
      {model.ungroupedState === 'unavailable' && (memberships.data?.some(result => result.error)
        ? <><StatePanel kind="error">Не удалось определить, какие записи не входят в группы.</StatePanel><Button size="small" variant="ghost" type="button" onClick={directory.invalidateMemberships}>Повторить загрузку групп</Button></>
        : summaries.error ? null : <StatePanel kind="loading">Загрузка групп каталога…</StatePanel>)}
      {model.noMatches && !rootCatalog.error && <StatePanel kind="empty">Ничего не найдено</StatePanel>}
      <CatalogSections key={identity} sections={model.sections} openKeys={openKeys} onToggle={(key, open) => setExpanded(current => {
        const keys = new Set(current.scope === browseScope ? current.keys : []);
        if (keys.has(key) === open) return current;
        if (open) keys.add(key);
        else keys.delete(key);
        return { scope: browseScope, keys };
       })} onEditEntry={editEntry} canEditEntry={canEditEntry} onSelectEntry={onSelectEntry} selectionDisabled={selectionDisabled} presentationOnly={presentationOnly} onRetryMembership={() => directory.invalidateMemberships()} definitions={schemaForbidden ? undefined : schema.data?.data.definitions} attributeSchemaLoading={schema.loading && !schema.data && !schema.error} attributeSchemaError={schema.error} onRetryAttributeSchema={schema.reload} showVisibility={audience === 'gm'} loadContent={directory.loadContent} previewScope={`${identity}:${schemaRevision}`} previewVersions={previewVersions} />
    </>}
    </MaterialSearchLayout>
    {definitionDialog && (definitionDialog.entryId || !createDialog) && <CatalogDefinitionDialog key={`${identity}:${definitionDialog.entryId ?? `new-${definitionDialog.initialKind}`}`} campaignId={campaignId} entryId={definitionDialog.entryId} initialMode={definitionDialog.initialMode} initialKind={definitionDialog.initialKind} canAdmin={canManage} audience={audience} permissionsPending={permissionsPending} onClose={() => setDefinitionDialog(undefined)} onSaved={acceptSavedMetadata} onForbidden={onForbidden} />}
    {canKeepManagementDialogs && attributesOpen && <CatalogAttributesDialog key={`${identity}:attributes`} campaignId={campaignId} kind={kind} canManage={canManage} permissionsPending={permissionsPending} onClose={() => setAttributesOpen(false)} onSaved={acceptSavedSchema} onForbidden={onForbidden} />}
    {canKeepManagementDialogs && groupsOpen && <CatalogGroupsDialog key={`${identity}:groups`} campaignId={campaignId} kind={kind} canManage={canManage} permissionsPending={permissionsPending} onClose={() => setGroupsOpen(false)} onSaved={(result: CatalogGroupConfigurationEnvelope) => directory.updateGroups(result.data.groups.map(({ id, title, parentId }) => ({ id, title, parentId })), result.contentRevision)} onForbidden={onForbidden} />}
  </>;
};

export default CatalogBrowser;
