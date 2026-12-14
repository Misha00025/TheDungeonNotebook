# Implementation Plan: Share Campaign Resources

**Date**: 2026-12-14

**Status**: Approved on 2026-12-14

**Specification**: [Share Campaign Resources](spec.md)

## Summary

Deliver one complete Web workflow: copy a link from an open resource, follow it as a recipient, and open the same resource in the existing workspace. The shared URL is a transient Campaign entry point. Copying and opening resources within the workspace do not change the workspace address.

## Constitution Check

- **Ownership:** Hub retains authentication, the router basename, and dispatch to the Campaign remote. Campaign owns link interpretation, workspace selection, and opening resources. The owning service and the existing resource views retain their access checks. No Hub, shared SDK, backend, Gateway, API, or storage contract changes are planned.
- **Trust boundary:** Validate the link before creating a workspace request. The link carries only campaign, type, and identity; it carries no permission, metadata, or edit intent. Dispatch only after the existing campaign access gate confirms access, and use the same permission-aware, campaign-scoped resource reads as ordinary opening. Do not fetch a different target if loading fails.
- **Compatibility:** Keep existing routes, normal workspace URLs, navigation guards, read/edit behavior, and layout. Reuse an existing workspace tab or detail surface rather than adding a resource page or another history entry.

## Design

### 1. Interpret the link and open the resource

1. Add a Campaign-local `ResourceLink` module to parse and format the shared link with `URLSearchParams`. Validate the campaign identifier using the existing Campaign route rules; require one supported `type` and one `id` in the canonical hyphenated GUID form (case-insensitive), matching identifiers from the existing character, catalog, and material APIs. Reject duplicate required fields and ignore unrecognized optional query parameters. Use one mapping in both directions:

   | Link type | Existing workspace request | Player section / tab |
   | --- | --- | --- |
   | `rule` | `material`, `rules` | Reference / Rules |
   | `item` | `catalog-entry`, `Item` | Reference / Items |
   | `skill` | `catalog-entry`, `Skill` | Reference / Skills |
   | `lore` | `material`, `lore` | World / Lore |
   | `location` | `material`, `locations` | World / Locations |
   | `organization` | `material`, `organizations` | World / Organizations |
   | `character` | `character` | World / Characters |

2. Add a `:groupId/resources` entry route in Campaign `App.tsx`. Read the accepted location, reject a malformed link with a safe error, and reuse the campaign index's `ModeEntry` permission decision. Confirmed write access selects GM; read-only access selects player. Denial or a permission read error uses the existing feedback pattern and must not dispatch the resource. Existing Hub sign-in preserves pathname and query (`AuthContext.tsx:146–149`); do not introduce a second return flow.
3. Replace the entry URL with the normal workspace route and pass the validated resource identity as one-shot router state, scoped to the campaign and session. The receiving workspace validates the handoff, waits for its own existing access gate, and consumes it once. Preserve it across the existing GM-to-player fallback if the workspace confirms only read access. Clear only the handoff state with a same-address replace; reload, back/forward, or permission revalidation must not replay it. Do not add a persistent queue or bypass either navigation guard.
4. In GM mode, use the existing workspace opening action so an already-open tab is activated rather than duplicated. In player mode, select and initialize the corresponding existing section and tab, then dispatch through the existing linked-detail action after the section reset completes. For a character, use the World linked detail rather than replacing the player's active character sheet. Leave normal section and tab selection unchanged when there is no handoff. Preserve the existing detail loaders and error surfaces for a deleted or inaccessible target. Do not supply seed data derived from the link.

### 2. Copy the link from the existing detail header

1. Add one Campaign-local copy action component using the SDK `IconButton` with `icon="copy"`, ghost styling, and the accessible name and tooltip `Скопировать ссылку`. Use the same `ResourceLink` mapping and Campaign's route builder, resolved with the router basename and current origin, to produce an absolute URL. Invoke `navigator.clipboard.writeText` from the click; report failure through existing Campaign feedback. No menu, dialog, or navigation.
2. Compose the same action into the existing detail header for World materials and rules, catalog definitions, and character sheets. Use confirmed resource identity and existing access state; do not show it for a create form, a card or preview, an unsaved resource, an inaccessible resource, or a link error. For catalog definitions, pass the action from the workspace page consumer so unrelated editor usages and character inventory instances do not gain it. The player material host already forwards the header actions to its desktop header and mobile action bar; preserve that composition. Character sheets use their existing identity action group.

### Existing patterns and consumers

| Action | Existing pattern | Reuse and scope |
| --- | --- | --- |
| Select a workspace by access | `apps/web/apps/campaign/src/App.tsx:13–24` | Reuse Campaign's existing mode selection for the index and shared entry routes. |
| Open a resource inside a workspace | `WorkspaceDisplay.tsx:273–315`, `PlayerReference.tsx:55–72`, `PlayerDiary.tsx:24–47`, `PlayerWorkspace.tsx:23–25` | GM uses the existing tab action; player uses the existing section and linked detail, with the same loaders and permissions. |
| Run a one-click header action | `WorldManagement.tsx:695–702`, `CatalogDefinitionEditor.tsx:661–665`, `CharacterSheet.tsx:1261–1272`, `PlayerMaterialDetailFrame.tsx:45–59` | Append one shared Campaign action to the existing action group in each detail; leave title, content, and layout to the existing page and host. The closest clipboard example is `apps/web/apps/profile/src/components/PersonalAccessTokens.tsx:177–183`; reuse the standard clipboard API and failure handling pattern, not its token dialog. |

Workspace paths in the table are relative to `apps/web/apps/campaign/src/workspace`.

## Verification

- **Production gate:** From `apps/web`, run `npm run typecheck --workspace @tdn/campaign` before writing or editing tests. This is the standard full Campaign type check. If diagnostics are reported, distinguish production diagnostics from existing test diagnostics rather than disabling or excluding either.
- **Conditional test decision:** This is new non-visual functionality: an authorized recipient opens a specific record and obtains its actual saved content through a shared URL. `App.navigation.test.tsx:18–73` covers a historical, role-specific catalog path, not this new entry point or its workspace URL. Add one focused Campaign test for a read-only recipient opening a known catalog item via the shared URL: assert that the item's saved content is shown and the current address is the normal player workspace address. Use a valid GUID and the actual Campaign remote and opening path with mocked API responses. No browser tests or presentation assertions.
- **Targeted check:** After the gate passes and the test is added, repeat the Campaign type check and run only the new test via `npm run test:run --workspace @tdn/campaign -- <test-file>`.
- **Final build:** From `apps/web`, run `npm run build:campaign`. After the full plan is implemented, verify desktop and mobile header access, one-click copying, opening the same link as player and GM, sign-in return, and unavailable-target feedback using the agreed acceptance process. Report actual checks and update the Campaign UI documentation with verified behavior.
