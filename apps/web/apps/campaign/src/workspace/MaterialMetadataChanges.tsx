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

type MaterialMetadataChangesValue = {
  scope: string;
  change?: MaterialMetadataChange;
  publishMetadataChanged: (change: MaterialMetadataChangeInput) => void;
};

const MaterialMetadataChangesContext = createContext<MaterialMetadataChangesValue>({
  scope: '',
  publishMetadataChanged: () => undefined,
});

export const MaterialMetadataChangesProvider: React.FC<{
  scope: string;
  children: ReactNode;
}> = ({ scope, children }) => {
  const sequence = useRef(0);
  const [change, setChange] = useState<MaterialMetadataChange>();
  const publishMetadataChanged = useCallback((input: MaterialMetadataChangeInput) => {
    setChange({ ...input, scope, id: ++sequence.current });
  }, [scope]);
  const value = React.useMemo(() => ({ scope, change, publishMetadataChanged }), [scope, change, publishMetadataChanged]);

  return <MaterialMetadataChangesContext.Provider value={value}>{children}</MaterialMetadataChangesContext.Provider>;
};

export const useMaterialMetadataChanges = () => useContext(MaterialMetadataChangesContext);
