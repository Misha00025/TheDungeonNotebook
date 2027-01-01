# Campaign template and field definitions

Each campaign has one template at `/api/campaigns/{campaignId}/system/template`. The campaign creates it with its own name, an empty description and empty field lists. Renaming the campaign does not rename the template. There is no template selector, collection, create or delete operation.

Administrators edit definitions. Members can read them when [campaign settings](campaigns.md#settings) allow it. See [request conventions](README.md#characters-and-game-system-conventions).

| Method and suffix | Body | Success |
|---|---|---|
| `GET` | — | `200` Metadata with `data` |
| `PUT` | `{name, description}` | `200` Metadata |
| `PATCH` | Changed Metadata fields | `200` Metadata |
| `PUT /data` | `{baseFields, virtualFields}` | `200` Data |
| `PATCH /data` | Changed lists | `200` Data |

Metadata is `{campaignId, name, description}`. The name must not be blank. A Data write takes the lists directly, without the `data` wrapper. Omit a list on PATCH to leave it untouched; send `[]` to empty it. The service validates the resulting lists together, so a virtual field can reference a base field supplied in the same request.

Example full read:

```json
{
  "campaignId": 7,
  "name": "Expedition",
  "description": "",
  "data": {
    "baseFields": [
      {"key":"strength","title":"Strength","description":"","valueType":"Integer","value":10,"options":[]}
    ],
    "virtualFields": [
      {
        "key":"power","title":"Power","description":"","resultType":"Number",
        "formulaId":"efc14798-1947-4616-b616-4e9706dbada1",
        "bindings":{"score":{"kind":"Base","fieldKey":"strength"},"factor":{"kind":"Constant","value":2}}
      }
    ]
  }
}
```

## Field identity and values

All shown field properties are required. Array order is display order. `key` is a nonblank, case-sensitive identifier shared by both lists. A duplicate in either list or across lists returns `400 duplicate_field_key`. Edit `title` to rename the display label. Changing `key` creates a different field. Do not send field UUIDs, positions or type revisions.

The base field's `value` is its default. The same value rules apply to saved fields:

| `valueType` | JSON value |
|---|---|
| `Integer` | Exact signed 64-bit integer, including integral spellings such as `1.0` |
| `Number` | Finite double |
| `String` | String, including `""` |
| `Boolean` | `true` or `false` |
| `SingleChoice` | One current option key |
| `MultiChoice` | Array of distinct current option keys, including `[]` |

`options` is an ordered array of `{optionKey, title}` with unique, nonblank, case-sensitive keys. Use `[]` for non-choice fields. An incompatible default is rejected. For virtual field types, formula selection and parameter sources see [bindings](formulas.md#template-virtual-fields).

Removing a field hides its saved values without deleting them. Restoring a compatible base field with the same key can make them effective again. Changing its type and then changing back does **not** revive an old value. An unavailable choice makes the entire saved selection inapplicable. The [character sheet](characters.md#sheets) uses the current default until an applicable value exists.
