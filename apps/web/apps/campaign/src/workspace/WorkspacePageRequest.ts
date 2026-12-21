import type { CatalogKind } from './catalogTypes';
import type { PresentationSurface } from './presentationModel';
import type { MaterialKind, WorldMaterial, WorldMaterialBody } from './types';
import { materialLabels } from './materialLabels';
import type { JournalKind } from './types';

type Titled<T> = T & { readonly title?: string };
export type WorkspaceEditIntent = { readonly token: string };
export type ViewAssignmentEditIntent = WorkspaceEditIntent & { readonly viewKey: string };

export type WorkspacePageRequest =
  | Titled<{ readonly type: 'overview' }>
  | Titled<{ readonly type: 'characters'; readonly list?: 'general' | 'world'; readonly compact?: boolean }>
  | Titled<{ readonly type: 'player-character-entry' }>
  | Titled<{ readonly type: 'character'; readonly characterId: string; readonly editIntent?: WorkspaceEditIntent }>
  | Titled<{ readonly type: 'bestiary-creature'; readonly creatureId: string }>
  | Titled<{
      readonly type: 'material';
      readonly kind: MaterialKind;
      readonly materialId: string;
      readonly seedMaterial?: WorldMaterial;
      readonly seedBody?: WorldMaterialBody;
      readonly editIntent?: WorkspaceEditIntent;
    }>
  | Titled<{ readonly type: 'material-create'; readonly kind: MaterialKind }>
  | Titled<{ readonly type: 'catalog-entry'; readonly kind: CatalogKind; readonly entryId: string; readonly editIntent?: WorkspaceEditIntent }>
  | Titled<{ readonly type: 'templates' }>
  | Titled<{ readonly type: 'formulas' }>
  | Titled<{ readonly type: 'view-create' }>
  | Titled<{ readonly type: 'view'; readonly viewId: string; readonly initialSurface?: PresentationSurface; readonly focusSurface?: 'header' | 'card'; readonly createdInWorkspace?: boolean }>
  | Titled<{ readonly type: 'view-assignments'; readonly editIntent?: ViewAssignmentEditIntent }>
   | Titled<{ readonly type: 'settings' }>
  | Titled<{ readonly type: 'calendar' }>
   | Titled<{ readonly type: 'journal'; readonly characterId?: string; readonly characterName?: string; readonly recordId?: string; readonly returnToCalendar?: boolean }>
   | Titled<{ readonly type: 'journal-create'; readonly kind: JournalKind }>
   | Titled<{ readonly type: 'journal-record'; readonly recordId: string }>
  | Titled<{ readonly type: 'journal-statuses' }>
  | Titled<{ readonly type: 'members' }>
  | Titled<{ readonly type: 'export' }>;

export type WorkspacePageOf<T extends WorkspacePageRequest['type']> = Extract<WorkspacePageRequest, { type: T }>;
export type WorkspaceEditablePageRequest = Extract<WorkspacePageRequest, { type: 'material' | 'character' | 'catalog-entry' }>;
export type WorkspaceEditIntentRequest =
  | (WorkspaceEditablePageRequest & { readonly editIntent: WorkspaceEditIntent })
  | (WorkspacePageOf<'view-assignments'> & { readonly editIntent: ViewAssignmentEditIntent });
export type WorkspacePageOpen = (request: WorkspacePageRequest) => void;
export type WorkspaceMode = 'gm' | 'player';

export function isWorkspaceEditablePageRequest(request: WorkspacePageRequest): request is WorkspaceEditablePageRequest {
  return request.type === 'material' || request.type === 'character' || request.type === 'catalog-entry';
}

export function hasWorkspaceEditIntent(request: WorkspacePageRequest): request is WorkspaceEditIntentRequest {
  return (isWorkspaceEditablePageRequest(request) || request.type === 'view-assignments')
    && Boolean(request.editIntent?.token)
    && (request.type !== 'view-assignments' || Boolean(request.editIntent?.viewKey));
}

export function isWorkspacePageRequestAllowed(request: WorkspacePageRequest, mode: WorkspaceMode): boolean {
  if (request.type === 'player-character-entry') return mode === 'player';
  if (request.type === 'bestiary-creature') return mode === 'gm';
  if (request.type === 'journal-record') return mode === 'gm';
  if (request.type === 'journal-statuses') return mode === 'gm';
  if (request.type === 'journal-create') return mode === 'gm';
  if (request.type === 'journal' && request.characterId !== undefined) return mode === 'player';
  if (mode === 'gm') return true;
  return ![
    'overview', 'material-create', 'templates', 'formulas', 'view-create',
    'view', 'view-assignments', 'settings', 'members', 'export',
  ].includes(request.type);
}

function requestIdentity(request: WorkspacePageRequest): readonly string[] {
  switch (request.type) {
    case 'overview': return ['tool', 'overview'];
    case 'characters': return ['characters', request.list ?? 'general'];
    case 'player-character-entry': return ['tool', 'player-character-entry'];
    case 'character': return ['character', request.characterId];
    case 'bestiary-creature': return ['bestiary-creature', request.creatureId];
    case 'material': return ['material', request.kind, request.materialId];
    case 'material-create': return ['material-create', request.kind];
    case 'catalog-entry': return ['catalog-entry', request.kind, request.entryId];
    case 'templates': return ['tool', 'templates'];
    case 'formulas': return ['tool', 'formulas'];
    case 'view-create': return ['tool', 'view-create'];
    case 'view': return ['view', request.viewId];
    case 'view-assignments': return ['tool', 'view-assignments'];
    case 'settings': return ['tool', 'settings'];
    case 'calendar': return ['tool', 'calendar'];
    case 'journal': return ['tool', 'journal', request.characterId ?? ''];
    case 'journal-create': return ['tool', 'journal-create', request.kind];
    case 'journal-record': return ['journal-record', request.recordId];
    case 'journal-statuses': return ['tool', 'journal-statuses'];
    case 'members': return ['tool', 'members'];
    case 'export': return ['tool', 'export'];
  }
}

export function workspacePageKey(campaignId: number, request: WorkspacePageRequest): string {
  return JSON.stringify([campaignId, ...requestIdentity(request)]);
}

const defaultTitle = (request: WorkspacePageRequest): string => {
  switch (request.type) {
    case 'overview': return 'Обзор кампании';
    case 'characters': return request.list === 'world' ? 'Персонажи мира' : 'Персонажи';
    case 'player-character-entry': return 'Мой персонаж';
    case 'character': return 'Персонаж';
    case 'bestiary-creature': return 'Существо';
    case 'material': return materialLabels[request.kind].tabLabel;
    case 'material-create': return materialLabels[request.kind].createTitle;
    case 'catalog-entry': return request.kind === 'Item' ? 'Предмет каталога' : 'Навык каталога';
    case 'templates': return 'Шаблон';
    case 'formulas': return 'Формулы';
    case 'view-create': return 'Создать отображение';
    case 'view': return 'Отображение';
    case 'view-assignments': return 'Назначения отображений';
    case 'settings': return 'Общее';
    case 'calendar': return 'Календарь';
    case 'journal': return 'Задания и обещания';
    case 'journal-create': return request.kind === 'quest' ? 'Новое задание' : 'Новое обещание';
    case 'journal-record': return 'Запись журнала';
    case 'journal-statuses': return 'Управление статусами';
    case 'members': return 'Участники';
    case 'export': return 'Экспорт';
  }
};

export function workspacePageTitle(request: WorkspacePageRequest): string {
  return request.title?.trim() || defaultTitle(request);
}
