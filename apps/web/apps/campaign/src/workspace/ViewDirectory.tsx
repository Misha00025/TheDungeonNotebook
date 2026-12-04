import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import type { ViewMetadata } from './types';
import { useResource } from './hooks';
import { useWorkspace } from './Workspace';

type ViewDirectoryValue = {
  views: ViewMetadata[];
  data?: ViewMetadata[];
  loading: boolean;
  error?: unknown;
  reload: () => void;
  accept: (view: ViewMetadata) => void;
  remove: (viewId: string) => void;
};

const ViewDirectoryContext = createContext<ViewDirectoryValue | undefined>(undefined);
const ViewDirectoryActivationContext = createContext<() => void>(() => {});

export const viewCollectionSegment = 'views';
export const viewCreateSegment = 'view-create';
export const viewAssignmentsSegment = 'view-assignments';
export const viewCollectionPath = (campaignId: number) => `/${campaignId}/gm/system/${viewCollectionSegment}`;
export const viewPath = (campaignId: number, viewId: string) =>
  `${viewCollectionPath(campaignId)}/${encodeURIComponent(viewId)}`;
export const viewCreatePath = (campaignId: number) => `/${campaignId}/gm/system/${viewCreateSegment}`;
export const viewAssignmentsPath = (campaignId: number) => `/${campaignId}/gm/system/${viewAssignmentsSegment}`;

export const ViewDirectoryProvider: React.FC<PropsWithChildren<{
  campaignId: number;
  scope: string;
  routeEnabled: boolean;
}>> = ({ campaignId, scope, routeEnabled, children }) => {
  const { api } = useWorkspace();
  const [requested, setRequested] = useState(false);
  const activate = useCallback(() => setRequested(true), []);
  const enabled = routeEnabled || requested;
  const resource = useResource<ViewMetadata[]>(`${scope}:views`, () => api.listViews(campaignId), enabled);
  const [changes, setChanges] = useState<{ upserts: ViewMetadata[]; removed: string[] }>({ upserts: [], removed: [] });
  const accept = useCallback((view: ViewMetadata) => {
    setChanges(current => ({
      upserts: [...current.upserts.filter(item => item.id !== view.id), view],
      removed: current.removed.filter(id => id !== view.id),
    }));
  }, []);
  const remove = useCallback((viewId: string) => {
    setChanges(current => ({
      upserts: current.upserts.filter(item => item.id !== viewId),
      removed: current.removed.includes(viewId) ? current.removed : [...current.removed, viewId],
    }));
  }, []);
  const views = useMemo(() => {
    const merged = new Map((resource.data ?? []).map(view => [view.id, view]));
    for (const id of changes.removed) merged.delete(id);
    for (const view of changes.upserts) merged.set(view.id, view);
    return [...merged.values()];
  }, [resource.data, changes]);
  const value = useMemo<ViewDirectoryValue>(() => ({
    views,
    data: resource.data,
    loading: resource.loading,
    error: resource.error,
    reload: resource.reload,
    accept,
    remove,
  }), [views, resource.data, resource.loading, resource.error, resource.reload, accept, remove]);
  return <ViewDirectoryActivationContext.Provider value={activate}>
    <ViewDirectoryContext.Provider value={value}>{children}</ViewDirectoryContext.Provider>
  </ViewDirectoryActivationContext.Provider>;
};

export const useViewDirectory = () => {
  const value = useContext(ViewDirectoryContext);
  if (!value) throw new Error('useViewDirectory requires ViewDirectoryProvider');
  return value;
};

export const useActivateViewDirectory = () => useContext(ViewDirectoryActivationContext);
