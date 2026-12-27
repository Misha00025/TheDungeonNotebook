import type { CollectionEntry, Tool, CollectionOpen } from '@tdn/shared';
import type { MaterialKind, WorldMaterial } from './types';

export function worldMaterialEntry(
  material: WorldMaterial,
  kind: MaterialKind,
  open: CollectionOpen,
  options: { selected?: boolean; tools?: readonly Tool[]; published?: boolean } = {},
): CollectionEntry {
  const tags = material.tags.map((label, index) => ({ key: `${index}:${label}`, label }));
  if (options.published) tags.push({ key: 'published', label: 'Опубликовано' });
  return {
    id: `${kind}:${material.id}`,
    summary: {
      title: { mode: 'read', value: material.title },
      description: { mode: 'read', value: material.description },
      tags: { mode: 'read', items: tags },
      tools: options.tools ?? [],
    },
    open,
    selected: options.selected,
  };
}
