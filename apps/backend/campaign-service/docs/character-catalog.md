# Character items and skills

Items and skills attach to a character through separate routes and separate SQL/Mongo namespaces. Shared generic service logic does not mean shared records or collections. SQL rows and quantity changes use SQL transactions. Add idempotency results are stored in Redis for the configured retention (five minutes by default); Mongo content is independently stored and revisioned, with no cross-database transaction.

Reads require character read access; writes require character `CanWrite` or campaign administrator access. Existing attached entries remain readable to an authorized character reader even when their definition is hidden from that reader. A new add requires the definition to be visible to the caller. A creator is derived from the actual User subject, never from client input. A non-administrator creating a private definition must make it hidden; campaign administrators may create hidden or public definitions.

## Endpoints

Items use `/api/campaigns/{campaignId}/characters/{characterId}/items`:

| Method | Suffix | Purpose |
| --- | --- | --- |
| `GET`, `POST` | *(none)* | List or add an item |
| `POST` | `/create` | Create a definition and attach its first item record |
| `GET`, `DELETE` | `/{entryId}` | Read or delete an attached record |
| `PUT` | `/{entryId}/quantity` | Update an item quantity |
| `PUT` | `/{entryId}/attributes` | Replace local attributes |

Skills use the same routes under `/api/campaigns/{campaignId}/characters/{characterId}/skills`, except there is no quantity PUT. Each scope has its own definition and character-content collections/tables.

`entryId` identifies a character record; `catalogEntryId` identifies its definition. The response envelope contains `record`, `definition`, `definitionDescription`, `effectiveAttributes`, `explicitAttributes`, `definitionContentRevision`, and `localContentRevision`. There are no attribute diagnostics or schema revision fields in this envelope. `record` contains `id`, `campaignId`, `characterId`, `catalogEntryId`, nullable `quantity`, and `metadataRevision`; definition metadata has no `kind` field.

Character catalog responses include `isActive` only for skills; item responses omit it.

Character add request example:

```json
{
  "requestId": "11111111-1111-1111-1111-111111111111",
  "catalogEntryId": "22222222-2222-2222-2222-222222222222",
  "quantity": 2,
  "attributes": []
}
```

`requestId`, `catalogEntryId`, and `attributes` are required; IDs must be non-empty GUIDs. The request rejects unknown JSON properties. `CatalogAttributeValue` has exactly `id`, `attributeId`, native JSON `value`, and `editLevel`; see [catalog.md](catalog.md) for validation rules. `metadataRevision` is a SQL metadata compare-and-set revision. `definitionContentRevision` and `localContentRevision` are independent Mongo compare-and-set revisions. None is an attribute type version or a global snapshot.

## Item quantities and stack rules

- `Whole` and `Fractional` item adds require a quantity and have at most one character row per character and definition. An add to an existing row sums the requested quantity; explicit state is not compared. A second row for that pair causes `SingleOrDefault` to fail rather than selecting an arbitrary row.
- Stackable item adds require an empty local `attributes` array. A non-empty array returns `400 stack_state_not_supported`. Stackable rows have no local Mongo document; the response reports `localContentRevision: 0` and no explicit local attributes.
- `Single` items always create a separate row with quantity `1`; quantity may be omitted/null or exactly `1`. Each row has local content, including when its attributes array is empty.
- Every skill add creates a separate row, even when the definition and local state match an existing skill. Skill `quantity` must be null or omitted and is always null in the row.

`Whole` quantities must be integral; `Fractional` accepts representable decimals. Zero is retained. Negative quantity is accepted only when the item's `allowNegative` is true. A stack sum that overflows or cannot be represented exactly returns `400 quantity_overflow`; values are not rounded. Quantity updates use `expectedRevision` equal to the record's `metadataRevision`; successful writes increment that revision. A stale write returns `409 revision_conflict`.

A newly created record returns `201 Created`; adding to an existing stack returns `200 OK`. Every skill add creates a new record and returns `201 Created`.

Switching an item's unit between `Single` and a stackable unit while attached rows exist returns `409 quantity_policy_conflict`; rows are never transformed or merged during metadata updates. A metadata change that makes an attached quantity violate the current `Whole`/`Fractional` or negative-value policy also returns `409 quantity_policy_conflict`.

## Local state, overrides, and fallback

Every `Single` item and every skill has a local Mongo document. Its attributes are explicit character-level values. A matching `Character`-level definition occurrence can be overridden locally; otherwise the current definition value remains the live fallback. Additional local Character-level occurrences are supported. Effective values are composed for the response and are not materialized as fallback copies in Mongo. A local numeric zero is an explicit value and is retained, not treated as absent. Definition-level occurrences cannot be changed locally.

`PUT .../{entryId}/attributes` replaces the complete local attributes array. Its `expectedRevision` is the current `localContentRevision`; successful replacement advances that revision. Omitting a local occurrence removes that explicit override and exposes the current source/fallback value. Changed/new local values must use `editLevel: "Character"` and validate against the current schema. An unchanged stored value can be retained even if it is no longer valid under the current type/options. A stale submission for an occurrence whose attribute was deleted is discarded; it is not restored. `contentRevision` is a document CAS token, not an attribute-type version.

For stackable items, local attributes are unsupported and there is no local document to update. For `Single` items, a quantity PUT also runs the pruning path for known-deleted local occurrences. Reads omit occurrences whose attributes are deleted but do not write or clean Mongo. A later content write prunes known-deleted occurrences from that local document.

If a published non-stackable item or skill has no local Mongo document, reads and local updates return `503 content_unavailable`; the service does not synthesize an empty document or revision zero. Missing definition content also returns `503 content_unavailable`.

### Skill activation

Switchable skills are activated or deactivated with the explicit command:

```http
POST /api/campaigns/{campaignId}/characters/{characterId}/commands
Content-Type: application/json
```

```json
{
  "command": "SetSkillActive",
  "skillEntryId": "<character-skill-entry-guid>",
  "active": true,
  "expectedContentRevision": 4
}
```

All four fields are required; unknown fields are rejected. `active` is the desired state, not a toggle. Repeating the current state is an idempotent no-op after validating the expected local content revision. A stale revision returns `409 content_revision_conflict`; a skill definition without `isSwitchable: true` returns `400 skill_not_switchable`. A successful response is `{skillEntryId,isActive,localContentRevision}`.

When activating, the service copies each configured modifier's target, operation, bindings, and current published formula content into that character skill's local content. Bindings may include finite numeric constants (`{"kind":"Constant","value":4}`); modifier targets remain field references only. Those formula contents are snapshots; later computed-sheet calculations use the snapshots. Deactivation sets the active state to false and clears the local applied modifiers. Local attribute PUT preserves activation state and applied modifiers because it replaces only `attributes`. Deleting a skill entry removes its local content document.

SQL character-entry reads and MongoDB local-content reads/writes are independent; they do not share a transaction. The command's persisted state change is one Mongo content compare-and-set, while the entry and definition are read from SQL and definition/formula content from MongoDB. A missing required local skill document returns `503 content_unavailable`; there is no synthesized local state. The service does not provide a cross-database atomicity guarantee.

## Private definition creation and idempotent additions

`POST .../create` takes an outer `requestId`, a `definition` object (`name`, `isHidden`, `quantityUnit`, `allowNegative`, `description`, `attributes`), optional item quantity, and required outer local `attributes`. The request ID is only the idempotency key; the definition and character-record IDs are independently generated by the service. For a stackable item, outer local attributes must be empty. The definition and applicable local content are prepared in Mongo before SQL publication.

Add/CreateOwn is idempotent per character, catalog kind, subject, and request ID. Repeating the same request and payload within Redis retention replays the original POST result (including whether the response is `200` or `201`) without applying the operation twice. Reusing the request ID with a different payload returns the existing `409 already_published`; an in-progress operation returns the existing `409 content_already_prepared`. There is no public operation-result lookup endpoint. An uncertain outcome returns `503 publication_outcome_unknown`; Redis records are scoped to the subject and retained for the configured duration (five minutes by default). Mongo and SQL do not share a transaction, and prepared Mongo documents are not automatically removed.

Deleting an attached record requires its current SQL `metadataRevision` as `expectedRevision` and returns `204`. It removes the SQL row only; it does not remove the definition or Mongo content. A stale revision returns `409 revision_conflict`.

## Access and common errors

- `400`: malformed request, invalid quantity/unit/attribute, or `stack_state_not_supported` / `quantity_overflow`.
- `403`: write access denied, or a non-administrator attempts to create a public character-owned definition.
- `404`: missing record or a definition hidden from the caller during a new add.
- `409`: stale revision, duplicate/prepared publication, or `quantity_policy_conflict`.
- `503`: missing published Mongo content (`content_unavailable`) or uncertain SQL publication (`publication_outcome_unknown`).

See [catalog-groups.md](catalog-groups.md) for per-scope navigation groups. This API does not provide party/roster membership, item transfer, pricing, or automatic effects.
