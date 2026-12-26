import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { CharacterMetadata, Permissions } from './types';
import { useMaterialMetadataChanges } from './MaterialMetadataChanges';
import { useOptionalCharacterDeletion } from './CharacterDeletion';

export type CharacterDirectoryAccess =
  | { status: 'checking' }
  | { status: 'allowed'; permissions: Permissions }
  | { status: 'denied'; permissions: Permissions }
  | { status: 'error'; error: unknown; retry: () => void };

export type CharacterDirectoryRecord = {
  character: CharacterMetadata;
  access: CharacterDirectoryAccess;
};

export type CharacterDirectoryValue = {
  scope: string;
  campaignId: number;
  mode: 'gm' | 'player';
  enabled: boolean;
  characters: CharacterMetadata[] | undefined;
  records: CharacterDirectoryRecord[];
  loading: boolean;
  error: unknown;
  retry: () => void;
};

type PermissionResult = Exclude<CharacterDirectoryAccess, { status: 'checking' }>;
type PermissionState = { scope: string; values: Record<string, PermissionResult> };
const CharacterDirectoryContext = createContext<CharacterDirectoryValue | null>(null);
const CharacterDirectoryActivationContext = createContext<(() => void) | null>(null);

const CharacterPermissionProbe: React.FC<{
  character: CharacterMetadata;
  campaignId: number;
  scope: string;
  onResult: (scope: string, id: string, result: PermissionResult) => void;
}> = ({ character, campaignId, scope, onResult }) => {
  const { api } = useWorkspace();
  const resource = useResource<Permissions>(`${scope}:${character.id}:permissions`, () => api.characterPermissions(campaignId, character.id));
  useEffect(() => {
    if (resource.error) onResult(scope, character.id, { status: 'error', error: resource.error, retry: resource.reload });
    else if (resource.data) {
      const permissions = resource.data;
      onResult(scope, character.id, permissions.canRead || permissions.canWrite
        ? { status: 'allowed', permissions }
        : { status: 'denied', permissions });
    }
  }, [character.id, onResult, resource.data, resource.error, resource.reload, scope]);
  return null;
};

export const CharacterDirectoryProvider: React.FC<{
  scope: string;
  campaignId: number;
  mode: 'gm' | 'player';
  enabled?: boolean;
  children: ReactNode;
}> = ({ scope, campaignId, mode, enabled = true, children }) => {
  const { api } = useWorkspace();
  const [activation, setActivation] = useState({ scope, enabled });
  const directoryEnabled = enabled || activation.scope === scope && activation.enabled;
  const activate = useCallback(() => setActivation(current =>
    current.scope === scope && current.enabled ? current : { scope, enabled: true },
  ), [scope]);
  const resource = useResource<CharacterMetadata[]>(scope, () => api.listCharacters(campaignId), directoryEnabled);
  const metadataChanges = useMaterialMetadataChanges();
  const deletions = useOptionalCharacterDeletion();
  const processedMetadataChange = useRef('');
  const processedDeletion = useRef('');
  const [permissionState, setPermissionState] = useState<PermissionState>({ scope, values: {} });
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const onPermissionResult = useCallback((resultScope: string, id: string, result: PermissionResult) => {
    if (currentScope.current !== resultScope) return;
    setPermissionState(current => {
      const values = current.scope === resultScope ? current.values : {};
      return { scope: resultScope, values: { ...values, [id]: result } };
    });
  }, []);
  const values = permissionState.scope === scope ? permissionState.values : {};
  const characters = resource.data;
  useEffect(() => {
    const change = metadataChanges.change;
    if (!change || change.scope !== metadataChanges.scope) return;
    const token = `${change.scope}:${change.id}`;
    if (processedMetadataChange.current === token) return;
    if (change.entity !== 'character' || change.ref.campaignId !== campaignId) {
      processedMetadataChange.current = token;
      return;
    }
    if (!directoryEnabled) {
      processedMetadataChange.current = token;
      return;
    }
    if (!resource.data) return;
    processedMetadataChange.current = token;
    const index = resource.data.findIndex(character => character.id === change.ref.characterId);
    if (index < 0) return;
    const currentRevision = String(resource.data[index].metadataRevision);
    if (currentRevision === String(change.metadata.metadataRevision)) return;
    if (currentRevision !== String(change.previousRevision)) return;
    const next = [...resource.data];
    next[index] = change.metadata;
    resource.setData(next);
  }, [campaignId, directoryEnabled, metadataChanges.change, metadataChanges.scope, resource.data, resource.reload, resource.setData]);
  useEffect(() => {
    const event = deletions?.confirmed;
    if (!event || event.scope !== deletions?.scope || event.ref.campaignId !== campaignId || !directoryEnabled) return;
    const token = `${event.scope}:${event.id}`;
    if (processedDeletion.current === token) return;
    processedDeletion.current = token;
    resource.reload();
  }, [campaignId, deletions?.confirmed, deletions?.scope, directoryEnabled, resource.reload]);
  const records = useMemo(() => (characters ?? []).map(character => ({
    character,
    access: values[character.id] ?? { status: 'checking' as const },
  })), [characters, values]);
  const value = useMemo<CharacterDirectoryValue>(() => ({
    scope,
    campaignId,
    mode,
    enabled: directoryEnabled,
    characters,
    records,
    loading: resource.loading,
    error: resource.error,
    retry: resource.reload,
  }), [scope, campaignId, mode, directoryEnabled, characters, records, resource.loading, resource.error, resource.reload]);

  return <CharacterDirectoryActivationContext.Provider value={activate}>
    <CharacterDirectoryContext.Provider value={value}>
      {children}
      {characters?.map(character => <CharacterPermissionProbe
        key={`${scope}:${character.id}`}
        character={character}
        campaignId={campaignId}
        scope={scope}
        onResult={onPermissionResult}
      />)}
    </CharacterDirectoryContext.Provider>
  </CharacterDirectoryActivationContext.Provider>;
};

export const useCharacterDirectory = () => useContext(CharacterDirectoryContext);
export const useActivateCharacterDirectory = () => useContext(CharacterDirectoryActivationContext) ?? (() => {});
