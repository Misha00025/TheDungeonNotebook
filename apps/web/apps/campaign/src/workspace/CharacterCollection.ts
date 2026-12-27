import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionEntry, FeedbackModel } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import type { CharacterMetadata } from './types';

export type CharacterDescriptionTarget = {
  character: CharacterMetadata;
  accessKey: unknown;
};

export type CharacterDescription = {
  accessKey: unknown;
  kind: 'loading' | 'ready' | 'failed';
  text?: string;
};

export function useCharacterDescriptions(
  scope: string,
  campaignId: number,
  admittedTargets: readonly CharacterDescriptionTarget[],
  visibleTargets: readonly CharacterDescriptionTarget[],
) {
  const { api } = useWorkspace();
  const [state, setState] = useState<{ scope: string; values: Map<string, CharacterDescription> }>({ scope, values: new Map() });
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const admittedRef = useRef(new Map<string, unknown>());
  admittedRef.current = new Map<string, unknown>(admittedTargets.map(target =>
    [target.character.id, target.accessKey] as const));
  const requests = useRef({ scope, values: new Map<string, { accessKey: unknown; token: symbol }>() });
  if (requests.current.scope !== scope) requests.current = { scope, values: new Map() };

  const load = useCallback((target: CharacterDescriptionTarget) => {
    const { character, accessKey } = target;
    if (admittedRef.current.get(character.id) !== accessKey) return;
    const currentRequest = requests.current.values.get(character.id);
    if (requests.current.scope === scope && currentRequest?.accessKey === accessKey) return;
    const token = Symbol();
    requests.current.values.set(character.id, { accessKey, token });
    setState(current => {
      const values = current.scope === scope ? new Map(current.values) : new Map<string, CharacterDescription>();
      values.set(character.id, { accessKey, kind: 'loading' });
      return { scope, values };
    });

    api.getSheet(campaignId, character.id).then(
      sheet => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(character.id)?.token !== token) return;
        requests.current.values.delete(character.id);
        if (admittedRef.current.get(character.id) !== accessKey) return;
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(character.id, { accessKey, kind: 'ready', text: sheet.description });
          return { scope, values };
        });
      },
      () => {
        if (scopeRef.current !== scope || requests.current.scope !== scope
          || requests.current.values.get(character.id)?.token !== token) return;
        requests.current.values.delete(character.id);
        if (admittedRef.current.get(character.id) !== accessKey) return;
        setState(current => {
          if (current.scope !== scope) return current;
          const values = new Map(current.values);
          values.set(character.id, { accessKey, kind: 'failed' });
          return { scope, values };
        });
      },
    );
  }, [api, campaignId, scope]);

  useEffect(() => {
    const values = state.scope === scope ? new Map(state.values) : new Map<string, CharacterDescription>();
    let pruned = false;
    for (const [id, value] of values) {
      if (admittedRef.current.get(id) !== value.accessKey) {
        values.delete(id);
        pruned = true;
      }
    }
    if (pruned) setState({ scope, values });
    for (const target of visibleTargets) {
      if (values.get(target.character.id)?.accessKey !== target.accessKey) load(target);
    }
  }, [load, scope, state, visibleTargets]);
  useEffect(() => () => {
    if (requests.current.scope === scope) requests.current = { scope, values: new Map() };
  }, [scope]);

  return {
    values: state.scope === scope ? state.values : new Map<string, CharacterDescription>(),
    retry: load,
  };
}

const importanceLabel: Record<CharacterMetadata['importance'], string> = {
  Background: 'Фоновый',
  Secondary: 'Второстепенный',
  Key: 'Ключевой',
};

export function characterCollectionEntry(
  target: CharacterDescriptionTarget,
  description: CharacterDescription | undefined,
  open: () => void,
  retry: () => void,
  descriptionEnabled = true,
): CollectionEntry {
  const { character } = target;
  const currentDescription = descriptionEnabled && description?.accessKey === target.accessKey ? description : undefined;
  const text = currentDescription?.kind === 'ready' ? currentDescription.text?.trim() : undefined;
  const feedback: FeedbackModel | undefined = currentDescription?.kind === 'failed' ? {
    id: `character-description:${character.id}`,
    tone: 'warning',
    message: 'Описание персонажа недоступно.',
    retry: {
      id: `retry-character-description:${character.id}`,
      icon: 'undo',
      label: `Повторить загрузку описания: ${character.name}`,
      onClick: retry,
    },
  } : undefined;

  return {
    id: `character:${character.id}`,
    summary: {
      title: { mode: 'read', value: character.name },
      description: !descriptionEnabled
        ? undefined
        : text
          ? { mode: 'read', value: text }
        : currentDescription?.kind === 'ready' || currentDescription?.kind === 'failed'
          ? undefined
          : { mode: 'read', value: 'Загрузка описания…' },
      tags: { mode: 'read', items: [{ key: 'importance', label: importanceLabel[character.importance] ?? character.importance }] },
      tools: [],
    },
    open: { kind: 'command', run: open },
    ariaBusy: descriptionEnabled && (!currentDescription || currentDescription.kind === 'loading') || undefined,
    feedback,
  };
}
