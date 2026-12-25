# Campaign Web UI inventory

**Source snapshot:** `5b1ec76`, 2026-12-22. **Method:** static source and
consumer review, not a browser walkthrough. This appendix separates source
evidence from the [proposed requirements](spec.md). The reuse decisions
below concern responsibilities, not a mandate to replace the screens.

Paths are relative to `apps/web/apps/campaign/src/workspace/` unless noted.
Names without extensions denote `.tsx` files. Line references use the snapshot.
SDK paths start at `apps/web/packages/shared/src/`.

## Coverage and limits

- The scan found 135 non-test TSX files under Campaign `src` outside
  `showcase`. Following relative TS/TSX imports from `App` and `Home` reached
  118 TSX files. Import reachability includes helpers and unused exports;
  it does not prove that every branch is navigable.
- The other 17 are the separate `CompleteProfile` and `CompleteRegistration`
  flow, eight files under `contexts/`, `pages/WorkInProgress`, `CatalogGroupTree`,
  `CharacterVirtuals`, `ViewRenderer`, `ViewTreeEditor`, `VirtualFieldsEditor`
  and `character-display/ResourceGroup`. No new destinations or deletions are
  inferred from this result.
- The scan covers 21 `WorkspacePage` request cases, direct sections and
  non-tab entry points, 34 direct `ModalPortal` sites, 14 direct
  `ConfirmationDialog` sites and 34 `useConfirmation` calls in 31 files.
  Counts overlap. They are source sites, not numbers of unique tasks.
- Hub, profile, login and SDK demos are not Campaign destinations. In
  particular, `../App:40` and `../Home:8` establish separate route roots.
  `CampaignManagement`, `SystemSections` and `TabbedScreen` definitions
  alone do not prove a separate live route.

## What users work with

Classify the subject of the task before applying a search requirement.
The source column describes the snapshot; the last column applies the
revised object collection versus list distinction.

| Surface | Source and current search | Classification and consequence |
|---|---|---|
| All campaigns | `Campaigns:156–178` maps campaign cards; no name search | Object collection Page. Add search; keep campaign entry and creation flow. |
| Recent campaigns | `../pages/Dashboard:15–40`, `VisitHistory:20,71` show recent links | Embedded shortcuts on Home, not the directory Page. Reuse entry behavior, not directory chrome. |
| Characters | `Characters:150–230` searches names, keeps working cards with drafts; `PlayerDiary:93–110` searches world characters | Object collection. Keep search, importance groups and configured working cards. |
| Character choice | `Characters:24–57`, `PlayerCharacterChooser:15` use eligible choices | Active identity selection, not another character directory. Keep auto-selection and switching. |
| Rules, lore, locations and organizations | `PlayerReference:41–65`, `PlayerDiary:69–110`, `World:34–58` | Object collections with search. Share search, cards, tags, activation and return; keep section navigation. |
| Catalog items and skills | `CatalogBrowser:147–184`, `CatalogSections:106,151–200` | Searchable object collections in browse and embedded pick contexts. Keep group membership and scope. |
| Inventory and skills | `PlayerCharacterCatalog:18–68`, `CharacterCatalogPanel:127–174` | Player object collection Pages already search. Sheet tables are embedded lists with their own existing search. Keep quantity and activation controls. |
| Quests and promises | `Journal:158–202` shows kind and open/closed filters, not a text query | Object collection in the player and inspected journal. Add search within the current scope; retain filters. No new GM list. |
| GM discovery | `CampaignNavigator:780–960,1055–1074` searches section trees including creatures, views, rules and journal | Tree navigation, not a missing card Page. Keep its search and entry actions. |
| Campaign overview | `CampaignOverview:11–29`, `GMOverviewRoster:15–75` | Statistics and controller summary. Not an object browser. |
| Members and grants | `Members:273–341` searches users to add and shows a membership table | Management Page with assignment records. Keep candidate lookup; no second search mandated for the table. |
| Fields, formulas, statuses, schema, options, mappings | `Templates:114–226`, `Formulas:158–197`, `JournalStatuses:288–365`, `CatalogAttributesDialog:415–458`, `CampaignPagesEditor:31–54` | Editable lists of records and settings. No collection search requirement. |
| Values, group membership and hierarchy | `CharacterStatsTable:38–62`, `CatalogGroupMembersDialog:40–56`, `CatalogGroupsDialog:509–554` | Parameter rows, relationship lists and structural editing. Keep existing targeted searches. |
| Presentation, calendar, imports | `PresentationEditor:305–436`, `Calendar:491–670`, `LegacyExportDiscovery:135–168` | Design, date operations and staged data transfer. Their internal lists do not reclassify the Page. |

## Reuse by responsibility

Read each row independently of its containing Page. “Share” means one
implementation, not a prescription to add another component over a suitable one.

| User action | Evidence and current owner | Reuse boundary for MVVM |
|---|---|---|
| Open, resume, navigate back | `Shell:197–275`, `WorkspaceDisplay:158–192,305–443,625–747`, `WorkspaceLayoutStorage.ts:20–92`, `WorkTabs`, `Workspace:160` | Reuse workspace state, keys, dirty scopes, focus and history. Page identity and caller-selected host remain separate from rendering. |
| See progress or recover | `hooks.ts:3,52`, `Feedback`, `WorldErrorPanel`, `MaterialMetadataChanges`, `journalEvents.ts` | Keep shared resource and mutation behavior. The task ViewModel determines valid data, allowed recovery and which consumers to refresh. |
| Invoke a command | `CampaignSearchToolbar:23–28`, `MaterialDetailPage:20`, `CampaignSheetUI:20–95`, `NavigatorEntryActions:9`, `CopyResourceLinkAction` | Share icon tool composition and accessible behavior across header and card. Preserve tree menus, links and explicit decisions as distinct interactions. |
| Identify an object | SDK `ui/List/DisclosureListItem:65–73,132–164`, `MaterialDetailPage:20`, `PresentationSurfaceFrame:24` | Share text variants and secondary descriptions. Preserve headings, live sheet identity and configured displays. |
| Scan tags | SDK `ui/List/DisclosureListItem:83–128,156–173`, `WorldManagement:44–56`, `CatalogSections:50`, `CatalogEntryTable:60` | Make tag display and overflow independently reusable. Keep authored tag edits separate from `catalogAttributeTags.ts` projections. |
| Read and activate a card | Six `DisclosureListItem` sites: `PlayerDiary:28,42`, `PlayerReference:56`, `PlayerCharacterCatalog:21`, `Journal:193`, `CatalogSections:106` | Share the whole standard card, not six reconstructions of its parts. Keep activation separate from disclosure, selection and independent tools. |
| Browse several cards | `PlayerDiary:93–110`, `PlayerReference:56`, `PlayerCharacterCatalog:55–68`, `Journal:181–202`, `CatalogSections:164–200` | Share card-list assembly, order, grouping, empty feedback and interaction. Allow standalone use without a Page. Keep query and result state scoped to the consumer. |
| Search | `CampaignSearchToolbar` sites: `CatalogBrowser:147`, `CatalogGroupMembersDialog:41`, `CharacterCatalogPanel:134`, `CharacterStatsTable:51`, `Characters:207`, `Members:305`, `PlayerCharacterCatalog:56`, `PlayerDiary:99`, `PlayerReference:48`, `PresentationEditor:436`, `World:308` | Reuse the search control and composition. Distinguish local filtering, remote lookup, tree navigation and search within a draft. Do not equate 11 uses with 11 collection Pages. |
| Load and select catalog objects | `CatalogDirectory:55–101`, `CatalogBrowser:38–95`, `catalogBrowseModel.ts:72–130`, `BestiaryGroups:268`, `CharacterCatalogAddDialog:496`, `PlayerReference:65` | Reuse definition lookup and grouping. The caller decides whether activation opens, previews or returns a choice. Do not turn group configuration into browse behavior. |
| Read structured values | `CatalogAttributeReadout:12–34`, `CatalogDefinitionFields:63–89`, `CatalogEntryTable:39–66`, `CharacterStatsTable:38–62` | Share named parameter definitions, labels, typed value formatting and editability. Settings specialize this. Preserve occurrence keys and comparable columns. A table alone is not the common behavior. |
| Read and change formatted text | `CharacterContent:63–64`, `Journal:278,685`, `WorldManagement:311,809,854`, `WorldMaterialSecrets:284,291` | Reuse SDK viewer/editor and the common interaction between states. Keep task-specific drafts, permissions, storage and save commands outside the component. |
| Read or create a definition | `CatalogDefinitionReadView:14`, `CatalogEntryDetails`, `CatalogDefinitionFields:39,63,74,90,108`, `OwnCatalogDefinitionFields`, `SkillActivationEditor`, `catalogTypes.ts:19–23` | Reuse basic identity, description, named settings and attributes. Bind activation for skills and quantity rules for items. The current payload has no separate rich body or authored tag array. |
| Edit a value in context | `EditableValue`, `InlineValueEditor`, `ValueInput`, `NameField`, `CharacterSheetControls`, `CalendarDateFields`, `FormulaParameterBindingControl` | Reuse value controls and validation at the field level. Keep typed keys and paired values. A field need not open a Page or own the save operation. |
| Edit choices and repeated rows | `TemplateFieldDialogs:49,67`, `CatalogAttributesDialog:448`, `CatalogAttributeValuesEditor:178`, `CharacterCatalogAttributes:174`, `CatalogConditionEditor:322` | Share option editing where equivalent and typed choice behavior where equivalent. Editing possible values differs from selecting actual values. Apply to the correct parent draft. |
| Commit changes or leave | `Formulas:158–168`, `Templates:114–135`, `WorkspaceDisplay:390–443`, `useConfirmation:45` | Share save/cancel availability, feedback and exit protection. Preserve each task's independent validation, order, partial success and uncertain-result handling. |
| Play and adjust values | `CharacterSheetComposition:46–76`, `CharacterSheet:1291–1310`, `BestiaryCreatureSheet:582–644`, `CharacterCatalogQuantity`, `CharacterQuantityInput`, `CharacterSkillActivation:25–74` | Retain shared sheet structure and live actions. Distinguish character values, creature generation rules, owned entries and definition edits. |
| Preview, assign or use a display | `ViewEditor:569`, `PresentationEditor:62–75,140–155`, `PresentationRenderer:18–34`, `CharacterPresentation`, `CampaignPagesEditor` | Preserve renderer, preview and live context. Component settings currently apply a valid node draft on close; presentation persistence and assignment remain separate. |
| Set a date or inspect a deadline | `Calendar:497`, `JournalCalendar:48–110`, `Journal:305–348` | Keep shared date input and calendar composition. Preserve differences between setting time, editing a deadline and navigating dates. |
| Make a consequential decision | `useConfirmation:45`, `ConfirmationDialog`, SDK `ui/ModalPortal/ConfirmationDialog:27` | Reuse decision behavior; the requesting operation retains target checks, authority, pending state and resulting changes. |

## Destination register

All 21 request cases below refer to `WorkspacePage` lines. They are not 21
distinct templates. `WorkspacePageRequest.ts` supplies identity and mode
checks; a dispatcher case does not prove a dedicated visible tab exists.

| Request and line | Task and existing composition to preserve |
|---|---|
| `overview` 78 | Dedicated campaign overview, statistic, panel and controller roster |
| `characters` 80 | Character collection, importance groups, ordinary entries and configured working cards |
| `player-character-entry` 87 | Eligible character selection and automatic handoff |
| `character` 92 | Character sheet, identity, live values, content, configured pages and owned data |
| `bestiary-creature` 110 | Creature sheet, generation ranges, alternatives and groups |
| `material` 121 | Shared world/rule reading and editing; independently protected GM content |
| `material-create` 148 | Create the requested material kind, then open the confirmed result |
| `catalog-entry` 162 | Item or skill definition, reading and editing by rights |
| `templates` 177 | Ordered base and virtual field lists, option and binding drafts |
| `formulas` 179 | Formula rows, expressions and parameters |
| `view-create` 181 | Name and format, handoff to presentation design |
| `view` 190 | Structure, properties, preview and separate saves |
| `view-assignments` 192 | Header and card assignments plus ordered sheet pages |
| `settings` 199 | Rename, guarded deletion and campaign exit |
| `calendar` 201 | Date navigation, setup, shifts, exact date and deadlines |
| `journal` 204 | Character context, filtered record collection or linked record; GM selection prompt |
| `journal-create` 215 | Create quest or promise in the permitted context |
| `journal-record` 217 | Record, participants, lifecycle and deadlines |
| `journal-statuses` 226 | Dispatcher fallback; actual status management opens from `CampaignNavigator:1016,1403` |
| `members` 228 | Membership and access table, candidate lookup, roles and grants |
| `export` 230 | File analysis and import choices despite the request name |

Additional entry paths: `../Home` → `../pages/Dashboard`, `../App` →
`Campaigns` including inline creation, and `PlayerWorkspace:35–61` →
`characters`, `calendar`, `reference`, `world`, `inventory`, `skills`,
`journal`. The first two use the player surface; the others mount section
consumers directly. `../ResourceLink` and the mode handoff resolve existing
objects, not independent detail Views.

## Modal and decision register

Each direct `ModalPortal` site is listed once. A site may serve multiple
tasks. Two are host adapters, not new content. The last column identifies
the responsibility to preserve, not a new layout or required result type.

| Source | Task | Boundary |
|---|---|---|
| `PlayerMaterialDetailFrame:36` | Mobile material/definition | Same body as desktop detail, mobile return |
| `WorkspaceDisplay:739` | Other linked mobile detail | Restore previous item or origin |
| `CatalogDefinitionDialog:12` | Definition create/read/edit | Same definition behavior outside modal |
| `CatalogAttributesDialog:415` | Attribute schema | Parent draft and schema save |
| `CatalogAttributesDialog:448` | Options | Apply to selected attribute only |
| `CatalogAttributeValuesEditor:178` | Definition choices | Apply typed values to one occurrence |
| `CatalogGroupsDialog:509` | Group configuration | Hierarchy and configuration save |
| `CatalogGroupMembersDialog:40` | Group membership | Selected IDs, including unavailable associations |
| `CatalogGroupMoveDialog:26` | Move group | Eligible parent or root; keep the field interaction |
| `CatalogGroupConditionDialog:34` | Group predicate | Return typed expression to group draft |
| `CatalogConditionEditor:322` | Comparison values | Update only the matching leaf |
| `Members:221` | Grant character access | Character and permission for a specific member |
| `Formulas:94` | New formula | Expression, parameters and create recovery |
| `TemplateFieldDialogs:39` | Field description | Exact text to base or virtual draft |
| `TemplateFieldDialogs:49` | Field options | Edit labels and keys |
| `TemplateFieldDialogs:67` | Field values | Choose from existing options |
| `TemplateFieldDialogs:106` | Formula bindings | Parameter-to-source assignments |
| `CreateCharacter:123` | New character | Optional source creature and creation identity |
| `CharacterSheet:1326` | Character editor | Metadata and description, separate write results |
| `CreateBestiaryCreature:41` | New creature | Creation and navigation to result |
| `BestiaryCreatureSheet:645` | Rename creature | Metadata only |
| `BestiaryCreatureSheet:658` | Numeric range | Bounds and reset, zero distinct from unset |
| `BestiaryGroups:267` | Pick item or skill | Existing searchable catalog, selected alternative only |
| `CharacterCatalogAddDialog:480` | Add owned entry | Search catalog, preview or permitted own definition; retain current flow |
| `CharacterCatalogEntryDialog:783` | Owned entry | Local attributes, chance and quantity, link to separate definition |
| `CharacterCatalogAttributes:174` | Local choices | Preserve occurrence and override identity |
| `Calendar:491` | Exact date | Calendar-specific date validation and revision |
| `Journal:778` | Add or replace participant | Name or character on the correct side |
| `JournalStatuses:288` | Edit status rows | Save, undo and reference constraints |
| `Views:81` | Create presentation | Return identity and surface |
| `PresentationEditor:326` | Component settings | Selected node draft, not publication |
| `HeroImportWizard:396` | Character import | Source, target, mapping, review and non-atomic results |
| `LegacyTemplateFieldImportWizard:247` | Template import | Selection, order and confirmed count |
| `LegacyCatalogImportWizard:193` | Catalog import | Definition selection, attribute mapping and outcomes |

Direct `ConfirmationDialog` sites:

| Source | Decision |
|---|---|
| `useConfirmation:45` | Shared pending decision used by multiple callers |
| `WorldMaterialDeletion:278`, `WorldMaterialSecrets:309` | Material or secret removal in the snapshot; separate secret deletion is excluded from the target Web UI |
| `CatalogDeletion:170`, `CharacterCatalogEntryDialog:865` | Definition versus owned entry removal |
| `CampaignSettings:193`, `Members:92`, `Members:173` | Campaign, character grant or membership removal |
| `Formulas:197`, `ViewDeletion:301` | Formula or presentation deletion |
| `CharacterDeletion:255`, `CharacterSheet:1352` | Character versus content deletion |
| `Calendar:431`, `Calendar:508` | Calendar deletion in two states |

## Evidence limits

The source still renders expandable browse groups (`CatalogSections:151–176`)
and offers secret deletion (`WorldMaterialSecrets:287–317`). These are
baseline facts, not target requirements. Static browse sections and clearing
the secret via update are explicit product decisions.

Relevant existing assertions include guarded navigation in `Workspace.test.tsx`,
coordinated partial saves in `WorldMaterialSave.test.tsx:114–123`, typed
choice application in `CatalogEditors.test.tsx:91–160`, draft cancellation
in `TemplateFieldDialogs.test.tsx:26–44` and occurrence identity in
`CharacterCatalog.test.tsx:163–201`. Source inspection does not establish a
passing run or visual parity. No runtime coverage is claimed.
