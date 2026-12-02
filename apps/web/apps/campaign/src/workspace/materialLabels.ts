import type { MaterialKind } from './types';

export const materialLabels: Record<MaterialKind, { tabLabel: string; createLabel: string; createTitle: string; createSubtitle: string; entityLabel: string; listLabel: string; emptyLabel: string }> = {
  lore: { tabLabel: 'Лор', createLabel: 'Лор', createTitle: 'Тип материала: Лор', createSubtitle: 'Создание материала', entityLabel: 'материал', listLabel: 'материала мира', emptyLabel: 'материалов пока нет' },
  locations: { tabLabel: 'Локации', createLabel: 'Локация', createTitle: 'Тип материала: Локация', createSubtitle: 'Создание материала', entityLabel: 'материал', listLabel: 'материала мира', emptyLabel: 'материалов пока нет' },
  organizations: { tabLabel: 'Организации', createLabel: 'Организация', createTitle: 'Тип материала: Организация', createSubtitle: 'Создание материала', entityLabel: 'материал', listLabel: 'материала мира', emptyLabel: 'материалов пока нет' },
  rules: { tabLabel: 'Правила', createLabel: 'Правило', createTitle: 'Создание правила', createSubtitle: 'Создание правила', entityLabel: 'правило', listLabel: 'правила', emptyLabel: 'правил пока нет' },
};
