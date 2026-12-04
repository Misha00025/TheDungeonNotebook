import React, { createContext, useCallback, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { CatalogMembershipResult } from './catalogBrowseModel';
import type { CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogGroupSummary, CatalogGroupsEnvelope, CatalogKind, CatalogMetadata } from './catalogTypes';
import { CampaignApiError } from './api';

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

const CatalogDirectoryContext = createContext<CatalogDirectoryValue | null>(null);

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
    if (!current) {
      catalog.reload();
    } else {
      const index = current.findIndex(item => item.id === saved.id);
      const next = [...current];
      if (index >= 0) next[index] = saved;
      else next.push(saved);
      catalog.setData(next);
    }
    if (memberships.data) memberships.reload();
  }, [catalog.data, catalog.reload, catalog.setData, contentCache, memberships.data, memberships.reload, schemaRevision]);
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
  const value = useCatalogDirectorySource({ scope, campaignId, kind, enabled });
  return <CatalogDirectoryContext.Provider value={value}>{children}</CatalogDirectoryContext.Provider>;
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
  const shared = useContext(CatalogDirectoryContext);
  const matches = !isolated && shared?.scope === scope;
  const local = useCatalogDirectorySource({
    scope,
    campaignId,
    kind,
    enabled: enabled && !matches,
  });
  return matches ? shared! : local;
};
