import { DocumentView } from './CampaignSheetUI';
import type { CatalogAttributeDefinition, CatalogContentEnvelope, CatalogMetadata } from './catalogTypes';
import { catalogDefinitionDocument, catalogDefinitionDraftFromServer } from './catalogDefinitionDocument';

export type CatalogDefinitionReadViewProps = {
  metadata: CatalogMetadata;
  content: CatalogContentEnvelope;
  definitions: CatalogAttributeDefinition[];
  showSettings: boolean;
  showVisibility: boolean;
  showEditRules?: boolean;
};

export default function CatalogDefinitionReadView({ metadata, content, definitions, showSettings, showVisibility, showEditRules = false }: CatalogDefinitionReadViewProps) {
  const document = catalogDefinitionDocument({
    mode: 'read',
    draft: catalogDefinitionDraftFromServer(metadata, content),
    definitions,
    canEdit: false,
    showSettings,
    showVisibility,
    showEditRules,
  });
  return <DocumentView document={document} readTitle="host" />;
}
