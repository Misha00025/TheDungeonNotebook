import type { FieldReference, JsonValue, Presentation, Revision, ViewNode, WidgetNode } from './types';
import { parseJson, stringifyJson } from './json';
import { isLosslessNumber } from 'lossless-json';
import { isCatalogCondition } from './catalogFilter';
import type { CatalogGroupCondition, CatalogKind } from './catalogTypes';

export type PresentationNode = { kind: 'layout'; nodeKey: string; title: string; params: JsonValue; children: PresentationNode[] };
export type PresentationType = 'group' | 'composite' | 'resource' | 'stat-list' | 'catalog' | 'text-field' | 'choice';
export type PresentationSurface = 'page' | 'header' | 'card';
export type PresentationSize = 'compact' | 'medium' | 'large';
export type PresentationTextMode = 'single-line' | 'multiline';
export type ResourceColorScale = { mode: 'stepped' | 'smooth'; baseColor: string; thresholds: { value: number; color: string; [key: string]: JsonValue }[]; [key: string]: JsonValue };
export type JsonFieldReference = { kind: FieldReference['kind']; fieldId: string; [key: string]: JsonValue };
export type FieldPart = { text: string } | { source: JsonFieldReference; signed?: boolean };
export type PresentationParams =
  | { version: 1; type: 'group'; direction: 'row' | 'column'; columns: number; gap: 'small' | 'medium' | 'large'; appearance: 'plain' | 'panel' | 'invisible'; [key: string]: JsonValue }
  | { version: 1; type: 'composite'; parts: FieldPart[]; primary: JsonFieldReference | null; size: PresentationSize; [key: string]: JsonValue }
   | { version: 1; type: 'resource'; current: JsonFieldReference | null; maximum: JsonFieldReference | null; showBar: boolean; size: PresentationSize; colorScale: ResourceColorScale | null; [key: string]: JsonValue }
    | { version: 1; type: 'stat-list'; entries: { source: JsonFieldReference; label: string; [key: string]: JsonValue }[]; columns: number; format: string; expressions: (string | null)[]; condition: string; [key: string]: JsonValue }
    | { version: 1; type: 'catalog'; kind: CatalogKind; condition: CatalogGroupCondition | null; attributeIds: string[]; [key: string]: JsonValue }
      | { version: 1; type: 'text-field'; source: JsonFieldReference | null; mode: PresentationTextMode; fontSize: number; visibleLines: number; [key: string]: JsonValue }
     | { version: 1; type: 'choice'; source: JsonFieldReference | null; [key: string]: JsonValue };
export type ParamsRead = { [T in PresentationType]: { status: 'supported'; type: T; params: Extract<PresentationParams, { type: T }> } }[PresentationType] | { status: 'unsupported' | 'invalid'; message: string; params: JsonValue };

const isRecord = (value: unknown): value is Record<string, JsonValue> => typeof value === 'object' && value !== null && !Array.isArray(value) && !isLosslessNumber(value);
const positiveInteger = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;
const validSize = (value: JsonValue | undefined): value is PresentationSize => value === 'compact' || value === 'medium' || value === 'large';
type ReferenceShape = { kind: FieldReference['kind']; fieldId: string };
const validRef = (value: unknown): value is ReferenceShape => isRecord(value) && (value.kind === 'Base' || value.kind === 'Virtual') && typeof value.fieldId === 'string';
const validPart = (value: JsonValue): value is FieldPart => isRecord(value) && (typeof value.text === 'string' || validRef(value.source) && (value.signed === undefined || typeof value.signed === 'boolean'));
const validHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[\da-fA-F]{6}$/.test(value);
export const isValidResourceColorScale = (value: unknown): value is ResourceColorScale =>
  isRecord(value) &&
  (value.mode === 'stepped' || value.mode === 'smooth') &&
  validHexColor(value.baseColor) &&
  Array.isArray(value.thresholds) &&
  value.thresholds.every(threshold => isRecord(threshold) && typeof threshold.value === 'number' && Number.isFinite(threshold.value) && threshold.value >= 0 && threshold.value <= 100 && validHexColor(threshold.color)) &&
  new Set(value.thresholds.map(threshold => (threshold as { value: number }).value)).size === value.thresholds.length;

const initialResourceColorScale: ResourceColorScale = {
  mode: 'stepped',
  baseColor: '#66bb6a',
  thresholds: [{ value: 50, color: '#fb8c00' }, { value: 10, color: '#e53935' }],
};

export function resourceColor(scale: ResourceColorScale, fraction: number): string {
  const thresholds = [...scale.thresholds].sort((a, b) => a.value - b.value);
  const percentage = Math.max(0, Math.min(1, fraction)) * 100;
  if (scale.mode === 'stepped') return thresholds.find(threshold => percentage < threshold.value)?.color ?? scale.baseColor;
  if (thresholds.length === 0) return scale.baseColor;
  const rgb = (color: string) => [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
  const mix = (from: string, to: string, amount: number) => {
    const fromRgb = rgb(from);
    const toRgb = rgb(to);
    const clamped = Math.max(0, Math.min(1, amount));
    return `#${fromRgb.map((value, index) => Math.round(value + (toRgb[index] - value) * clamped).toString(16).padStart(2, '0')).join('')}`;
  };
  if (percentage <= thresholds[0].value) return thresholds[0].color;
  for (let index = 1; index < thresholds.length; index++) {
    const previous = thresholds[index - 1];
    const current = thresholds[index];
    if (percentage <= current.value) return mix(previous.color, current.color, (percentage - previous.value) / (current.value - previous.value));
  }
  const last = thresholds[thresholds.length - 1];
  if (percentage <= last.value) return last.color;
  return mix(last.color, scale.baseColor, (percentage - last.value) / (100 - last.value));
}

export function readParams(params: JsonValue): ParamsRead {
  if (!isRecord(params) || params.type === undefined) {
    const legacy = isRecord(params) ? params : {};
    const legacyParams = {
      ...legacy,
      version: 1,
      type: 'group',
      direction: legacy.direction === 'row' || legacy.direction === 'column' ? legacy.direction : 'column',
      columns: positiveInteger(legacy.columns) ? legacy.columns : 1,
      gap: legacy.gap === 'small' || legacy.gap === 'medium' || legacy.gap === 'large' ? legacy.gap : 'medium',
      appearance: legacy.appearance === 'plain' || legacy.appearance === 'panel' || legacy.appearance === 'invisible' ? legacy.appearance : 'plain',
    };
    return { status: 'supported', type: 'group', params: legacyParams as Extract<PresentationParams, { type: 'group' }> };
  }
  if (params.legacyFormatError === true) return { status: 'invalid', message: 'Формат старого виджета не удалось распознать.', params };
  const type = params.type === undefined ? 'group' : params.type;
   if (type !== 'group' && type !== 'composite' && type !== 'resource' && type !== 'stat-list' && type !== 'catalog' && type !== 'text-field' && type !== 'choice') return { status: 'unsupported', message: 'Тип отображения не поддерживается.', params };
  if (params.version !== undefined && params.version !== 1) return { status: 'unsupported', message: 'Версия настроек не поддерживается.', params };
  const valid = type === 'group'
    ? (params.direction === 'row' || params.direction === 'column') && positiveInteger(params.columns) && (params.gap === 'small' || params.gap === 'medium' || params.gap === 'large') && (params.appearance === 'plain' || params.appearance === 'panel' || params.appearance === 'invisible')
    : type === 'composite'
       ? Array.isArray(params.parts) && params.parts.every(validPart) && (params.primary === null || validRef(params.primary) && params.primary.kind === 'Base') && (params.size === undefined || validSize(params.size))
       : type === 'resource'
          ? (params.current === null || validRef(params.current)) && (params.maximum === null || validRef(params.maximum)) && typeof params.showBar === 'boolean' && (params.size === undefined || validSize(params.size)) && (params.colorScale === undefined || params.colorScale === null || isValidResourceColorScale(params.colorScale))
         : type === 'stat-list'
           ? Array.isArray(params.entries) && params.entries.every(entry => isRecord(entry) && validRef(entry.source) && typeof entry.label === 'string') && positiveInteger(params.columns) && (params.format === undefined || typeof params.format === 'string') && (params.condition === undefined || typeof params.condition === 'string') && (params.expressions === undefined || Array.isArray(params.expressions) && params.expressions.every(expression => expression === null || typeof expression === 'string'))
              : type === 'catalog'
                ? (params.kind === 'Item' || params.kind === 'Skill') && (params.condition === null || isCatalogCondition(params.condition)) && (params.attributeIds === undefined || params.attributeIds === null || Array.isArray(params.attributeIds) && params.attributeIds.every(id => typeof id === 'string'))
                 : type === 'text-field'
                    ? (params.source === null || validRef(params.source) && params.source.kind === 'Base') && (params.mode === 'single-line' || params.mode === 'multiline') && (params.fontSize === undefined || typeof params.fontSize === 'number' && Number.isFinite(params.fontSize) && params.fontSize > 0) && (params.visibleLines === undefined || positiveInteger(params.visibleLines))
                   : (params.source === null || validRef(params.source) && params.source.kind === 'Base');
      if (!valid) return { status: 'invalid', message: 'Настройки отображения заполнены некорректно.', params };
      const normalized: Record<string, JsonValue> = {
         ...params,
         version: 1,
         type,
         ...(type === 'resource' ? { colorScale: params.colorScale === undefined ? null : params.colorScale } : {}),
         ...((type === 'composite' || type === 'resource') ? { size: validSize(params.size) ? params.size : 'large' } : {}),
        ...(type === 'stat-list' ? { format: typeof params.format === 'string' ? params.format : '$0', expressions: Array.isArray(params.expressions) ? params.expressions as (string | null)[] : [], condition: typeof params.condition === 'string' ? params.condition : '' } : {}),
         ...(type === 'catalog' ? { attributeIds: Array.isArray(params.attributeIds) ? params.attributeIds as string[] : [] } : {}),
         ...(type === 'text-field' ? { fontSize: typeof params.fontSize === 'number' ? params.fontSize : 16, visibleLines: positiveInteger(params.visibleLines) ? params.visibleLines : 3 } : {}),
      };
      if (type === 'catalog') delete normalized.tableMode;
      return { status: 'supported', type, params: normalized as PresentationParams } as ParamsRead;
}

const stringParam = (value: JsonValue | undefined, fallback: string): string => typeof value === 'string' ? value : fallback;
export const makeNode = (type: PresentationType, title = ''): PresentationNode => ({
  kind: 'layout', nodeKey: crypto.randomUUID(), title, children: [],
  params: type === 'group'
    ? { version: 1, type, direction: 'column', columns: 1, gap: 'medium', appearance: 'plain' }
     : type === 'composite' ? { version: 1, type, parts: [], primary: null, size: 'large' }
        : type === 'resource' ? { version: 1, type, current: null, maximum: null, showBar: true, size: 'large', colorScale: initialResourceColorScale }
            : type === 'stat-list' ? { version: 1, type, entries: [], columns: 1, format: '$0', expressions: [], condition: '' }
                : type === 'catalog' ? { version: 1, type, kind: 'Item', condition: null, attributeIds: [] }
                    : type === 'text-field' ? { version: 1, type, source: null, mode: 'single-line', fontSize: 16, visibleLines: 3 } : { version: 1, type, source: null },
});

function parseWidgetFormat(format: string, sources: WidgetNode['sources']): FieldPart[] | null {
  const parts: FieldPart[] = [];
  let literal = '';
  for (let cursor = 0; cursor < format.length;) {
    if (format[cursor] !== '$') { literal += format[cursor++]; continue; }
    if (format.startsWith('$$', cursor)) { literal += '$'; cursor += 2; continue; }
    const token = /^\$(\d+)|^\$\{(\d+):s\}/.exec(format.slice(cursor));
    if (!token) return null;
    if (literal) { parts.push({ text: literal }); literal = ''; }
    const index = Number(token[1] ?? token[2]);
    const source = sources[index - 1];
    if (!Number.isSafeInteger(index) || index < 1 || !source) return null;
    parts.push({ source: { kind: source.kind, fieldId: source.fieldId }, ...(token[2] ? { signed: true } : {}) });
    cursor += token[0].length;
  }
  if (literal) parts.push({ text: literal });
  return parts;
}

function normalizeNode(node: ViewNode): PresentationNode {
  if (node.kind === 'layout') return { kind: 'layout', nodeKey: node.nodeKey, title: node.title, params: node.params, children: node.children.map(normalizeNode) };
  const parsed = parseWidgetFormat(node.format, node.sources);
  const params: JsonValue = {
    ...(isRecord(node.params) ? node.params : { legacyParams: node.params }),
    version: 1,
    type: 'composite',
    parts: parsed ?? [],
    primary: null,
    ...(!parsed ? { legacyFormatError: true } : {}),
    legacyWidget: { params: node.params, sources: node.sources as unknown as JsonValue, format: node.format },
  };
  return { kind: 'layout', nodeKey: node.nodeKey, title: node.title, params, children: node.children.map(normalizeNode) };
}
export const normalizeRoots = (wire: ViewNode[]): PresentationNode[] => wire.map(normalizeNode);

export const patchNodeParams = (node: PresentationNode, patch: Record<string, JsonValue>): PresentationNode => {
  const existing = isRecord(node.params) ? node.params : { legacyParams: node.params };
  return { ...node, params: { ...existing, ...patch } };
};
export const findNode = (roots: PresentationNode[], nodeKey: string): PresentationNode | undefined => {
  for (const node of roots) { if (node.nodeKey === nodeKey) return node; const found = findNode(node.children, nodeKey); if (found) return found; }
  return undefined;
};
export const updateNode = (roots: PresentationNode[], nodeKey: string, update: (node: PresentationNode) => PresentationNode): PresentationNode[] => {
  let changed = false;
  const next = roots.map(node => {
    if (node.nodeKey === nodeKey) {
      const updated = update(node);
      changed ||= updated !== node;
      return updated;
    }
    const children = updateNode(node.children, nodeKey, update);
    if (children === node.children) return node;
    changed = true;
    return { ...node, children };
  });
  return changed ? next : roots;
};
export type NodePosition = { parentKey: string | null; index: number };
const locate = (roots: PresentationNode[], key: string, parentKey: string | null = null): NodePosition | undefined => {
  for (let index = 0; index < roots.length; index++) { if (roots[index].nodeKey === key) return { parentKey, index }; const found = locate(roots[index].children, key, roots[index].nodeKey); if (found) return found; }
  return undefined;
};
const removeNode = (roots: PresentationNode[], key: string): { roots: PresentationNode[]; node?: PresentationNode } => {
  const found = roots.find(node => node.nodeKey === key);
  if (found) return { roots: roots.filter(node => node.nodeKey !== key), node: found };
  let removed: PresentationNode | undefined;
  let changed = false;
  const next = roots.map(node => { const result = removeNode(node.children, key); removed ??= result.node; if (!result.node) return node; changed = true; return { ...node, children: result.roots }; });
  return { roots: changed ? next : roots, get node() { return removed; } };
};
export const insertNode = (roots: PresentationNode[], node: PresentationNode, parentKey: string | null = null, index?: number): PresentationNode[] => {
  if (parentKey === null) { const next = [...roots]; next.splice(Math.max(0, Math.min(index ?? next.length, next.length)), 0, node); return next; }
  const parent = findNode(roots, parentKey);
  const parentParams = parent ? readParams(parent.params) : undefined;
  if (!parent || parentParams?.status !== 'supported' || parentParams.type !== 'group') return roots;
  return updateNode(roots, parentKey, parent => ({ ...parent, children: insertNode(parent.children, node, null, index) }));
};
export const removeTreeNode = (roots: PresentationNode[], nodeKey: string): PresentationNode[] => removeNode(roots, nodeKey).roots;
const remapKeys = (node: PresentationNode): PresentationNode => ({ ...node, nodeKey: crypto.randomUUID(), children: node.children.map(remapKeys) });
export const duplicateNode = (roots: PresentationNode[], nodeKey: string): PresentationNode[] => {
  const position = locate(roots, nodeKey); const original = findNode(roots, nodeKey);
  return position && original ? insertNode(roots, remapKeys(original), position.parentKey, position.index + 1) : roots;
};
export const moveNode = (roots: PresentationNode[], nodeKey: string, parentKey: string | null, index: number): PresentationNode[] => {
  const node = findNode(roots, nodeKey);
  if (!node || nodeKey === parentKey || (parentKey !== null && !findNode(roots, parentKey)) || (parentKey && findNode(node.children, parentKey))) return roots;
  if (parentKey !== null) {
    const parentParams = readParams(findNode(roots, parentKey)!.params);
    if (parentParams.status !== 'supported' || parentParams.type !== 'group') return roots;
  }
  const old = locate(roots, nodeKey)!;
  let targetIndex = index;
  if (old.parentKey === parentKey && old.index < index) targetIndex--;
  const targetSiblings = parentKey === null ? roots : findNode(roots, parentKey)!.children;
  const effectiveIndex = Math.max(0, Math.min(targetIndex, targetSiblings.length - (old.parentKey === parentKey ? 1 : 0)));
  if (old.parentKey === parentKey && effectiveIndex === old.index) return roots;
  let next = removeTreeNode(roots, nodeKey);
  return insertNode(next, node, parentKey, targetIndex);
};
export const moveSibling = (roots: PresentationNode[], nodeKey: string, direction: 'before' | 'after', siblingKey: string): PresentationNode[] => {
  const sibling = locate(roots, siblingKey);
  return sibling ? moveNode(roots, nodeKey, sibling.parentKey, sibling.index + (direction === 'after' ? 1 : 0)) : roots;
};

export type PresentationPage = { key: string; title: string; viewKey: string; order?: number; [key: string]: JsonValue | undefined };
export const isPageKey = (key: string): boolean => /^page_[1-9]\d*$/.test(key);
const suffix = (key: string) => BigInt(key.slice(5));
const contextObject = (value: JsonValue | undefined): Record<string, JsonValue> => isRecord(value) ? value : {};
export function readPages(presentation: Presentation): PresentationPage[] {
  return Object.entries(presentation.defaults).filter(([key]) => isPageKey(key)).map(([key, viewKey]) => {
    const rawContext = presentation.contextParams[key];
    const context = isRecord(rawContext) ? rawContext : rawContext === undefined ? {} : { legacyParams: rawContext };
    const order = positiveInteger(context.order) ? context.order : undefined;
    const numericTitle = suffix(key).toString();
    return { ...context, key, title: stringParam(context.title, `Страница ${numericTitle}`), viewKey, ...(order ? { order } : {}) } as PresentationPage;
  }).sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || (suffix(a.key) < suffix(b.key) ? -1 : suffix(a.key) > suffix(b.key) ? 1 : 0));
}
export const addPageKey = (presentation: Presentation): string => {
  const keys = [...Object.keys(presentation.defaults), ...Object.keys(presentation.contextParams)].filter(isPageKey);
  const max = keys.reduce((highest, key) => suffix(key) > highest ? suffix(key) : highest, 0n);
  return `page_${max + 1n}`;
};
export function writePages(original: Presentation, pages: PresentationPage[]): Presentation {
  const defaults = Object.fromEntries(Object.entries(original.defaults).filter(([key]) => !isPageKey(key)));
  const contextParams = Object.fromEntries(Object.entries(original.contextParams).filter(([key]) => !isPageKey(key)));
  pages.forEach((page, index) => {
    defaults[page.key] = page.viewKey;
    const rawExisting = original.contextParams[page.key];
    const existing = isRecord(rawExisting) ? rawExisting : rawExisting === undefined ? {} : { legacyParams: rawExisting };
    const extra = Object.fromEntries(Object.entries(page).filter(([key]) => !['key', 'title', 'viewKey', 'order'].includes(key) && key !== 'undefined'));
    contextParams[page.key] = { ...existing, ...extra, title: page.title, order: index + 1 };
  });
  return { ...original, defaults, contextParams };
}

export const surfaceContextKeys = { header: 'character_header', card: 'character_card' } as const;
export function readSurfaceAssignment(presentation: Presentation, surface: Exclude<PresentationSurface, 'page'>): string {
  return presentation.defaults[surfaceContextKeys[surface]] ?? '';
}
export function writeSurfaceAssignments(original: Presentation, assignments: { header: string; card: string }): Presentation {
  const defaults = { ...original.defaults };
  for (const surface of ['header', 'card'] as const) {
    const key = surfaceContextKeys[surface];
    if (assignments[surface]) defaults[key] = assignments[surface];
    else delete defaults[key];
  }
  return { ...original, defaults };
}
export function readViewSurface(presentation: Presentation, viewKey: string): PresentationSurface {
  const raw = presentation.contextParams[`view_${viewKey}`];
  const stored = isRecord(raw) ? raw.editorSurface : undefined;
  if (stored === 'page' || stored === 'header' || stored === 'card') return stored;
  if (readSurfaceAssignment(presentation, 'header') === viewKey) return 'header';
  if (readSurfaceAssignment(presentation, 'card') === viewKey) return 'card';
  return 'page';
}
export function writeViewSurface(original: Presentation, viewKey: string, surface: PresentationSurface): Presentation {
  const key = `view_${viewKey}`;
  const raw = original.contextParams[key];
  const existing = isRecord(raw) ? raw : raw === undefined ? {} : { legacyParams: raw };
  return { ...original, contextParams: { ...original.contextParams, [key]: { ...existing, editorSurface: surface } } };
}

export type LocalDraftScope = { account: string; campaign: string; view: string; schemaVersion: number };
export type LocalDraft = LocalDraftScope & { roots: PresentationNode[]; name: string; surface?: PresentationSurface; baseContentRevision: Revision; baseMetadataRevision: Revision };
export type DraftRead = { status: 'ok'; draft: LocalDraft } | { status: 'error'; message: string };
export const localDraftKey = (scope: LocalDraftScope): string => `tdn:presentation-draft:${encodeURIComponent(scope.account)}:${encodeURIComponent(scope.campaign)}:${encodeURIComponent(scope.view)}:${scope.schemaVersion}`;
export const stringifyDraft = (draft: LocalDraft): string => stringifyJson({
  account: draft.account,
  campaign: draft.campaign,
  view: draft.view,
  schemaVersion: draft.schemaVersion,
  roots: draft.roots,
  name: draft.name,
  ...(draft.surface !== undefined ? { surface: draft.surface } : {}),
  baseContentRevision: draft.baseContentRevision,
  baseMetadataRevision: draft.baseMetadataRevision,
});
export function parseDraft(text: string, scope: LocalDraftScope): DraftRead {
  try {
    const value = parseJson(text);
    if (!isRecord(value) || value.account !== scope.account || value.campaign !== scope.campaign || value.view !== scope.view || value.schemaVersion !== 1 || scope.schemaVersion !== 1 || !Array.isArray(value.roots) || typeof value.name !== 'string' || !positiveRevision(value.baseContentRevision) || !positiveRevision(value.baseMetadataRevision)) return { status: 'error', message: 'Черновик имеет неверный формат или принадлежит другому отображению.' };
    const nodeKeys = new Set<string>();
    const roots = value.roots.map(projectDraftNode);
    if (roots.some(root => !root) || !roots.every(root => root && collectUniqueNodeKeys(root, nodeKeys))) return { status: 'error', message: 'Черновик имеет неверную структуру узлов.' };
    const draft: LocalDraft = {
      account: scope.account,
      campaign: scope.campaign,
      view: scope.view,
      schemaVersion: 1,
      roots: roots as PresentationNode[],
      name: value.name,
      ...(value.surface === 'page' || value.surface === 'header' || value.surface === 'card' ? { surface: value.surface } : {}),
      baseContentRevision: value.baseContentRevision,
      baseMetadataRevision: value.baseMetadataRevision,
    };
    return { status: 'ok', draft };
  } catch { return { status: 'error', message: 'Не удалось прочитать локальный черновик.' }; }
}
function positiveRevision(value: JsonValue | undefined): value is Revision {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0;
  return isLosslessNumber(value) && /^[1-9]\d*$/.test(String(value));
}
function projectDraftNode(value: JsonValue): PresentationNode | null {
  if (!isRecord(value) || value.kind !== 'layout' || typeof value.nodeKey !== 'string' || value.nodeKey.length === 0 || typeof value.title !== 'string' || !('params' in value) || !Array.isArray(value.children)) return null;
  const children = value.children.map(projectDraftNode);
  if (children.some(child => child === null)) return null;
  return { kind: 'layout', nodeKey: value.nodeKey, title: value.title, params: value.params, children: children as PresentationNode[] };
}
function collectUniqueNodeKeys(node: PresentationNode, seen: Set<string>): boolean {
  if (seen.has(node.nodeKey)) return false;
  seen.add(node.nodeKey);
  return node.children.every(child => collectUniqueNodeKeys(child, seen));
}
export function readLocalDraft(storage: Pick<Storage, 'getItem'>, scope: LocalDraftScope): DraftRead | null {
  try { const raw = storage.getItem(localDraftKey(scope)); return raw === null ? null : parseDraft(raw, scope); }
  catch { return { status: 'error', message: 'Локальное хранилище недоступно.' }; }
}
export function writeLocalDraft(storage: Pick<Storage, 'setItem'>, draft: LocalDraft): void { storage.setItem(localDraftKey(draft), stringifyDraft(draft)); }
export function removeLocalDraft(storage: Pick<Storage, 'removeItem'>, scope: LocalDraftScope): void { storage.removeItem(localDraftKey(scope)); }
