# Formulas, virtual fields and computed sheets

## Formula definitions

The collection is `/api/campaigns/{campaignId}/system/formulas`. Administrators write definitions. Member reads follow [campaign settings](campaigns.md#settings). See [list and request conventions](README.md#characters-and-game-system-conventions).

| Method and suffix | Body | Success |
|---|---|---|
| `GET` collection | — | `200` Metadata array |
| `POST` collection | `{name, data: {expression, parameters}}` | `201` full formula and `Location` |
| `GET /{formulaId}` | — | `200` full formula |
| `PUT /{formulaId}` | `{name}` | `200` Metadata |
| `PATCH /{formulaId}` | Changed Metadata fields | `200` Metadata |
| `PUT /{formulaId}/data` | `{expression, parameters}` | `200` Data |
| `PATCH /{formulaId}/data` | Changed Data fields | `200` Data |
| `DELETE /{formulaId}` | — | `204` |

Metadata is `{id, campaignId, name}`. A full formula adds `data`. Creation requires a nonblank name and valid Data together:

```json
{"name":"Scale","data":{"expression":"score * factor","parameters":["score","factor"]}}
```

`expression` must be nonblank and parse as NCalc. `parameters` is an ordered array of unique, nonblank, case-sensitive names. Declare every parameter used in the expression. Unused declarations are allowed. Saving checks syntax and declarations, not the result. Invalid formulas return `400 invalid_formula`.

Deletion returns `409 formula_in_use` while a template virtual field or a [skill definition](catalog.md#definitions-and-publication), including a hidden one, references the formula. Already captured skill snapshots do not block deletion.

## Template virtual fields

Write `virtualFields` through [template Data](templates.md). Each field specifies `key`, `title`, `description`, `resultType` (`Integer` or `Number`), a campaign `formulaId` and `bindings`. Each binding maps an exact parameter name to one source:

| Source | Example |
|---|---|
| Base field | `{"kind":"Base","fieldKey":"strength"}` |
| Virtual field | `{"kind":"Virtual","fieldKey":"power"}` |
| Finite numeric constant | `{"kind":"Constant","value":2}` |

Bind every used parameter and only declared names. `parent` is an ordinary parameter. Use `{}` with a parameterless expression. A field source has no `value`; a constant has no `fieldKey`. New references must match the specified kind in the resulting template. Removing a target does not rewrite saved bindings. An unchanged reference can remain unresolved and does not switch kinds. Personal virtual fields and per-character formula overrides are not inputs.

## Computed sheet

`GET /api/campaigns/{campaignId}/characters/{characterId}/sheet?mode=computed` and `GET /api/campaigns/{campaignId}/characters/{characterId}/computed-sheet` return the same result. Both require character read access, not definition access. The latter is also the bot endpoint. The [raw sheet](characters.md#sheets) does not apply skill modifiers.

The response contains `description`, `baseFields`, `virtualFields` and `modifierResults`. Match fields by `key`. Base fields expose `effectiveValue`. A virtual result looks like:

```json
{"key":"power","title":"Power","description":"","resultType":"Number","value":20,"diagnostic":null}
```

Each modifier result is `{sourceKind, sourceId, target, operation, value, diagnostic}`. Calculations use current field values and [active skill snapshots](character-catalog.md#skill-activation). For a target, successful additions are summed and added before multiplication. Results are transient. Reading a sheet never changes stored values.

Built-in function names are case-insensitive. One outer pair of braces around an expression is accepted. String-to-number coercion and boolean arithmetic are disabled. `Integer` results round to the nearest signed 64-bit integer, with ties away from zero. `Number` results must be finite. Boolean, string and null final results are invalid.

A failed field or modifier has `value: null` and a diagnostic `{code, message}`. Codes include `missing_formula`, `syntax_error`, `unknown_parameter`, `missing_input`, `invalid_reference`, `unknown_reference`, `cycle`, `dependency_error`, `type_error` and `arithmetic_error`. Independent calculations continue with HTTP `200`. An unavailable required document for an existing formula is a storage failure, not a local calculation diagnostic.
