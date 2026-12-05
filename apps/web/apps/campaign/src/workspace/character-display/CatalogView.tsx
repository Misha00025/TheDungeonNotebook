import React from 'react';
import type { ReactNode } from 'react';
import { DataTable, DataTableCell, List } from '@tdn/shared';
import type { DataTableCellProps } from '@tdn/shared';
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
  appearance?: 'presentation';
};

export function CatalogTableCell({ as = 'td', scope, className, ...props }: DataTableCellProps) {
  const roleClass = as === 'th' && scope === 'col' ? styles.columnHeader : styles.dataCell;
  return <DataTableCell {...props} as={as} scope={scope} className={[styles.tableCell, roleClass, className].filter(Boolean).join(' ')} />;
}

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
  appearance,
}: CatalogViewProps) {
  return (
    <div className={[styles.catalogView, appearance === 'presentation' ? styles.presentation : '', className].filter(Boolean).join(' ')}>
      {toolbar != null && <div className={styles.toolbar}>{toolbar}</div>}
      {items.length === 0 && emptyState != null ? <div>{emptyState}</div> : (
        layout === 'table' ? (
          <DataTable minWidth="0" density="compact" aria-label={tableLabel} className={appearance === 'presentation' ? styles.presentationTable : undefined}>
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
