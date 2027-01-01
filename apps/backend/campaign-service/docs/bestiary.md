# Bestiary

Creature cards, fields, pages and sheets use `/api/campaigns/{campaignId}/catalog/creatures`. Creatures, their choices and generation require campaign administration rights and are not PAT-enabled. A creature is not a character.

| Method and suffix | Request | Success |
|---|---|---|
| `GET` collection | [List parameters](README.md#lists) | `200`, creature Metadata array |
| `POST` collection | `{name, description?}` | `201`, full creature and `Location` |
| `GET /{id}` | — | `200`, full creature |
| `PUT /{id}` | `{name, description}` | `200`, updated Metadata |
| `PATCH /{id}` | Changed `name` or `description`, or both | `200`, updated Metadata |
| `DELETE /{id}` | — | `204` |
| `GET /{id}/content` | — | `200`, raw UTF-8 Markdown |
| `PUT /{id}/content` | Raw UTF-8 Markdown | `204` |
| `PATCH /{id}/fields` | Changes by base field key | `204` |
| `GET /{id}/sheet` | — | `200`, creature sheet |

Metadata is `{id, campaignId, name, description}`. The name must not be blank. Omitted description on creation defaults to `""`. PATCH preserves omitted properties. Use `{"description":""}` to clear the short description; neither property accepts `null`. The full creature adds `data` with two initially empty arrays: `baseValues` of `{key, value}` and `baseRanges` of `{key, min, max}`. These are stored rules, including those no longer applicable. The [Markdown page](characters.md#character-markdown-content) is separate. A zero-byte PUT clears it.

Use [field edits](characters.md#field-edits) for fixed values and resets. A numeric field also accepts a range:

```json
{"strength":15,"resolve":{"range":{"min":1.5,"max":4}},"title":null}
```

A fixed value replaces a range and vice versa. A new range requires both bounds of the field's type, with `min <= max`. When editing a range, an omitted bound keeps its value. `null` at the field key removes its rule, including a retained rule for an inactive key. Invalid ranges return `400 invalid_range` without applying the batch.

The sheet returns `{description, baseFields, unavailableRules}`. Each [raw field](characters.md#sheets) adds `rule` (`null`, `{value}` or `{range:{min,max}}`) and `ruleStatus` (`unset`, `compatible` or `incompatible`). Only compatible fixed values are explicit. Ranges do not roll on read. Rules for keys outside the active base list appear in `unavailableRules` as `{key, rule}`.

## Authored items and skills

The following paths are relative to `/api/campaigns/{campaignId}/catalog/creatures`. `{id}` is the creature ID. `{kind}` is `items` or `skills`. An `entryId` identifies an authored choice, not a catalog definition or a live inventory record. The `Location` of a new choice ends in `/{id}/{kind}/{entryId}`.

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

Stale choice writes return `409 revision_conflict`; stale group writes return `409 content_revision_conflict`. Definition deletion removes matching authored choices and group alternatives, dropping emptied groups without changing surviving weights. Creature deletion removes its direct choices but preserves shared definitions and generated characters. After SQL commit the service attempts to remove the creature's Data, page and group configurations.

## Create a character from a creature

`POST /api/campaigns/{campaignId}/characters/commands` takes the source creature ID and a new character name. Include `requestId` only for a replayable request:

```json
{
  "command": "createFromCreature",
  "creatureId": "11111111-1111-4111-8111-111111111111",
  "requestId": "22222222-2222-4222-8222-222222222222",
  "name": "Grey Wolf"
}
```

`importance` is optional and follows [ordinary character creation](characters.md#character-cards). Success is `201` with the full character and `Location` under `/api/campaigns/{campaignId}/characters/{characterId}`. The new character receives the creature's short description, an independent copy of its page if present, compatible fixed values, one value per compatible range and the selected items and skills. Unset or incompatible rules do not become explicit values. Generation does not modify the source.

The server evaluates each inclusion once and chooses one alternative from each included group according to its weights.

- **Omit `requestId`** to create a new character on every submission, even with identical input. There is no replay. Do not retry automatically.
- **Supply a nonzero UUID** to identify the request. During retention, repeating the same request as the same subject in the same campaign returns the original creation result without rolling again or overwriting later edits. For older receipts containing only Metadata, the service reads the existing character by the recorded ID. A changed request conflicts with `409 already_published`; an in-progress request returns `409 content_already_prepared`.

If publication cannot be confirmed, `503 publication_outcome_unknown` includes the known character ID as `resourceId` when available. Check the character before submitting another creation. A new request ID never recovers an earlier result.

## Storage

MySQL stores `BestiaryCreature`, `BestiaryItemChoices` and `BestiarySkillChoices`. Choices reference the creature and a same-campaign definition. MongoDB stores rules in `creatureData` and separate group configurations in `bestiaryItemGroups` and `bestiarySkillGroups`. Pages are files under `WorldContent:RootPath/content/{campaignId}/creatures`.
