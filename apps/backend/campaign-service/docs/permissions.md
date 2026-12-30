# Resource permissions

The Gateway forwards the verified `X-Subject`. These reads describe the current caller, not a selected user. They do not grant rights or replace checks on subsequent writes.

## Campaign

`GET /api/campaigns/{campaignId}` includes `permissions` with `canWrite` for metadata and `canManageAccess` for membership. Both are true for a campaign administrator, matching Group or global Admin, and false for ordinary members. A hidden or missing campaign returns `404`. There is no separate campaign permissions route. Lists and rename responses contain only [campaign metadata](campaigns.md).

## Character

`GET /api/campaigns/{campaignId}/characters/{characterId}/permissions` returns `200` with `Cache-Control: no-store` and three booleans:

```json
{"canRead":true,"canWrite":false,"canManageAccess":false}
```

An assigned user can read. A writable assignment also allows character metadata and sheet edits, but not assignment management or character deletion. Campaign administrators, matching Groups and global Admins have all three permissions. The assignment list remains administrator-only.

A member without an assignment receives `403`. Missing or cross-campaign characters and hidden campaigns return `404`. The service reads current SQL access data without fetching the sheet or calculating values. A denied read never returns an all-false permissions object.
