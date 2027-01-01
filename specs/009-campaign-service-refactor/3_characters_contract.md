# Stage 3 — Characters and game system HTTP contract

**Target for review · 2027-01-01.** Campaign Service through API Gateway. This contract describes the Stage 3 interface, not the currently deployed one.

## 1. Addresses and conventions

All paths are relative to `/api/campaigns/{campaignId}`. Campaign and user IDs are integers; preserve signed user IDs. Entity and entry IDs below are non-empty UUID strings in hyphenated form. A field key is a string, never a UUID selector.

| Symbol | Address |
|---|---|
| `C` | `/characters/{characterId}` |
| `B` | `/catalog/creatures/{creatureId}` |
| `T` | `/system/template` |
| `F` | `/system/formulas/{formulaId}` |
| `V` | `/system/views/{viewId}` |
| `P` | `/system/presentation` |

Use the authenticated Gateway. The service receives `X-Subject` from the Gateway, not from caller-controlled data. Use `application/json` with camelCase properties and the enum strings shown here except for PATCH and Markdown. Names are non-blank strings. Descriptions are strings and may be empty. PUT replaces the complete writable part. PATCH requires `application/merge-patch+json`: omitted properties stay unchanged, scalars replace, objects merge recursively, arrays replace in full and `null` removes only where allowed. A required property cannot be removed. A required array may be empty but not null. Reject duplicate properties and unknown or read-only input fields in typed objects. Native JSON parameters, binding names and dynamic key maps are not closed property sets.

An ordinary POST returns `201`, `Location` of the created entity and the same body as the full GET. `200 Metadata` means the list item, without `data` or `permissions`. `200 Data` means the resulting Data object directly. `204` has no body. No client revisions, operation IDs, version preconditions or replay for ordinary CRUD. The retained catalog operations, identified generation and bot response are explicitly distinguished below.

### Authority

* **GM:** global Admin, Group matching the campaign ID, or administrator member. Only GMs manage definitions, presentation, creatures, generation, character creation/deletion, default importance and assignments.
* **Definition reader:** GM or campaign member allowed by the effective `access.membersCanReadDefinitions`. Applies to template, formulas, views, presentation and resolve. Reading a character does not grant definition access or vice versa.
* **Character reader:** GM or directly assigned member. **Writer:** GM or assigned member with `canWrite: true`. Access to sheets, documents and values follows the character. A membership alone does not grant access. Creatures never appear in character selections.
* PAT columns use exact grants, in addition to the subject rules. `—` means not available with a PAT. `read`, `create`, `update`, `delete` use the `characters.` prefix in §2 and `system.` in §§5–6. Unregistered token operations are denied.

### Selection

All four list operations return `200` with an array of accessible Metadata. `search` matches a trimmed, nonempty literal case-insensitive substring in `name` or, where present, `description`. `importance` is an exact character-only filter. Combine filters with AND. `sort=name` (default) or `id`; `order=asc` (default) or `desc`; break name ties by ascending ID. `offset` is nonnegative, `limit` positive. Without pagination return the whole selection. With either parameter return `X-Total-Count` for the accessible filtered set before pagination, including for an empty page. Invalid options return `400`.

## 2. Characters

| Method | Path | Input | Success | PAT |
|---|---|---|---|---|
| GET | `/characters` | Selection | `200 CharacterMetadata[]` | read |
| POST | `/characters` | Creation Metadata | `201 Character` | create |
| GET | `/characters/settings` | — | `200 CharacterSettings` | — |
| PUT | `/characters/settings` | CharacterSettings | `200 CharacterSettings` | — |
| PATCH | `/characters/settings` | Settings patch | `200 CharacterSettings` | — |
| POST | `/characters/commands` | `createFromCreature` | `201 Character` | — |
| GET | `C` | — | `200 Character` | read |
| PUT | `C` | Writable Metadata | `200 CharacterMetadata` | update |
| PATCH | `C` | Metadata patch | `200 CharacterMetadata` | update |
| DELETE | `C` | — | `204` | delete |
| GET | `C/content` | — | `200` Markdown | read |
| PUT | `C/content` | Markdown | `204` | update for text, delete for clearing |
| PATCH | `C/fields` | Keyed changes | `204` | update for sets, delete for resets; both for mixed |
| GET | `C/sheet` | Optional `mode=raw` or `computed` | `200 RawSheet` or `ComputedSheet` | read |
| GET | `C/assignments` | — | `200 Assignment[]` | — |
| PUT | `C/assignments/{userId}` | `{"canWrite":true}` or `{"canWrite":false}` | `201` with `Location` on insert, `200` on replacement; Assignment in either case | — |
| DELETE | `C/assignments/{userId}` | — | `204` | — |
| POST | `C/commands` | Retained `SetSkillActive` | `200` activation result | update |
| GET | `C/computed-sheet` | Existing bot request | Existing bot response, §8 | read |

`CharacterMetadata` is `{id, campaignId, name, description, importance}`. `Character` adds `permissions` and `data`:

```json
{
  "id": "7328101b-c711-4cd7-bf8e-bb5304ee26a2",
  "campaignId": 15,
  "name": "Alrik",
  "description": "A scout from the north",
  "importance": "Secondary",
  "permissions": { "canWrite": true, "canManageAccess": false },
  "data": { "baseValues": [{ "key": "strength", "value": 15 }] }
}
```

* `id`, `campaignId` and effective permissions are read-only. Only a GM has `canManageAccess`. No `canRead`, separate permissions call or embedded assignments. Lists are scoped to assigned characters for non-GMs.
* POST requires non-blank `name`. `description` is a short string, default `""`; `importance` is `Background`, `Secondary` or `Key`, default from `CharacterSettings`. PUT requires all three writable fields. PATCH accepts any subset. Readers may GET; writers may edit Metadata, fields and Markdown. Only GMs create and delete.
* `CharacterSettings` is `{"defaultImportance":"Background"}` with the same enum. GMs and members read effective settings; only GMs write. The value in the example is not a fixed default. PUT requires the property. PATCH can change it. Changes affect subsequent creation, not existing characters.
* `Assignment` is `{userId, canWrite}` with a required boolean. The user must be a current member of this campaign. The collection contains explicit grants, not implicit GM access. Only GMs read or change it. Removing a member removes their assignments.
* `data.baseValues` is an ordered array of applicable, explicit `{key, value}` entries only, initially `[]`. No copied defaults, modifiers, type markers, virtual field definitions, overrides, rendered text or computed results. No character `/data` endpoint. The only write operation for these values is `PATCH C/fields`.

## 3. Shared document, value and sheet contracts

### Markdown

`GET` and `PUT` on `C/content` and `B/content` exchange raw `text/markdown; charset=utf-8`, not JSON. GET returns the exact text or `200` with an empty body if absent. A zero-byte PUT clears only the page. Other whitespace is content. No document DELETE, revision, path, GM companion or separate ID. A missing owner is not an empty document.

### Field changes

`PATCH C/fields` and `PATCH B/fields` address a logical map of the owner's explicit base field settings. The request is the map patch itself, not a merge into an array, and never an array of commands.

```json
{
  "strength": 15,
  "ready": false,
  "traits": [],
  "mana": null
}
```

Each property name is the exact current base field `key`. A non-null value sets the typed value; `null` removes the explicit setting and restores the current fallback. Resetting an already unset active field succeeds. Omission does nothing. `0`, `false`, `""` and `[]` are values, not resets. The empty object is a no-op (update grant). An invalid value, unknown key, virtual key, duplicate key or unauthorized part rejects the entire request. The only exception for an inactive key is clearing an existing unavailable creature rule in §4. No field key or field UUID occurs in a path or query parameter.

| `valueType` | Accepted value |
|---|---|
| `Integer` | Integral JSON number in signed 64-bit range |
| `Number` | Finite double-precision JSON number |
| `String` | JSON string, including empty |
| `Boolean` | JSON boolean |
| `SingleChoice` | One current option key |
| `MultiChoice` | Array of distinct current option keys, including `[]`; replace the whole selection |

### Character sheet

`GET C/sheet` without a mode is `mode=raw`. `RawSheet` contains `description` and `baseFields` in active template order. Each field is `{key, title, description, valueType, options, effectiveValue, isExplicit}`. `options` is the template option list. `isExplicit` indicates a compatible saved value, not whether the displayed number differs from the default. Otherwise `effectiveValue` is the current default. A single incompatible choice invalidates the entire saved selection. No virtual evaluation, modifier application or hidden values in raw mode.

`mode=computed` returns the same shape with effective base results after modifiers, plus `virtualFields` and `modifierResults`, always arrays. No expression text, private type markers or calculation revisions in either new mode.

* Virtual result: `{key, title, description, resultType, value, diagnostic}` in template order. `value` is a number on success or null on failure.
* Modifier result: `{sourceKind, sourceId, target, operation, value, diagnostic}`. `sourceKind` is `Skill`, `sourceId` is the character skill entry UUID, `target` is a field reference (§5), `operation` is `Add` or `Multiply`. The result is a number or null on failure.
* `diagnostic` is null on success, otherwise `{code, message}`. Preserve local calculation errors (`missing_formula`, `syntax_error`, `unknown_parameter`, `missing_input`, `unknown_reference`, `invalid_reference`, `cycle`, `dependency_error`, `type_error`, `arithmetic_error`). Return HTTP `200` with independent results. Missing required storage is not a formula diagnostic.

For the saved strength of 15 in §2 and the template and active skill example in §5, raw `effectiveValue` is 15. The computed response is:

```json
{
  "description": "A scout from the north",
  "baseFields": [
    {
      "key": "strength", "title": "Strength", "description": "",
      "valueType": "Integer", "options": [], "effectiveValue": 17, "isExplicit": true
    }
  ],
  "virtualFields": [
    {
      "key": "power", "title": "Power", "description": "",
      "resultType": "Number", "value": 34, "diagnostic": null
    }
  ],
  "modifierResults": [
    {
      "sourceKind": "Skill", "sourceId": "71378b8b-bcce-4a63-bde0-276b06c9f768",
      "target": { "kind": "Base", "fieldKey": "strength" },
      "operation": "Add", "value": 2, "diagnostic": null
    }
  ]
}
```

## 4. Bestiary and generation

All operations in this section require GM access and are unavailable with PATs. `CreatureMetadata` is `{id, campaignId, name, description}`. POST requires a non-blank name and accepts `description` (default `""`). PUT requires name and description. No importance, character assignments, character permissions or template selector.

| Method | Path | Input | Success |
|---|---|---|---|
| GET | `/catalog/creatures` | Selection | `200 CreatureMetadata[]` |
| POST | `/catalog/creatures` | Creation Metadata | `201 Creature` |
| GET | `B` | — | `200 Creature` |
| PUT | `B` | Writable Metadata | `200 CreatureMetadata` |
| PATCH | `B` | Metadata patch | `200 CreatureMetadata` |
| DELETE | `B` | — | `204` |
| GET | `B/content` | — | `200` Markdown |
| PUT | `B/content` | Markdown | `204` |
| PATCH | `B/fields` | Keyed changes including ranges | `204` |
| GET | `B/sheet` | — | `200 CreatureSheet` |

`Creature` adds `data: {baseValues, baseRanges}` to Metadata. Both are ordered lists, initially `[]`. Fixed entries have the same `{key, value}` shape as characters. Range entries are `{key, min, max}`. The sheet, not a computed character response, exposes compatibility and unavailable rules. No `B/data` writes.

```json
{
  "strength": 15,
  "health": { "range": { "min": 20, "max": 40 } },
  "mana": null
}
```

For Integer and Number fields the resulting range must have two bounds of the field's type with `min <= max`. A new range requires both bounds. An existing range allows a patch of one bound while retaining the other. Fixed and range are mutually exclusive. Setting either replaces the other. Top-level field `null` clears either; a null bound does not. A range is a rule, never a rolled value on read.

`CreatureSheet` extends `RawSheet`: each active base field adds `rule` (null, `{value}` or `{range:{min,max}}`) and `ruleStatus` (`unset`, `compatible`, `incompatible`). Only compatible fixed values are explicit. Ranges and incompatible rules display the fallback. `unavailableRules` is an ordered array of `{key, rule}` for saved rules without a current base field, fixed values first, then ranges in their stored orders. Use the returned `key` with `null` on the same `B/fields` route to clear just that rule, even if the key now names a virtual field. A non-null write to an unavailable rule is invalid.

### Generation

`POST /characters/commands`:

```json
{
  "command": "createFromCreature",
  "creatureId": "580ae25c-00fb-47be-8f8c-f5cff65466a4",
  "name": "Grey Wolf",
  "importance": "Secondary",
  "requestId": "6a186262-3026-45f0-9140-6c094c754cab"
}
```

`command`, same-campaign `creatureId` and non-blank `name` are required. Optional `importance` follows ordinary creation. Optional `requestId` is a non-empty UUID for an explicitly replayable generation, not a character ID. A matching completed request with that ID within retention returns the original `201`, creation body and `Location` without rerolling or changing the character. A new ID requests a new generation. Without an ID each submission is independent. Different accepted input under the same retained identity conflicts. No other new operation takes a request ID.

The created character has its own ID, resolved initial values, short description, independent Markdown if present, and selected item and skill instances available through the usual character routes. No persistent synchronization link.

### Reparented choices

The following 15 method/path pairs replace the former Bestiary choice addresses. `K` expands to `items` and `skills`. Retain the [choice and group payloads, revisions, success and error semantics](../../apps/backend/campaign-service/docs/bestiary.md#authored-items-and-skills). `Location` uses the new parent. These are choices, not live character inventory entries.

| Method | Path |
|---|---|
| GET, POST | `B/{K}` |
| GET, DELETE | `B/{K}/{entryId}` |
| PUT | `B/{K}/{entryId}/chance` |
| PUT | `B/items/{entryId}/quantity` |
| GET | `B/{K}/groups/configuration` |
| PUT | `B/{K}/groups` |

## 5. Template and formulas

Reads require definition access; writes require GM access.

| Method | Path | Input | Success | PAT |
|---|---|---|---|---|
| GET | `T` | — | `200 Template` | read |
| PUT | `T` | Name and description | `200 TemplateMetadata` | update |
| PATCH | `T` | Metadata patch | `200 TemplateMetadata` | update |
| PUT | `T/data` | TemplateData | `200 TemplateData` | update |
| PATCH | `T/data` | Data patch | `200 TemplateData` | update |
| GET | `/system/formulas` | Selection | `200 FormulaMetadata[]` | read |
| POST | `/system/formulas` | `{name, data: FormulaData}` | `201 Formula` | create |
| GET | `F` | — | `200 Formula` | read |
| PUT | `F` | `{name}` | `200 FormulaMetadata` | update |
| PATCH | `F` | Metadata patch | `200 FormulaMetadata` | update |
| DELETE | `F` | — | `204` | delete |
| PUT | `F/data` | FormulaData | `200 FormulaData` | update |
| PATCH | `F/data` | Data patch | `200 FormulaData` | update |

`TemplateMetadata` is `{campaignId, name, description}`. `Template` adds `data: {baseFields, virtualFields}`. Both arrays are required on PUT, initially empty. A patch can replace either list without resubmitting the other. There is one template per campaign, no template ID, creation or deletion operation.

```json
{
  "campaignId": 15,
  "name": "Frontier",
  "description": "",
  "data": {
    "baseFields": [
      {
        "key": "strength", "title": "Strength", "description": "",
        "valueType": "Integer", "value": 10, "options": []
      }
    ],
    "virtualFields": [
      {
        "key": "power", "title": "Power", "description": "",
        "resultType": "Number", "formulaId": "efc14798-1947-4616-b616-4e9706dbada1",
        "bindings": {
          "score": { "kind": "Base", "fieldKey": "strength" },
          "factor": { "kind": "Constant", "value": 2 }
        }
      }
    ]
  }
}
```

All shown field properties are required. `key` is non-blank and unique by exact case-sensitive comparison across **both** lists. The key identifies a field; `title` and `description` are editable strings. Order is array order. A different key denotes a different field, not a rename. Do not send `id`, `fieldId`, `typeRevision` or an index as identity.

* Base `value` is a compatible default (§3). `options` is an ordered array of `{optionKey, title}`, unique non-blank keys, empty for non-choice fields.
* Virtual `resultType` is `Integer` or `Number`. `formulaId` identifies an existing campaign formula. `bindings` maps exact parameter names to `{"kind":"Base","fieldKey":"strength"}`, `{"kind":"Virtual","fieldKey":"power"}` or `{"kind":"Constant","value":2}`. A constant is a finite number. A field reference has no `value`; a constant has no `fieldKey`. Kind states the expected source type, not a second key namespace.
* Validate new and changed bindings against the proposed template, including fields defined in the same submission. All used parameters must be bound, all supplied names declared and all new references valid. Cycles are calculation diagnostics. Removing a field does not require the caller to update consumers first. A previously valid reference may remain unchanged when its target disappears, including in a resubmitted list. It does not resolve to a field of another kind.
* `FormulaMetadata` is `{id, campaignId, name}`; `Formula` adds `data: {expression, parameters}`. Names are non-blank. Creation requires valid Data, not an empty expression or a second publication step. PUT Data requires both properties. `expression` is non-blank NCalc syntax; `parameters` is an ordered array of unique non-blank case-sensitive strings including every parameter used, possibly empty. Example: `{"expression":"score * factor","parameters":["score","factor"]}`. Validation does not evaluate the formula.

### Skill reference contract

Keep the [skill definition](../../apps/backend/campaign-service/docs/catalog.md#definitions-and-publication) and [character skill](../../apps/backend/campaign-service/docs/character-catalog.md#skill-activation) addresses, grants, outer payloads and local revision rules. In **every** accepted or returned `skillActivation.modifiers` entry, including inline skill creation, replace field UUID references with the §5 reference shape in `target` and `bindings`.

```json
{
  "target": { "kind": "Base", "fieldKey": "strength" },
  "operation": "Add",
  "formulaId": "efc14798-1947-4616-b616-4e9706dbada1",
  "bindings": {
    "score": { "kind": "Constant", "value": 1 },
    "factor": { "kind": "Constant", "value": 2 }
  }
}
```

Targets are numeric base or virtual fields, never constants. Bindings may include constants. `C/commands` still accepts `{command:"SetSkillActive", skillEntryId, active, expectedContentRevision}` and returns `{skillEntryId, isActive, localContentRevision}`. No modifier CRUD. This retained action is distinct from the collection's generation command.

## 6. Layout views and presentation

Reads require definition access; writes require GM access.

| Method | Path | Input | Success | PAT |
|---|---|---|---|---|
| GET | `/system/views` | Selection | `200 ViewMetadata[]` | read |
| POST | `/system/views` | `{name}` | `201 View` | create |
| GET | `V` | — | `200 View` | read |
| PUT | `V` | `{name}` | `200 ViewMetadata` | update |
| PATCH | `V` | Metadata patch | `200 ViewMetadata` | update |
| DELETE | `V` | — | `204` | delete |
| PUT | `V/data` | ViewData | `200 ViewData` | update |
| PATCH | `V/data` | Data patch | `200 ViewData` | update |
| GET | `P` | — | `200 Presentation` | — |
| PUT | `P` | Presentation | `200 Presentation` | — |
| PATCH | `P` | Presentation patch | `200 Presentation` | — |
| GET | `P/resolve` | Required `contextKey` query string | `200 {contextKey, view, contextParams}` | — |

`ViewMetadata` is `{id, campaignId, name}` with a non-blank name. `View` adds `data: {roots}`. Initial `roots` is `[]`. Every node is `{kind:"layout", nodeKey, title, params, children}`. `nodeKey` is non-blank and unique across the tree, `title` a string, `params` any native JSON value including null, and `children` an ordered array of nodes. All five properties are required. No Widget node, separate `sources` or format contract. Known field references inside client parameters use `fieldKey` rather than `fieldId`. The service does not interpret parameter semantics.

`Presentation` contains two required maps, both initially empty:

```json
{
  "defaults": { "page_1": "60cb45f1-d928-453c-8a57-37303bf8c703" },
  "contextParams": { "page_1": { "title": "Stats", "order": 1 } }
}
```

Context keys are nonempty, exact, extensible strings. Each default selects an existing view in this campaign. Values in `contextParams` may be any JSON, including parameters without a default. PUT preserves explicit JSON nulls; in a merge patch a null map entry removes that entry. Clearing a default alone preserves parameters. Resolve returns the selected full `View` and the selected parameter value or null; no rendering, sheet data or implicit assignment. Encode context keys as query values, not path segments.

## 7. Failures

Return `application/problem+json` with `status`, `title`, `code` and safe `detail` where applicable. Do not parse error prose. Keep Gateway authentication and upstream error semantics distinct from domain validation.

| Status | Meaning |
|---|---|
| `400` | Malformed request or unknown property (`invalid_request`), duplicate property (`duplicate_field`), unknown field (`unknown_field`), duplicate key (`duplicate_field_key`), invalid value/range (`invalid_value`, `invalid_range`), invalid formula, binding, reference, view, context or mode (`invalid_formula`, `invalid_binding`, `invalid_reference`, `invalid_view`, `invalid_context_key`, `invalid_mode`). |
| `401` | Missing authentication. |
| `403` | Forbidden scoped operation, denied definition access, unassigned member requesting a character in their campaign, or insufficient write/admin rights. Preserve the existing assignment denial for character operations. |
| `404` | Missing resource, hidden campaign, cross-campaign reference on lookup, or `view_not_configured` for an unmapped context. |
| `409` | `formula_in_use` for a template or skill definition reference; `view_in_use` for an assigned view; identified generation conflict (`already_published` or `content_already_prepared`). No partial mutation on domain rejection. |
| `500`, `503` | Unexpected failure, required dependency unavailable, required content missing or write outcome unconfirmed. Never report defaults or successful creation instead. Preserve retained command errors, including `publication_outcome_unknown` with the available request/resource identities. |

## 8. Compatibility boundary

`GET C/computed-sheet` alone retains the [existing bot representation](../../apps/backend/campaign-service/docs/formulas.md#computed-sheet), including its access, errors, description, field identities and types, `contentRevision`, `templateContentRevision`, `formulaContentRevisions`, type markers, results and diagnostics. The calculation uses the same current template and modifiers as `mode=computed`. Removed per-character definitions and overrides are not evaluated even for bots. No other new operation exposes legacy field IDs or requires legacy revisions.

Remove the old `/bestiary` and campaign-root `/presentation` branches, character `/permissions`, `/description`, `/custom-virtual-fields`, `/virtual-overrides` and descendants, all `/base-values/{fieldId}` paths, document DELETE, template `/content` and `/virtual-fields`, formula and view `/content`, and view `/sources`. No `/fields/{key}`, `/fields/{id}`, individual value PUT/DELETE or parallel aliases. Unlisted catalog operations keep their current contracts except for the field reference change in §5.
