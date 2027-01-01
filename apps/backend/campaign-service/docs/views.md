# Views and presentation contexts

Paths are relative to `/api/campaigns/{campaignId}/system`. Administrators edit views and presentation settings. Member reads depend on [definition access](campaigns.md#settings). Reading or resolving a view does not read a character, calculate a sheet or grant character access.

## Views

| Method and path | Request | Success |
|---|---|---|
| `GET /views` | [List parameters](README.md#lists) | `200` Metadata array |
| `POST /views` | `{name}` | `201` full view and `Location` |
| `GET /views/{viewId}` | — | `200` full view |
| `PUT /views/{viewId}` | `{name}` | `200` Metadata |
| `PUT /views/{viewId}/data` | `{roots}` | `200` Data |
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

## Presentation

`GET /presentation` returns two independent maps, both empty if no settings have been saved. `PUT /presentation` replaces both maps and returns the saved settings with `200`:

```json
{
  "defaults":{"character/main":"60cb45f1-d928-453c-8a57-37303bf8c703"},
  "contextParams":{"character/main":{"density":"compact"},"sidebar":null}
}
```

Context keys are nonempty, exact strings. Each default must identify a view in this campaign. A parameter value can be any JSON, including explicit `null`, with or without a default. To unassign a view without losing parameters, omit the assignment from the replacement `defaults` but keep the relevant `contextParams` entries.

`GET /presentation/resolve?contextKey=character%2Fmain` returns `200 {contextKey, view, contextParams}` with the full selected view and the parameter value or `null`. Send one URL-encoded key. An absent, empty or repeated key returns `400 invalid_context_key`. An unmapped key returns `404 view_not_configured`.

Deleting a view selected by any default returns `409 view_in_use`. Remove every assignment to that view before deleting it. Deletion leaves other views, assignments and context parameters intact.
