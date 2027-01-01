# Campaign Service: refactor the service and its public contract

**Status:** Approved baseline (2026-12-29) · Stage 3 decisions recorded 2027-01-01 · **Change:** Enhancement with breaking API and storage changes

## Purpose and scope

An API client should be able to list a campaign's objects, open one, change one part and read its document without knowing how the service stores them. An administrator should be able to update the containers without running a separate data conversion. Existing campaigns, relationships and effective access must survive the transition.

Keep one deployable Campaign Service. Organize it as five internal .NET projects with inward dependencies. Implement common actions once, from the public contract through the shared behavior, while retaining independent identities and domain rules. Include the Gateway and affected client contracts in the transition. Do not redesign unrelated screens, authentication or deployment infrastructure.

The current [API index](../../apps/backend/campaign-service/docs/README.md), [campaign operations](../../apps/backend/campaign-service/docs/campaigns.md), [permissions](../../apps/backend/campaign-service/docs/permissions.md), [character operations](../../apps/backend/campaign-service/docs/characters.md) and [Gateway contract](../../apps/backend/campaign-service/docs/gateway.md) describe the starting point, not the target.

Stage 1 covers campaigns, membership, settings, the campaign calendar and the journal. Calendar and journal share a game-date value, not a lifecycle. Stage 2 covers world and system materials. Stage 3 covers characters and the game system, including the Bestiary, generation, skill modifier references and saved layouts. Catalog and inventory redesign remains separate. An absent later stage does not authorize removal of existing behavior, loss of data or release of a partially converted installation.

## User and API scenarios

### S1. Create and open a campaign

* A signed-in user submits only a non-blank name. The campaign, its initial administrator membership for that user and a singleton template named after the campaign are created together or not at all. The response identifies the new campaign. No client operation ID, administrator ID or follow-up creation lookup is needed.
* A global administrator uses the same input but creates a campaign without members and can grant access afterward. A group cannot create campaigns. A matching group has administrative access only to its own campaign.
* A user lists their campaigns, a global administrator lists all, and a group cannot enumerate campaigns. Each list item contains only ID and name. Opening a campaign adds the caller's effective write and access-management permissions, not members, settings or subordinate resources.
* An administrator can rename the campaign without renaming its template. A non-member cannot discover the campaign through the list or by ID. An ordinary member can read it but cannot administer it.

### S2. Manage access and settings

* A campaign administrator lists memberships, adds a user or changes a role by user ID. Replacing the same membership never creates a duplicate. Members cannot enumerate or manage memberships.
* Removing a member also removes their assignments in that campaign, even if they still have characters assigned. Keep the account, characters, authored objects, historical authorship and other campaigns intact.
* Removing or demoting the last administrator member fails without changing membership or assignments. Concurrent changes must not bypass this rule. Global and group privileges do not count as memberships. This rule does not prevent creation without members by a global administrator, migration of an existing campaign without administrators, or campaign deletion.
* Members read effective campaign settings; only administrators change them. Changing member access to system definitions in one campaign affects that campaign only. Reading defaults does not require saving them first. Character defaults and catalog settings belong to their own scopes.

### S2a. Use the campaign calendar without losing journal deadlines

* Members read the calendar independently of the campaign card. Administrators can set the current game date and shift it by a number of days. Calculations use the campaign's own rules.
* Campaign, calendar and journal migrate in one step. Preserve calendar rules, current date and calculated dates. A campaign without a calendar remains without one.
* A game date contains year, month and day. A journal entry owns its deadline. Changing or removing the calendar neither requires scanning the journal nor rewrites, deletes or blocks on its dates. A record whose date cannot be interpreted remains readable and editable. Preserve original date values and any historical deadline text.

### S2b. Manage journal entries as campaign content

* A user with access can list visible records, open an individual record and edit its Metadata and Data independently within their rights. A description is Data. Changing it does not replace participants, deadline or completion state.
* Quests and promises differ only by `kind` and the labels the client displays for the two sides. They share one record model, permissions and lifecycle. A manager can close and reopen either kind by changing `closed` alone. Closed records remain readable and filterable.
* Each participant belongs to `first` or `second`. Either side can be empty. An administrator can create a record with no participants. A player creating a record must include at least one character they can write. A player must not discover inaccessible records through lists, counts or deadline queries.
* Readers can see which player created an entry. GM entries do not identify an individual GM.
* Preserve kind, authorship, sides, participant order, character links, free-text names and the exact `Closed` value on conversion. Omit configurable statuses from this scope. Retain the old status definitions and selections only in the preserved source; never infer completion from them.
* The journal can interpret dates using campaign calendar rules and supply entries for a month. The calendar has no journal dependency. Removing the entire campaign removes both resources under the campaign deletion rules.

### S2c. Organize world and system materials

* Replace the fixed categories in the [current material interface](../../apps/backend/campaign-service/docs/world-content.md) with two independent collections per campaign. An administrator can manage materials in either collection, assign one local type or none, and use free-form tags. A reader can search titles, descriptions and tags and filter by type and tag without loading Markdown.
* A campaign starts with lore, organization and location as world types and rule as a system type. An administrator can customize each ordered list independently. Renaming or reordering a type preserves the selected materials. Removing a referenced type fails without changing the list or those selections.
* A GM-only material is not a draft. Making it public grants campaign members access to its Metadata and main document, never to its GM text. Restricting it again hides it from members, including search results and counts. Editing either document preserves the other document and visibility.
* Conversion preserves identities, ownership, classification, tags, visibility and both documents. Removing a live material or campaign must not delete the retained source or block on its archived links.

### S3. Read and edit an entity without resubmitting unrelated parts

* Lists contain accessible Metadata only. Apply access, filters and search before stable sorting and optional pagination. A paginated count never includes inaccessible objects.
* Opening an entity returns its Metadata and supported Data. An entity with no stored Data yet exposes its initial values. Unsupported parts are absent. An unavailable store must not be mistaken for an empty one.
* Creating an ordinary entity requires writable Metadata only. Replacing one part does not rewrite other parts. A partial edit preserves omitted values, including explicit zero, false, empty strings and arrays. Concurrent edits to different fields survive. For the same value the last successful write wins unless a specific domain rule requires an atomic operation.
* Clients do not supply revisions or version preconditions for ordinary CRUD. Removing infrastructure counters must not change domain behavior, such as whether an old character value is compatible with a changed template field.
* Readers obtain Markdown separately. Missing text on an existing accessible owner reads as empty text. An empty write clears it without deleting the owner. Public text and restricted GM text have independent access. Changing a characteristic must not invalidate an otherwise valid document edit.
* Additional resources must express an actual domain need. Raw and calculated character sheets are representations of a sheet, not separate stored characters. Existing domain calculations must remain consistent across consumers.

### S4. Configure shared values and use relationships

* Editing a named option through its owning scope does not require an independent resource lifecycle. Renaming an option keeps its scoped key or existing ID and all selections. Removing an option in use is rejected with a conflict and usage count unless an approved domain rule specifies an alternative.
* A character's item instance has its own identity and values. Editing it does not change the catalog definition. A simple assignment, in contrast, is identified by its two participants. Distinguish both from a reference to a configured value.

### S5. Delete an entity or a whole campaign

* Authorize the operation and enforce the agreed relationship rules before destructive changes. A rejected operation leaves owned data intact. A successful deletion removes the entity and its required relationships in one client operation.
* Deleting a campaign removes its owned objects and links without requiring manual deletion of children. Other campaigns and user accounts remain unaffected.
* Once SQL deletion commits, the resource is inaccessible even if physical cleanup fails. Attempt cleanup of owned files and documents without promising a retry or guaranteed erasure. Never apply this weaker guarantee to migration or an edit of a live document.

### S6. Upgrade directly from the pre-refactor installation through Docker Compose

* An administrator running the last pre-refactor version installs the final images once. During that startup the final Campaign Service executes **all migrations delivered throughout the refactor**, in dependency order, before serving requests. No intermediate image, manual script, extra service or connection change is required. A clean installation initializes the target without importing sample data.
* Verify identity, values, links, access, settings and file contents, not counts alone. Preserve the source until a separate cleanup decision. Never silently discard an unmatched object or overwrite GM text with public text.
* Each migration records success separately after verification. A restart skips completed migrations, resumes at the first unfinished one and runs the remaining migrations without duplication. A completed conversion never replays over later edits. Unknown or inaccessible storage cannot be treated as empty. A failed conversion reports the cause and does not expose a partially migrated API.

### S6a. Inspect working results during development

* Each completed domain stage runs through Compose in development. Its real API exposes the converted domain; areas not yet converted remain usable through their existing implementation. These builds are not production releases.
* At each domain boundary, verify both the new migration and the complete ordered chain shipped in that build against a fresh copy of the pre-refactor MySQL, MongoDB and files. Also verify continuation from the preceding development state and restart without reapplying completed work.
* Starting with the same source, a direct conversion and successive stage conversions must preserve the same domain values, identities, access, links and documents. The final image must demonstrate the direct path independently of any intermediate build or data it prepared.

### S7. Keep consumers working through the contract change

Gateway must expose the new service methods and paths with verified identity, token restrictions and unchanged request and response semantics. Coordinate affected Web, BFF and MCP consumers with each contract change. Bots can keep requesting `GET /api/campaigns/{campaignId}/characters/{characterId}/computed-sheet` with the same access and error behavior. They receive the same calculated sheet as other readers and can resolve numeric base and successful virtual results by key. Neither response exposes field UUIDs, type markers or revisions.

## Stage 3 — Characters and game system

These scenarios extend S1–S7. Preserve existing game mechanics except for the explicit changes below. They supersede the corresponding [template](../../apps/backend/campaign-service/docs/templates.md), [character](../../apps/backend/campaign-service/docs/characters.md), [calculation](../../apps/backend/campaign-service/docs/formulas.md), [Bestiary](../../apps/backend/campaign-service/docs/bestiary.md) and [presentation](../../apps/backend/campaign-service/docs/views.md) behavior at the Stage 3 boundary.

### S8. Define the campaign's characteristics once

* The campaign's single template is its ordered base and virtual field definitions. An administrator can rename the template, edit either list independently, or replace both together. Do not introduce a field catalog, per-character template selection or per-field CRUD.
* A field's only identity is its stable, case-sensitive `key`, unique across both lists in the campaign. A title edit or reorder does not change it. Values, ranges, formula inputs, modifier targets and inputs, sheet results and known layout references use keys. A formula is still an independent resource.
* Removing a field changes the template alone. Never enumerate, validate, rewrite or detach characters, creatures, skills or layouts on removal, synchronously or in a deferred job. An absent field contributes no character value; unresolved references have their normal missing-input behavior. A GM can still inspect and clear an unavailable creature rule.
* Reusing the same key addresses the same logical field. Resolve existing data when needed against the current definition. A compatible value can apply again. Do not allocate a new identity on reinsertion. A genuine type change and return must still not resurrect an older incompatible value.

### S9. Manage a character, access and individual values

* A GM can configure default importance, create a character, grant a campaign member read or write access, revoke it, and delete the character. Members see only assigned characters. Write access does not confer assignment management or deletion. A list includes short descriptions and no sheet reads are needed to display them.
* A writer edits a card, Markdown page and values independently. Opening the character exposes its own applicable values, not copied defaults, computed values, Markdown or assignment lists. An empty character follows changes to the template until the writer supplies a compatible value.
* One key-based patch sets or clears one or many values. Omitted keys stay untouched, `null` resets a value, and zero, false, empty strings and empty selections are explicit values of their respective types. A bad key or value rejects the whole change. Independent writes to different keys survive. There is no second write path by field ID or by replacing the value list.
* On deletion, remove the character's assignments and owned inventory, keep shared definitions, and retain the character's last name, position and side in journal entries. Do not alter another character or its page.

### S10. Read a sheet and apply modifiers

* A reader can request effective base fields without calculation (the default) or a calculated sheet with virtual fields, modifier results and diagnostics. Both start with the same compatible values and fallback rules. Reads do not save results. Failure of one calculation does not prevent independent results.
* Only the template defines virtual fields. **Remove** character-specific virtual definitions and virtual formula overrides from editing, reading, calculation and live dependency checks. This deliberately removes results and can change dependent values. Do not replace these features with frozen results, template fields or synthetic modifiers.
* Preserve [skill activation](../../apps/backend/campaign-service/docs/character-catalog.md#skill-activation). A configured modifier belongs to the skill definition; an applied modifier belongs to a character skill instance. Activation captures the current formula and bindings. Later formula edits must not recapture existing snapshots. Deactivation removes the effect, not the character's saved value. A formula referenced by a template virtual field or a skill definition cannot be deleted.
* Example: with template strength 10, saved strength 15 and an active +2, the character's own value, raw value and computed value are 15, 15 and 17. After reset they are absent, 10 and 12; after deactivation the computed value is 10.

### S11. Author a creature and generate an independent character

* Preserve the [Bestiary scenarios](../004-campaign-bestiary/spec.md) with the Stage 3 identity, editing, document and deletion rules. Only administrators access creatures and generate characters. A creature is never an assignable character. Both use the same fixed-value, fallback and document operations.
* A GM can set a fixed value, supply a numeric range instead, or clear the rule. Opening a creature shows authored rules and compatibility, never a roll. The GM can configure guaranteed choices, chances and weighted alternatives for items and skills.
* Generation resolves compatible rules and choices once, creates ordinary independent character and inventory records, and copies the description and Markdown without synchronizing future edits. Unset or incompatible rules do not become explicit values. Repeating an identified, completed generation within retention does not reroll, duplicate the character or overwrite later edits.

### S12. Save and assign a layout

* A GM can maintain an ordered tree of Layout nodes and separately assign a saved view to a context, including a tab, header or card. Saving a view alone does not change assignments. Preserve the [separate assignment action](../001-assign-saved-view/spec.md), context parameters, page order and user-defined contexts. Reject deletion of an assigned view until it is unassigned.
* The service preserves native parameters and returns the selected layout without rendering, scanning for field sources or calculating a character. Clients use the sheet. Retire Widget authoring and source projection. Account for existing widgets during conversion, including formats that cannot be interpreted.

### S13. Upgrade without losing retained behavior

* Apply S6 and S6a to all Stage 3 owners together, including character and creature Markdown, assignments, inventory links, both forms of skill modifiers, field references and layout assignments. Preserve original sources. Never resolve a reference by title, array index or a field from another campaign.
* Account separately for the approved removal in S10. Compare surviving data and recalculate expected results **without** the removed inputs, retaining actual applied snapshots. A missing modifier, unexplained result change, lost layout parameter or unresolved identity conversion is not an allowed difference.
* Existing catalogs, inventory, journal, membership and prior-stage resources remain usable. Coordinate the breaking client transition in S7. Do not declare compatibility with external bots from a matching URL, data copy or build alone.

## Completion and limits

Completion requires the approved scenarios to work through the public contract, migration evidence for the supported source and empty install, compatible affected consumers, required technical checks and documentation of verified behavior. The first planned stages are not the entire refactor. Do not declare the service migrated until all affected source data and consumers are accounted for.

The cumulative chain supports one production source, not arbitrary historical releases. No manual migration workflow, guaranteed deletion worker, additional deployable service or blanket compatibility layer is part of this change. Stage 1 covers the [campaign contract and migration](1_plan.md) and the [calendar and journal contract](1_calendar_journal_contract.md). Stage 2 covers the [material architecture and migration](2_plan.md) and [shared material contract](2_materials_contract.md). Stage 3 covers the [technical plan](3_plan.md), [HTTP contract](3_characters_contract.md) and [conversion and verification specification](3_migration.md). Full catalog and inventory migration and the coordinated production switch remain outside these stages.
