import React, { useEffect, useRef, useState } from 'react';
import { FieldSet } from './CampaignSheetUI';
import { CatalogDefinitionActivation, CatalogDefinitionBasics, CatalogDefinitionSettings } from './CatalogDefinitionFields';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence } from './catalogTypes';
import { CatalogAttributeValuesEditor } from './CatalogAttributeValuesEditor';
import styles from './CatalogDefinitionFields.module.css';

export type OwnCatalogDefinitionFieldsProps = {
  draft: CatalogDefinitionDraft;
  onChange: (draft: CatalogDefinitionDraft) => void;
  definitions: CatalogAttributeDefinition[];
  savedAttributes?: CatalogAttributeOccurrence[];
  disabled?: boolean;
  readOnly?: boolean;
  onValidityChange?: (invalid: boolean) => void;
  autoFocusName?: boolean;
  sheetFocusStyle?: boolean;
  campaignId?: number;
};

export const OwnCatalogDefinitionFields: React.FC<OwnCatalogDefinitionFieldsProps> = ({ draft, onChange, definitions, savedAttributes, disabled = false, readOnly = false, onValidityChange, autoFocusName = false, sheetFocusStyle = false, campaignId }) => {
  const [invalidAttributes, setInvalidAttributes] = useState(false);
  const [invalidActivation, setInvalidActivation] = useState(false);
  const invalid = !readOnly && (!draft.name.trim() || invalidAttributes || draft.skillActivation.isSwitchable && invalidActivation);
  const callback = useRef(onValidityChange);
  callback.current = onValidityChange;
  useEffect(() => callback.current?.(invalid), [invalid]);
  return <div className={styles.ownEditor}>
  <CatalogDefinitionBasics draft={draft} onChange={onChange} disabled={disabled} readOnly={readOnly} autoFocusName={autoFocusName} sheetFocusStyle={sheetFocusStyle} afterName={<>{draft.kind === 'Item' && <CatalogDefinitionSettings draft={draft} onChange={onChange} canPublish={false} disabled={disabled} readOnly={readOnly} sheetFocusStyle={sheetFocusStyle} />}{draft.kind === 'Skill' && campaignId !== undefined && <CatalogDefinitionActivation draft={draft} onChange={onChange} campaignId={campaignId} disabled={disabled} readOnly={readOnly} onValidityChange={setInvalidActivation} />}</>} />
  <FieldSet className={styles.attributes} legend="Характеристики">
      <CatalogAttributeValuesEditor definitions={definitions} values={draft.attributes} savedValues={savedAttributes} onChange={attributes => onChange({ ...draft, attributes })} onValidityChange={setInvalidAttributes} disabled={disabled} readOnly={readOnly} sheetFocusStyle={sheetFocusStyle} />
  </FieldSet>
  {invalid && <p role="alert">Проверьте название и значения характеристик.</p>}
</div>;
};

export default OwnCatalogDefinitionFields;
