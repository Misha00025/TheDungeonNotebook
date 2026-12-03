import React from 'react';
import type { ReactNode } from 'react';
import DataTable, { DataTableCell, DataTableRow } from '../DataTable/DataTable';
import List from '../List/List';
import { Section } from '../Composition/Section';
import Characteristic from './Characteristic';
import type { CharacteristicProps } from './Characteristic';
import styles from './CharacteristicList.module.css';

const normalizeColumns = (columns?: number): number =>
  columns === undefined || !Number.isFinite(columns) ? 999 : Math.max(1, Math.floor(columns));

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
  columnGap?: string;
  rowGap?: string;
  className?: string;
};

function CharacteristicItems({
  items,
  layout,
  minItemWidth,
  columns,
  gap,
  columnGap,
  rowGap,
}: {
  items: readonly CharacteristicListItem[];
  layout: 'list' | 'grid' | 'table';
  minItemWidth: string;
  columns?: number;
  gap: string;
  columnGap: string;
  rowGap: string;
}) {
  if (layout === 'table') {
    return (
      <DataTable density="compact" className={styles.table} aria-label="Характеристики">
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
        className={`${styles.items} ${styles.grid} ${columns !== undefined ? styles.controlledColumns : ''}`}
        style={{
          '--characteristic-min-width': minItemWidth,
          '--characteristic-max-columns': String(normalizeColumns(columns)),
          '--characteristic-column-gap': columnGap,
          '--characteristic-row-gap': rowGap,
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
  columnGap = gap,
  rowGap = gap,
  className,
}: CharacteristicListProps) {
  const maxColumns = normalizeColumns(columns);
  const style = {
    '--characteristic-min-width': minItemWidth,
    '--characteristic-max-columns': String(maxColumns),
    '--characteristic-column-gap': columnGap,
    '--characteristic-row-gap': rowGap,
  } as React.CSSProperties;
  return (
    <div className={[styles.characteristicList, className].filter(Boolean).join(' ')} style={style}>
      {layout === 'grouped'
        ? groups.map((group) => (
            <Section key={group.id} title={group.title} className={styles.group}>
              <CharacteristicItems
                items={group.items}
                layout="grid"
                minItemWidth={minItemWidth}
                columns={columns === undefined ? undefined : maxColumns}
                gap={gap}
                columnGap={columnGap}
                rowGap={rowGap}
              />
            </Section>
          ))
        : <CharacteristicItems items={items} layout={layout} minItemWidth={minItemWidth} columns={columns === undefined ? undefined : maxColumns} gap={gap} columnGap={columnGap} rowGap={rowGap} />}
    </div>
  );
}

export default CharacteristicList;
