import React, { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import type { WorkspacePageRequest } from './WorkspacePageRequest';

export type WorkspaceShow = (request: WorkspacePageRequest) => void;

const WorkspaceShowContext = createContext<WorkspaceShow | undefined>(undefined);

export const WorkspaceShowProvider: React.FC<PropsWithChildren<{ show: WorkspaceShow }>> = ({ show, children }) =>
  React.createElement(WorkspaceShowContext.Provider, { value: show }, children);

export function useWorkspaceShow(): WorkspaceShow {
  const show = useContext(WorkspaceShowContext);
  if (!show) throw new Error('useWorkspaceShow requires WorkspaceShowProvider');
  return show;
}
