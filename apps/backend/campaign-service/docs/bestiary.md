# Bestiary

Bestiary routes are scoped to `/api/campaigns/{campaignId}/bestiary` and require campaign-admin access. Gateway forwards the verified subject using the standard campaign proxy. These routes are not PAT-enabled. A creature's `id` belongs to the Bestiary, not to the ordinary character collection.

| Method and suffix | Request | Success |
|---|---|---|
| `GET` collection | — | `200`, creature metadata array |
| `POST` collection | `{requestId, name}` | `201`, creature metadata and `Location` |
| `GET /{id}` | — | `200`, creature metadata |
| `PUT /{id}` | `{name, expectedRevision}` | `200`, updated metadata |
| `DELETE /{id}` | Query: `expectedRevision` | `204` |
| `GET /{id}/content` | — | `200`, `{body, contentRevision}` |
| `PUT /{id}/content` | `{body, expectedRevision}` | `200`, `{body, contentRevision}` |
| `DELETE /{id}/content` | Query: `expectedRevision` | `200`, `{body: null, contentRevision}` |
| `GET /{id}/sheet` | — | `200`, creature sheet |
| `PUT /{id}/base-values/{fieldId}` | `{expectedRevision, value}` or `{expectedRevision, range: {min, max}}` | `200`, creature sheet |
| `DELETE /{id}/base-values/{fieldId}` | Query: `expectedRevision` | `200`, creature sheet |

Metadata is `{id, campaignId, name, metadataRevision}`. Metadata writes and creature deletion use `metadataRevision`; they do not use the sheet revision. Creation prepares the sheet before inserting creature metadata and uses the existing Redis-backed request-ID replay mechanism.

The [character Markdown contract](characters.md#character-markdown-content) also describes the creature's Markdown operations: absent content reads as `body: null`; saving requires non-blank Markdown; removing an absent page at the current revision is a no-op. Markdown and fields share `contentRevision`. The sheet returns active fields in template order. Each field includes an authored `rule` and `ruleStatus`; retained rules for inactive fields are listed in `unavailableRules`. A numeric field can store one ordered range instead of a fixed value. The sheet does not roll ranges.

## Authored items and skills

`{kind}` below is `items` or `skills`. An `entryId` identifies an authored choice, not a catalog definition or a live inventory record.

| Method and suffix | Request | Success |
|---|---|---|
| `GET /{id}/{kind}` | — | `200`, choice array |
| `POST /{id}/{kind}` | `{requestId, catalogEntryId, quantity?, attributes: [], chance?}` | `201`, `{requestId, entry}` and `Location` |
| `GET /{id}/{kind}/{entryId}` | — | `200`, choice |
| `PUT /{id}/items/{entryId}/quantity` | `{quantity, expectedRevision}` | `200`, updated choice |
| `PUT /{id}/{kind}/{entryId}/chance` | `{chance, expectedRevision}` | `200`, updated choice |
| `DELETE /{id}/{kind}/{entryId}` | Query: `expectedRevision` | `204` |
| `GET /{id}/{kind}/groups/configuration` | — | `200`, `{contentRevision, groups}` |
| `PUT /{id}/{kind}/groups` | `{expectedRevision, groups}` | `200`, `{contentRevision, groups}` |

A choice returns `record`, `definition`, `definitionDescription`, `effectiveAttributes`, `definitionContentRevision`, and `chance`. The record uses the [ordinary catalog record shape](character-catalog.md), with `record.characterId` set to the creature's ID. Quantity follows the ordinary catalog rules; authored choices remain independent and have no local attributes or skill activation. Choice writes use the record's `metadataRevision`. An omitted or null choice chance is guaranteed; numeric chances are in `[0,1]`.

Groups have an optional inclusion chance and nonempty `alternatives`. Every alternative has a `catalogEntryId` and a positive integer `weight`; item alternatives include nullable `quantity` in responses, and skill alternatives have no `quantity`. Groups are ordered, and authoring does not roll them. Item and skill configurations have independent content revisions. An absent configuration reads as `{contentRevision:0, groups:[]}`.

Stale metadata or choice writes return `409 revision_conflict`; stale sheet or group writes return `409 content_revision_conflict`. Definition deletion removes matching authored choices and group alternatives, dropping emptied groups without changing surviving weights. Creature deletion also removes its sheet, direct choices, and group configurations without deleting catalog definitions.

## Create a character from a creature

`POST /api/campaigns/{campaignId}/bestiary/commands` takes a command and the source creature's ID:

```json
{
  "command": "CreateCharacterFromCreature",
  "creatureId": "11111111-1111-4111-8111-111111111111",
  "requestId": "22222222-2222-4222-8222-222222222222",
  "name": "Grey Wolf"
}
```

`importance` is optional and follows [ordinary character creation](characters.md#post-apicampaignscampaignidcharacters). Success is `201` with ordinary character metadata and `Location` under `/api/campaigns/{campaignId}/characters/{characterId}`. The new ID belongs to an ordinary character. Its sheet has compatible initialized values, an independent copy of the creature's Markdown if present, and the selected items and skills. Unset or incompatible rules do not become explicit values. Generation does not modify the source.

The server evaluates each inclusion once and chooses one alternative from each included group according to its weights. Matching completed requests within operation retention replay the original character response; they do not roll again or overwrite that character's data. Reusing the request ID for different accepted input conflicts. Ordinary `POST /api/campaigns/{campaignId}/characters` remains the route for creation without a creature.

## Storage

Creature metadata is stored in `BestiaryCreatures`, not `CharacterMetadata`. Direct choices are stored in `BestiaryItemChoices` and `BestiarySkillChoices` and reference the creature and a same-campaign definition. MongoDB stores creature sheets, including their Markdown, in `bestiarySheets`, and separate group configurations in `bestiaryItemGroups` and `bestiarySkillGroups`.
