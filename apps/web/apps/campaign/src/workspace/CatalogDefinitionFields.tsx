import type { CatalogAttributeOccurrence, CatalogKind, QuantityUnit, SkillActivation } from './catalogTypes';

export type CatalogDefinitionDraft = {
  name: string;
  kind: CatalogKind;
  isHidden: boolean;
  quantityUnit: QuantityUnit | null;
  allowNegative: boolean;
  description: string;
  attributes: CatalogAttributeOccurrence[];
  skillActivation: SkillActivation;
};

export function createCatalogDefinitionDraft(kind: CatalogKind = 'Item'): CatalogDefinitionDraft {
  return { name: '', kind, isHidden: false, quantityUnit: kind === 'Item' ? 'Whole' : null, allowNegative: false, description: '', attributes: [], skillActivation: { isSwitchable: false, modifiers: [] } };
}
