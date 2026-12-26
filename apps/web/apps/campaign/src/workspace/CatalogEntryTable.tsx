import React from 'react';
import { Badge, DataTable, DataTableActions, DataTableCell, DataTableControl, DataTableNote, DataTableRow, DataTableRowAction, IconButton, ParameterValue } from './CampaignSheetUI';
import type { ReactNode } from 'react';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { catalogAttributeTags } from './catalogAttributeTags';

export const getCatalogAttributeCellProps = (definition: Pick<CatalogAttributeDefinition, 'typeKey'>) =>
  definition.typeKey === 'integer' || definition.typeKey === 'number'
    ? { sizing: 'control' as const, contentAlign: 'end' as const }
    : definition.typeKey === 'boolean'
      ? { sizing: 'control' as const, contentAlign: 'center' as const }
      : { sizing: 'fill' as const, contentAlign: 'start' as const };

export type CatalogEntryTableProps = {
  children: ReactNode;
  label: string;
  showQuantity?: boolean;
  showSelection?: boolean;
  attributeDefinitions?: CatalogAttributeDefinition[];
};

export type CatalogEntryTableRowProps = {
  name: string;
  onOpen: () => void;
  definitions?: CatalogAttributeDefinition[];
  values?: CatalogAttributeOccurrence[];
  attributesLoading?: boolean;
  attributesError?: unknown;
  onRetryAttributes?: () => void;
  quantity?: ReactNode;
  action?: ReactNode;
  selection?: ReactNode;
  openDisabled?: boolean;
  note?: ReactNode;
  attributeIds?: string[] | null;
  nameSizing?: 'fill' | 'content';
};

export const CatalogEntryTable: React.FC<CatalogEntryTableProps> = ({ children, label, showQuantity = false, showSelection = false, attributeDefinitions }) => <DataTable aria-label={label}>
  <thead><tr><DataTableCell as="th" scope="col" sizing="content">Имя</DataTableCell>{attributeDefinitions
    ? attributeDefinitions.map(definition => <DataTableCell key={definition.id} as="th" scope="col">{definition.title}</DataTableCell>)
    : <DataTableCell as="th" scope="col">Атрибуты</DataTableCell>}{showQuantity && <DataTableCell as="th" scope="col" sizing="control">Количество</DataTableCell>}{showSelection && <DataTableCell as="th" scope="col" sizing="control">Выбор</DataTableCell>}</tr></thead>
  <tbody>{children}</tbody>
</DataTable>;

export const CatalogEntryTableRow: React.FC<CatalogEntryTableRowProps> = ({ name, onOpen, definitions, values, attributesLoading = false, attributesError, onRetryAttributes, quantity, action, selection, openDisabled = false, note, attributeIds, nameSizing = 'content' }) => {
  const allTags = definitions && values ? catalogAttributeTags(definitions, values) : [];
  const tags = attributeIds !== undefined ? allTags.filter(tag => (attributeIds ?? []).includes(tag.attributeId)) : allTags;
  return <DataTableRow>
    <DataTableCell as="th" scope="row" sizing={nameSizing}><DataTableRowAction aria-label={name} disabled={openDisabled} onClick={onOpen}>{name}</DataTableRowAction>{note && <DataTableNote>{note}</DataTableNote>}</DataTableCell>
    {attributeIds !== undefined ? (definitions ?? []).filter(definition => (attributeIds ?? []).includes(definition.id)).map(definition => {
      const tag = allTags.find(item => item.attributeId === definition.id);
      return <DataTableCell key={definition.id} {...getCatalogAttributeCellProps(definition)}>{attributesLoading ? <DataTableNote>Загрузка атрибутов…</DataTableNote>
        : attributesError ? <><DataTableNote>Атрибуты недоступны</DataTableNote>{onRetryAttributes && <DataTableControl><IconButton icon="undo" size="small" variant="secondary" title={`Повторить загрузку атрибутов ${name}`} ariaLabel={`Повторить загрузку атрибутов ${name}`} onClick={onRetryAttributes} /></DataTableControl>}</>
        : <ParameterValue value={{ mode: 'read', text: tag ? tag.values.join('; ') : definitions ? '—' : '' }} />}</DataTableCell>;
    }) :
    <DataTableCell>
      {attributesLoading ? <DataTableNote>Загрузка атрибутов…</DataTableNote>
        : attributesError ? <><DataTableNote>Атрибуты недоступны</DataTableNote>{onRetryAttributes && <DataTableControl><IconButton icon="undo" size="small" variant="secondary" title={`Повторить загрузку атрибутов ${name}`} ariaLabel={`Повторить загрузку атрибутов ${name}`} onClick={onRetryAttributes} /></DataTableControl>}</>
          : tags.length ? <DataTableActions wrap>{tags.map(tag => <Badge key={tag.attributeId}>{tag.title}: <ParameterValue value={{ mode: 'read', text: tag.values.join('; ') }} /></Badge>)}</DataTableActions>
            : definitions && values ? '—' : null}
    </DataTableCell>
    }
    {quantity !== undefined && <DataTableCell sizing="control" contentAlign={nameSizing === 'fill' ? 'start' : undefined} independent>{quantity}</DataTableCell>}
    {action !== undefined && <DataTableCell sizing="control" independent>{action}</DataTableCell>}
    {selection !== undefined && <DataTableCell sizing="control" independent>{selection}</DataTableCell>}
  </DataTableRow>;
};

export default CatalogEntryTable;
