# Resource permissions

The Gateway forwards the verified `X-Subject`. These reads describe the current caller, not a selected user. They do not grant rights or replace checks on subsequent writes.

## Campaign

`GET /api/campaigns/{campaignId}` includes `permissions` with `canWrite` for metadata and `canManageAccess` for membership. Both are true for a campaign administrator, matching Group or global Admin, and false for ordinary members. A hidden or missing campaign returns `404`. There is no separate campaign permissions route. Lists and rename responses contain only [campaign metadata](campaigns.md).

## Character

`GET /api/campaigns/{campaignId}/characters/{characterId}` returns the [full character](characters.md#character-cards) with `Cache-Control: no-store`. Its `permissions` object contains two booleans:

```json
{"canWrite":false,"canManageAccess":false}
```

An assigned member can read. A writable assignment also allows edits to Metadata, field values and Markdown, but not assignment management or character deletion. Campaign administrators, matching Groups and global Admins have both permissions. Only administrators can list or change [assignments](characters.md#assignments).

An ordinary member without an assignment receives `403`. Missing or cross-campaign characters and hidden campaigns return `404`. A denied read never returns an all-false permissions object. There is no separate permissions endpoint or `canRead` flag. Lists, Metadata updates and sheets omit `permissions`.
