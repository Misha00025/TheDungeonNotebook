import React from 'react';
import { List } from '../CampaignSheetUI';
import Resource from './Resource';
import type { ResourceProps } from './Resource';
import styles from './ResourceGroup.module.css';

export type ResourceGroupItem = ResourceProps & { id: string };

export type ResourceGroupProps = {
  items: readonly ResourceGroupItem[];
  layout?: 'list' | 'grid';
  minItemWidth?: string;
  className?: string;
};

export function ResourceGroup({
  items,
  layout = 'grid',
  minItemWidth = '12rem',
  className,
}: ResourceGroupProps) {
  return (
    <div className={[styles.resourceGroup, className].filter(Boolean).join(' ')}>
      <List
        layout={layout === 'grid' ? 'grid' : 'vertical'}
        stretch
        minItemWidth={minItemWidth}
        gap="small"
        className={styles.items}
      >
        {items.map(({ id, ...resource }) => (
          <Resource key={id} {...resource} />
        ))}
      </List>
    </div>
  );
}

export default ResourceGroup;
