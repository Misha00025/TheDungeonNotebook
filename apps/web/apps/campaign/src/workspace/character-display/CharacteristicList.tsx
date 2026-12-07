import React from 'react';
import type { ReactNode } from 'react';
import { DataTable, DataTableCell, DataTableRow, List, Section } from '../CampaignSheetUI';
import Characteristic from './Characteristic';
import type { CharacteristicProps } from './Characteristic';
import styles from './CharacteristicList.module.css';

export type CharacteristicListItem = CharacteristicProps & { id: string };
export type CharacteristicGroup = {
  id: string;
  title: ReactNode;
  items: readonly CharacteristicListItem[];
};

export type CharacteristicListProps = {
  items?: readonly CharacteristicListItem[];
  groups?: readonly CharacteristicGroup[];
  layout?: 'list' | 'grid' | 'table' | 'grouped';
  minItemWidth?: string;
  columns?: number;
  gap?: string;
  className?: string;
};

const effectiveColumns = (itemCount: number, columns?: number): number => {
  const validColumns = columns !== undefined && Number.isFinite(columns)
    ? Math.max(1, Math.floor(columns))
    : itemCount;
  return Math.max(1, Math.min(itemCount, validColumns));
};

function CharacteristicItems({
  items,
  layout,
  minItemWidth,
  columns,
  gap,
}: {
  items: readonly CharacteristicListItem[];
  layout: 'list' | 'grid' | 'table';
  minItemWidth: string;
  columns?: number;
  gap: string;
}) {
  if (layout === 'table') {
    return (
      <DataTable density="compact" appearance="embedded" className={styles.table} aria-label="Характеристики">
        <tbody>
          {items.map(({ id, ...item }) => (
            <DataTableRow key={id}>
              <DataTableCell>
                <Characteristic {...item} variant="compact" />
              </DataTableCell>
            </DataTableRow>
          ))}
        </tbody>
      </DataTable>
    );
  }

  return (
    layout === 'grid' ? (
      <div
        className={`${styles.items} ${styles.grid}`}
        style={{
          '--characteristic-min-width': minItemWidth,
          '--characteristic-effective-columns': String(effectiveColumns(items.length, columns)),
        } as React.CSSProperties}
      >
        {items.map(({ id, ...item }) => <Characteristic key={id} {...item} />)}
      </div>
    ) : (
      <List layout="vertical" stretch className={styles.items} style={{ gap }}>
        {items.map(({ id, ...item }) => <Characteristic key={id} {...item} />)}
      </List>
    )
  );
}

export function CharacteristicList({
  items = [],
  groups = [],
  layout = 'grid',
  minItemWidth = '8rem',
  columns,
  gap = 'var(--tdn-space-2)',
  className,
}: CharacteristicListProps) {
  return (
    <div className={[styles.characteristicList, className].filter(Boolean).join(' ')}>
      {layout === 'grouped'
        ? groups.map((group) => (
            <Section key={group.id} title={group.title} className={styles.group}>
              <CharacteristicItems
                items={group.items}
                layout="grid"
                minItemWidth={minItemWidth}
                columns={columns}
                gap={gap}
              />
            </Section>
          ))
        : <CharacteristicItems items={items} layout={layout} minItemWidth={minItemWidth} columns={columns} gap={gap} />}
    </div>
  );
}

export default CharacteristicList;
