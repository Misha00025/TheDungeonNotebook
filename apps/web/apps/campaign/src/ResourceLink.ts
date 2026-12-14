import type { WorkspacePageRequest } from './workspace/WorkspacePageRequest';

export type ResourceLinkType = 'rule' | 'item' | 'skill' | 'lore' | 'location' | 'organization' | 'character';
export type ResourceLink = { type: ResourceLinkType; id: string };

const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const types: ResourceLinkType[] = ['rule', 'item', 'skill', 'lore', 'location', 'organization', 'character'];

export function isResourceLinkType(value: unknown): value is ResourceLinkType {
  return typeof value === 'string' && types.includes(value as ResourceLinkType);
}

export function isResourceLinkId(value: unknown): value is string {
  return typeof value === 'string' && guid.test(value);
}

export function parseResourceLink(search: string): ResourceLink | null {
  const params = new URLSearchParams(search);
  const type = params.getAll('type');
  const id = params.getAll('id');
  if (type.length !== 1 || id.length !== 1 || !isResourceLinkType(type[0]) || !isResourceLinkId(id[0])) return null;
  return { type: type[0], id: id[0].toLowerCase() };
}

export function resourceLinkRequest(link: ResourceLink): WorkspacePageRequest {
  switch (link.type) {
    case 'rule': return { type: 'material', kind: 'rules', materialId: link.id };
    case 'item': return { type: 'catalog-entry', kind: 'Item', entryId: link.id };
    case 'skill': return { type: 'catalog-entry', kind: 'Skill', entryId: link.id };
    case 'lore': return { type: 'material', kind: 'lore', materialId: link.id };
    case 'location': return { type: 'material', kind: 'locations', materialId: link.id };
    case 'organization': return { type: 'material', kind: 'organizations', materialId: link.id };
    case 'character': return { type: 'character', characterId: link.id };
  }
}

export function resourceLinkForRequest(request: WorkspacePageRequest): ResourceLink | null {
  switch (request.type) {
    case 'material':
      if (request.kind === 'rules') return { type: 'rule', id: request.materialId };
      if (request.kind === 'lore') return { type: 'lore', id: request.materialId };
      if (request.kind === 'locations') return { type: 'location', id: request.materialId };
      if (request.kind === 'organizations') return { type: 'organization', id: request.materialId };
      return null;
    case 'catalog-entry': return { type: request.kind === 'Item' ? 'item' : 'skill', id: request.entryId };
    case 'character': return { type: 'character', id: request.characterId };
    default: return null;
  }
}

export function formatResourceLinkPath(campaignId: number, resource: ResourceLink): string {
  const params = new URLSearchParams({ type: resource.type, id: resource.id });
  return `/${campaignId}/resources?${params}`;
}

export function isResourceLinkHandoff(value: unknown, campaignId: number, sessionKey: string): value is {
  resourceLinkHandoff: { campaignId: number; sessionKey: string; type: ResourceLinkType; id: string };
} {
  if (!value || typeof value !== 'object') return false;
  const candidate = (value as { resourceLinkHandoff?: unknown }).resourceLinkHandoff;
  if (!candidate || typeof candidate !== 'object') return false;
  const handoff = candidate as Record<string, unknown>;
  return handoff.campaignId === campaignId && handoff.sessionKey === sessionKey
    && isResourceLinkType(handoff.type) && isResourceLinkId(handoff.id);
}
