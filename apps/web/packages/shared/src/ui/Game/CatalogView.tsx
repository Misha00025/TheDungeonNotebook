import React from 'react';
import type { ReactNode } from 'react';
import DataTable from '../DataTable/DataTable';
import List from '../List/List';
import styles from './CatalogView.module.css';

export type CatalogViewItem = {
  id: string;
  content: ReactNode;
};

export type CatalogViewProps = {
  items: readonly CatalogViewItem[];
  layout?: 'list' | 'grid' | 'table';
  toolbar?: ReactNode;
  header?: ReactNode;
  tableLabel?: string;
  tableHeader?: ReactNode;
  tableBody?: ReactNode;
  emptyState?: ReactNode;
  minItemWidth?: string;
  className?: string;
};

export function CatalogView({
  items,
  layout = 'table',
  toolbar,
  header,
  tableLabel,
  tableHeader,
  tableBody,
  emptyState,
  minItemWidth = '16rem',
  className,
}: CatalogViewProps) {
  return (
    <div className={[styles.catalogView, className].filter(Boolean).join(' ')}>
      {toolbar != null && <div className={styles.toolbar}>{toolbar}</div>}
      {items.length === 0 && emptyState != null ? <div>{emptyState}</div> : (
        layout === 'table' ? (
          <DataTable minWidth="0" density="compact" aria-label={tableLabel}>
            {tableHeader ?? header}
            {tableBody ?? <tbody>{items.map(({ id, content }) => <React.Fragment key={id}>{content}</React.Fragment>)}</tbody>}
          </DataTable>
        ) : (
          <>
            {header != null && <div className={styles.header}>{header}</div>}
            <List
              layout={layout === 'grid' ? 'grid' : 'vertical'}
              stretch
              minItemWidth={minItemWidth}
              gap="small"
              className={styles.items}
            >
              {items.map(({ id, content }) => <React.Fragment key={id}>{content}</React.Fragment>)}
            </List>
          </>
        )
      )}
    </div>
  );
}

export default CatalogView;
