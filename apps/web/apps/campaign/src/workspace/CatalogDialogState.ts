import type { CatalogKind } from './catalogTypes';

export type DefinitionDialogState = { entryId?: string; initialKind: CatalogKind; initialMode?: 'view' | 'edit' };
