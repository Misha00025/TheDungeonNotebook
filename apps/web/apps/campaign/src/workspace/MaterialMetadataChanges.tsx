import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { WorldMaterialRef } from './WorldMaterialRef';
import type { CharacterMetadata, Revision, WorldMaterial } from './types';
import type { CatalogKind, CatalogMetadata } from './catalogTypes';

export type CharacterMetadataRef = {
  campaignId: number;
  characterId: string;
};

export type CatalogMetadataRef = {
  campaignId: number;
  kind: CatalogKind;
  entryId: string;
};

export type MaterialMetadataChangeInput =
  | { entity: 'world'; ref: WorldMaterialRef; previousRevision: Revision; metadata: WorldMaterial }
  | { entity: 'character'; ref: CharacterMetadataRef; previousRevision: Revision; metadata: CharacterMetadata }
  | { entity: 'catalog'; ref: CatalogMetadataRef; previousRevision: Revision; metadata: CatalogMetadata };

export type MaterialMetadataChange = MaterialMetadataChangeInput & {
  scope: string;
  id: number;
};

export type MaterialCreatedInput = {
  ref: WorldMaterialRef;
};

export type MaterialCreated = MaterialCreatedInput & {
  scope: string;
  id: number;
};

type MaterialMetadataChangesValue = {
  scope: string;
  change?: MaterialMetadataChange;
  created?: MaterialCreated;
  publishMetadataChanged: (change: MaterialMetadataChangeInput) => void;
  publishMaterialCreated: (created: MaterialCreatedInput) => void;
};

const MaterialMetadataChangesContext = createContext<MaterialMetadataChangesValue>({
  scope: '',
  publishMetadataChanged: () => undefined,
  publishMaterialCreated: () => undefined,
});

export const MaterialMetadataChangesProvider: React.FC<{
  scope: string;
  children: ReactNode;
}> = ({ scope, children }) => {
  const sequence = useRef(0);
  const [change, setChange] = useState<MaterialMetadataChange>();
  const [created, setCreated] = useState<MaterialCreated>();
  const publishMetadataChanged = useCallback((input: MaterialMetadataChangeInput) => {
    setChange({ ...input, scope, id: ++sequence.current });
  }, [scope]);
  const publishMaterialCreated = useCallback((input: MaterialCreatedInput) => {
    setCreated({ ...input, scope, id: ++sequence.current });
  }, [scope]);
  const value = React.useMemo(() => ({ scope, change, created, publishMetadataChanged, publishMaterialCreated }), [scope, change, created, publishMetadataChanged, publishMaterialCreated]);

  return <MaterialMetadataChangesContext.Provider value={value}>{children}</MaterialMetadataChangesContext.Provider>;
};

export const useMaterialMetadataChanges = () => useContext(MaterialMetadataChangesContext);
