import React, { useMemo } from 'react';
import SearchToolbar from '../Search/SearchToolbar';
import CollectionCardTools from '../List/CollectionCardTools';
import Notification from '../Notification/Notification';
import type { CollectionViewModel, FeedbackModel } from '../List/CollectionViewModel';
import Tree from './Tree';
import type { TreeProps } from './Tree';
import styles from './SearchableTree.module.css';

export type SearchableTreeProps = Omit<TreeProps, 'collection'> & {
  collection: CollectionViewModel;
  appliedQuery?: string;
  trailingSearchExpandedIds?: readonly string[];
};

const collectFeedback = (collection: CollectionViewModel): FeedbackModel[] => [
  ...collection.feedback,
  ...collection.groups.flatMap(collectFeedback),
];

const collectMatchingGroupIds = (collection: CollectionViewModel): string[] => collection.groups.flatMap(group => {
  const descendants = collectMatchingGroupIds(group);
  const relevant = group.entries.length > 0
    || group.state.kind === 'unloaded'
    || group.state.kind === 'loading'
    || group.state.kind === 'failed'
    || group.feedback.length > 0
    || descendants.length > 0;
  return relevant ? [group.id, ...descendants] : [];
});

export default function SearchableTree({
  collection,
  appliedQuery = collection.search.query,
  trailingSearchExpandedIds = [],
  expandedIds,
  onExpandedChange,
  ...treeProps
}: SearchableTreeProps) {
  const queryExpandedIds = useMemo(
    () => appliedQuery.trim()
      ? [...new Set([...collectMatchingGroupIds(collection), ...trailingSearchExpandedIds])]
      : [],
    [appliedQuery, collection, trailingSearchExpandedIds],
  );
  const queryExpandedSet = useMemo(() => new Set(queryExpandedIds), [queryExpandedIds]);
  const treeExpandedIds = useMemo(
    () => [...new Set([...expandedIds, ...queryExpandedIds])],
    [expandedIds, queryExpandedIds],
  );
  const handleExpandedChange = (next: string[]) => {
    const manualNext = next.filter(id => !queryExpandedSet.has(id));
    queryExpandedSet.forEach(id => {
      if (expandedIds.includes(id) && !manualNext.includes(id)) manualNext.push(id);
    });
    onExpandedChange(manualNext);
  };
  const feedback = collectFeedback(collection);
  const tools = [
    ...collection.tools,
    ...collection.feedback.flatMap(item => item.retry ? [item.retry] : []),
    ...(collection.state.kind === 'failed' && collection.state.failure.retry
      ? [collection.state.failure.retry]
      : []),
  ];

  return <>
    <div className={styles.toolbar}><SearchToolbar search={collection.search} tools={tools} /></div>
    {feedback.map(item => <Notification
      key={item.id}
      eventKey={item.id}
      kind={item.tone === 'error' ? 'error' : item.tone}
    >{item.message}</Notification>)}
    <Tree
      {...treeProps}
      collection={collection}
      expandedIds={treeExpandedIds}
      onExpandedChange={handleExpandedChange}
    />
  </>;
}
