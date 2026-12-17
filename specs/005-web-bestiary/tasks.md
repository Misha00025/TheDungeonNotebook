# Campaign Web Bestiary — implementation tasks

**Status:** Draft for approval  
**Inputs:** [Specification](spec.md) · [Approved plan](plan.md) · [Bestiary HTTP contract](../004-campaign-bestiary/web-api-contract.md)

One Web delivery. Complete T001–T012 before changing tests. Source paths are relative to `apps/web/apps/campaign/src/workspace` unless otherwise stated. Run all commands from `apps/web`.

## Find and maintain a creature

- [ ] T001 Extend `api.ts` and the workspace types for creature metadata, directory reads, creation, rename, and deletion. Use the existing authenticated transport, exact revision encoding, and error handling. Keep creature IDs separate from ordinary character IDs throughout.
- [ ] T002 Add the dragon glyph to `apps/web/packages/shared/src/ui/NavigationIcon/NavigationIcon.tsx`. In `CampaignNavigator.tsx` and `Shell.tsx`, expose the Bestiary section and its searchable named leaves through the existing GM tree. Share the directory with the creation form. Scope it to the session, campaign, and confirmed admin access; clear protected results on access loss.
- [ ] T003 Wire creature selection through `WorkspacePageRequest.ts`, `WorkspacePage.tsx`, `WorkspaceDisplay.tsx`, and `WorkspaceLayoutStorage.ts`. Open or activate the sheet by campaign, resource kind, and creature ID. Restore only with confirmed access. Keep tab titles, drafts, and close actions scoped to that creature.
- [ ] T004 Connect the navigator's create action to the existing name-entry interaction in `CreateCharacter.tsx`. Open the confirmed creature. Reuse metadata editing and deletion confirmation for rename and removal. Refresh the tree and tab title on success; close the corresponding sheet only after confirmed deletion. Keep ordinary character lists and assignments separate.

## Edit the shared sheet

- [ ] T005 Use the existing `CharacterSheet.tsx` header, configured pages, grouped tabs, active panel, and dirty scopes for both consumers. Where character-specific bindings prevent direct reuse, extract the shared behavior once and move both consumers onto it. Supply distinct data, permissions, and commands. Preserve ordinary GM, player, card, and preview behavior.
- [ ] T006 Bind `CharacterContent.tsx` and field editing to the contract's Markdown and sheet operations in `api.ts`. Share the content writer and recovery flow from `CharacterSheet.tsx`. Serialize field and Markdown writes against their common content revision. Keep drafts intact on conflict, preserve confirmed edits, and never advance a dirty draft's baseline from a background read.
- [ ] T007 Extend the shared inline field editor used by `CharacterStatsTable.tsx`, `CharacterPresentation.tsx`, and `PresentationRenderer.tsx`. Use one draft per field across header, pages, and table. Support unset, typed fixed values, and ordered numeric bounds in place. Show all active base fields in template order and allow removal of incompatible or unavailable rules. Distinguish authored values from fallbacks and unavailable calculations.
- [ ] T008 Connect `CharacterCatalogContext.tsx`, `CharacterCatalogPanel.tsx`, `CharacterCatalogAddDialog.tsx`, and `PresentationCatalog.tsx` to the creature choice operations. Reuse the list, open-entry interaction, catalog chooser, preview, and item quantity controls. Support guaranteed additions, chance changes, quantity changes, and removal with the correct entry revision. Keep live skill activation and instance overrides exclusive to ordinary characters.
- [ ] T009 Add weighted groups inside the shared inventory and skill surfaces. Reuse the chooser for alternatives of the current kind. Edit one inclusion chance per group, positive weights per alternative, and quantities for items only. Save the complete ordered group list for that kind against its own revision. Keep configured catalog nodes and tool tabs consistent.

## Create an ordinary character

- [ ] T010 Connect the creature header and ordinary navigator action to one `CreateCharacter.tsx` form. Preselect the open creature from the header; otherwise allow selection by name or ordinary creation without a source. Preserve name and optional importance. A directory error must neither block source-free creation nor silently clear a selection.
- [ ] T011 Before either entry point submits a new generation command, consult the selected creature's draft scope in `Workspace.tsx` and its editor owners. Await pending writes, offer **«Сохранить и продолжить»** or **«Отмена»**, and recheck the selected source after saving. On cancellation, validation failure, conflict, or uncertain save, preserve unsaved input and stop before generation. Do not resubmit confirmed changes.
- [ ] T012 Map a selected source to `CreateCharacterFromCreature` at the campaign's `bestiary/commands` endpoint in `api.ts`. Preserve the original target, request ID, and entire body for explicit retry of generation, creature creation, and direct catalog additions. A generation retry must not start a fresh save sequence. On confirmation, refresh the ordinary character directory and open the returned character ID through `CampaignNavigator.tsx`. Leave initialization to the service.

## Verification and acceptance

- [ ] T013 Run `npm run typecheck --workspace @tdn/shared` and `npm run typecheck --workspace @tdn/campaign` without running tests. Resolve production errors and repeat the checks before T014.
- [ ] T014 After T013 passes, add one scenario named `creates from a creature only after saving its edited health` in `CreateCharacter.test.tsx`. Exercise the real Web operation with a controlled HTTP boundary. Change health from 12 to 16, confirm saving, verify generation waits for the successful write and uses the selected creature, then verify the confirmed ordinary character ID opens.
- [ ] T015 Run `npm run typecheck --workspace @tdn/campaign`, then `npm run test:run --workspace @tdn/campaign -- src/workspace/CreateCharacter.test.tsx -t "creates from a creature only after saving its edited health"`. Confirm the selected scenario ran and passed. Run `npm run build:campaign` including its asset check.
- [ ] T016 Trace both consumers through the shared sheet and editing actions in source. Check the [acceptance criteria](spec.md#acceptance) against the real service, including in-place range editing, blocked creation after a failed save, both creation entries, independent Markdown, and ordinary character behavior. Record unavailable checks separately and leave service-dependent acceptance open until verified.
