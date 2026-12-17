# Bestiary HTTP Contract

## Addressing and access

- Collection: `/api/campaigns/{campaignId}/bestiary`. `{id}` below is the creature's own ID. A creature is not addressable through ordinary character routes. A generated character has a different ID under `/api/campaigns/{campaignId}/characters/{characterId}`. There is no paired preset ID.
- Bestiary routes require an authenticated Campaign session and campaign-admin access. No PAT access. Campaign scope and resource visibility follow [character access](../../apps/backend/campaign-service/docs/characters.md).
- `campaignId` is a positive int32. IDs are non-empty GUID strings. Revisions and integer values are JSON number tokens; revision query parameters use decimal integer notation. Bodies are JSON unless specified otherwise. Array properties in responses are present even when empty.

## Metadata

Paths below are relative to the Bestiary collection. `Creature` is `{id, campaignId, name, metadataRevision}`. `name` is non-blank; `metadataRevision` starts at `1`. A name update advances `metadataRevision`; neither Markdown nor field or catalog authoring advances it.

| Method and suffix | Request | Success |
|---|---|---|
| `GET` collection | — | `200 Creature[]` |
| `POST` collection | `{requestId, name}` | `201 Creature`; `Location` points to `/{id}` under the Bestiary collection |
| `GET /{id}` | — | `200 Creature` |
| `PUT /{id}` | `{name, expectedRevision}` | `200 Creature` |
| `DELETE /{id}` | Query: `expectedRevision` | `204`, no body |

Metadata PUT and DELETE compare `expectedRevision` with `metadataRevision`, as on ordinary character metadata. No route replaces metadata and the whole sheet or rule set together.

## Markdown and fields

The [ordinary character content and sheet contracts](../../apps/backend/campaign-service/docs/characters.md) apply under `/{id}` with the extensions below. `contentRevision` starts at `1`, is shared by Markdown and field changes, and is independent of `metadataRevision`. `templateContentRevision` belongs to the campaign template. It is not a creature revision.

| Method and suffix | Request | Success |
|---|---|---|
| `GET /{id}/content` | — | `200 {body, contentRevision}` |
| `PUT /{id}/content` | `{body, expectedRevision}`; non-blank Markdown | `200 {body, contentRevision}` |
| `DELETE /{id}/content` | Query: `expectedRevision` | `200 {body: null, contentRevision}` |
| `GET /{id}/sheet` | — | `200 CreatureSheet` |
| `PUT /{id}/base-values/{fieldId}` | `{expectedRevision, value}` or `{expectedRevision, range: {min, max}}` | `200 CreatureSheet` |
| `DELETE /{id}/base-values/{fieldId}` | Query: `expectedRevision` | `200 CreatureSheet` |

`body: null` denotes an absent page. A valid deletion of an already absent page or an already unset active field leaves `contentRevision` unchanged. Field PUT requires an active field; DELETE also accepts a retained rule for an inactive field. A field that is neither active nor represented by a retained rule returns `404`.

`CreatureSheet` extends the ordinary sheet response (`contentRevision`, `templateContentRevision`, `description`, `baseFields`). The active fields stay in template order. Each field adds `rule` (`null`, `{value}`, or `{range:{min,max}}`) and `ruleStatus` (`unset`, `compatible`, or `incompatible`). The envelope adds `unavailableRules: [{fieldId, rule}]` for retained rules for inactive fields. `effectiveValue` and `isExplicit` retain their ordinary meaning: only a compatible fixed value is explicit; a range or incompatible rule shows the ordinary template fallback, not a roll.

`value` uses ordinary native types and choice keys. A range is valid only for `Integer` (signed int64 bounds) or `Number` (finite numeric bounds); `min <= max`. The two write forms are mutually exclusive. PUT replaces any previous fixed value or range for that field; DELETE clears either form.

## Items and skills

`{kind}` is `items` or `skills`. `entryId` identifies an authored choice, not a catalog definition or a generated instance. The [ordinary entry contract](../../apps/backend/campaign-service/docs/character-catalog.md) supplies the shapes of `record` and `definition`, same-campaign lookup, and quantity rules.

`Choice` is `{record, definition, definitionDescription, effectiveAttributes, definitionContentRevision, chance}`. The `record.characterId` is the creature ID. Effective attributes come from the definition; no local overrides, local revision, or activation state are part of this response. Skills have `record.quantity: null`. Each individual choice has its own `record.metadataRevision`, initially `1`.

| Method and suffix | Request | Success |
|---|---|---|
| `GET /{id}/{kind}` | — | `200 Choice[]` |
| `POST /{id}/{kind}` | Ordinary add body `{requestId, catalogEntryId, quantity?, attributes}` with `attributes: []`; optional `chance` | `201 {requestId, entry: Choice}`; `Location` points to the choice |
| `GET /{id}/{kind}/{entryId}` | — | `200 Choice` |
| `PUT /{id}/items/{entryId}/quantity` | `{quantity, expectedRevision}` | `200 Choice` |
| `PUT /{id}/{kind}/{entryId}/chance` | `{chance, expectedRevision}` | `200 Choice` |
| `DELETE /{id}/{kind}/{entryId}` | Query: `expectedRevision` | `204`, no body |
| `GET /{id}/{kind}/groups/configuration` | — | `200 GroupConfiguration` |
| `PUT /{id}/{kind}/groups` | `{expectedRevision, groups: Group[]}` | `200 GroupConfiguration` |

`chance` is `null` (guaranteed) or a number in `[0,1]`. Omitting it on POST stores `null`. Individual adds produce separate authored choices, including for stackable definitions; ordinary stacking applies to the selected quantities when generating. Quantity and chance updates compare and advance only the choice's `metadataRevision`. Deleting a choice does not delete its definition.

`GroupConfiguration` is `{contentRevision, groups: Group[]}`. Each kind has a separate group configuration. A missing configuration reads as `{contentRevision:0, groups:[]}`. PUT replaces that kind's group list, compares `expectedRevision` against that configuration's `contentRevision`, and advances only that revision. Group and alternative array order is preserved.

`Group` is `{chance?: number | null, alternatives: Alternative[]}` on input and `{chance: number | null, alternatives: Alternative[]}` on output. An item `Alternative` is `{catalogEntryId, weight, quantity?: decimal | null}` on input and `{catalogEntryId, weight, quantity: decimal | null}` on output. A skill `Alternative` is `{catalogEntryId, weight}`. `weight` is a positive int32. Each group has at least one alternative; an alternative's kind is set by the path and it has no separate chance. Omitted nullable values return as `null`. Quantity rules are the same as for individual choices. Reads return authored choices without rolling. After catalog deletion, the removed definition is absent from both individual choices and group alternatives; empty groups are removed.

## Generation

`POST /commands` accepts `{command: "CreateCharacterFromCreature", creatureId, requestId, name, importance?}`. `creatureId` is the source creature's ID in this campaign's Bestiary. Name and importance follow the [ordinary character creation contract](../../apps/backend/campaign-service/docs/characters.md). The response is `201` with the ordinary `CharacterMetadataDto` (`id`, `campaignId`, `name`, `importance`, `metadataRevision`) and `Location: /api/campaigns/{campaignId}/characters/{characterId}`. That character has the initialized sheet, independent Markdown if present, and selected item and skill instances available through its ordinary endpoints. There is no `POST /{id}/characters` under the Bestiary collection.

## Errors and replay

Use the ordinary Campaign Service `application/problem+json` shape (`status`, `code`, `title`, optional `detail` and validation `errors`). Common authorization, visibility, validation, and dependency errors retain their ordinary meanings. Stale metadata and individual choice writes return `409 revision_conflict`; stale Markdown, fields, and group configuration writes return `409 content_revision_conflict`. A stale write does not change the targeted resource.

Creation of a creature, addition of an individual choice, and generation use the ordinary request-ID replay rules: replay the original completed response within retention for the same verified caller, campaign, operation, scoped resource, request ID, and accepted input. For generation, the command is campaign-scoped and `creatureId` is part of the accepted input, not a separate request-ID scope. A replay does not reroll or overwrite a generated character. In-progress requests return `409 content_already_prepared`; reusing the request ID for different accepted input returns `409 already_published`; an unconfirmed outcome returns `503 publication_outcome_unknown`. The request ID is not a resource ID.
