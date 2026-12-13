import React from 'react';
import { ModalPortal } from './CampaignSheetUI';
import { CatalogDefinitionEditor } from './CatalogDefinitionEditor';
import type { CatalogDefinitionEditorProps } from './CatalogDefinitionEditor';
import { MaterialDetailHeading } from './MaterialDetailPage';
import type { MaterialDetailHost } from './MaterialDetailPage';

export type CatalogDefinitionDialogProps = Omit<CatalogDefinitionEditorProps, 'presentation' | 'onSaved' | 'renderMaterialHost'> & {
  onSaved: NonNullable<CatalogDefinitionEditorProps['onSaved']>;
};

const renderModal: MaterialDetailHost = parts => <ModalPortal
  isOpen
  onClose={() => parts.onDismiss?.()}
  title={parts.title}
  showTitle={false}
  size="wide"
  dismissDisabled={parts.closeDisabled}
>
  <MaterialDetailHeading title={parts.title} typeLabel={parts.typeLabel} titleAside={parts.titleAside} actions={parts.actions} />
  {parts.children}
</ModalPortal>;

const CatalogDefinitionDialog: React.FC<CatalogDefinitionDialogProps> = props =>
  <CatalogDefinitionEditor {...props} presentation="modal" renderMaterialHost={renderModal} />;

export default CatalogDefinitionDialog;
