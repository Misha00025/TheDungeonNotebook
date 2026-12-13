import React from 'react';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import CatalogAttributeReadout from './CatalogAttributeReadout';
import styles from './MaterialDetailPage.module.css';
import fieldStyles from './CatalogDefinitionFields.module.css';

export type CatalogEntryDetailsProps = {
  description: string;
  definitions: CatalogAttributeDefinition[];
  values: CatalogAttributeOccurrence[];
  showEditRules?: boolean;
};

export const CatalogEntryDetails: React.FC<CatalogEntryDetailsProps> = ({ description, definitions, values, showEditRules = false }) => {
  const knownValues = values.some(occurrence => definitions.some(definition => definition.id === occurrence.attributeId));
  const readableDescription = description.trim();
  return <div className={styles.nestedSections}>
    {readableDescription
      ? <section><h3>Описание</h3><p className={fieldStyles.description}>{description}</p></section>
      : <p>Описание отсутствует.</p>}
    {knownValues && <section><h3>Характеристики</h3><CatalogAttributeReadout definitions={definitions} values={values} showEditRules={showEditRules} /></section>}
</div>;
};

export default CatalogEntryDetails;
