import React from 'react';
import SearchToolbar from '../Search/SearchToolbar';
import CardList from './CardList';
import type { CollectionViewModel } from './CollectionViewModel';

export type SearchableCardListProps = {
  collection: CollectionViewModel;
};

export default function SearchableCardList({ collection }: SearchableCardListProps) {
  const tools = [
    ...collection.tools,
    ...collection.feedback.flatMap(feedback => feedback.retry ? [feedback.retry] : []),
  ];
  return <>
    <SearchToolbar search={collection.search} tools={tools} />
    <CardList collection={collection} />
  </>;
}
