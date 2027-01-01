# Views and presentation contexts

Paths are relative to `/api/campaigns/{campaignId}/system`. Administrators edit views and presentation settings. Member reads depend on [definition access](campaigns.md#settings). Reading or resolving a view does not read a character, calculate a sheet or grant character access.

## Views

| Method and path | Request | Success |
|---|---|---|
| `GET /views` | [List parameters](README.md#lists) | `200` Metadata array |
| `POST /views` | `{name}` | `201` full view and `Location` |
| `GET /views/{viewId}` | — | `200` full view |
| `PUT /views/{viewId}` | `{name}` | `200` Metadata |
| `PATCH /views/{viewId}` | `{name}` or `{}` | `200` Metadata |
| `PUT /views/{viewId}/data` | `{roots}` | `200` Data |
| `PATCH /views/{viewId}/data` | `{roots}` or `{}` | `200` Data |
| `DELETE /views/{viewId}` | — | `204` unless assigned |

Metadata is `{id, campaignId, name}`. The name must not be blank. A full view adds `data`, initially `{"roots":[]}`. To save a tree, PUT the Data directly:

```json
{
  "roots": [
    {
      "kind":"layout","nodeKey":"main","title":"Overview",
      "params":{"columns":[1,2]},
      "children":[
        {"kind":"layout","nodeKey":"score","title":"Score","params":{"fieldKey":"strength"},"children":[]}
      ]
    }
  ]
}
```

Every node requires all five properties. `kind` must be `layout`. `nodeKey` must be nonblank and unique across the entire tree. `title` is a string. `roots` and `children` are ordered arrays. `params` can be any JSON value, including `null`. The service preserves parameters without interpreting references or formatting. There is no Widget node, node-level `sources` or `format`, or source projection endpoint.

Use `application/merge-patch+json` for PATCH. Renaming a view leaves its tree unchanged. A supplied `roots` array replaces the whole tree, even on PATCH. To clear it send `{"roots":[]}`. An empty patch returns the current part unchanged. Neither `name` nor `roots` accepts `null`.

## Presentation

`GET /presentation` returns two independent maps, both empty if no settings have been saved. `PUT /presentation` replaces both maps and returns the saved settings with `200`:

```json
{
  "defaults":{"character/main":"60cb45f1-d928-453c-8a57-37303bf8c703"},
  "contextParams":{"character/main":{"density":"compact"},"sidebar":null}
}
```

Context keys are nonempty, exact strings. Each default must identify a view in this campaign. A parameter value can be any JSON, with or without a default. PUT preserves explicit `null` values in `contextParams`.

`PATCH /presentation` returns `200` with both resulting maps. Omit a map or entry to leave it unchanged. To unassign the view above without losing the `density` setting, send:

```json
{"defaults":{"character/main":null}}
```

In a patch, `null` removes an entry from the addressed map. To remove the parameters instead, send `{"contextParams":{"character/main":null}}`. Objects merge recursively, arrays and scalars replace their previous values, and `null` inside a replacement array stays in the array. Neither map itself may be `null`.

`GET /presentation/resolve?contextKey=character%2Fmain` returns `200 {contextKey, view, contextParams}` with the full selected view and the parameter value or `null`. Send one URL-encoded key. An absent, empty or repeated key returns `400 invalid_context_key`. An unmapped key returns `404 view_not_configured`.

Deleting a view selected by any default returns `409 view_in_use`. Remove every assignment to that view before deleting it. Deletion leaves other views, assignments and context parameters intact.
