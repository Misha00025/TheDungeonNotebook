import React, { createContext, useContext, useState } from 'react';
import type { Dispatch, PropsWithChildren, SetStateAction } from 'react';
import { Button } from '@tdn/shared';
import { useCampaignWorkspace } from './Shell';
import type { DefinitionDialogState } from './CatalogDialogState';

type CatalogCreateValue = {
  dialog: DefinitionDialogState | undefined;
  setDialog: Dispatch<SetStateAction<DefinitionDialogState | undefined>>;
};
const CatalogCreateContext = createContext<CatalogCreateValue | null>(null);

export const CatalogCreateProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const [dialog, setDialog] = useState<DefinitionDialogState>();
  return <CatalogCreateContext.Provider value={{ dialog, setDialog }}>{children}</CatalogCreateContext.Provider>;
};

export const useCatalogCreateDialog = () => useContext(CatalogCreateContext);

export const CatalogCreateAction: React.FC<{ label: string; kind: DefinitionDialogState['initialKind'] }> = ({ label, kind }) => {
  const context = useContext(CatalogCreateContext);
  const { mode, permissions, permissionsLoading } = useCampaignWorkspace();
  if (!context || mode !== 'gm' || permissionsLoading || !permissions.canWrite) return null;
  return <Button type="button" size="small" onClick={() => context.setDialog({ initialKind: kind })}>{label}</Button>;
};
