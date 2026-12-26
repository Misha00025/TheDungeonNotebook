import type { CollectionEntry, CollectionCardTool } from '@tdn/shared';
import type { CollectionCardOpen } from '@tdn/shared';
import type { MaterialKind, WorldMaterial } from './types';

export function worldMaterialEntry(
  material: WorldMaterial,
  kind: MaterialKind,
  open: CollectionCardOpen,
  options: { selected?: boolean; tools?: readonly CollectionCardTool[]; published?: boolean } = {},
): CollectionEntry {
  const tags = material.tags.map((label, index) => ({ key: `${index}:${label}`, label }));
  if (options.published) tags.push({ key: 'published', label: 'Опубликовано' });
  return {
    id: `${kind}:${material.id}`,
    summary: {
      title: material.title,
      description: { mode: 'read', text: material.description },
      tags: { mode: 'read', items: tags },
      tools: options.tools ?? [],
    },
    open,
    selected: options.selected,
  };
}
