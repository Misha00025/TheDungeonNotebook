# Campaign Service

Изменения API должны включать соответствующую адаптацию Gateway в той же работе; см. [правила вклада](CONTRIBUTING.md) и [контракт маршрутизации Gateway](docs/gateway.md).

Campaign Service is a .NET 10 ASP.NET Core service for campaigns, templates, characters, character catalog entries, assignments, character sheets, and saved Views/presentation configuration. Requests use the `X-Subject` JSON header. The [current API index](docs/README.md), including the separate [current permissions contract](docs/permissions.md), links the host contracts. The public [HTML API documentation](../../../docs/api/index.html) describes legacy routes, not this host.

The separate item and skill catalog APIs, schemas, and content contracts are documented in [`docs/catalog.md`](docs/catalog.md).

Character-attached catalog records, quantities, local values, and Redis-backed add idempotency are documented in [`docs/character-catalog.md`](docs/character-catalog.md).

[World and system materials](docs/world-content.md) have separate campaign collections. Administrators can rename and reorder each collection's types without changing the keys selected on cards. Each card has independent main and GM-only Markdown documents. Publishing a card shares only its main text with campaign members.

Independent item and skill group navigation and conditional membership are documented in [`docs/catalog-groups.md`](docs/catalog-groups.md).

## Structure

- `CampaignService.sln` — service solution
- `Source/Campaign.Host` — startup and composition, including the controllers in `Source/Http`
- `Source/Campaign.Api` — campaign, membership, settings, calendar, journal and material HTTP endpoints
- `Source/Campaign.Application` and `Source/Campaign.Domain` — use cases, access decisions and domain rules
- `Source/Campaign.Infrastructure/Migrations` — startup runner, data migration, active EF baseline and snapshot
- `Source/Sheets/` — template and character-sheet domain and application code
- `Source/Catalog/` — campaign-scoped item/skill catalog and typed attribute validation
- `Source/Catalog/CharacterCatalogService.cs` and `Source/Persistence/EfCharacterCatalogStore.cs` — character entries, Redis-backed operation replay, and SQL row locks
- `Source/Computation/` — formula and virtual-field calculation services
- `Source/Views/` — saved view trees, declared-source projection, and presentation contexts
- `Source/Persistence/MongoContentStore.cs` — document storage for template, character, formula, view, presentation, and catalog content
- `Tests/` — unit tests
- `config/` — configuration example
- `.config/dotnet-tools.json` — local `dotnet-ef` tool manifest
- `docs/` — current host/API notes
- `Dockerfile` — container build definition

## Build and run

The service-local `global.json` selects .NET SDK `10.0.112` with `latestFeature` roll-forward. Run these commands from the service directory so the local SDK selection applies; using `--project` from repository root does not change SDK selection based on the project path.

```sh
dotnet build CampaignService.sln
dotnet test CampaignService.sln
dotnet run --project Source/Campaign.Host/Campaign.Host.csproj --no-launch-profile --urls http://localhost:5100
```

From repository root, the Docker image build command is:

```sh
docker build -f apps/backend/campaign-service/Dockerfile apps/backend
```

Configuration uses standard ASP.NET Core providers. Root `appsettings.json` is followed by `appsettings.{Environment}.json`, user secrets in Development, environment variables, and command-line arguments; later providers override earlier values. Environment variable hierarchy uses `__` for hierarchical settings, for example `Database__ApplyMigrations` or `Access__MembersCanReadDefinitions`. Environment variables and command-line changes require process restart. JSON settings support reload-on-change, including logging configuration.

`CampaignApplication.Build` does not connect to MySQL. Startup requires a connection for the [migration runner](#startup-and-migration).

Mongo settings are validated on startup. `Access:MembersCanReadDefinitions` supplies the default for [per-campaign settings](docs/campaigns.md#settings). It does not grant access to another user's unassigned character sheet.

Views store a typed Layout/Widget tree and opaque native JSON parameters. The backend validates node structure and declared field sources, and can project only those sources for a specifically requested character. It does not render Views, interpret widget formats, or execute presentation/context parameters. Presentation defaults select a View by campaign and context key; they do not assign a selection to characters or templates.

## Data storage and publication boundaries

SQL stores campaign and member records, one shared-primary-key `CampaignTemplates` metadata row per campaign, separate item and skill definitions/character records (four tables total), other resource metadata, and character assignments. MongoDB stores content in `campaignTemplates` (one document per campaign, created by the first content update), `characterSheets`, `formulaContents`, `viewContents`, `campaignPresentationConfigs`, and eight catalog collections: `itemAttributeDefinitions`, `itemContents`, `characterItemContents`, `itemGroups`, `skillAttributeDefinitions`, `skillContents`, `characterSkillContents`, and `skillGroups`. Item and skill application logic is generic/shared, but their persisted data and group/schema revisions are independent. Point reads for these collections use MongoDB's standard unique `_id` index, whose value combines campaign ID and the internal resource key; singleton documents use `Guid.Empty` as their resource ID. The template has no public resource selector. The service does not rely on user-created indexes or full collection scans to establish publication. Mongo `contentRevision` and SQL `metadataRevision` are independent. View `params` and context parameters remain native JSON values.

Material cards use the SQL tables `WorldMaterial` and `SystemMaterial`. Collection settings use `worldMaterialSettings` and `systemMaterialSettings` in MongoDB, keyed by campaign ID. Live Markdown files are under `WorldContent:RootPath/content/{campaignId}/world-materials` or `system-materials`. SQL deletion commits before file and settings cleanup.

Campaign settings and calendars use MongoDB collections `campaignSettings` and `campaignCalendars` keyed by campaign ID. Journal metadata and ordered links use SQL `JournalRecord` and `JournalParticipant`. Descriptions use MongoDB `journalRecords` keyed by record UUID. A missing description reads as an empty string. These resources have no client revisions.

SQL and MongoDB do not share a transaction. Character, formula, View and catalog content is prepared before SQL publication; unpublished remnants are not automatically removed. The template SQL row is created with the campaign and its content on first edit. Character, formula, View, shared catalog-definition and character-attached item/skill creation use request IDs distinct from server resource IDs. Within the Redis retention window a completed request can be replayed with the same ID and payload. This does not apply to campaign or material creation.

## Startup and migration

Before upgrading, stop the old writer and back up the stores together. The MySQL named lock serializes migration runners, not old service versions. Checking out an older commit does not restore migrated data.

Before serving HTTP, the host checks `DataMigration` and `__CampaignMigrationsHistory`. `001_CampaignCalendarJournal` initializes empty stores or upgrades the supported legacy schema ending at `20261218000400_JournalDeadlines`. It copies campaigns and membership to `Campaign` and `CampaignMember`, moves calendars and journal data, rebinds retained relationships and verifies the result. The target EF baseline is `20261229000100_CampaignCalendarJournal`. The old EF history and archived source rows are not live data. Startup no longer purges legacy catalogs.

`002_WorldSystemMaterials` follows `001` under the same lock, including on an empty installation. It reads the live `WorldMaterials` table, maps the four original categories to `lore`, `organization`, `location` and `rule`, and copies the cards and Markdown to the two collections. After verifying the copies it detaches the old table's campaign foreign key. The source rows and original numeric directories under `WorldContent:RootPath` remain outside the live data. The matching EF migration is `20261231000100_WorldSystemMaterials`.

An unfinished step has a null `AppliedAt`. Restarting resumes it without replacing divergent target data. A mismatch stops startup. Completed steps are skipped. With `Database__ApplyMigrations=false`, startup requires both completed data steps and their matching EF rows. An EF-only update cannot replace the cross-store migration.

Step `001` owns its EF target model and the list of retained collections. It shares the V1 calendar rules, BSON codec and MongoDB format with the current stores. When changing these formats or calculations, preserve the V1 implementations for existing upgrades and introduce the change in a later migration. Do not make a historical migration depend on the latest EF snapshot.

## Configuration

| Setting | Purpose | Default/current value |
| --- | --- | --- |
| `MYSQL_CONNECTION_STRING` | Required MySQL connection string | No default; configure for service startup |
| `MySql:ServerVersion` | Pomelo version, parsed locally without network discovery | `8.0.36` |
| `Database:ApplyMigrations` | Apply migrations during startup | `true` |
| `MONGO_CONNECTION_STRING` | Required MongoDB connection string | No default; configure for service startup |
| `MONGO_DATABASE` | Required MongoDB database name | No default; configure for service startup |
| `Characters:DefaultImportance` | Default importance when creating a character | `background` |
| `CampaignOperations:ConnectionString` | Redis connection for character, formula, View, shared catalog-definition and character inventory creation idempotency | Required |
| `CampaignOperations:KeyPrefix` | Prefix for campaign operation keys | `tdn:campaign:character-create:` |
| `CampaignOperations:Retention` | Positive retention and running lease duration | `00:05:00` |
| `Access:MembersCanReadDefinitions` | Default member access to definitions unless overridden for a campaign | `true` |
| `WorldContent:RootPath` | Persistent root for live and retained world and system Markdown | `world-content` (relative to the service process working directory) |
| `urls` / `ASPNETCORE_URLS` | Listening URL configuration | Not set by the service; Kestrel uses standard defaults |
| `ASPNETCORE_ENVIRONMENT` | ASP.NET Core environment | `Production` when not set |
| `Logging:LogLevel` | Logging thresholds | Root `appsettings.json`: `Default=Warning`, `Tdn.Api=Information`, `Microsoft.AspNetCore.Hosting.Diagnostics=Information` |
| `AllowedHosts` | Host filtering | `*` from root `appsettings.json` |

The standard backend Compose files run a dedicated `campaign-redis`, separate from `bff-redis`, on the private `backend-network` without a host port. Its AOF data is persisted at `apps/backend/campaign-redis-data` for the local Compose or `deploy/backend/data/campaign-redis` for deploy Compose. `CAMPAIGN_REDIS_DATA_DIRECTORY` selects the local bind path. `CAMPAIGN_OPERATIONS_KEY_PREFIX` and `CAMPAIGN_OPERATIONS_RETENTION` configure the key prefix and positive retention duration (default five minutes). Campaign Service receives the Redis connection through `CampaignOperations__ConnectionString`; Redis admission failure prevents participating character, formula, View, shared catalog-definition and character inventory create flows from beginning their writes. Standalone service deployments must provide that connection themselves.

Configure `MYSQL_CONNECTION_STRING`, `MONGO_CONNECTION_STRING`, `MONGO_DATABASE` and `CampaignOperations__ConnectionString` before starting.

`config/appsettings.example.json` is a reference for root appsettings, not an automatically loaded additional file. Its empty connection strings/database are placeholders, not usable credentials. Supply actual local settings through standard appsettings files, environment variables, or command-line arguments; no custom file loader is added.

Campaign admins can delete campaigns with their campaign-owned SQL, MongoDB, and world-content data, and can delete characters with their character-owned resources while shared catalog definitions are preserved. Removing a member also removes their assignments in that campaign. HTTPS can be configured through standard Kestrel settings; this service does not require certificates or add an HTTPS redirect.
