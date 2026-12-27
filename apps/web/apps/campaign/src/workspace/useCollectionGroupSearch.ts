import { useState } from 'react';
import type { SearchModel } from '@tdn/shared';

type SearchState = { scope: string; queries: Record<string, string> };

export function useCollectionGroupSearch(scope: string) {
  const [state, setState] = useState<SearchState>({ scope, queries: {} });
  const queries = state.scope === scope ? state.queries : {};

  const searchFor = (key: string, label: string, placeholder?: string): SearchModel => ({
    label,
    ...(placeholder ? { placeholder } : {}),
    query: queries[key] ?? '',
    change: value => setState(current => {
      const currentQueries = current.scope === scope ? current.queries : {};
      if (!value) {
        if (!(key in currentQueries)) return current;
        const next = { ...currentQueries };
        delete next[key];
        return { scope, queries: next };
      }
      return { scope, queries: { ...currentQueries, [key]: value } };
    }),
  });

  return { searchFor };
}

export function matchesCollectionSearch(title: string, query: string) {
  const normalized = query.trim().toLocaleLowerCase();
  return !normalized || title.toLocaleLowerCase().includes(normalized);
}
