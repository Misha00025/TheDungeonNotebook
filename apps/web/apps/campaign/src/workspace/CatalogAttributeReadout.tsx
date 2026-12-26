import React from 'react';
import { NamedParameters } from '@tdn/shared';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { catalogAttributeNamedGroup } from './catalogDefinitionDocument';

export type CatalogAttributeReadoutProps = {
  definitions: CatalogAttributeDefinition[];
  values: CatalogAttributeOccurrence[];
  showEditRules?: boolean;
};

export const CatalogAttributeReadout: React.FC<CatalogAttributeReadoutProps> = ({ definitions, values, showEditRules = false }) => {
  const visibleValues = values.filter(occurrence => definitions.some(item => item.id === occurrence.attributeId));
  if (!visibleValues.length) return <p>Характеристик пока нет.</p>;
  const group = catalogAttributeNamedGroup(definitions, visibleValues, showEditRules);
  return <NamedParameters
    ariaLabel="Характеристики"
    fields={group.fields.map(field => ({
      ...field,
      ...(field.key === 'attribute' ? { rowHeader: true, sizing: 'content' as const } : { preserveWhitespace: true }),
    }))}
    records={group.rows}
  />;
};

export default CatalogAttributeReadout;
