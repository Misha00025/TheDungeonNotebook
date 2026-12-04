import React from 'react';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import type { CatalogDefinitionEditorProps } from './CatalogDefinitionEditor';

export type CatalogDefinitionDialogProps = Omit<CatalogDefinitionEditorProps, 'presentation' | 'onSaved'> & {
  onSaved: NonNullable<CatalogDefinitionEditorProps['onSaved']>;
};

const CatalogDefinitionDialog: React.FC<CatalogDefinitionDialogProps> = props =>
  <CatalogDefinitionEditor {...props} presentation="modal" />;

export default CatalogDefinitionDialog;
