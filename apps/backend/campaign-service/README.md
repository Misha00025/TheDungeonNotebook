# Campaign Service

Изменения API должны включать соответствующую адаптацию Gateway в той же работе; см. [правила вклада](CONTRIBUTING.md) и [контракт маршрутизации Gateway](docs/gateway.md).

Campaign Service is a .NET 10 ASP.NET Core service for campaigns, templates, characters, character catalog entries, assignments, character sheets, and saved Views/presentation configuration. Requests use the `X-Subject` JSON header. The [current API index](docs/README.md), including the separate [current permissions contract](docs/permissions.md), links the host contracts. The public [HTML API documentation](../../../docs/api/index.html) describes legacy routes, not this host.

The separate item and skill catalog APIs, schemas, and content contracts are documented in [`docs/catalog.md`](docs/catalog.md).

Character-attached catalog records, quantities, local values, and Redis-backed add idempotency are documented in [`docs/character-catalog.md`](docs/character-catalog.md).

[World and system materials](docs/world-content.md) have separate campaign collections. Administrators can rename and reorder each collection's types without changing the keys selected on cards. Each card has independent main and GM-only Markdown documents. Publishing a card shares only its main text with campaign members.

Independent item and skill group navigation and conditional membership are documented in [`docs/catalog-groups.md`](docs/catalog-groups.md).

## Structure

- `CampaignService.sln` — service solution
- `Source/Campaign.Host` — startup and composition, including the catalog and skill command controllers in `Source/Http`
- `Source/Campaign.Api/Http` — campaign, membership, settings, calendar, journal, materials, game system, character and creature endpoints
- `Source/Campaign.Application` — use cases, access checks and storage interfaces
- `Source/Campaign.Domain` — domain rules, including keyed fields, sheet calculations, creature generation and Layout validation
- `Source/Campaign.Infrastructure/Migrations` — startup runner, data migration, active EF baseline and snapshot
- `Source/Campaign.Infrastructure/Documents` — shared Markdown file operations
- `Source/Catalog/` — campaign-scoped item/skill catalog and typed attribute validation
- `Source/Catalog/CharacterCatalogService.cs` and `Source/Persistence/EfCharacterCatalogStore.cs` — character entries, Redis-backed operation replay, and SQL row locks
- `Source/Persistence` — SQL stores and guards, MongoDB adapters and cleanup. `MongoSheetDataStore` stores game system and sheet data; `MongoContentStore` handles catalog documents.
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

[Views](docs/views.md) store ordered Layout trees with opaque JSON parameters. Presentation resolution returns the selected view and context parameters. Clients read the [character sheet](docs/characters.md#sheets) separately and match field keys themselves.

## Data storage and publication boundaries

MySQL owns identities, Metadata and relationships. `CampaignTemplate` uses the campaign ID as its primary key. `Character`, `BestiaryCreature`, `Formula` and `View` have independent UUIDs. `CharacterAssignment` links characters to campaign members. Short descriptions belong to Metadata, not to the Markdown page.

MongoDB stores `templateData`, `characterSettings` and `presentationSettings` by campaign ID and `characterData`, `creatureData`, `formulaData` and `viewData` by owner UUID. Fields use case-sensitive keys. Internal type history determines whether a stored value still applies. [Catalogs](docs/catalog.md) and [inventory](docs/character-catalog.md) retain their own revisions. Skills use `keyedSkillContents` and `keyedCharacterSkillContents`, including the formula snapshots captured at activation.

Material cards use the SQL tables `WorldMaterial` and `SystemMaterial`. Collection settings use `worldMaterialSettings` and `systemMaterialSettings` in MongoDB, keyed by campaign ID. Live Markdown files are under `WorldContent:RootPath/content/{campaignId}/` in `world-materials`, `system-materials`, `characters` or `creatures`. Only materials have GM-only pages.

Campaign settings and calendars use MongoDB collections `campaignSettings` and `campaignCalendars` keyed by campaign ID. Journal metadata and ordered links use SQL `JournalRecord` and `JournalParticipant`. Descriptions use MongoDB `journalRecords` keyed by record UUID. A missing description reads as an empty string. These resources have no client revisions.

MySQL, MongoDB and files do not share a transaction. New templates, ordinary characters, creatures and views need no empty Data document. Formula creation prepares required Data before inserting the SQL owner. [Generation](docs/bestiary.md#create-a-character-from-a-creature) prepares any initial values, page and local inventory documents before committing the character and inventory rows together. An uncertain commit does not trigger deletion of prepared data. After confirmed SQL deletion the service attempts to clean up the deleted owner's live documents and files.

Ordinary character, creature, formula and view creation does not use Redis or accept a request ID. Generation uses Redis only when the caller supplies `requestId`. Without it, each submission creates an independent character. Catalog definition creation, inventory additions and creature choice additions still require request IDs.

## Startup and migration

Before upgrading, stop the old writer and back up the stores together. The MySQL named lock serializes migration runners, not old service versions. Checking out an older commit does not restore migrated data.

Before serving HTTP, the host checks `DataMigration` and `__CampaignMigrationsHistory`. `001_CampaignCalendarJournal` initializes empty stores or upgrades the supported legacy schema ending at `20261218000400_JournalDeadlines`. It copies campaigns and membership to `Campaign` and `CampaignMember`, moves calendars and journal data, rebinds retained relationships and verifies the result. The target EF baseline is `20261229000100_CampaignCalendarJournal`. The old EF history and archived source rows are not live data. Startup no longer purges legacy catalogs.

`002_WorldSystemMaterials` follows `001` under the same lock, including on an empty installation. It reads the live `WorldMaterials` table, maps the four original categories to `lore`, `organization`, `location` and `rule`, and copies the cards and Markdown to the two collections. After verifying the copies it detaches the old table's campaign foreign key. The source rows and original numeric directories under `WorldContent:RootPath` remain outside the live data. The matching EF migration is `20261231000100_WorldSystemMaterials`.

`003_CharactersAndGameSystem` follows `002`. It copies Metadata and assignments, converts field references to keys in definitions, stored values, creature rules and skill snapshots, and moves character and creature Markdown to files. Widget nodes become Layout nodes with the original parameters, keyed sources and format retained in `params.legacyWidget`. Personal virtual fields and per-character formula overrides are not carried into the live model. The step verifies the copies before switching journal, inventory and creature choice foreign keys to the new owners. It detaches the archived owners from live campaigns and members. The matching EF migration is `20270101000100_CharactersAndGameSystem`.

An unfinished step has a null `AppliedAt`. Restarting resumes it without replacing divergent target data. A mismatch stops startup. Completed steps are skipped. With `Database__ApplyMigrations=false`, startup requires all three completed data steps and their matching EF rows. An EF-only update cannot replace the cross-store migration.

Step `001` owns its EF target model and the list of retained collections. It shares the V1 calendar rules, BSON codec and MongoDB format with the current stores. When changing these formats or calculations, preserve the V1 implementations for existing upgrades and introduce the change in a later migration. Do not make a historical migration depend on the latest EF snapshot.

## Configuration

| Setting | Purpose | Default/current value |
| --- | --- | --- |
| `MYSQL_CONNECTION_STRING` | Required MySQL connection string | No default; configure for service startup |
| `MySql:ServerVersion` | Pomelo version, parsed locally without network discovery | `8.0.36` |
| `Database:ApplyMigrations` | Apply migrations during startup | `true` |
| `MONGO_CONNECTION_STRING` | Required MongoDB connection string | No default; configure for service startup |
| `MONGO_DATABASE` | Required MongoDB database name | No default; configure for service startup |
| `Characters:DefaultImportance` | Fallback for [campaign character settings](docs/characters.md#default-importance) when creating or generating a character without explicit importance | `background` |
| `CampaignOperations:ConnectionString` | Redis connection for identified generation, catalog, inventory and creature choice request IDs | Required |
| `CampaignOperations:KeyPrefix` | Prefix for campaign operation keys | `tdn:campaign:character-create:` |
| `CampaignOperations:Retention` | Positive retention and running lease duration | `00:05:00` |
| `Access:MembersCanReadDefinitions` | Default member access to definitions unless overridden for a campaign | `true` |
| `WorldContent:RootPath` | Persistent root for material, character and creature Markdown and retained source files | `world-content` (relative to the service process working directory) |
| `urls` / `ASPNETCORE_URLS` | Listening URL configuration | Not set by the service; Kestrel uses standard defaults |
| `ASPNETCORE_ENVIRONMENT` | ASP.NET Core environment | `Production` when not set |
| `Logging:LogLevel` | Logging thresholds | Root `appsettings.json`: `Default=Warning`, `Tdn.Api=Information`, `Microsoft.AspNetCore.Hosting.Diagnostics=Information` |
| `AllowedHosts` | Host filtering | `*` from root `appsettings.json` |

The standard backend Compose files run a dedicated `campaign-redis`, separate from `bff-redis`, on the private `backend-network` without a host port. Its AOF data is persisted at `apps/backend/campaign-redis-data` for the local Compose or `deploy/backend/data/campaign-redis` for deploy Compose. `CAMPAIGN_REDIS_DATA_DIRECTORY` selects the local bind path. `CAMPAIGN_OPERATIONS_KEY_PREFIX` and `CAMPAIGN_OPERATIONS_RETENTION` configure the key prefix and positive retention duration (default five minutes). Standalone deployments must supply `CampaignOperations__ConnectionString`.

Configure `MYSQL_CONNECTION_STRING`, `MONGO_CONNECTION_STRING`, `MONGO_DATABASE` and `CampaignOperations__ConnectionString` before starting.

`config/appsettings.example.json` is a reference for root appsettings, not an automatically loaded additional file. Its empty connection strings/database are placeholders, not usable credentials. Supply actual local settings through standard appsettings files, environment variables, or command-line arguments; no custom file loader is added.

Campaign admins can delete campaigns with their campaign-owned SQL, MongoDB, and world-content data, and can delete characters with their character-owned resources while shared catalog definitions are preserved. Removing a member also removes their assignments in that campaign. HTTPS can be configured through standard Kestrel settings; this service does not require certificates or add an HTTPS redirect.
