# Campaign Service contribution guide

Apply these rules to new behavior and approved changes. They do not authorize a breaking change to an existing API or stored format. Identify affected callers and existing data before changing either contract.

## Keep dependencies pointing inward

Keep Domain independent of the other layers. All of them may use Domain types. The table applies to both direct and transitive references.

| Layer | Responsibility | May depend on |
|---|---|---|
| Domain | Model identity, invariants and calculations. Accept prepared values and return domain results without I/O, HTTP types or persistence annotations. | No other service layer |
| Application | Authorize actions, coordinate use cases and define narrow interfaces for the operations they need. Keep database drivers and file paths out of these interfaces. | Domain |
| Infrastructure | Implement storage interfaces, mappings, transactions, file operations and migrations. | Application, Domain |
| API | Bind verified identity, interpret requests and map results and failures to HTTP. Do not query stores or implement domain rules in controllers. | Application, Domain |
| Host | Load configuration, compose dependencies and run startup migrations before serving requests. Keep business decisions out of startup. | API, Application, Infrastructure, Domain |

Use Application to authorize and coordinate each use case. Reuse Domain types when they match the HTTP contract. Use a separate request or response type when the contract requires a different representation or restricts which fields callers may read or write. Do not duplicate a type just to cross a layer boundary.

Implement a shared action once, from its public contract through the layers that perform it. First check whether different inputs, owners or access rules are enough. Keep only the differing rule with its domain owner. Sharing behavior neither merges independent entities nor requires one universal CRUD service.

## Assign ownership before choosing storage

Determine whether an object can be created, referenced and deleted independently or exists only as a value, option or link owned by another object. A key, a display name or a separate route does not establish an independent lifecycle.

Classify each value by its use, not its name or data type. Ask whether callers need it to select or list entities, work with one entity, configure a scope, or edit a document independently.

| Store | What belongs there |
|---|---|
| MySQL | Only entity identifiers, Metadata and relationships, including ownership. Metadata supports identification, lists, search, sorting and filtering. |
| MongoDB | Data used when working with an individual entity, settings for each owning scope, and other structured domain state outside Metadata and relationships. |
| Files | Content: independently edited UTF-8 Markdown documents, including restricted GM text where supported. |

Keep each value in one place. Do not put settings, Data, document bodies or file paths in MySQL. Do not copy Metadata into MongoDB or Markdown. An identifier used to locate a document or reference an option is not a copy of the referenced object's fields.

- **MySQL:** give each independent entity its own table, named for the entity in the singular. Do not create an extra row for a shared base model or a table per configured option. Use foreign keys for relationships between SQL entities. Identify a simple link by its participants; give an independently managed instance its own identity.
- **MongoDB:** use one Data collection per supporting entity type and at most one Data document per entity. For a globally unique ID, use that ID as `_id` and resolve ownership in SQL. Store the fields at the document root without `resourceId`, `contentRevision` or a `data` wrapper. Keep settings in separate documents for their owning scopes within the campaign.
- **Files:** resolve `{root}/{campaignId}/{entityType}/{entityId}.md` and, where supported, `{root}/{campaignId}/{entityType}/{entityId}.gm.md` under a configurable persistent root. Use stable directories, never editable names. Share the file operations but authorize each document separately.

Metadata determines whether an entity exists. Data and Content are optional parts with no independent lifecycle. Verify the owner's existence and the caller's access before serving either part.

## Design the public API

Scope resource paths to their domain owner. Do not expose a route merely because a table, document or internal method exists.

### Entity IDs and scoped keys

- Use `id` for an independent entity and name references after their targets. Use server-assigned UUIDs for new independent entity types. Preserve established identifier types, signedness and values during migration.
- When a configured option or embedded value needs identity only within its owning collection, use a stable string `key` unique within that collection. Do not require a UUID for local identity. Keep the editable `name` separate. Renaming or reordering an option must preserve its key or existing ID and all selections.

### Ordinary resources

Let `E` be a collection and `R` be `E/{id}`. Expose only the parts and operations the resource supports. Use JSON for ordinary requests and responses, with the exceptions below.

| Method and path | Request | Success |
|---|---|---|
| `GET E` | Selection parameters | `200` array of accessible Metadata |
| `GET R` | — | `200` full entity |
| `POST E` | Writable Metadata only | `201` full entity and `Location` of the new resource |
| `PUT R` / `PATCH R` | Replace / merge writable Metadata | `200` Metadata, same shape as a list item |
| `PUT R/data` / `PATCH R/data` | Replace / merge Data directly | `200` resulting Data without a wrapper |
| `GET R/content` | — | `200` raw Markdown |
| `PUT R/content` | Raw Markdown, including empty text | `204` |
| `DELETE R` | No preliminary cleanup or revision | `204` after confirmed SQL deletion |

Put Metadata fields at the root of the full response. Add `data` only when supported and read-only permissions where applicable. Never embed Content. Return the same representation on creation as on an immediate single-resource read.

Return lists as arrays, not pagination envelopes. Apply access restrictions first, then `search` and domain filters, then `sort` and `order=asc|desc` with an ID tie-breaker, then `offset` and `limit`. Combine distinct filters with AND. Without pagination return the full selection. For a paginated request return the accessible filtered count before pagination in `X-Total-Count`.

### Settings, links and actions

- Use `GET`, `PUT` and `PATCH` at the owning scope's `/settings`. Return effective settings, including defaults when no document exists. Do not write defaults on read. Do not add independent CRUD for configured options. Unless the domain specifies another rule, reject removal of a referenced option with `409 setting_option_in_use` and `usageCount`.
- For simple relationships, list links with `GET` and use `PUT` or `DELETE` on the link identified by its participants. Keep explicit access grants distinct from the caller's effective permissions.
- Introduce a specialized resource only when the ordinary contract cannot express the required domain result. For actions outside CRUD, use `POST` on the owning resource's or collection's `/commands`. Send a flat object with a camelCase `command` discriminator and its inputs. Return `201` with the entity and `Location` for creation, `200` with a result or `204` without one.

### Access and failures

Enforce parent scope and domain permissions in Campaign Service. Apply the same visibility rules to individual reads, lists, search and counts. Where a full read exposes effective permissions, compute them from the same decisions that authorize actions. Keep write access distinct from access management. Do not persist these flags, accept them on writes or introduce separate permission endpoints.

Return Problem Details with a stable `code`. Use `400` for invalid input, `401` for missing authentication, `403` for a forbidden action on a readable resource, `404` for an absent or unreadable resource, `409` for a domain conflict, `500` for unexpected failures and `503` for unavailable dependencies. Never require clients to parse error prose.

## Read and write only the addressed part

Check access before reading or changing protected data. Read additional state only when a specific domain rule requires it. Do not load unrelated parts to construct a write response.

| Operation | Storage behavior |
|---|---|
| List | Query accessible Metadata in MySQL only. Do not fetch Data or files per result. |
| Read one | Read Metadata and, if supported, Data. Return initial domain values for absent Data, not `null`. |
| Create | Insert Metadata and required links in one SQL transaction. Compute initial Data in memory. Do not create empty documents or files. |
| Edit Metadata | Update only the addressed SQL fields and required relationships. |
| Edit Data or settings | Check the owner and access in SQL, then write only the addressed MongoDB document. |
| Read or write Content | Check the owner and access in SQL, then use only the selected file. |

Distinguish a missing document from a failed read. Never report a storage failure as a successful read of defaults or empty text.

### Replacement, partial updates and concurrency

- `PUT` replaces all writable fields of the addressed part. Reject missing required fields. Reset omitted optional fields to their defined initial values.
- `PATCH` uses `application/merge-patch+json` (RFC 7396). Omission preserves a field, scalars replace, objects merge recursively, arrays replace in full and `null` removes a property where permitted. Treat `0`, `false`, `""` and `[]` as explicit values. Check writable fields and validate the resulting state before saving.
- Keep domain collections as lists with IDs or keys on the elements. Preserve their order through storage, reads, writes and migration. Do not add a public ordering field or convert lists to dictionaries for partial edits. Keep dictionaries only where the existing contract already uses them. Internal lookup indexes do not change the stored or public shape.
- Preserve concurrent patches to different fields. Apply targeted updates rather than writing back a stale snapshot. For the same value, including a whole array, the last successful write wins. Perform domain increments and other indivisible changes atomically.
- Ordinary CRUD must not depend on Redis, client operation IDs, replay, technical publication steps, revision counters, version preconditions or universal distributed locks. Preserve domain invariants and compatibility checks. If a write outcome is unknown, report the uncertainty; do not automatically replay a create request.

### Markdown

Use `text/markdown; charset=utf-8` for raw `GET` responses and `PUT` requests. An absent file for an accessible owner reads as `200` with empty text. An empty `PUT` clears only that file. For non-empty text, write a temporary file and atomically replace the destination. Report failed writes and clears as failures. Do not expose document `PATCH` or `DELETE`. Apply the same contract to `R/secrets` with separate GM authorization.

### Deletion

Define what happens to each relationship: delete owned data, unlink, retain historical information or reject deletion while a specific dependency exists. Do not impose a universal cascade or ban.

1. Authorize deletion, check restrictions and collect identifiers needed for cleanup.
2. Commit required relationship changes and deletion of the SQL owner in one transaction. If commit is not confirmed, do not remove external data.
3. After confirmed commit, attempt to remove only the deleted owner's MongoDB documents, scoped settings and files. Never delete preserved migration sources. Return `204` even if cleanup fails. Remnants must remain inaccessible. Do not add a cleanup queue or guaranteed retries.

This best-effort rule applies only to physical cleanup after deletion, not to edits of live documents or data migration.

## API Gateway

При добавлении, изменении или удалении API campaign-service подготовка API Gateway входит в ту же работу/итерацию и критерии её готовности, а не откладывается в отдельную задачу.

Перед завершением изменения API:

- Сверьте действия HTTP-контроллеров с `../api-gateway/configs/routes.yaml` и добавьте, измените или удалите явные маршруты и методы Gateway.
- Удалите устаревшие прокси маршрутов этого сервиса; не оставляйте мёртвые legacy-маршруты.
- Сохраните путь, query, body, статусы, `Location` и `ProblemDetails`; не добавляйте случайные DTO-обёртки или инъекции параметров.
- Передавайте `X-Subject` только из проверенного контекста Gateway. Предметные права доступа проверяет campaign-service.
- Актуализируйте документацию сервиса в `docs/` и руководство Gateway в `../api-gateway/README.md` и `docs/gateway.md`.
- Проверьте релевантную сборку обоих компонентов. Необходимость, объём и порядок работ по unit-тестам определяйте по применимым правилам проверки проекта, а не по самому факту изменения API.

Это правило относится к последующим изменениям API campaign-service; оно не задаёт общую политику развёртывания.
