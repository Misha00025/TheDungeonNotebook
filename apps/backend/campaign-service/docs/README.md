# Campaign Service API

Current API contracts:

- [Campaigns, membership and settings](campaigns.md)
- [Current resource permissions](permissions.md)
- [Campaign template and field definitions](templates.md)
- [Characters, assignments, and sheets](characters.md)
- [Bestiary authoring and character generation](bestiary.md)
- [Formulas, virtual fields, and computed sheets](formulas.md)
- [Views and presentation contexts](views.md)
- [Campaign calendar and current date](calendar.md)
- [Campaign journal, participants and deadlines](journal.md)
- [Separate item and skill catalogs, schemas, and content](catalog.md)
- [Character items and skills, quantities, local state, and Redis-backed add idempotency](character-catalog.md)
- [Independent item and skill groups and conditional selection](catalog-groups.md)
- [World and system materials: cards, type settings, main text and Secrets](world-content.md)
- [API Gateway routing](gateway.md)
- [Using the campaign template from a client](singleton-template-web.md)

## Characters and game system conventions

Paths are relative to `/api/campaigns/{campaignId}`. The [Gateway](gateway.md) supplies the verified subject. In these pages, an administrator is a campaign administrator, a matching Group or a global Admin. Definition reads by ordinary members depend on [campaign settings](campaigns.md#settings). Character access depends on [assignments](characters.md#assignments), not definition access.

Use hyphenated, nonzero UUIDs for resources, exact enum names and native JSON values. Send `application/json` for JSON POST and PUT and `application/merge-patch+json` for PATCH. A PUT replaces the addressed part; a PATCH preserves omitted properties and replaces supplied arrays in full. Duplicate properties are invalid. Markdown has its [own wire format](characters.md#character-markdown-content).

Ordinary character, creature, formula and view creation returns `201`, the full resource and its `Location`. Repeating a POST creates another resource. Do not retry an uncertain create blindly. These resources and the campaign template do not use revision preconditions. [Generation](bestiary.md#create-a-character-from-a-creature), [catalogs](catalog.md) and [inventory](character-catalog.md) have separate request and revision rules.

### Lists

Character, creature, formula and view lists return arrays of accessible Metadata. `search` matches a literal substring of the name, ignoring case, and also the description for characters and creatures. Use `sort=name` (default) or `sort=id`, and `order=asc` (default) or `order=desc`. Equal names are ordered by ascending ID. `offset` is nonnegative; `limit` is positive. Supplying either returns the filtered count before paging in `X-Total-Count`. Omit both for the entire selection.

### Failures

Campaign Service returns Problem Details with a `code`. Invalid input returns `400`, missing authentication `401`, insufficient rights `403`, a missing or hidden resource `404`, and a blocked operation `409`. A failed store read is not an empty document. A `503` can mean a dependency is unavailable or a write could not be confirmed. After confirmed SQL deletion the service attempts external cleanup; a cleanup failure does not undo deletion or restore access.

Routes in the [legacy public HTML API documentation](../../../../docs/api/index.html) are historical and are not served by this host.

Run the service from its root directory (`apps/backend/campaign-service`):

```sh
dotnet run --project Source/Campaign.Host/Campaign.Host.csproj --no-launch-profile --urls http://localhost:5100
```

Configure MySQL, MongoDB and Redis before starting. See [startup and migration](../README.md#startup-and-migration).
