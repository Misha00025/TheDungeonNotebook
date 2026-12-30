# Campaign Service API

Current API contracts:

- [Campaigns, membership and settings](campaigns.md)
- [Current resource permissions](permissions.md)
- [Templates and base-field definitions](templates.md)
- [Characters, assignments, and sheets](characters.md)
- [Bestiary authoring and character generation](bestiary.md)
- [Formulas, virtual fields, and computed sheets](formulas.md)
- [Views and presentation contexts](views.md)
- [Campaign calendar and current date](calendar.md)
- [Campaign journal, participants and deadlines](journal.md)
- [Separate item and skill catalogs, schemas, and content](catalog.md)
- [Character items and skills, quantities, local state, and Redis-backed add idempotency](character-catalog.md)
- [Independent item and skill groups and conditional selection](catalog-groups.md)
- [World materials and file-backed bodies](world-content.md)
- [System rules and file-backed bodies](world-content.md#system-rules)
- [API Gateway routing](gateway.md)
- [Singleton-template Web handoff](singleton-template-web.md)

Routes in the [legacy public HTML API documentation](../../../../docs/api/index.html) are historical and are not served by this host.

Run the service from its root directory (`apps/backend/campaign-service`):

```sh
dotnet run --project Source/Campaign.Host/Campaign.Host.csproj --no-launch-profile --urls http://localhost:5100
```

Configure MySQL, MongoDB and Redis before starting. See [startup and migration](../README.md#startup-and-migration).
