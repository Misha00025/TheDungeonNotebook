# Tasks: Assign a New View to a Character Sheet Tab

- **Status**: Approved on 2026-12-11
- **Inputs**: [Specification](spec.md), [implementation plan](plan.md)
- **Scope**: One Campaign Web iteration. Paths below are relative to `apps/web/apps/campaign/src/workspace`.

## Implementation

- [ ] **T001 — Send the saved view from the editor** (FR-001). Carry the new-view context from the `view-create` flow into the editor (`WorkspacePage.tsx`, `WorkspacePageRequest.ts`, `Views.tsx`). In `ViewEditor.tsx`, show a secondary assignment action only after the editor confirms a save and the view is a saved page view with no outstanding edits, while the editor is writable and idle. Creation alone, local draft saves, partial saves, and unverified outcomes do not qualify. The action passes the saved view key without writing an assignment.
- [ ] **T002 — Deliver the intent to the existing assignments tool** (FR-001, FR-002). Reuse the workspace's tokenized intent handling (`WorkspacePageRequest.ts`, `WorkspaceDisplay.tsx`, `WorkspacePage.tsx`, `Views.tsx`). Focus the existing assignments tab if it is already open. Keep the intent transient and consume it once handled; it must not change tab identity or be restored from persisted layout.
- [ ] **T003 — Prefill the standard new-page draft** (FR-002 through FR-005). In `CampaignPagesEditor.tsx`, use the existing add-page path with the saved view key once the presentation and directory are loaded and write access is confirmed. Do not disturb a pending draft or an unresolved assignment write, or create an invalid draft if the view is unavailable. Explain the blocker. Keep the existing naming, cancel, explicit save, and recovery behavior. Do not change API contracts or the result of the ordinary **Add page** action.

T001–T003 form one implementation iteration and are delivered together before verification.

## Verification

- [ ] **T004 — Pass the production build gate.** From `apps/web`, run `npm run build:campaign` after T001–T003. Record the command, working directory, and actual result. Resolve build failures before accepting the change.
- [ ] **T005 — Verify the existing tab and the new tab as a player.** As GM, save a new page view, open the prefilled draft without selecting the view again, and cancel it once. Verify that save alone and cancel do not add a player tab. Open the shortcut again, name and save the tab, then reload the sheet as a player with access. Verify the new tab displays the saved view and the original tab is unchanged.
- [ ] **T006 — Verify no duplicate or false success.** Exercise the shortcut with the assignments tool already open and with existing unsaved work; verify that handling one intent does not duplicate its draft and does not overwrite that work. Verify that a rejected assignment is not presented as saved and that an uncertain outcome requires explicit verification, not an automatic retry. Record actual results in TDN-F-28.

No separate unit-test phase is planned: this change adds a UI shortcut to an existing operation, not a new domain capability.
