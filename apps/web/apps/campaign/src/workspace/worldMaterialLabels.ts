import type { WorldKind } from './types';

export const worldMaterialLabels: Record<WorldKind, { tabLabel: string; createLabel: string }> = {
  lore: { tabLabel: 'Лор', createLabel: 'Лор' },
  locations: { tabLabel: 'Локации', createLabel: 'Локация' },
  organizations: { tabLabel: 'Организации', createLabel: 'Организация' },
};
