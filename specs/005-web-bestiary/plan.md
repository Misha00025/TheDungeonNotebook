# Campaign Web Bestiary — implementation plan

**Status:** Approved  
**Scope:** One Campaign Web delivery against the [approved specification](spec.md) and [Bestiary HTTP contract](../004-campaign-bestiary/web-api-contract.md). Source references below are relative to `apps/web/apps/campaign/src/workspace` unless noted.

## Constitution check

The creature and the ordinary character own separate identities, data, and lifecycles. Share how the GM edits a sheet, not the resource being edited. Use the existing implementation with different data and commands first. Where it currently assumes live character state, separate that dependency from the shared action and switch both consumers to the same implementation.

Campaign Web owns navigation, editing, and pending operations. Campaign Service authorizes requests, persists changes, and resolves generation. Rely on the agreed contract, not an assumed backend implementation. The only change outside Campaign Web is an additive icon in the shared Web package. Preserve ordinary GM, player, card, and preview behavior.

## 1. Open a creature from the navigator

Extend the Characters pattern in `CampaignNavigator.tsx:356–375,836–856,1117–1152`: reuse named leaves, selection, search, open handling, and toolbar actions in the existing tree. Add a dragon to `packages/shared/src/ui/NavigationIcon/NavigationIcon.tsx` under `apps/web` and use it for the Bestiary section. Share one directory of creature names and IDs between the tree and the character creation form.

Gate both consumers on confirmed GM campaign access (`Shell.tsx:150–160,195`). Scope data to session and campaign. Recheck access for restored tabs and suppress protected data on access loss. Keep creatures out of ordinary character lists and assignments.

Add a creature request to `WorkspacePageRequest.ts:10–66`, dispatch it in `WorkspacePage.tsx:63–88`, and preserve its identity through `WorkspaceLayoutStorage.ts:90–148`. Key the tab and draft scope by campaign, resource kind, and creature ID. Opening the same creature activates its existing tab.

Reuse the name-entry interaction from `CreateCharacter.tsx:72–86` for the tree's create action. Submit the creature name, then open the returned creature. Reuse the sheet metadata editor for rename and the navigator's confirmation flow for deletion. Update the directory and tab title after confirmation; close the matching tab on confirmed deletion.

## 2. Edit one sheet across all its surfaces

Keep the header, page definitions, grouped tabs, active panel, and dirty-scope placement together in the existing sheet composition (`CharacterSheet.tsx:308–345,1259–1353`). Bind identity, permitted actions, and resources at the sheet entry point. Move shared composition and interaction logic out of character-only bindings where needed. Both consumers must use the result. Keep ordinary character sharing, importance, and live-play controls with the ordinary character.

| GM action | Existing shared behavior | Extension for the creature |
|---|---|---|
| Edit a field where it appears | `CharacterSheet.tsx:931–987`, `CharacterStatsTable.tsx:32–65`, `CharacterPresentation.tsx:48–75`, `PresentationRenderer.tsx:287–313`: reuse the typed inline editor and `renderValue` path in the table, header, and configured pages. | Keep one draft per base field ID across these surfaces. Display a range as **8–12**. In the same editor, switch between a fixed value and two bounds; clearing removes the rule. Use the same validation, commit, and recovery path wherever the field appears. |
| Read and edit «О персонаже» | `CharacterContent.tsx:6–80` and `CharacterSheet.tsx:1292–1321`: share Markdown viewing, editing, cancellation, deletion, and conflict recovery. | Bind the same content operations to the creature collection and campaign permissions. Include the description draft in the save-before-creation check. |
| Add or change an item or skill | `CharacterCatalogPanel.tsx:125–170`, `CharacterCatalogAddDialog.tsx:468–530`, `PresentationCatalog.tsx:101–115`: share the list, open action, catalog chooser, preview, and item quantity editor. | Keep an ordinary addition guaranteed by default. Offer a chance on the entry. For **«Один из»**, use the same chooser to add alternatives of the current kind. Edit the inclusion chance once on the group and positive relative weights on its alternatives. |

Show all active base fields in template order in **«Все характеристики»**. Keep explicit zero and `false` distinct from unset. Validate ordered bounds using the field's numeric type. Display authored rules separately from template fallbacks; expose incompatible and unavailable rules for removal. Use campaign presentation assignments and keep configured catalog nodes bound to the same choices as their tool tabs. When a node requires a computed result unavailable on the creature, show that limitation in place. Do not fetch an ordinary character snapshot or invent a rolled value.

## 3. Coordinate saving with creation

Use the authenticated, lossless transport in `api.ts:23–55,81–105`. Share path-relative operations where the contracts match. Keep exact revisions, integer bounds, and quantities. Bind each save to the resource it actually changes:

| Resource | Save boundary |
|---|---|
| Name and deletion | Creature metadata revision |
| Markdown and base fields | One shared content revision; serialize writes through the existing sheet content writer (`CharacterSheet.tsx:619–698`) |
| Individual item or skill | Entry revision for changes and removal; quantity applies only to items |
| Weighted groups | Complete ordered group list and its own revision per kind |

Both creation entry points consult the **selected creature's** editing state. Use the existing scoped dirty lookup (`Workspace.tsx:360–414`) to locate pending edits, and keep validation, save, and recovery with the editors that own them. A dirty flag alone cannot confirm a successful save.

1. If a write is in flight, await its outcome. For outstanding edits, offer **«Сохранить и продолжить»** or **«Отмена»**. Preserve the character form and the creature draft on cancellation.
2. On confirmation, run the existing save actions. Apply each confirmed result only to its own changes. For successive writes sharing a revision, use the revision returned by the preceding confirmed save from the same edit sequence. A background read must never silently rebase a draft.
3. If validation fails, a conflict occurs, or a save is uncertain, stop before generation. Show the affected editor and keep unsaved input. Do not resend successful changes. Reuse the sheet's server snapshot and explicit recovery actions.
4. Immediately before a new creation request, recheck the selected source and its pending changes. An explicit retry of an already submitted request is a replay of that request, not a new save-and-create sequence.

## 4. Submit through the ordinary creation form

Use one `CreateCharacter.tsx:13–86` form. The creature header opens it with the source selected. The ordinary entry starts without a source and offers selection by name. Directory failure leaves source-free creation usable; never silently drop a selected source.

Keep name and optional importance in the existing submission flow. Without a source, preserve the ordinary request. With a source, send `CreateCharacterFromCreature` to the campaign's `bestiary/commands` endpoint with the selected `creatureId`, request ID, name, and optional importance. On an uncertain outcome, retain the exact target and body for explicit retry, including the source ID. Use the same replay discipline for creature creation and individual catalog additions.

On confirmation, use `CampaignNavigator.tsx:1160–1166` to refresh the ordinary character directory and open the returned character ID. The service initializes the character, including its Markdown copy. Web performs no follow-up initialization.

## Verification

- **Production gate:** from `apps/web`, run `npm run typecheck --workspace @tdn/campaign` before changing tests. Check the shared icon export with the shared package's standard typecheck.
- **One focused scenario:** `CreateCharacter.test.tsx:27–89` covers ordinary submission and retry, not creation from an edited creature. After the gate passes, exercise the real Web flow with a controlled HTTP boundary: change health from 12 to 16, confirm saving, verify generation waits for the successful field write and uses the selected source, then verify the confirmed ordinary character ID is opened. Typecheck the test and run only that scenario with the Campaign `test:run` script.
- **Final build:** from `apps/web`, run `npm run build:campaign` including its asset check.
- **Acceptance:** trace both consumers through the shared implementation. On the real service, verify the [acceptance scenarios](spec.md#acceptance), including both creation entries, in-place range changes, a blocked save, and the independent Markdown copy. Check ordinary creation and editing in the same campaign. Report any service-dependent checks that remain unavailable separately from build and unit-test results.
