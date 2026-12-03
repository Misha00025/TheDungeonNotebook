import React from 'react';
import EntityListItem from '../List/EntityListItem';
import type { EntityListItemProps } from '../List/EntityListItem';

export type CatalogItemProps = EntityListItemProps;

export function CatalogItem(props: CatalogItemProps) {
  return <EntityListItem {...props} />;
}

export default CatalogItem;
