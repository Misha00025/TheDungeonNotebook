import type { CatalogKind } from './catalogTypes';
import type { WorkspacePageRequest } from './WorkspacePageRequest';
import { workspacePageKey, workspacePageTitle } from './WorkspacePageRequest';

export type PlayerOwnedOccurrenceRequest = {
  readonly type: 'owned-catalog-entry';
  readonly characterId: string;
  readonly kind: CatalogKind;
  readonly recordId: string;
  readonly title?: string;
};

export type PlayerDetailRequest = WorkspacePageRequest | PlayerOwnedOccurrenceRequest;

export function playerDetailKey(campaignId: number, request: PlayerDetailRequest): string {
  return request.type === 'owned-catalog-entry'
    ? JSON.stringify([campaignId, request.type, request.characterId, request.kind, request.recordId])
    : request.type === 'journal'
      ? JSON.stringify([campaignId, request.type, request.characterId ?? null, request.recordId ?? null, Boolean(request.returnToCalendar)])
    : workspacePageKey(campaignId, request);
}

export function playerDetailTitle(request: PlayerDetailRequest): string {
  return request.type === 'owned-catalog-entry'
    ? request.title?.trim() || (request.kind === 'Item' ? 'Личная запись предмета' : 'Личная запись навыка')
    : workspacePageTitle(request);
}
