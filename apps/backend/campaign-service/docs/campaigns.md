# Campaigns, membership and settings

The collection is `/api/campaigns`. Paths below start there. The [Gateway](gateway.md) supplies the verified JSON `X-Subject`, for example `{"type":0,"id":101}` for a user. Send `application/json` for POST and PUT and `application/merge-patch+json` for PATCH. Omitted PATCH fields keep their values. Do not send IDs, permissions or revisions as writable fields.

## Campaigns

| Method and path | Request | Success |
|---|---|---|
| `GET /api/campaigns` | Optional `search`, `sort`, `order`, `offset`, `limit` | `200` array of `{id,name}` |
| `POST /api/campaigns` | `{"name":"Ember"}` | `201` full campaign and `Location` |
| `GET /{campaignId}` | — | `200` full campaign |
| `PUT /{campaignId}` | Required nonblank `name` | `200` `{id,name}` |
| `PATCH /{campaignId}` | Optional nonblank `name` | `200` `{id,name}` |
| `DELETE /{campaignId}` | — | `204` |

Example full campaign:

```json
{"id":7,"name":"Ember","permissions":{"canWrite":true,"canManageAccess":true}}
```

Users list their memberships; global admins can list all campaigns. Groups cannot list or create campaigns. A campaign-scoped token restricts the result before pagination. Search matches a literal substring of the name without regard to case. Sort by `id` (default) or `name`, with `order=asc` or `desc`. Use a nonnegative offset and a positive limit. `X-Total-Count` counts authorized matches before pagination.

Creation also creates a [template](templates.md) with the campaign name. A User becomes its first administrator; a global Admin creates a campaign without members. There is no `administratorUserId`, `requestId` or creation-status route. Do not automatically repeat an ambiguous POST. Renaming requires administration rights and does not rename the template. Deletion requires administration rights and removes campaign-owned SQL records before attempting to clean up MongoDB documents, settings and live Markdown files. These stores do not share a transaction. Migration archives remain separate.

## Membership

Only callers with `permissions.canManageAccess` may manage or list memberships.

| Method and path | Request | Success |
|---|---|---|
| `GET /{campaignId}/members` | — | `200` array of `{userId,isAdmin}` |
| `PUT /{campaignId}/members/{userId}` | `{"isAdmin":false}` | `201` and `Location` for a new member, `200` for an update; both return the membership |
| `DELETE /{campaignId}/members/{userId}` | — | `204` |

Removing a member removes that user's character assignments in the same campaign, not the characters. Demoting or removing the last administrator member returns `409 last_campaign_admin`. A missing membership on DELETE returns `404`.

## Settings

`GET /{campaignId}/settings` returns the effective settings to a caller with campaign access. Administrators can replace them with PUT or update them with PATCH on the same path. Successful writes return the effective settings (`200`).

```json
{"access":{"membersCanReadDefinitions":false}}
```

The value must be boolean. Until a campaign stores a value, `Access:MembersCanReadDefinitions` supplies the default. The setting controls member reads of template, formula and View definitions and presentation configuration. It does not grant character access or restrict administrators.
