# Characters, assignments and sheets

The collection is `/api/campaigns/{campaignId}/characters`. Below, `C` is a character at `/{characterId}` within that collection. See [request conventions](README.md#characters-and-game-system-conventions) and [Gateway grants](gateway.md).

Administrators can read and write all characters. Other members can read assigned characters and edit those assigned with `canWrite: true`. An unassigned member requesting a specific character gets `403`; missing characters, characters from another campaign and hidden campaigns return `404`.

## Character cards

| Method and path | Request | Success |
|---|---|---|
| `GET` collection | [List parameters](README.md#lists), optional `importance` | `200` accessible Metadata array |
| `POST` collection | `{name, description?, importance?}` | `201` full character and `Location` |
| `GET C` | — | `200` full character, `Cache-Control: no-store` |
| `PUT C` | `{name, description, importance}` | `200` Metadata |
| `PATCH C` | Any subset of `name`, `description`, `importance` | `200` Metadata |
| `DELETE C` | — | `204` |

Creation and deletion require administration rights. The name must not be blank. On creation, `description` defaults to `""` and omitted `importance` uses the [campaign default](#default-importance). Valid values are `Background`, `Secondary` and `Key`. The importance filter combines with search and access restrictions. The collection can be empty even when the campaign has characters.

Writers can replace Metadata with PUT or edit it with PATCH. For example, `{"description":""}` clears the short description without changing the name, importance, Markdown page or field values. Omitted properties stay unchanged. `null` is invalid for all three properties.

Metadata is `{id, campaignId, name, description, importance}`. The full response adds [effective permissions](permissions.md#character) and `data.baseValues`, an array of applicable saved values. A newly created character starts with `[]`. Defaults, calculated values and the Markdown page are not part of this array.

```json
{
  "id":"2ef827fa-0836-4d15-97b1-ada7022a03dc",
  "campaignId":7,
  "name":"Iva",
  "description":"Scout",
  "importance":"Key",
  "permissions":{"canWrite":true,"canManageAccess":false},
  "data":{"baseValues":[{"key":"strength","value":12}]}
}
```

Deletion removes assignments and character-owned inventory, preserving shared definitions and other characters. Linked journal participants keep the character's name, side and position without the live link. After SQL commit the service attempts to remove the character's Data, page and local inventory documents.

## Default importance

`GET /api/campaigns/{campaignId}/characters/settings` returns the effective setting to administrators and campaign members, even without a character assignment or definition access. If the campaign has no setting, the service uses `Characters:DefaultImportance` without saving a document.

Only administrators can change this setting. PUT requires `defaultImportance`; PATCH accepts the same body or `{}` to leave the setting unchanged. Both return `200` with the effective setting:

```json
{"defaultImportance":"Secondary"}
```

The change affects subsequent character creation and [generation](bestiary.md#create-a-character-from-a-creature) when `importance` is omitted. Explicit values take precedence. Existing characters keep their importance.

## Assignments

Only administrators can list or change explicit grants. Each assignment is `{userId, canWrite}`. `false` grants read access, not write access. The target must be a current campaign member. Removing membership removes that member's assignments in the campaign.

| Method and path | Request | Success |
|---|---|---|
| `GET C/assignments` | — | `200` assignment array |
| `PUT C/assignments/{userId}` | `{"canWrite":false}` or `{"canWrite":true}` | `201` and `Location` on insert, `200` on replacement; both return the assignment |
| `DELETE C/assignments/{userId}` | — | `204`; a missing link returns `404` |

## Field edits

`PATCH C/fields` takes `application/merge-patch+json`. Each top-level property is an exact [base field key](templates.md#field-identity-and-values). Send a compatible value to set it or `null` to reset it to the template default:

```json
{"strength":0,"trained":false,"nickname":"","tags":[],"title":null}
```

The service validates the whole batch. A rejected change leaves every field unchanged. Omitted keys are untouched. `{}` is a no-op. Success returns `204`. Unknown fields, virtual targets and incompatible values are invalid. A reset does not delete the field definition.

## Character Markdown content

`GET C/content` returns `200` with raw `text/markdown; charset=utf-8`, empty when no page exists. `PUT C/content` takes UTF-8 Markdown and returns `204`. A zero-byte body clears the page; whitespace is content. Page changes do not edit the short description or field values. There is no document DELETE or revision parameter.

## Sheets

`GET C/sheet` and `GET C/sheet?mode=raw` return `{description, baseFields}`. Each active field appears in template order as `{key, title, description, valueType, options, effectiveValue, isExplicit}`. An applicable saved value gives `isExplicit: true`. Otherwise the result uses the current default without writing it back.

`GET C/sheet?mode=computed` applies active modifiers and adds virtual fields and modifier results. `GET C/computed-sheet` serves the same [computed sheet](formulas.md#computed-sheet). An invalid or repeated `mode` on `/sheet` returns `400 invalid_mode`.

See [items, skills and `SetSkillActive`](character-catalog.md) for character-owned inventory and [generation](bestiary.md#create-a-character-from-a-creature) for creation from a creature.
