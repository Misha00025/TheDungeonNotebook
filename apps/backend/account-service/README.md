# Account service

The account service validates external access tokens, maps `(issuer, subject)` identities to stable internal account IDs, and issues personal access tokens (PATs) through its private management API. It does not authenticate users with credentials, store profiles, PII, or email addresses, or expose account linking/unlinking APIs. The data model supports multiple external identities per account; linking behavior is not implemented.

## Identity and validation

`accounts` has a one-to-many relationship to `external_identities`. After successful token validation, the service atomically creates an account and its first external identity if the pair is not already present. Concurrent provisioning resolves to the same identity mapping.

`POST /internal/auth/validate` is a service-to-service endpoint, not a browser API. The caller supplies its own `X-Account-Service-Key` and forwards the user token as `Authorization: Bearer <access-token>`. A valid OIDC identity returns HTTP 200 with `valid: true` and `accountId`; an invalid token returns HTTP 200 with `valid: false`. When the optional legacy group-token mode validates a group token, the response instead contains `valid: true`, `groupId`, and `accessLevel` (no account ID). Missing/incorrect caller key returns 401; insufficient configured scopes return 403; unavailable validation dependencies return 503. Responses are `no-store`. Successful OIDC validation results are cached per process for 30 seconds by default; failures are not cached. Account IDs and provisioning state are not cached.

The gateway-to-domain `INTERNAL_SERVICE_KEY` and the gateway-to-account `ACCOUNT_SERVICE_KEY` are separate credentials with different purposes. Do not reuse one for the other.

OIDC validation accepts only signed JWT access tokens. On a cache miss, the JWT must have a non-empty `kid` matching a key in freshly fetched trusted JWKS; a cache hit uses the short-lived result of the earlier full validation. Missing or unknown `kid` values are rejected. Opaque OIDC access tokens are not supported. PATs are a separate opaque credential format accepted by `/internal/auth/validate`; they are not JWTs and are never cached. The external OIDC issuer is configured under `Oidc.Providers`. `LegacyGroups` is a separate optional validator for historical JWTs, not an OIDC provider or a new token issuer. Configuration selects providers and validation constraints; it does not make the runtime protocol-neutral or permit switching to an arbitrary protocol by configuration alone. The private PAT-management API is called by BFF using the server-side OIDC access token and a separate internal key; Web does not call Account directly. Legacy browser login endpoints return 410; they are not part of the BFF PAT-management flow.

Each cache miss fetches fresh discovery metadata and JWKS and performs full JWT validation. Successful validation results use an absolute, non-sliding TTL no longer than the configured cache duration or the token's `exp`; setting the duration to zero disables result caching. Concurrent misses for the same token share one validation. The service has no token introspection, userinfo, account-block-status check, or immediate JWT revocation. A correctly signed, unexpired token may therefore continue to validate after its account is disabled. Key rotation or deletion is observed for a previously cached token after its short cache entry expires.

## Configuration

The service requires `MYSQL_CONNECTION_STRING`. It loads `appsettings.json`, optionally a JSON file named by `ACCOUNT_CONFIG`, then environment variables. Environment variables use .NET's double-underscore nesting convention; arrays are indexed numerically. OIDC provider configuration is normally kept in the mounted JSON file, not in the shared backend `.env`.

| Setting | Meaning |
| --- | --- |
| `MYSQL_CONNECTION_STRING` | Required connection string for the accounts database. |
| `ACCOUNT_CONFIG` | Path to the account JSON configuration file. The standard Compose deployment sets `/run/account-config/accounts.json`. |
| `InternalAuth:ApiKey` | Internal caller key; configure this or `ApiKeyFile`, not both. At least 32 UTF-8 bytes. |
| `InternalAuth:ApiKeyFile` | Optional path from which to read the internal caller key. |
| `PatManagement:ApiKey` | Optional private PAT-management caller key; configure this or `ApiKeyFile`, not both. At least 32 UTF-8 bytes when configured. Without it PAT-management endpoints return 503. |
| `PatManagement:ApiKeyFile` | Optional path from which to read the private PAT-management caller key. |
| `Accounts:FirstAccountId` | Positive integer for the initial account auto-increment value; default `1`. It only affects an empty accounts table. |
| `Oidc:TimeoutSeconds` | Provider request timeout, 1–60 seconds; default 10. |
| `Oidc:ValidationCacheDuration` | Maximum per-process positive validation-result cache duration; default `00:00:30`, zero disables result caching. Supports `Oidc:ValidationCacheDuration` in JSON and `Oidc__ValidationCacheDuration` as an environment variable. |
| `Oidc:Providers` | Required, non-empty provider array with unique exact issuer values. |
| `Oidc:Providers:{i}:Issuer` | Exact token issuer and default metadata discovery base. |
| `Oidc:Providers:{i}:MetadataAddress` | Optional discovery URL; otherwise issuer plus `/.well-known/openid-configuration`. |
| `Oidc:Providers:{i}:JwksUri` | Optional expected JWKS URL; if set, it must equal the discovered JWKS URL. Without it, discovered JWKS must share the metadata origin. |
| `Oidc:Providers:{i}:Audiences` | Required, non-empty list of accepted audiences. |
| `Oidc:Providers:{i}:AllowedAlgorithms` | Allowed asymmetric JWT algorithms; defaults to `RS256`. |
| `Oidc:Providers:{i}:ValidHeaderTypes` | Accepted JWT `typ` values; defaults to `at+jwt` and `application/at+jwt`. Other types require an access-token marker claim. |
| `Oidc:Providers:{i}:AccessTokenTypeClaim` | Optional claim name used to distinguish access tokens when accepting generic JWT types. |
| `Oidc:Providers:{i}:AccessTokenTypeValues` | Required accepted values when `AccessTokenTypeClaim` is configured. |
| `Oidc:Providers:{i}:RequiredScopes` | Optional scopes; all listed values must be present in the space-separated `scope` claim. |
| `Oidc:Providers:{i}:ClockSkewSeconds` | Lifetime clock skew, 0–300 seconds. |
| `Oidc:Providers:{i}:AllowHttpForDevelopment` | Explicitly permits HTTP for this provider; otherwise provider/discovery/JWKS URLs must use HTTPS. Insecure TLS certificate validation is not supported. |
| `LegacyGroups:Enabled` | Enables the separate legacy group-token validator; defaults to false. |
| `LegacyGroups:Issuer` | Required legacy token issuer when enabled; must differ from every OIDC issuer. |
| `LegacyGroups:Audience` | Required legacy token audience when enabled. |
| `LegacyGroups:PublicKeyPath` | Required path to the legacy group-token verification public key when enabled. |
| `LegacyGroups:ClockSkewSeconds` | Legacy token clock skew, 0–300 seconds. |

The root `template.env` provides these deployment settings. Fill the shared MySQL password and required keys before startup:

| Root environment variable | Purpose |
| --- | --- |
| `ACCOUNT_SERVICE_KEY` | Required confidential Gateway→Account service key; separate from `INTERNAL_SERVICE_KEY`. |
| `INTERNAL_SERVICE_KEY` | Required Gateway→domain-services key; not the Account service key. |
| `PAT_MANAGEMENT_KEY` | Required by the standard backend Compose for BFF→Account PAT management; separate from both keys above and at least 32 bytes. |
| `ACCOUNTS_DATABASE` | Dedicated accounts database name. |
| `MYSQL_USER` | Shared MySQL user used by Users, Campaign, and Account services. |
| `MYSQL_PASSWORD` | Password for the shared MySQL user. |

The standard Compose deployment passes `MYSQL_CONNECTION_STRING`, `InternalAuth:ApiKey`, and `PatManagement:ApiKey` to Account service, but does not forward the shared `.env` wholesale. The same distinct `PAT_MANAGEMENT_KEY` is passed to BFF, which calls Account directly for the private management API; it is not sent through Gateway and is not the Gateway→Account `ACCOUNT_SERVICE_KEY`. Provider settings and `Accounts:FirstAccountId` are read from the JSON file. Custom deployments may still use .NET environment-variable overrides; this is not the standard Compose configuration path. Choose a safe first account ID range as described below before enabling this flow against existing domain data.

Example configuration (replace example endpoints with the provider's actual values):

```json
{
  "Accounts": { "FirstAccountId": 1 },
  "Oidc": {
    "TimeoutSeconds": 10,
    "Providers": [
      {
        "Issuer": "https://auth.example/realms/shared",
        "Audiences": ["tdn-api"],
        "AllowedAlgorithms": ["RS256"],
        "ValidHeaderTypes": ["JWT"],
        "AccessTokenTypeClaim": "typ",
        "AccessTokenTypeValues": ["Bearer"]
      }
    ]
  },
  "LegacyGroups": { "Enabled": false }
}
```

This is an example configuration, not a fixed provider definition. HTTPS is required by default. Set `AllowHttpForDevelopment` to `true` only for an explicitly intended development provider using HTTP. A Keycloak provider may use a basic client scope that supplies `sub`; email and profile scopes are not needed for identity mapping. The service has no Keycloak code dependency.

## Настройка volume для штатного Compose

Штатный `apps/backend/docker-compose.yaml` устанавливает `ACCOUNT_CONFIG=/run/account-config/accounts.json` и подключает `apps/backend/account-config` с хоста к `/run/account-config` контейнера с правом записи. Поэтому рабочий файл на хосте — `apps/backend/account-config/accounts.json`. В каталоге отслеживается только `.gitignore`: конфигурации игнорируются Git и исключены из backend Docker build context.

При первом запуске entrypoint создаёт конфиг из `account-service/config/accounts.template.json`, только если файла ещё нет. Создание атомарное, с режимом `0600`; существующий файл, его содержимое и права не перезаписываются. Symlink и файлы, не являющиеся обычными читаемыми файлами, не поддерживаются. Для первой генерации volume должен быть доступен на запись. Существующий читаемый файл можно подключить только для чтения, но штатный Compose использует RW mount для автоматической генерации.

Шаблон намеренно не содержит issuer, audiences или секретов. Пока эти параметры не заполнены, обязательная startup validation не позволит сервису запуститься; токены не принимаются. Не нужно вручную создавать файл или копировать пример. Чтобы создать его без запуска .NET-приложения и без подключения к БД:

Незаполненный шаблон приводит к контролируемому ненулевому коду завершения и понятному startup-сообщению; неготовность не прикрывается анонимным доступом.

```sh
cd apps/backend
docker compose run --rm --no-deps account-service true
```

Для интерполяции Compose всё ещё нужны необходимые значения DB и ключей в `apps/backend/.env`; команда не подключается к БД. Обычный `docker compose up` также создаст файл, после чего сервис останется неработоспособным до заполнения OIDC-конфигурации.

Отредактируйте созданный на хосте `account-config/accounts.json`, указав issuer и audience для своего провайдера. Пример JSON выше показывает вариант конфигурации с Keycloak header `JWT` и marker claim `typ=Bearer`; это не привязка шаблона к Keycloak. `Accounts:FirstAccountId` со значением `1` подходит только для пустого домена без конфликтов с legacy ID. После настройки запустите Account service:

```sh
docker compose up -d --no-deps account-service
```

После изменения только JSON перезапустите сервис командой `docker compose restart account-service`; пересборка образа не нужна, hot reload нет. Изменения Compose YAML или переменных окружения требуют пересоздания контейнера через `docker compose up`, одного `restart` недостаточно.

Каталог volume должен быть доступен на запись UID контейнера. Созданный конфиг имеет режим `0600` и владельца container UID. Entry point не меняет владельца существующих файлов: если host UID не совпадает, оператор должен настроить владение/права каталога или редактировать файл с подходящими правами. Не используйте `chmod 777`.

## Deployment and account ID allocation

The backend Compose configuration uses the shared `MYSQL_USER` and `MYSQL_PASSWORD` for Users, Campaign, and Account services, with `ACCOUNTS_DATABASE` as Account's separate database. On a fresh MySQL initialization, the init script creates that database if needed and grants the already-created shared user access to it. Existing MySQL databases are not changed by editing `.env`; for an existing database, the shared user must already have the required privileges on `ACCOUNTS_DATABASE`. This transition does not change database users or passwords, alter existing privileges, or delete data. Start and stop services using the deployment's normal Compose procedure. `ACCOUNT_SERVICE_KEY` configures the gateway's confidential caller credential and is passed to the service as `InternalAuth:ApiKey`; keep it separate from `INTERNAL_SERVICE_KEY`. Provider settings are supplied through the mounted JSON file described above. `LegacyGroups` remains a separate optional validator for historical JWTs, not an OIDC provider or issuer; when enabled, it uses the existing public key at the configured `PublicKeyPath`.

`FirstAccountId` must be a positive integer in the database's supported integer range. Its default of `1` is appropriate only for a fresh, empty domain with no legacy ID collisions. Existing legacy profiles or campaign grants may reference the same integer IDs, including references outside the legacy authentication table. Do not enable the new account-ID flow until an operator allocates a free range above every legacy user reference and configures the initial ID accordingly. There is no automatic migration, merging, or deletion of legacy data. Changing `FirstAccountId` does not rename IDs already issued.

## Personal access tokens

The private management API requires both `X-Pat-Management-Key` and `Authorization: Bearer <OIDC access-token>`. The bearer token must pass the configured OIDC validation and resolve to an account; legacy group tokens and PATs are rejected. The owner is derived from the validated identity, never from request data. Configure `PatManagement:ApiKey` or `PatManagement:ApiKeyFile` independently from the existing `InternalAuth` key and `ACCOUNT_SERVICE_KEY`. Leaving both management settings unset preserves existing startup compatibility but makes these endpoints return 503. Supplying both, or a configured key shorter than 32 UTF-8 bytes, fails startup.

| Method and path | Request | Success | Other statuses |
| --- | --- | --- | --- |
| `GET /internal/account/pats` | No body | `200` with an array of `{id,name,createdAt,campaignId,permissions}` | `401` invalid caller credentials; `403` insufficient OIDC scopes; `503` management key unavailable or dependency failure |
| `POST /internal/account/pats` | `{name,campaignId,permissions}` (`campaignId` nullable; `permissions` non-empty) | `201` flat object `{token,id,name,createdAt,campaignId,permissions}`; `token` is shown only in this response | `400` invalid name, campaign ID, or grant; caller statuses as above |
| `PUT /internal/account/pats/{id}` | `{permissions}` | `204`; replaces only grants | `400` invalid grants; `404` token absent or not owned by caller; caller statuses as above |
| `DELETE /internal/account/pats/{id}` | No body | `204`, including absent or non-owned IDs | Caller statuses as above |

Supported grants are `characters.read/create/update/delete`, `world.read/create/update/delete`, `system.read/create/update/delete`, and `catalog.read/create/update/delete`. `system` grants cover template/view/formula definitions and published system rules, not character values. `catalog` grants separately cover the item and skill catalog APIs; neither older grants nor campaign character-inventory grants imply `catalog.*`. Adding the catalog grants changes only the allowlist: existing PAT permission arrays are not migrated or automatically expanded. Migration `20261202090000_RenameSheetPatPermissions` translates the four exact legacy `sheet.*` grant strings in stored PAT permission arrays to `system.*` when the normal Account migration chain runs. It preserves unrelated permissions and token identity/secrets; duplicate resulting entries are collapsed. This describes the migration definition, not an assertion that it has been applied to any database. Deploy the Account migration and the coordinated Gateway/Profile support for `system.*` together; until those components agree on the permission vocabulary, PAT authorization can be interrupted. Duplicate grants are normalized to one entry; unknown grants and an empty set are rejected. Names are trimmed and must not be empty. Campaign IDs are nullable or positive integers; campaign existence is checked by the BFF, not Account. PAT secrets are `tdn_pat_` plus base64url encoding of 32 cryptographically random bytes. Only their lowercase SHA-256 hash is stored. Revocation deletes the row. PAT validation performs an uncached, no-tracking database lookup, so changes are observed by validations that begin after the update or revocation.

## Tests and integration checks

```sh
python3 -m unittest discover -s apps/backend/account-service/Tests/Bootstrap -v
dotnet test apps/backend/account-service/Tests
dotnet test apps/backend/Tdn.Shared/Tests
```

Gateway Python unit tests should run in the gateway image with the complete gateway source mounted at `/workspace/apps/backend/api-gateway` and that directory as the working directory. The isolated real-identity-provider harness is `bash apps/backend/tests/oidc/run.sh`; it scopes its project, volumes, and temporary secrets, and exercises volume bootstrap/preservation, provider configuration switching with Account-only restarts and no image rebuild, Code+PKCE, parallel MySQL provisioning, a test-only two-issuer binding, registration/rotation/restoration, and outages.

Do not use `apps/backend/tests/test.sh` or `test-ci.sh` for the current authentication flow: these are legacy password-grant harnesses with destructive behavior and are not suitable against valuable data.
