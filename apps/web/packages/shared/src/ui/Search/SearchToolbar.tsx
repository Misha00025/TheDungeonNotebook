import React from 'react';
import type { ReactNode } from 'react';
import SearchBar from './SearchBar';
import CollectionCardTools from '../List/CollectionCardTools';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import Toolbar from '../Composition/Toolbar';
import styles from './SearchToolbar.module.css';
import type { SearchModel } from '../List/CollectionViewModel';

export type SearchToolbarFrameProps = {
  control: ReactNode;
  actions?: ReactNode;
  sticky?: boolean;
  searchMaxWidth?: string;
  inset?: boolean;
  density?: 'default' | 'compact';
};

export function SearchToolbarFrame({
  control,
  actions,
  sticky = false,
  searchMaxWidth,
  inset = false,
  density = 'default',
}: SearchToolbarFrameProps) {
  return <Toolbar
    sticky={sticky}
    density={density}
    className={[styles.frame, inset && styles.inset].filter(Boolean).join(' ')}
  >
    <div className={styles.search} style={{ '--search-max-width': searchMaxWidth } as React.CSSProperties}>
      {control}
    </div>
    {actions != null && <div className={styles.actions}>{actions}</div>}
  </Toolbar>;
}

export type SearchToolbarProps = {
  search: SearchModel;
  tools: readonly CollectionCardTool[];
};

export default function SearchToolbar({ search, tools }: SearchToolbarProps) {
  const submit = search.submit;
  const orderedTools = submit ? [submit, ...tools] : tools;

  return <SearchToolbarFrame
    density="compact"
    control={<SearchBar
      compact
      searchTerm={search.query}
      onSearchChange={search.change}
      onSubmit={submit ? () => {
        if (!submit.disabled && !submit.busy) submit.onClick();
      } : undefined}
      aria-label={search.label}
      placeholder={search.placeholder}
    />}
    actions={orderedTools.length ? <CollectionCardTools tools={orderedTools} /> : undefined}
  />;
}
