import type { LosslessNumber } from 'lossless-json';

export type JsonNumber = number | LosslessNumber;
export type JsonValue = null | boolean | string | JsonNumber | JsonValue[] | { [key: string]: JsonValue };
export type Revision = JsonNumber;
export type WorldKind = 'locations' | 'organizations' | 'lore';
export type MaterialKind = WorldKind | 'rules';
export interface WorldMaterial { id: string; campaignId: number; kind: MaterialKind; title: string; description: string; tags: string[]; isPublished: boolean; metadataRevision: Revision }
export interface WorldMaterialBody { body: string; bodyVersion: string }
export interface WorldMaterialSecret { body: string | null; bodyVersion: string | null }
export interface WorldMaterialCreateRequest { requestId: string; title: string; description: string; tags: string[]; body: string }
export interface WorldMaterialCreateResult { material: WorldMaterial; bodyVersion: string }
export interface WorldMaterialUpdateRequest { title: string; description: string; tags: string[]; isPublished: boolean; expectedRevision: Revision }
export interface WorldMaterialBodyUpdateRequest { body: string; expectedVersion: string }
export interface WorldMaterialSecretUpdateRequest { body: string; expectedVersion: string | null }
export type ValueType = 'Integer' | 'Number' | 'String' | 'Boolean' | 'SingleChoice' | 'MultiChoice';
export type Importance = 'Background' | 'Secondary' | 'Key';
export type NumericResultType = 'Integer' | 'Number';
export type FieldSourceKind = 'Base' | 'Virtual';
export interface Campaign { id: number; name: string; metadataRevision: Revision }
export interface Permissions { canRead: boolean; canWrite: boolean; canManageAccess: boolean }
export interface Member { campaignId: number; userId: number; isAdmin: boolean; metadataRevision: Revision }
export interface Assignment { campaignId: number; characterId: string; userId: number; canWrite: boolean; metadataRevision: Revision }
export interface DefinitionMetadata { id: string; key: string; campaignId: number; name: string; metadataRevision: Revision }
export interface DefinitionCreate extends DefinitionMetadata { contentRevision: Revision }
export interface TemplateMetadata { campaignId: number; name: string; metadataRevision: Revision }
export interface CharacterMetadata { id: string; campaignId: number; name: string; importance: Importance; metadataRevision: Revision }
export interface BestiaryCreature { id: string; campaignId: number; name: string; metadataRevision: Revision }
export interface User { id: number; nickname: string; visibleName: string; imageLink?: string }
export interface ChoiceOption { optionKey: string; title: string }
export interface BaseFieldInput { id?: string; key: string; title: string; description: string; valueType: ValueType; value: JsonValue; options: ChoiceOption[] }
export interface BaseField { id: string; key: string; title: string; description: string; valueType: ValueType; typeRevision: Revision; value: JsonValue; options: ChoiceOption[] }
export interface EffectiveBaseField { id: string; key: string; title: string; description: string; valueType: ValueType; typeRevision: Revision; options: ChoiceOption[]; effectiveValue: JsonValue; isExplicit: boolean }
export interface FieldReference { kind: FieldSourceKind; fieldId: string }
export type FormulaParameterBinding = FieldReference | { kind: 'Constant'; value: JsonNumber };
export interface VirtualFieldInput { id?: string; key: string; title: string; description: string; resultType: NumericResultType; formulaId: string; bindings: Record<string, FormulaParameterBinding>; parentBaseFieldId?: string | null; parentVirtualFieldId?: string | null }
export interface VirtualField extends Omit<VirtualFieldInput, 'id'> { id: string }
export interface TemplateContent { description: string; baseFields: BaseField[]; virtualFields: VirtualField[] }
export interface ContentEnvelope<T> { campaignId: number; resourceId: string; contentRevision: Revision; data: T }
export interface TemplateContentEnvelope { campaignId: number; contentRevision: Revision; data: TemplateContent }
export interface BasicSheet { contentRevision: Revision; templateContentRevision: Revision; description: string; baseFields: EffectiveBaseField[] }
export type CreatureFieldRule =
  | { value: JsonValue; range?: never }
  | { range: { min: JsonNumber; max: JsonNumber }; value?: never };
export interface CreatureBaseField extends EffectiveBaseField { rule: CreatureFieldRule | null; ruleStatus: 'unset' | 'compatible' | 'incompatible' }
export interface CreatureSheetEnvelope extends BasicSheet { baseFields: CreatureBaseField[]; unavailableRules: { fieldId: string; rule: CreatureFieldRule }[] }
export interface Diagnostic { code: string; message: string }
export interface FormulaRevision { id: string; contentRevision: Revision }
export interface ComputedField { id: string; key: string; title: string; description: string; resultType: NumericResultType; value: JsonValue; diagnostic: Diagnostic | null }
export interface ComputedSheet extends BasicSheet { formulaContentRevisions: FormulaRevision[]; virtualFields: ComputedField[] }
export interface FormulaContent { expression: string; parameters: string[] }
export interface FormulaMetadata extends DefinitionMetadata {}
export interface ViewNodeBase { nodeKey: string; title: string; params: JsonValue; children: ViewNode[] }
export interface LayoutNode extends ViewNodeBase { kind: 'layout' }
export interface WidgetSource { kind: FieldSourceKind; fieldId: string }
export interface WidgetNode extends ViewNodeBase { kind: 'widget'; sources: WidgetSource[]; format: string }
export type ViewNode = LayoutNode | WidgetNode;
export interface ViewContent { roots: ViewNode[] }
export interface ViewMetadata extends DefinitionMetadata {}
export interface Presentation { contentRevision: Revision; defaults: Record<string, string>; contextParams: Record<string, JsonValue> }
export interface PresentationEnvelope extends Presentation {}
export interface ResolvedPresentation { contextKey: string; viewMetadata: ViewMetadata; viewContent: ContentEnvelope<ViewContent>; contextParams: JsonValue | null; contentRevision: Revision }
export interface PlayerCharacterOption extends CharacterMetadata { canWrite: true }
export interface PlayerCharactersResponse { characters: PlayerCharacterOption[] }
export interface PlayerCharacterScreen {
  character: CharacterMetadata;
  permissions: Pick<Permissions, 'canRead' | 'canWrite'>;
  computedSheet: ComputedSheet;
  presentation: PresentationEnvelope;
  resolvedPresentations: Record<string, ResolvedPresentation>;
  availableCharacters: PlayerCharacterOption[];
}
export interface ViewSourcesResponse { viewContentRevision: Revision; contentRevision: Revision; templateContentRevision: Revision; formulaContentRevisions: FormulaRevision[]; widgets: { nodeKey: string; sources: { sourceIndex: number; source: WidgetSource; value: JsonValue | null; diagnostic: { code: string } | null }[] }[] }
export interface FormulaContentEnvelope extends ContentEnvelope<FormulaContent> {}
export interface ViewContentEnvelope extends ContentEnvelope<ViewContent> {}
export interface CharacterSheetEnvelope extends BasicSheet {}
export interface CharacterContentEnvelope { body: string | null; contentRevision: Revision }
export interface VirtualFieldsEnvelope { contentRevision: Revision; virtualFields: VirtualField[] }
export interface OverridesEnvelope { contentRevision: Revision; overrides: { virtualFieldId: string; expression: string }[] }
export interface ContentRevisionDto { contentRevision: Revision }
export interface CalendarDate { year: number; month: number; day: number }
export interface CalendarMonthRule { name: string; ordinaryDays: number | null; leapDays: number | null }
export interface CalendarCycle { firstYear: number; interval: number }
export interface CalendarRules {
  weekdays: string[];
  months: CalendarMonthRule[];
  leapCycle: CalendarCycle | null;
  anchor: { date: CalendarDate; weekday: number };
}
export interface CalendarState {
  revision: Revision;
  rules: CalendarRules;
  currentDate: CalendarDate;
  currentWeekday: number;
}
export interface CalendarMonthRef { year: number; month: number }
export interface CalendarMonthView extends CalendarMonthRef {
  revision: Revision;
  months: string[];
  dayCount: number;
  firstWeekday: number;
  previous: CalendarMonthRef | null;
  next: CalendarMonthRef | null;
}
export interface CalendarShiftCommand {
  expectedRevision: Revision;
  command: 'shift';
  days: number;
}
export interface CalendarDueEntry { id: string; day: number; title: string; closed: boolean }
export interface CalendarDueResponse {
  calendarRevision: Revision;
  year: number;
  month: number;
  entries: CalendarDueEntry[];
}
export interface CalendarDeadlineBlocker { id: string; title: string; date: CalendarDate }

export type JournalKind = 'quest' | 'promise';
export type JournalParticipant = { characterId: string } | { name: string };
export type JournalVisibleParticipant = { name: string; characterId?: string };
export type JournalParties = { first: JournalParticipant[]; second: JournalParticipant[] };
export type JournalVisibleParties = { first: JournalVisibleParticipant[]; second: JournalVisibleParticipant[] };
export type JournalParticipantChange =
  | { op: 'add'; side: 'first' | 'second'; participant: JournalParticipant }
  | { op: 'replace'; side: 'first' | 'second'; index: number; participant: JournalParticipant }
  | { op: 'remove'; side: 'first' | 'second'; index: number };
export type JournalDeadline = { date: CalendarDate; monthName: string } | { text: string } | null;
export interface JournalStatus { id: string; name: string; revision: Revision }
export interface JournalStatusCreate { name: string }
export interface JournalStatusUpdate { expectedRevision: Revision; name: string }
export interface JournalRecordSummary {
  id: string;
  revision: Revision;
  kind: JournalKind;
  title: string;
  parties: JournalVisibleParties;
  closed: boolean;
  status: JournalStatus | null;
  deadline: JournalDeadline;
  canManage: boolean;
}
export interface JournalRecord extends JournalRecordSummary { description: string }
export interface JournalCreateRecord {
  kind: JournalKind;
  title: string;
  description: string;
  parties: JournalParties;
  deadline?: JournalLiveDate | null;
}
export interface JournalLiveDate { date: CalendarDate; calendarRevision: Revision }
export interface JournalChangeRecord {
  expectedRevision: Revision;
  title?: string;
  description?: string;
  participantChanges?: JournalParticipantChange[];
  closed?: boolean;
  statusId?: string | null;
  deadline?: JournalLiveDate | null;
}
