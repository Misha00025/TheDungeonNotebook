import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { CatalogMembershipResult } from './catalogBrowseModel';
import type { CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogGroupSummary, CatalogGroupsEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import { CampaignApiError } from './api';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useOptionalCatalogDeletion } from './CatalogDeletion';

type Resource<T> = {
  key: string;
  enabled: boolean;
  data?: T;
  loading: boolean;
  error?: unknown;
  reload: () => void;
  setData: (data: T) => void;
};

export type CatalogDirectoryValue = {
  scope: string;
  enabled: boolean;
  catalog: Resource<CatalogMetadata[]>;
  groups: Resource<CatalogGroupsEnvelope>;
  schema: Resource<CatalogAttributeSchemaEnvelope>;
  memberships: Resource<CatalogMembershipResult[]>;
  loadContent: (entryId: string) => Promise<CatalogContentEnvelope>;
  acceptSnapshot: (entries: CatalogMetadata[], groups: CatalogGroupsEnvelope) => void;
  acceptMetadata: (entry: CatalogMetadata, content?: CatalogContentEnvelope) => void;
  acceptSchema: (schema: CatalogAttributeSchemaEnvelope) => void;
  updateGroups: (groups: CatalogGroupSummary[], contentRevision: CatalogGroupsEnvelope['contentRevision']) => void;
  invalidateMemberships: () => void;
  clearContentCache: () => void;
  retry: () => void;
};

type CatalogDirectoryRegistry = Partial<Record<CatalogKind, CatalogDirectoryValue>>;
const CatalogDirectoryContext = createContext<CatalogDirectoryRegistry>({});
export const CatalogDirectoryActivationContext = createContext<(kind: CatalogKind) => void>(() => undefined);
export const catalogEntryPath = (campaignId: number, mode: 'gm' | 'player', kind: CatalogKind, entryId: string) =>
  `/${campaignId}/${mode}/catalog/${kind === 'Item' ? 'items' : 'skills'}/${encodeURIComponent(entryId)}`;

function useCatalogDirectorySource({
  scope,
  campaignId,
  kind,
  enabled,
}: {
  scope: string;
  campaignId: number;
  kind: CatalogKind;
  enabled: boolean;
}): CatalogDirectoryValue {
  const { api } = useWorkspace();
  const catalog = useResource<CatalogMetadata[]>(`${scope}:catalog-browse`, () => api.listCatalog(campaignId, kind), enabled);
  const groups = useResource<CatalogGroupsEnvelope>(`${scope}:catalog-groups`, () => api.getCatalogGroups(campaignId, kind), enabled);
  const schema = useResource<CatalogAttributeSchemaEnvelope>(`${scope}:catalog-attributes`, () => api.getCatalogAttributes(campaignId, kind), enabled);
  const metadataChanges = useMaterialMetadataChanges();
  const deletions = useOptionalCatalogDeletion();
  const processedMetadataChange = useRef('');
  const processedDeletion = useRef('');
  const groupsForbidden = groups.error instanceof CampaignApiError
    && (groups.error.status === 403 || groups.error.status === 404);
  const groupSummaries = groupsForbidden ? [] : groups.data?.groups ?? [];
  const membershipScope = `${String(groups.data?.contentRevision ?? '')}:${groupSummaries.map(group => group.id).join(',')}`;
  const memberships = useResource<CatalogMembershipResult[]>(
    `${scope}:catalog-memberships:${membershipScope}`,
    async () => Promise.all(groupSummaries.map(async group => {
      try {
        const result = await api.getCatalogGroupEntries(campaignId, kind, group.id);
        return { groupId: group.id, entries: result.entries, diagnostics: result.diagnostics };
      } catch (error) {
        return { groupId: group.id, error };
      }
    })),
    enabled && Boolean(groups.data) && !groupsForbidden,
  );
  const pendingMembershipRefresh = useRef(false);
  const [membershipRefreshVersion, setMembershipRefreshVersion] = useState(0);
  useEffect(() => {
    pendingMembershipRefresh.current = false;
  }, [scope]);
  useEffect(() => {
    if (!pendingMembershipRefresh.current || memberships.loading) return;
    pendingMembershipRefresh.current = false;
    memberships.reload();
  }, [memberships.loading, memberships.reload, membershipRefreshVersion]);
  const contentCache = useMemo(() => new Map<string, Promise<CatalogContentEnvelope>>(), [api, scope]);
  const schemaRevision = String(schema.data?.contentRevision ?? '');
  const loadContent = useCallback((entryId: string) => {
    const key = `${schemaRevision}:${entryId}`;
    const cached = contentCache.get(key);
    if (cached) return cached;
    const request = api.getCatalogContent(campaignId, kind, entryId);
    contentCache.set(key, request);
    request.catch(() => {
      if (contentCache.get(key) === request) contentCache.delete(key);
    });
    return request;
  }, [api, campaignId, contentCache, kind, schemaRevision]);
  const clearContentCache = useCallback(() => contentCache.clear(), [contentCache]);
  const acceptSnapshot = useCallback((entries: CatalogMetadata[], groupEnvelope: CatalogGroupsEnvelope) => {
    catalog.setData(entries);
    groups.setData(groupEnvelope);
    clearContentCache();
    memberships.reload();
  }, [catalog.setData, groups.setData, clearContentCache, memberships.reload]);
  const acceptMetadata = useCallback((saved: CatalogMetadata, content?: CatalogContentEnvelope) => {
    const cacheKey = `${schemaRevision}:${saved.id}`;
    if (content) contentCache.set(cacheKey, Promise.resolve(content));
    else contentCache.delete(cacheKey);
    const current = catalog.data;
    const existing = current?.find(item => item.id === saved.id);
    if (existing && String(existing.metadataRevision) === String(saved.metadataRevision)) return;
    if (!current) {
      catalog.reload();
    } else {
      const index = current.findIndex(item => item.id === saved.id);
      const next = [...current];
      if (index >= 0) next[index] = saved;
      else next.push(saved);
      catalog.setData(next);
    }
    if (groups.data) {
      if (memberships.loading) {
        pendingMembershipRefresh.current = true;
        setMembershipRefreshVersion(version => version + 1);
      } else {
        memberships.reload();
      }
    }
  }, [catalog.data, catalog.reload, catalog.setData, contentCache, groups.data, memberships.loading, memberships.reload, schemaRevision]);
  useEffect(() => {
    const change = metadataChanges.change;
    if (!change || change.scope !== metadataChanges.scope) return;
    const token = `${change.scope}:${change.id}`;
    if (processedMetadataChange.current === token) return;
    if (change.entity !== 'catalog' || change.ref.campaignId !== campaignId || change.ref.kind !== kind || !enabled) {
      processedMetadataChange.current = token;
      return;
    }
    if (!catalog.data) return;
    processedMetadataChange.current = token;
    const existing = catalog.data.find(entry => entry.id === change.ref.entryId);
    if (
      !existing
      || String(existing.metadataRevision) === String(change.metadata.metadataRevision)
      || String(existing.metadataRevision) !== String(change.previousRevision)
    ) return;
    acceptMetadata(change.metadata);
  }, [acceptMetadata, campaignId, catalog.data, enabled, kind, metadataChanges.change, metadataChanges.scope]);
  useEffect(() => {
    const event = deletions?.confirmed;
    if (!event || event.scope !== deletions?.scope || event.ref.campaignId !== campaignId || event.ref.kind !== kind || !enabled) return;
    const token = `${event.scope}:${event.id}`;
    if (processedDeletion.current === token) return;
    processedDeletion.current = token;
    contentCache.delete(`${schemaRevision}:${event.ref.entryId}`);
    if (catalog.data) catalog.setData(catalog.data.filter(entry => entry.id !== event.ref.entryId));
    else catalog.reload();
    if (groups.data) {
      if (memberships.loading) {
        pendingMembershipRefresh.current = true;
        setMembershipRefreshVersion(version => version + 1);
      } else {
        memberships.reload();
      }
    }
  }, [campaignId, catalog.data, catalog.reload, catalog.setData, contentCache, deletions?.confirmed, deletions?.scope, enabled, groups.data, kind, memberships.loading, memberships.reload, schemaRevision]);
  useEffect(() => {
    const event = deletions?.reconciled;
    if (!event || event.scope !== deletions?.scope || event.kind !== kind || !enabled) return;
    const token = `${event.scope}:${event.id}`;
    if (processedDeletion.current === token) return;
    processedDeletion.current = token;
    acceptSnapshot(event.entries, event.groups);
  }, [acceptSnapshot, deletions?.reconciled, deletions?.scope, enabled, kind]);
  const acceptSchema = useCallback((result: CatalogAttributeSchemaEnvelope) => {
    schema.setData(result);
    clearContentCache();
    groups.reload();
    memberships.reload();
  }, [schema.setData, clearContentCache, groups.reload, memberships.reload]);
  const updateGroups = useCallback((nextGroups: CatalogGroupSummary[], contentRevision: CatalogGroupsEnvelope['contentRevision']) => {
    groups.setData({ campaignId, contentRevision, groups: nextGroups });
  }, [campaignId, groups.setData]);
  const retry = useCallback(() => {
    catalog.reload();
    groups.reload();
    schema.reload();
    memberships.reload();
  }, [catalog.reload, groups.reload, schema.reload, memberships.reload]);

  return useMemo(() => ({
    scope, enabled, catalog, groups, schema, memberships, loadContent, acceptSnapshot,
    acceptMetadata, acceptSchema, updateGroups, invalidateMemberships: memberships.reload,
    clearContentCache, retry,
  }), [scope, enabled, catalog, groups, schema, memberships, loadContent, acceptSnapshot, acceptMetadata, acceptSchema, updateGroups, clearContentCache, retry]);
}

export const CatalogDirectoryProvider: React.FC<{
  scope: string;
  campaignId: number;
  kind: CatalogKind;
  enabled?: boolean;
  children: ReactNode;
}> = ({ scope, campaignId, kind, enabled = true, children }) => {
  const parent = useContext(CatalogDirectoryContext);
  const value = useCatalogDirectorySource({ scope, campaignId, kind, enabled });
  const registry = useMemo(() => ({ ...parent, [kind]: value }), [parent, kind, value]);
  return <CatalogDirectoryContext.Provider value={registry}>{children}</CatalogDirectoryContext.Provider>;
};

export const useCatalogDirectory = ({
  scope,
  campaignId,
  kind,
  enabled = true,
  isolated = false,
}: {
  scope: string;
  campaignId: number;
  kind: CatalogKind;
  enabled?: boolean;
  isolated?: boolean;
}) => {
  const registry = useContext(CatalogDirectoryContext);
  const shared = registry[kind];
  const matches = !isolated && shared?.scope === scope;
  const local = useCatalogDirectorySource({
    scope,
    campaignId,
    kind,
    enabled: enabled && !matches,
  });
  return matches ? shared! : local;
};
