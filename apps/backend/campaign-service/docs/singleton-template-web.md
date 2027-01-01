# Using the campaign template from a client

All paths below start at `/api/campaigns/{campaignId}`. The campaign selects its only template. Neither a template list nor a `templateId` is needed.

| Client action | Request and result |
|---|---|
| Load definitions | `GET /system/template` returns the name, description and both ordered field lists in one response. |
| Edit definitions | Update Metadata at `/system/template` and field lists at `/system/template/data`. PATCH preserves an omitted list; a supplied list replaces it in full. |
| Create a character | `POST /characters` takes a name and optional description and importance. Use the returned `id` and `permissions`. |
| Edit saved values | `PATCH /characters/{characterId}/fields` takes a map of field keys to values or `null` for reset. Read the resulting sheet separately. |
| Display results | Choose `/sheet` for raw values or `/sheet?mode=computed` for skill effects and virtual results on the character. Match results by `key`, not position. |
| Display a saved layout | `GET /system/presentation/resolve?contextKey=...` returns the full view and parameters. Resolve client field references against the separately authorized sheet. |

Use the exact case of each field key. A label change does not change the key. A new key identifies a different field. Formula bindings and skill targets use `fieldKey` with the expected kind. `parent` has no special binding syntax. A missing target or a local calculation diagnostic does not mean that the whole sheet failed.

Keep unknown Layout parameters when editing a tree. The [startup migration](../README.md#startup-and-migration) converts Widget nodes to Layout nodes with composite parameters. `params.legacyWidget` retains the source parameters, keyed sources and original format. `legacyFormatError` marks a format that could not be converted into parts. These are stored client parameters, not additional node properties.

See [template fields](templates.md), [character access and edits](characters.md), [formulas](formulas.md), [views](views.md) and [Gateway routing](gateway.md). This describes the service interface, not the implementation status of any client.
