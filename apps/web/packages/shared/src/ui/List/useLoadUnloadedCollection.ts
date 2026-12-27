import { useEffect } from 'react';
import type { CollectionViewModel } from './CollectionViewModel';

export function useLoadUnloadedCollection(collection: Pick<CollectionViewModel, 'id' | 'state'>) {
  const { id, state } = collection;
  const load = state.kind === 'unloaded' ? state.load : undefined;

  useEffect(() => {
    load?.();
  }, [id, load]);
}
