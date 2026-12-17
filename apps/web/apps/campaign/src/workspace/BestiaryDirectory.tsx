import React, { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import type { BestiaryCreature } from './types';

export type BestiaryDirectoryValue = {
  creatures: BestiaryCreature[] | undefined;
  loading: boolean;
  error: unknown;
  reload: () => void;
  registerEditor: (creatureId: string, editor: BestiaryCreatureEditor, owner?: string) => () => void;
  getEditor: (creatureId: string) => BestiaryCreatureEditor | undefined;
};

export type BestiaryCreatureEditor = {
  hasDraft: () => boolean;
  waitForIdle: () => Promise<boolean | void>;
  save: () => Promise<boolean>;
  focusProblem: () => void;
};

const BestiaryDirectoryContext = createContext<BestiaryDirectoryValue | null>(null);

export const BestiaryDirectoryProvider: React.FC<{
  campaignId: number;
  enabled: boolean;
  children: ReactNode;
}> = ({ campaignId, enabled, children }) => {
  const { api, sessionKey } = useWorkspace();
  const resource = useResource(
    `${sessionKey}:${campaignId}:bestiary`,
    () => api.listBestiaryCreatures(campaignId),
    enabled,
  );
  const forbidden = (resource.error as { status?: number } | undefined)?.status === 403;
  const editors = React.useRef(new Map<string, Map<string, BestiaryCreatureEditor>>());
  const registerEditor = React.useCallback((creatureId: string, editor: BestiaryCreatureEditor, owner = 'sheet') => {
    const creatureEditors = editors.current.get(creatureId) ?? new Map<string, BestiaryCreatureEditor>();
    creatureEditors.set(owner, editor);
    editors.current.set(creatureId, creatureEditors);
    return () => {
      if (creatureEditors.get(owner) === editor) creatureEditors.delete(owner);
      if (!creatureEditors.size) editors.current.delete(creatureId);
    };
  }, []);
  const getEditor = React.useCallback((creatureId: string): BestiaryCreatureEditor | undefined => {
    if (!editors.current.has(creatureId)) return undefined;
    const current = () => [...(editors.current.get(creatureId)?.values() ?? [])];
    return {
      hasDraft: () => current().some(editor => editor.hasDraft()),
      waitForIdle: async () => (await Promise.all(current().map(editor => editor.waitForIdle()))).every(result => result !== false),
      save: async () => {
        for (const editor of current()) {
          if (editor.hasDraft() && !await editor.save()) return false;
        }
        return true;
      },
      focusProblem: () => current().find(editor => editor.hasDraft())?.focusProblem(),
    };
  }, []);
  const value = useMemo<BestiaryDirectoryValue>(() => ({
    creatures: forbidden ? undefined : resource.data,
    loading: resource.loading,
    error: resource.error,
    reload: resource.reload,
    registerEditor,
    getEditor,
  }), [forbidden, resource.data, resource.loading, resource.error, resource.reload, registerEditor, getEditor]);

  return <BestiaryDirectoryContext.Provider value={value}>{children}</BestiaryDirectoryContext.Provider>;
};

export const useBestiaryDirectory = () => useContext(BestiaryDirectoryContext);
