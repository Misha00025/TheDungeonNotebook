# Campaign item and skill catalogs

Items and skills have separate campaign-scoped APIs and persistence namespaces. The application shares generic catalog models and validation algorithms, but item and skill data are not stored in shared catalog tables or collections. SQL uses four tables: `ItemDefinitions`, `CharacterItems`, `SkillDefinitions`, and `CharacterSkills`. MongoDB uses eight collections: `itemAttributeDefinitions`, `itemContents`, `characterItemContents`, `itemGroups`, `skillAttributeDefinitions`, `skillContents`, `characterSkillContents`, and `skillGroups`.

The standalone service reads the `X-Subject` JSON header `{ "type": "User|Group|Admin", "id": integer }`. It does not itself provide cryptographic authentication. Through API Gateway, the existing Bearer authentication supplies the verified subject; Gateway forwards requests and responses one-to-one without rewriting the body or query.

## Endpoints

The item catalog routes are:

| Method | Path |
| --- | --- |
| `GET`, `POST` | `/api/campaigns/{campaignId}/catalog/items` |
| `GET`, `PUT`, `DELETE` | `/api/campaigns/{campaignId}/catalog/items/{entryId}` |
| `GET`, `PUT` | `/api/campaigns/{campaignId}/catalog/items/{entryId}/content` |
| `GET`, `PUT` | `/api/campaigns/{campaignId}/catalog/items/attributes` |
| `GET`, `PUT` | `/api/campaigns/{campaignId}/catalog/items/groups` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/groups/configuration` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/groups/{groupId}/entries` |

The skill catalog has the same methods and route shapes under `/api/campaigns/{campaignId}/catalog/skills`. Item and skill schemas, contents, and groups are independent.

`campaignId` is an integer; resource IDs are GUIDs. JSON properties are camel case. Enums are emitted as names (for example, `Whole`, `Single`, `Definition`, `Character`); defined numeric enum values are also accepted. JSON values remain native JSON, not strings coerced from numbers or booleans.

## Attribute schema and content

Any campaign member may read the scope's schema. If it does not exist, the response has `contentRevision: 0` and an empty `definitions` array. Only campaign administrators may replace it. Each definition is `{ "id", "title", "typeKey", "options" }`. `typeKey` is one of `integer`, `number`, `string`, `boolean`, `singleChoice`, or `multiChoice`; only choice types accept options, whose keys must be unique and non-empty.

Schema PUT is a full replacement guarded by its existing `expectedRevision` Mongo content compare-and-set. Omitting a definition deletes it. Removal takes effect immediately in item/skill content, character entry, and group responses: occurrences referencing an attribute no longer in that scope's schema are omitted from reads. GETs do not write or clean documents. The next write to the corresponding object prunes known-deleted occurrences from its current document: catalog content PUT, catalog metadata PUT, character local-attributes PUT, or a Single-item quantity PUT. Stackable items have no local content document to prune. Pruning occurs as part of that subsequent write path; it is not a scan or a background migration.

There is no attribute version/history or value conversion. `contentRevision` is a Mongo document compare-and-set revision; `metadataRevision` is a SQL metadata compare-and-set revision. Neither is an attribute type version. When an existing value is unchanged, its exact stored value may be retained even if it no longer validates against the current definition. Changed values are validated against the current type/options. A new value referring to an unknown/deleted attribute returns `400 unknown_attribute`. A stale full-replacement submission containing a previously stored occurrence bound to a now-deleted attribute is discarded rather than reintroduced.

Attribute occurrences have exactly these four fields:

```json
{
  "id": "22222222-2222-2222-2222-222222222222",
  "attributeId": "33333333-3333-3333-3333-333333333333",
  "value": 2,
  "editLevel": "Definition"
}
```

Occurrence `id` is unique within the values array; several occurrences may refer to one `attributeId`. `value` is native JSON. `integer` accepts integral values representable as Int64; `number` accepts finite JSON numbers; `string` and `boolean` require the corresponding primitive; `singleChoice` accepts a current option key; `multiChoice` accepts an array of unique current option keys. `editLevel` is `Definition` or `Character`.

## Definitions and publication

Creating a shared definition is administrator-only. `POST /catalog/items` and `POST /catalog/skills` require `requestId`, `name`, `isHidden`, `allowNegative`, `description`, and `attributes`; items also require a defined `quantityUnit` (`Whole`, `Fractional`, or `Single`). Skills require `quantityUnit: null` and `allowNegative: false`. Unknown request fields are rejected. `creatorUserId` is derived from a User subject, not supplied by the client. A server-generated GUID independent of `requestId` identifies the shared definition and its Mongo content.

Skill definition content may include `skillActivation`:

```json
{
  "isSwitchable": true,
  "modifiers": [
    {
      "target": {"kind": "Base", "fieldId": "<field-guid>"},
      "operation": "Add",
      "formulaId": "<published-formula-guid>",
      "bindings": {"strength": {"kind": "Base", "fieldId": "<field-guid>"}}
    }
  ]
}
```

`isSwitchable` is required and `modifiers` is an array. Each modifier has a `target`, `operation` (`Add` or `Multiply`), `formulaId`, and `bindings`. Targets must identify active numeric base fields or active template virtual fields; targets remain field-only. Bindings may identify active base or template virtual fields as `{ "kind":"Base"|"Virtual", "fieldId":"GUID" }`, or use `{ "kind":"Constant", "value":4 }` as a finite numeric literal. Field bindings omit `value`; constant bindings omit `fieldId`. Formula IDs must identify published formulas in the same campaign; each used formula parameter must be bound, and every supplied binding must name a declared parameter. `skillActivation` is not part of the item contract: items may omit it or send the empty/default configuration, but a non-empty skill configuration is rejected.

On skill content PUT, omitting `skillActivation` or sending it as `null` preserves the current configuration. To explicitly disable activation, send `{"isSwitchable":false,"modifiers":[]}`.

The definition content is prepared in its scope's Mongo collection before SQL metadata is published. POST keeps its existing `201` `CatalogCreateResult` shape and `Location`; a matching retry returns the original create response and resource ID. An atomic Redis operation is scoped by item/skill family, campaign, verified administrator subject, and `requestId`. Its fingerprint covers the complete accepted payload (`name`, `isHidden`, `quantityUnit`, `allowNegative`, `description`, and ordered `attributes`, including occurrence IDs and native values); object property order is canonicalized without converting native JSON values or losing integer precision. The input request body, credentials, and tokens are not stored. Redis retains the original `CatalogCreateResult` response snapshot—including its content envelope, description, attributes, and revisions—for the configured operation retention (default five minutes).

Changed payload under an existing request ID returns `409 already_published`; a matching in-progress operation returns `409 content_already_prepared`; an unconfirmed publication returns `503 publication_outcome_unknown`. Operation errors keep server `resourceId` separate from `requestId` and omit the resource ID when unknown. Redis failure before reservation returns `503 dependency_unavailable`. Mongo and SQL do not share a transaction; automatic takeover or publication retry is not performed.

Visible definitions can be read by campaign members; hidden definitions are visible only to an administrator or their creator User. Administrators and the creator User may update metadata/content, subject to the existing visibility and ownership checks. A metadata update uses `expectedRevision` from `metadataRevision`; content PUT uses `expectedRevision` from `contentRevision`. Successful conditional writes increment the corresponding revision. Stale writes return `409`.

Definition deletion is available at `DELETE /api/campaigns/{campaignId}/catalog/items/{entryId}?expectedRevision={revision}` and the equivalent skill path. It is admin-only and requires a positive metadata revision. Success is `204`; absent definition is `404`; stale revision is `409`. While holding the definition row lock, deletion removes each attached instance's local content, removes explicit references from group configurations while preserving groups and conditions, removes the shared definition content, and then deletes its instance rows and definition metadata in one SQL transaction. Other definitions and characters are preserved. SQL and MongoDB do not share a transaction; an unconfirmed write outcome returns `503 deletion_outcome_unknown`, and a retry treats already-absent Mongo documents as cleaned.

Deletion also removes direct [Bestiary choices](bestiary.md#authored-items-and-skills) in the SQL transaction and removes references from the corresponding Mongo group configuration. Weighted groups emptied by the removal are dropped; surviving alternative weights are unchanged.

Deleting a formula referenced by a skill definition's `skillActivation.modifiers` returns `409 formula_in_use`, just as for virtual-field formula references.

For content PUT, `description` and the complete `attributes` array are supplied. Omitting an occurrence removes it. An unchanged stored occurrence is allowed even if it is invalid under the current schema; a changed occurrence must be valid under the current schema. Unknown new attribute references return `400`. Public content reads return only occurrences whose `attributeId` remains in the current schema; reads do not mutate Mongo documents.

Per-item quantity semantics, character attachment APIs, and group behavior are described in [character-catalog.md](character-catalog.md) and [catalog-groups.md](catalog-groups.md). This contract does not provide equipment transfer, pricing, or automatic effects.
