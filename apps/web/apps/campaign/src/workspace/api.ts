import { makeAuthenticatedRequest } from '@tdn/shared';
import type { AuthenticatedRequest } from '@tdn/shared';
import { parseJson, stringifyJson } from './json';
import type { Assignment, BaseFieldInput, BestiaryCreature, CalendarDueResponse, CalendarDeadlineBlocker, CalendarMonthView, CalendarRules, CalendarShiftCommand, CalendarState, Campaign, CharacterContentEnvelope, CharacterMetadata, CharacterSheetEnvelope, ComputedSheet, ContentRevisionDto, CreatureFieldRule, CreatureSheetEnvelope, DefinitionCreate, DefinitionMetadata, FormulaContent, FormulaContentEnvelope, FormulaMetadata, Importance, JsonValue, JournalChangeRecord, JournalCreateRecord, JournalKind, JournalRecord, JournalRecordSummary, JournalStatus, JournalStatusCreate, JournalStatusUpdate, MaterialKind, Member, OverridesEnvelope, Permissions, PlayerCharacterScreen, PlayerCharactersResponse, PresentationEnvelope, ResolvedPresentation, Revision, TemplateContentEnvelope, TemplateMetadata, User, ViewContentEnvelope, ViewMetadata, ViewNode, ViewSourcesResponse, VirtualFieldInput, VirtualFieldsEnvelope, WorldKind, WorldMaterial, WorldMaterialBody, WorldMaterialBodyUpdateRequest, WorldMaterialCreateRequest, WorldMaterialCreateResult, WorldMaterialSecret, WorldMaterialSecretUpdateRequest, WorldMaterialUpdateRequest } from './types';
import type { BestiaryChoice, BestiaryChoiceAddRequest, BestiaryChoiceAddResponse, BestiaryChoiceDto, BestiaryGroupConfiguration, BestiaryGroupInput, BestiarySkillGroupConfiguration, BestiarySkillGroupInput, CatalogAttributeSchemaEnvelope, CatalogContentEnvelope, CatalogCreateRequest, CatalogCreateResult, CatalogCreateResultDto, CatalogGroupConfigurationEnvelope, CatalogGroupEntriesDto, CatalogGroupInput, CatalogGroupsEnvelope, CatalogKind, CatalogMetadata, CatalogMetadataDto, CharacterCatalogAddRequest, CharacterCatalogAddResponse, CharacterCatalogAttributesUpdateRequest, CharacterCatalogCreateRequest, CharacterCatalogEntryDto, CharacterCatalogEntryEnvelope, CharacterCatalogQuantityUpdateRequest, SetSkillActiveRequest, SetSkillActiveResponse } from './catalogTypes';

export interface Problem { code: string; title: string; detail: string; errors?: Record<string, string[]>; resourceId?: string; requestId?: string; blockers?: CalendarDeadlineBlocker[] }
export class CampaignApiError extends Error {
  readonly conflict: boolean;
  readonly unknownOutcome: boolean;
  constructor(readonly status: number, readonly problem: Problem, unknownOutcome = false) {
    super(problem.detail || problem.title);
    this.name = 'CampaignApiError';
    this.conflict = status === 409;
    this.unknownOutcome = unknownOutcome;
  }
}

type Id = string;
type RevisionPayload = { expectedRevision: number | import('lossless-json').LosslessNumber };
type JournalWireKind = JournalKind | 'Quest' | 'Promise';
type JournalWireRecord<T extends JournalRecordSummary> = Omit<T, 'kind'> & { kind: JournalWireKind };
const enc = (v: string | number) => encodeURIComponent(String(v));
const normalizeJournalRecord = <T extends JournalRecordSummary>(record: JournalWireRecord<T>): T => ({
  ...record,
  kind: record.kind === 'Quest' ? 'quest' : record.kind === 'Promise' ? 'promise' : record.kind,
}) as T;

export function createCampaignApi(request: AuthenticatedRequest) {
  const root = '/api/campaigns';
  async function send<T>(path: string, method = 'GET', body?: unknown, query?: Record<string, string | number>, noStore = false): Promise<T> {
    const qs = query ? new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString() : '';
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await request(`${root}${path}${qs ? `?${qs}` : ''}`, { method, headers, ...(noStore ? { cache: 'no-store' } : {}), ...(body === undefined ? {} : { body: stringifyJson(body) }) });
    } catch (error) {
      if (method !== 'GET') throw new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: error instanceof Error ? error.message : String(error) }, true);
      throw error;
    }
    if (response.status === 204) return undefined as T;
    let text: string;
    try { text = await response.text(); } catch (error) {
      if (method !== 'GET') throw new CampaignApiError(0, { code: 'unknown_outcome', title: 'Unknown outcome', detail: error instanceof Error ? error.message : String(error) }, true);
      throw new CampaignApiError(response.status, { code: 'invalid_response', title: 'Invalid response', detail: 'Response body could not be read.' });
    }
    let parsed: unknown;
    try { parsed = text ? parseJson(text) : undefined; } catch { parsed = undefined; }
    if (!response.ok) {
      const value = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
      const p: Problem = { code: String(value.code ?? (response.status === 409 ? 'conflict' : 'http_error')), title: String(value.title ?? response.statusText), detail: String(value.detail ?? response.statusText) };
      if (value.errors && typeof value.errors === 'object') p.errors = value.errors as Record<string, string[]>;
      if (value.resourceId !== undefined) p.resourceId = String(value.resourceId);
      if (value.requestId !== undefined) p.requestId = String(value.requestId);
      if (Array.isArray(value.blockers)) p.blockers = value.blockers as CalendarDeadlineBlocker[];
       const uncertainCode = ['write_outcome_unknown', 'publication_outcome_unknown', 'content_write_outcome_unknown', 'deletion_outcome_unknown', 'unknown_outcome'].includes(p.code);
      const uncertainGateway = response.status === 502 || response.status === 504;
      throw new CampaignApiError(response.status, p, method !== 'GET' && (uncertainCode || uncertainGateway));
    }
    if (parsed === undefined) throw new CampaignApiError(response.status, { code: 'invalid_response', title: 'Invalid response', detail: 'Expected a JSON response body.' }, method !== 'GET');
    return parsed as T;
  }
  async function sendPlayerScreen<T>(path: string): Promise<T> {
    let response: Response;
    try {
      response = await request(path, { method: 'GET', cache: 'no-store' });
    } catch (error) {
      throw error;
    }
    let text: string;
    try { text = await response.text(); } catch {
      throw new CampaignApiError(response.status, { code: 'invalid_response', title: 'Invalid response', detail: 'Response body could not be read.' });
    }
    let parsed: unknown;
    try { parsed = text ? parseJson(text) : undefined; } catch { parsed = undefined; }
    if (!response.ok) {
      const value = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
      const problem: Problem = { code: String(value.code ?? 'http_error'), title: String(value.title ?? response.statusText), detail: String(value.detail ?? response.statusText) };
      if (value.errors && typeof value.errors === 'object') problem.errors = value.errors as Record<string, string[]>;
      if (value.resourceId !== undefined) problem.resourceId = String(value.resourceId);
      if (value.requestId !== undefined) problem.requestId = String(value.requestId);
      throw new CampaignApiError(response.status, problem);
    }
    if (parsed === undefined) throw new CampaignApiError(response.status, { code: 'invalid_response', title: 'Invalid response', detail: 'Expected a JSON response body.' });
    return parsed as T;
  }
  const c = (id: number) => `/${enc(id)}`;
  const system = (id: number) => `${c(id)}/system`;
  const template = (id: number) => `${system(id)}/template`;
  const characters = (id: number) => `${c(id)}/characters`;
  const bestiary = (id: number) => `${c(id)}/bestiary`;
  const bestiaryCreature = (id: number, creatureId: Id) => `${bestiary(id)}/${enc(creatureId)}`;
  const formulas = (id: number) => `${system(id)}/formulas`;
  const views = (id: number) => `${system(id)}/views`;
  const materialCollection = (id: number, kind: MaterialKind) => kind === 'rules'
    ? `${system(id)}/materials/rules`
    : `${c(id)}/world/${kind}`;
  const materialPath = (id: number, kind: MaterialKind, materialId: Id) => `${materialCollection(id, kind)}/${enc(materialId)}`;
  const catalog = (id: number, kind: CatalogKind) => `${c(id)}/catalog/${kind === 'Item' ? 'items' : 'skills'}`;
  const characterEntries = (id: number, characterId: Id, kind: CatalogKind) => `${characters(id)}/${enc(characterId)}/${kind === 'Item' ? 'items' : 'skills'}`;
  const bestiaryChoices = (id: number, creatureId: Id, kind: CatalogKind) => `${bestiaryCreature(id, creatureId)}/${kind === 'Item' ? 'items' : 'skills'}`;
  const enrichMetadata = (metadata: CatalogMetadataDto, kind: CatalogKind): CatalogMetadata => ({ ...metadata, kind });
  const enrichCharacterEntry = (entry: CharacterCatalogEntryDto, kind: CatalogKind): CharacterCatalogEntryEnvelope => ({ ...entry, definition: enrichMetadata(entry.definition, kind) });
  const enrichCharacterResponse = (response: { requestId: string; entry: CharacterCatalogEntryDto }, kind: CatalogKind): CharacterCatalogAddResponse => ({ ...response, entry: enrichCharacterEntry(response.entry, kind) });
  const enrichBestiaryChoice = (choice: BestiaryChoiceDto, kind: CatalogKind): BestiaryChoice => ({ ...choice, definition: enrichMetadata(choice.definition, kind) });
  const wireOccurrences = (attributes: import('./catalogTypes').CatalogAttributeOccurrence[]) => attributes.map(({ id, attributeId, value, editLevel }) => ({ id, attributeId, value, editLevel }));
  const wireCondition = (condition: import('./catalogTypes').CatalogGroupInput['condition']): import('./catalogTypes').CatalogGroupInput['condition'] => condition ? ({
    operator: condition.operator,
    ...(condition.attributeId === undefined ? {} : { attributeId: condition.attributeId }),
    ...('value' in condition && condition.value !== undefined ? { value: condition.value } : {}),
    ...('children' in condition && condition.children ? { children: condition.children.map(child => wireCondition(child)!) } : {}),
  }) : null;
  const put = <T>(path: string, body: unknown) => send<T>(path, 'PUT', body);
  const create = <T>(path: string, body: unknown) => send<T>(path, 'POST', body);
  const revQuery = (expectedRevision: RevisionPayload['expectedRevision']) => ({ expectedRevision: String(expectedRevision) });
  const getContent = (basePath: string) => send<CharacterContentEnvelope>(`${basePath}/content`);
  const putContent = (basePath: string, body: { body: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<CharacterContentEnvelope>(`${basePath}/content`, body);
  const deleteContent = (basePath: string, expectedRevision: RevisionPayload['expectedRevision']) => send<CharacterContentEnvelope>(`${basePath}/content`, 'DELETE', undefined, revQuery(expectedRevision));
  const listMaterials = (id: number, kind: MaterialKind, search?: string) => send<WorldMaterial[]>(materialCollection(id, kind), 'GET', undefined, search === undefined ? undefined : { search });
  const getMaterial = (id: number, kind: MaterialKind, materialId: Id) => send<WorldMaterial>(materialPath(id, kind, materialId));
  const getMaterialBody = (id: number, kind: MaterialKind, materialId: Id) => send<WorldMaterialBody>(`${materialPath(id, kind, materialId)}/body`);
  const getMaterialSecrets = (id: number, kind: MaterialKind, materialId: Id) => send<WorldMaterialSecret>(`${materialPath(id, kind, materialId)}/secrets`);
  const createMaterial = (id: number, kind: MaterialKind, body: WorldMaterialCreateRequest) => create<WorldMaterialCreateResult>(materialCollection(id, kind), body);
  const updateMaterial = (id: number, kind: MaterialKind, materialId: Id, body: WorldMaterialUpdateRequest) => put<WorldMaterial>(materialPath(id, kind, materialId), body);
  const updateMaterialBody = (id: number, kind: MaterialKind, materialId: Id, body: WorldMaterialBodyUpdateRequest) => put<WorldMaterialBody>(`${materialPath(id, kind, materialId)}/body`, body);
  const updateMaterialSecrets = (id: number, kind: MaterialKind, materialId: Id, body: WorldMaterialSecretUpdateRequest) => put<WorldMaterialBody>(`${materialPath(id, kind, materialId)}/secrets`, body);
  const deleteMaterial = (id: number, kind: MaterialKind, materialId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(materialPath(id, kind, materialId), 'DELETE', undefined, revQuery(expectedRevision));
  const deleteMaterialSecrets = (id: number, kind: MaterialKind, materialId: Id, expectedVersion: string) => send<void>(`${materialPath(id, kind, materialId)}/secrets`, 'DELETE', undefined, { expectedVersion });
  const chronology = (id: number) => `${c(id)}/chronology`;
  const journalRecords = (id: number) => `${chronology(id)}/records`;
  const journalStatuses = (id: number) => `${chronology(id)}/statuses`;
  const journalScope = (characterId?: Id) => characterId === undefined ? undefined : { characterId };
  return {
    listCampaigns: () => send<Campaign[]>(''),
    getCampaign: (id: number) => send<Campaign>(c(id)),
    deleteCampaign: (id: number, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(c(id), 'DELETE', undefined, revQuery(expectedRevision)),
    createCampaign: (body: { name: string; requestId: Id; administratorUserId?: number }) => create<Campaign>('', body),
    creationStatus: (requestId: Id) => send<{ requestId: Id; resourceId: number }>(`/creation/${enc(requestId)}`),
    renameCampaign: (id: number, body: { name: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<Campaign>(c(id), body),
    campaignPermissions: (id: number) => send<Permissions>(`${c(id)}/permissions`, 'GET', undefined, undefined, true),
    listMembers: (id: number) => send<Member[]>(`${c(id)}/members`),
    putMember: (id: number, userId: number, body: { isAdmin: boolean; expectedRevision: RevisionPayload['expectedRevision'] }) => put<Member>(`${c(id)}/members/${enc(userId)}`, body),
    deleteMember: (id: number, userId: number, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${c(id)}/members/${enc(userId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    getTemplate: (id: number) => send<TemplateMetadata>(template(id)),
    renameTemplate: (id: number, body: { name: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<TemplateMetadata>(template(id), body),
    getTemplateContent: (id: number) => send<TemplateContentEnvelope>(`${template(id)}/content`),
    putTemplateContent: (id: number, body: { expectedRevision: RevisionPayload['expectedRevision']; description: string; baseFields: BaseFieldInput[] }) => put<TemplateContentEnvelope>(`${template(id)}/content`, body),
    getTemplateVirtualFields: (id: number) => send<VirtualFieldsEnvelope>(`${template(id)}/virtual-fields`),
    putTemplateVirtualFields: (id: number, body: { expectedRevision: RevisionPayload['expectedRevision']; virtualFields: VirtualFieldInput[] }) => put<VirtualFieldsEnvelope>(`${template(id)}/virtual-fields`, body),
    listCharacters: (id: number) => send<CharacterMetadata[]>(characters(id)),
    listPlayerScreenCharacters: (id: number) => sendPlayerScreen<PlayerCharactersResponse>(`/player/campaigns/${enc(id)}/characters`),
    getPlayerCharacterScreen: (id: number, charId: Id) => sendPlayerScreen<PlayerCharacterScreen>(`/player/campaigns/${enc(id)}/characters/${enc(charId)}`),
    getCharacter: (id: number, charId: Id) => send<CharacterMetadata>(`${characters(id)}/${enc(charId)}`),
    deleteCharacter: (id: number, charId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${characters(id)}/${enc(charId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    createCharacter: (id: number, body: { requestId: Id; name: string; importance?: Importance }) => create<CharacterMetadata>(characters(id), body),
    putCharacter: (id: number, charId: Id, body: { name: string; importance: Importance; expectedRevision: RevisionPayload['expectedRevision'] }) => put<CharacterMetadata>(`${characters(id)}/${enc(charId)}`, body),
    listBestiaryCreatures: (id: number) => send<BestiaryCreature[]>(bestiary(id)),
    getBestiaryCreature: (id: number, creatureId: Id) => send<BestiaryCreature>(bestiaryCreature(id, creatureId)),
    putBestiaryCreature: (id: number, creatureId: Id, body: { name: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<BestiaryCreature>(bestiaryCreature(id, creatureId), body),
    createBestiaryCreature: (id: number, body: { requestId: Id; name: string }) => create<BestiaryCreature>(bestiary(id), body),
    renameBestiaryCreature: (id: number, creatureId: Id, body: { name: string; expectedRevision: Revision }) => put<BestiaryCreature>(bestiaryCreature(id, creatureId), body),
    deleteBestiaryCreature: (id: number, creatureId: Id, expectedRevision: Revision) => send<void>(bestiaryCreature(id, creatureId), 'DELETE', undefined, revQuery(expectedRevision)),
    createCharacterFromCreature: (id: number, body: { command: 'CreateCharacterFromCreature'; creatureId: Id; requestId: Id; name: string; importance?: Importance }) => create<CharacterMetadata>(`${bestiary(id)}/commands`, body),
    characterPermissions: (id: number, charId: Id) => send<Permissions>(`${characters(id)}/${enc(charId)}/permissions`, 'GET', undefined, undefined, true),
    getSheet: (id: number, charId: Id) => send<CharacterSheetEnvelope>(`${characters(id)}/${enc(charId)}/sheet`),
    getComputedSheet: (id: number, charId: Id) => send<ComputedSheet>(`${characters(id)}/${enc(charId)}/computed-sheet`),
    getCharacterContent: (id: number, charId: Id) => getContent(`${characters(id)}/${enc(charId)}`),
    putCharacterContent: (id: number, charId: Id, body: { body: string; expectedRevision: RevisionPayload['expectedRevision'] }) => putContent(`${characters(id)}/${enc(charId)}`, body),
    deleteCharacterContent: (id: number, charId: Id, expectedRevision: RevisionPayload['expectedRevision']) => deleteContent(`${characters(id)}/${enc(charId)}`, expectedRevision),
    getBestiaryCreatureContent: (id: number, creatureId: Id) => getContent(bestiaryCreature(id, creatureId)),
    putBestiaryCreatureContent: (id: number, creatureId: Id, body: { body: string; expectedRevision: RevisionPayload['expectedRevision'] }) => putContent(bestiaryCreature(id, creatureId), body),
    deleteBestiaryCreatureContent: (id: number, creatureId: Id, expectedRevision: RevisionPayload['expectedRevision']) => deleteContent(bestiaryCreature(id, creatureId), expectedRevision),
    getBestiaryCreatureSheet: (id: number, creatureId: Id) => send<CreatureSheetEnvelope>(`${bestiaryCreature(id, creatureId)}/sheet`),
    putBestiaryCreatureBaseValue: (id: number, creatureId: Id, fieldId: Id, body: CreatureFieldRule & { expectedRevision: Revision }) => put<CreatureSheetEnvelope>(`${bestiaryCreature(id, creatureId)}/base-values/${enc(fieldId)}`, body),
    resetBestiaryCreatureBaseValue: (id: number, creatureId: Id, fieldId: Id, expectedRevision: Revision) => send<CreatureSheetEnvelope>(`${bestiaryCreature(id, creatureId)}/base-values/${enc(fieldId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    listBestiaryCreatureChoices: async (id: number, creatureId: Id, kind: CatalogKind) => (await send<BestiaryChoiceDto[]>(bestiaryChoices(id, creatureId, kind))).map(choice => enrichBestiaryChoice(choice, kind)),
    getBestiaryCreatureChoice: async (id: number, creatureId: Id, kind: CatalogKind, entryId: Id) => enrichBestiaryChoice(await send<BestiaryChoiceDto>(`${bestiaryChoices(id, creatureId, kind)}/${enc(entryId)}`), kind),
    addBestiaryCreatureChoice: async (id: number, creatureId: Id, kind: CatalogKind, body: BestiaryChoiceAddRequest): Promise<BestiaryChoiceAddResponse> => {
      const result = await create<{ requestId: string; entry: BestiaryChoiceDto }>(bestiaryChoices(id, creatureId, kind), {
        requestId: body.requestId,
        catalogEntryId: body.catalogEntryId,
        ...(body.quantity === undefined ? {} : { quantity: body.quantity }),
        attributes: [],
        ...(body.chance === undefined ? {} : { chance: body.chance }),
      });
      return { ...result, entry: enrichBestiaryChoice(result.entry, kind) };
    },
    putBestiaryCreatureChoiceQuantity: async (id: number, creatureId: Id, entryId: Id, body: CharacterCatalogQuantityUpdateRequest) => enrichBestiaryChoice(await put<BestiaryChoiceDto>(`${bestiaryChoices(id, creatureId, 'Item')}/${enc(entryId)}/quantity`, body), 'Item'),
    putBestiaryCreatureChoiceChance: async (id: number, creatureId: Id, kind: CatalogKind, entryId: Id, body: { chance: number | null; expectedRevision: Revision }) => enrichBestiaryChoice(await put<BestiaryChoiceDto>(`${bestiaryChoices(id, creatureId, kind)}/${enc(entryId)}/chance`, body), kind),
    deleteBestiaryCreatureChoice: (id: number, creatureId: Id, kind: CatalogKind, entryId: Id, expectedRevision: Revision) => send<void>(`${bestiaryChoices(id, creatureId, kind)}/${enc(entryId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    getBestiaryCreatureItemGroups: (id: number, creatureId: Id) => send<BestiaryGroupConfiguration>(`${bestiaryChoices(id, creatureId, 'Item')}/groups/configuration`),
    putBestiaryCreatureItemGroups: (id: number, creatureId: Id, body: { expectedRevision: Revision; groups: BestiaryGroupInput[] }) => put<BestiaryGroupConfiguration>(`${bestiaryChoices(id, creatureId, 'Item')}/groups`, body),
    getBestiaryCreatureSkillGroups: (id: number, creatureId: Id) => send<BestiarySkillGroupConfiguration>(`${bestiaryChoices(id, creatureId, 'Skill')}/groups/configuration`),
    putBestiaryCreatureSkillGroups: (id: number, creatureId: Id, body: { expectedRevision: Revision; groups: BestiarySkillGroupInput[] }) => put<BestiarySkillGroupConfiguration>(`${bestiaryChoices(id, creatureId, 'Skill')}/groups`, body),
    putDescription: (id: number, charId: Id, body: { description: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<ContentRevisionDto>(`${characters(id)}/${enc(charId)}/description`, body),
    putBaseValue: (id: number, charId: Id, fieldId: Id, body: { value: JsonValue; expectedRevision: RevisionPayload['expectedRevision'] }) => put<CharacterSheetEnvelope>(`${characters(id)}/${enc(charId)}/base-values/${enc(fieldId)}`, body),
    resetBaseValue: (id: number, charId: Id, fieldId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<CharacterSheetEnvelope>(`${characters(id)}/${enc(charId)}/base-values/${enc(fieldId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    getCustomVirtualFields: (id: number, charId: Id) => send<VirtualFieldsEnvelope>(`${characters(id)}/${enc(charId)}/custom-virtual-fields`),
    putCustomVirtualFields: (id: number, charId: Id, body: { expectedRevision: RevisionPayload['expectedRevision']; virtualFields: VirtualFieldInput[] }) => put<VirtualFieldsEnvelope>(`${characters(id)}/${enc(charId)}/custom-virtual-fields`, body),
    getOverrides: (id: number, charId: Id) => send<OverridesEnvelope>(`${characters(id)}/${enc(charId)}/virtual-overrides`),
    putOverride: (id: number, charId: Id, fieldId: Id, body: { expression: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<ContentRevisionDto>(`${characters(id)}/${enc(charId)}/virtual-overrides/${enc(fieldId)}`, body),
    resetOverride: (id: number, charId: Id, fieldId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<ContentRevisionDto>(`${characters(id)}/${enc(charId)}/virtual-overrides/${enc(fieldId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    listAssignments: (id: number, charId: Id) => send<Assignment[]>(`${characters(id)}/${enc(charId)}/assignments`),
    putAssignment: (id: number, charId: Id, userId: number, body: { canWrite: boolean; expectedRevision: RevisionPayload['expectedRevision'] }) => put<Assignment>(`${characters(id)}/${enc(charId)}/assignments/${enc(userId)}`, body),
    deleteAssignment: (id: number, charId: Id, userId: number, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${characters(id)}/${enc(charId)}/assignments/${enc(userId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    listFormulas: (id: number) => send<FormulaMetadata[]>(formulas(id)),
    getFormula: (id: number, formulaId: Id) => send<FormulaMetadata>(`${formulas(id)}/${enc(formulaId)}`),
    createFormula: (id: number, body: { requestId: Id; name: string; expression: string; parameters: string[] }) => create<DefinitionCreate>(formulas(id), body),
    renameFormula: (id: number, formulaId: Id, body: { name: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<FormulaMetadata>(`${formulas(id)}/${enc(formulaId)}`, body),
    deleteFormula: (id: number, formulaId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${formulas(id)}/${enc(formulaId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    getFormulaContent: (id: number, formulaId: Id) => send<FormulaContentEnvelope>(`${formulas(id)}/${enc(formulaId)}/content`),
    putFormulaContent: (id: number, formulaId: Id, body: FormulaContent & RevisionPayload) => put<FormulaContentEnvelope>(`${formulas(id)}/${enc(formulaId)}/content`, body),
    listViews: (id: number) => send<ViewMetadata[]>(views(id)),
    getView: (id: number, viewId: Id) => send<ViewMetadata>(`${views(id)}/${enc(viewId)}`),
    createView: (id: number, body: { requestId: Id; name: string; roots: ViewNode[] }) => create<DefinitionCreate>(views(id), body),
    renameView: (id: number, viewId: Id, body: { name: string; expectedRevision: RevisionPayload['expectedRevision'] }) => put<ViewMetadata>(`${views(id)}/${enc(viewId)}`, body),
    deleteView: (id: number, viewId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${views(id)}/${enc(viewId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    getViewContent: (id: number, viewId: Id) => send<ViewContentEnvelope>(`${views(id)}/${enc(viewId)}/content`),
    putViewContent: (id: number, viewId: Id, body: { expectedRevision: RevisionPayload['expectedRevision']; roots: ViewNode[] }) => put<ViewContentEnvelope>(`${views(id)}/${enc(viewId)}/content`, body),
    getViewSources: (id: number, viewId: Id, charId: Id) => send<ViewSourcesResponse>(`${views(id)}/${enc(viewId)}/sources`, 'GET', undefined, { characterId: charId }),
    getPresentation: (id: number) => send<PresentationEnvelope>(`${c(id)}/presentation`),
    putPresentation: (id: number, body: { expectedRevision: RevisionPayload['expectedRevision']; defaults: Record<string, string>; contextParams: Record<string, JsonValue> }) => put<PresentationEnvelope>(`${c(id)}/presentation`, body),
    resolvePresentation: (id: number, contextKey: string) => send<ResolvedPresentation>(`${c(id)}/presentation/resolve`, 'GET', undefined, { contextKey }),
    listCatalog: async (id: number, kind: CatalogKind) => (await send<CatalogMetadataDto[]>(catalog(id, kind))).map(entry => enrichMetadata(entry, kind)),
    getCatalogEntry: async (id: number, kind: CatalogKind, entryId: Id) => enrichMetadata(await send<CatalogMetadataDto>(`${catalog(id, kind)}/${enc(entryId)}`), kind),
    getCatalogContent: (id: number, kind: CatalogKind, entryId: Id) => send<CatalogContentEnvelope>(`${catalog(id, kind)}/${enc(entryId)}/content`),
    createCatalogEntry: async (id: number, kind: CatalogKind, body: CatalogCreateRequest) => {
      const result = await create<CatalogCreateResultDto>(catalog(id, kind), {
        requestId: body.requestId,
        name: body.name,
        isHidden: body.isHidden,
        ...(body.quantityUnit === undefined ? {} : { quantityUnit: body.quantityUnit }),
        allowNegative: body.allowNegative,
        description: body.description,
        attributes: wireOccurrences(body.attributes),
        ...(kind === 'Skill' && body.skillActivation ? { skillActivation: body.skillActivation } : {}),
      });
      return { ...result, entry: enrichMetadata(result.entry, kind) };
    },
     putCatalogMetadata: async (id: number, kind: CatalogKind, entryId: Id, body: { name: string; expectedRevision: RevisionPayload['expectedRevision']; isHidden?: boolean; quantityUnit?: string | null; allowNegative?: boolean }) => enrichMetadata(await put<CatalogMetadataDto>(`${catalog(id, kind)}/${enc(entryId)}`, {
      name: body.name,
      expectedRevision: body.expectedRevision,
      ...(body.isHidden === undefined ? {} : { isHidden: body.isHidden }),
      ...(body.quantityUnit === undefined ? {} : { quantityUnit: body.quantityUnit }),
      ...(body.allowNegative === undefined ? {} : { allowNegative: body.allowNegative }),
     }), kind),
    deleteCatalogDefinition: (id: number, kind: CatalogKind, entryId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${catalog(id, kind)}/${enc(entryId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
     putCatalogContent: (id: number, kind: CatalogKind, entryId: Id, body: { expectedRevision: RevisionPayload['expectedRevision']; description: string; attributes: import('./catalogTypes').CatalogAttributeOccurrence[]; skillActivation?: import('./catalogTypes').SkillActivation }) => put<CatalogContentEnvelope>(`${catalog(id, kind)}/${enc(entryId)}/content`, { expectedRevision: body.expectedRevision, description: body.description, attributes: wireOccurrences(body.attributes), ...(kind === 'Skill' && body.skillActivation ? { skillActivation: body.skillActivation } : {}) }),
    getCatalogAttributes: (id: number, kind: CatalogKind) => send<CatalogAttributeSchemaEnvelope>(`${catalog(id, kind)}/attributes`),
    putCatalogAttributes: (id: number, kind: CatalogKind, body: { expectedRevision: RevisionPayload['expectedRevision']; definitions: import('./catalogTypes').CatalogAttributeInput[] }) => put<CatalogAttributeSchemaEnvelope>(`${catalog(id, kind)}/attributes`, { expectedRevision: body.expectedRevision, definitions: body.definitions.map(({ id: attributeId, title, typeKey, options }) => ({ ...(attributeId ? { id: attributeId } : {}), title, typeKey, options })) }),
    getCatalogGroups: (id: number, kind: CatalogKind) => send<CatalogGroupsEnvelope>(`${catalog(id, kind)}/groups`),
    getCatalogGroupConfiguration: (id: number, kind: CatalogKind) => send<CatalogGroupConfigurationEnvelope>(`${catalog(id, kind)}/groups/configuration`),
    putCatalogGroups: (id: number, kind: CatalogKind, body: { expectedRevision: RevisionPayload['expectedRevision']; groups: CatalogGroupInput[] }) => put<CatalogGroupConfigurationEnvelope>(`${catalog(id, kind)}/groups`, { expectedRevision: body.expectedRevision, groups: body.groups.map(({ id: groupId, title, parentId, entryIds, condition }) => ({ ...(groupId ? { id: groupId } : {}), title, parentId, entryIds, condition: wireCondition(condition) })) }),
    getCatalogGroupEntries: async (id: number, kind: CatalogKind, groupId: Id) => {
      const result = await send<CatalogGroupEntriesDto>(`${catalog(id, kind)}/groups/${enc(groupId)}/entries`);
      return { ...result, entries: result.entries.map(entry => enrichMetadata(entry, kind)) };
    },
    listMaterials,
    getMaterial,
    getMaterialBody,
    getMaterialSecrets,
    createMaterial,
    updateMaterial,
    updateMaterialBody,
    updateMaterialSecrets,
    deleteMaterial,
    deleteMaterialSecrets,
    listWorldMaterials: (id: number, kind: WorldKind, search?: string) => listMaterials(id, kind, search),
    getWorldMaterial: (id: number, kind: WorldKind, materialId: Id) => getMaterial(id, kind, materialId),
    getWorldBody: (id: number, kind: WorldKind, materialId: Id) => getMaterialBody(id, kind, materialId),
    getWorldSecrets: (id: number, kind: WorldKind, materialId: Id) => getMaterialSecrets(id, kind, materialId),
    createWorldMaterial: (id: number, kind: WorldKind, body: WorldMaterialCreateRequest) => createMaterial(id, kind, body),
    updateWorldMaterial: (id: number, kind: WorldKind, materialId: Id, body: WorldMaterialUpdateRequest) => updateMaterial(id, kind, materialId, body),
    updateWorldBody: (id: number, kind: WorldKind, materialId: Id, body: WorldMaterialBodyUpdateRequest) => updateMaterialBody(id, kind, materialId, body),
    updateWorldSecrets: (id: number, kind: WorldKind, materialId: Id, body: WorldMaterialSecretUpdateRequest) => updateMaterialSecrets(id, kind, materialId, body),
    deleteWorldMaterial: (id: number, kind: WorldKind, materialId: Id, expectedRevision: RevisionPayload['expectedRevision']) => deleteMaterial(id, kind, materialId, expectedRevision),
    deleteWorldSecrets: (id: number, kind: WorldKind, materialId: Id, expectedVersion: string) => deleteMaterialSecrets(id, kind, materialId, expectedVersion),
    getCalendar: (id: number) => send<{ calendar: CalendarState | null }>(`${chronology(id)}/calendar`),
    listJournalRecords: async (id: number, scope?: { characterId?: Id }, filters?: { kind?: JournalKind; closed?: boolean }) => (await send<JournalWireRecord<JournalRecordSummary>[]>(
      journalRecords(id), 'GET', undefined,
      { ...(scope?.characterId === undefined ? {} : journalScope(scope.characterId)), ...(filters?.kind === undefined ? {} : { kind: filters.kind }), ...(filters?.closed === undefined ? {} : { closed: String(filters.closed) }) },
      true,
    )).map(normalizeJournalRecord),
    getJournalRecord: async (id: number, recordId: Id, scope?: { characterId?: Id }) => normalizeJournalRecord(await send<JournalWireRecord<JournalRecord>>(`${journalRecords(id)}/${enc(recordId)}`, 'GET', undefined, journalScope(scope?.characterId), true)),
    createJournalRecord: async (id: number, body: JournalCreateRecord, scope?: { characterId?: Id }) => normalizeJournalRecord(await send<JournalWireRecord<JournalRecord>>(journalRecords(id), 'POST', body, journalScope(scope?.characterId))),
    changeJournalRecord: async (id: number, recordId: Id, body: JournalChangeRecord, scope?: { characterId?: Id }) => {
      const record = await send<JournalWireRecord<JournalRecord> | undefined>(`${journalRecords(id)}/${enc(recordId)}`, 'PATCH', body, journalScope(scope?.characterId));
      return record === undefined ? undefined : normalizeJournalRecord(record);
    },
    deleteJournalRecord: (id: number, recordId: Id, expectedRevision: RevisionPayload['expectedRevision'], scope?: { characterId?: Id }) => send<void>(`${journalRecords(id)}/${enc(recordId)}`, 'DELETE', undefined, { ...revQuery(expectedRevision), ...(scope?.characterId === undefined ? {} : journalScope(scope.characterId)) }),
    listJournalDue: (id: number, year: number, month: number, calendarRevision: RevisionPayload['expectedRevision'], scope?: { characterId?: Id }) => send<CalendarDueResponse>(
      `${journalRecords(id)}/due`, 'GET', undefined,
      { year, month, calendarRevision: String(calendarRevision), ...(scope?.characterId === undefined ? {} : journalScope(scope.characterId)) },
      true,
    ),
    listJournalStatuses: (id: number) => send<JournalStatus[]>(journalStatuses(id), 'GET', undefined, undefined, true),
    getJournalStatus: (id: number, statusId: Id) => send<JournalStatus>(`${journalStatuses(id)}/${enc(statusId)}`, 'GET', undefined, undefined, true),
    createJournalStatus: (id: number, body: JournalStatusCreate) => create<JournalStatus>(journalStatuses(id), body),
    updateJournalStatus: (id: number, statusId: Id, body: JournalStatusUpdate) => put<JournalStatus>(`${journalStatuses(id)}/${enc(statusId)}`, body),
    deleteJournalStatus: (id: number, statusId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${journalStatuses(id)}/${enc(statusId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    createCalendar: (id: number, body: { rules: CalendarRules; currentDate: CalendarState['currentDate'] }) => create<CalendarState>(`${chronology(id)}/calendar`, body),
    putCalendar: (id: number, body: { expectedRevision: RevisionPayload['expectedRevision']; rules: CalendarRules }) => put<CalendarState>(`${chronology(id)}/calendar`, body),
    deleteCalendar: (id: number, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${chronology(id)}/calendar`, 'DELETE', undefined, revQuery(expectedRevision)),
    getCalendarMonth: (id: number, year: number, month: number) => send<CalendarMonthView>(`${chronology(id)}/calendar/month`, 'GET', undefined, { year, month }),
    putCalendarDate: (id: number, body: { expectedRevision: RevisionPayload['expectedRevision']; currentDate: CalendarState['currentDate'] }) => put<CalendarState>(`${chronology(id)}/day`, body),
    shiftCalendarDays: (id: number, body: CalendarShiftCommand) => create<CalendarState>(`${chronology(id)}/day/commands`, body),
    listCharacterEntries: async (id: number, kind: CatalogKind, characterId: Id) => (await send<CharacterCatalogEntryDto[]>(characterEntries(id, characterId, kind))).map(entry => enrichCharacterEntry(entry, kind)),
    getCharacterEntry: async (id: number, kind: CatalogKind, characterId: Id, entryId: Id) => enrichCharacterEntry(await send<CharacterCatalogEntryDto>(`${characterEntries(id, characterId, kind)}/${enc(entryId)}`), kind),
    addCharacterEntry: async (id: number, kind: CatalogKind, characterId: Id, body: CharacterCatalogAddRequest) => enrichCharacterResponse(await create<{ requestId: string; entry: CharacterCatalogEntryDto }>(characterEntries(id, characterId, kind), {
      requestId: body.requestId,
      catalogEntryId: body.catalogEntryId,
      ...(body.quantity === undefined ? {} : { quantity: body.quantity }),
      attributes: wireOccurrences(body.attributes),
    }), kind),
    createOwnCharacterEntry: async (id: number, kind: CatalogKind, characterId: Id, body: CharacterCatalogCreateRequest) => enrichCharacterResponse(await create<{ requestId: string; entry: CharacterCatalogEntryDto }>(`${characterEntries(id, characterId, kind)}/create`, {
      requestId: body.requestId,
      definition: {
        name: body.definition.name,
        isHidden: body.definition.isHidden,
        ...(body.definition.quantityUnit === undefined ? {} : { quantityUnit: body.definition.quantityUnit }),
        allowNegative: body.definition.allowNegative,
        description: body.definition.description,
        attributes: wireOccurrences(body.definition.attributes),
      },
      ...(body.quantity === undefined ? {} : { quantity: body.quantity }),
      attributes: wireOccurrences(body.attributes),
    }), kind),
    putCharacterEntryQuantity: async (id: number, characterId: Id, entryId: Id, body: CharacterCatalogQuantityUpdateRequest) => enrichCharacterEntry(await put<CharacterCatalogEntryDto>(`${characters(id)}/${enc(characterId)}/items/${enc(entryId)}/quantity`, body), 'Item'),
    putCharacterEntryAttributes: async (id: number, kind: CatalogKind, characterId: Id, entryId: Id, body: CharacterCatalogAttributesUpdateRequest) => enrichCharacterEntry(await put<CharacterCatalogEntryDto>(`${characterEntries(id, characterId, kind)}/${enc(entryId)}/attributes`, { expectedRevision: body.expectedRevision, attributes: wireOccurrences(body.attributes) }), kind),
    setSkillActive: (id: number, characterId: Id, body: SetSkillActiveRequest) => create<SetSkillActiveResponse>(`${characters(id)}/${enc(characterId)}/commands`, body),
    deleteCharacterEntry: (id: number, kind: CatalogKind, characterId: Id, entryId: Id, expectedRevision: RevisionPayload['expectedRevision']) => send<void>(`${characterEntries(id, characterId, kind)}/${enc(entryId)}`, 'DELETE', undefined, revQuery(expectedRevision)),
    searchUsers: async (nickname: string) => {
      const r = await request(`/users?nickname=${encodeURIComponent(nickname)}`);
      if (!r.ok) throw new CampaignApiError(r.status, { code: 'http_error', title: r.statusText, detail: r.statusText });
      return (await r.json() as { users: User[] }).users;
    },
    getUser: async (userId: number) => {
      const r = await request(`/users/${enc(userId)}`);
      if (!r.ok) throw new CampaignApiError(r.status, { code: 'http_error', title: r.statusText, detail: r.statusText });
      return await r.json() as User;
    }
  };
}

export async function runCreation<T>(create: () => Promise<T>, lookup: () => Promise<T>): Promise<T> {
  try { return await create(); } catch (error) {
    const e = error as CampaignApiError;
    const duplicate = e instanceof CampaignApiError && ['creation_already_published', 'already_published', 'content_already_prepared'].includes(e.problem.code);
    if (!duplicate && !(e instanceof CampaignApiError && e.unknownOutcome)) throw error;
    try { return await lookup(); } catch { throw error; }
  }
}

export const campaignApi = createCampaignApi(makeAuthenticatedRequest);
