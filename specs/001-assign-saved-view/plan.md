# Implementation Plan: Assign a New View to a Character Sheet Tab

**Date**: 2026-12-11 | **Status**: Approved on 2026-12-11 | **Spec**: [spec.md](spec.md)

## Summary

Deliver one Web iteration: after the GM saves a new page view in the editor, let them open the existing assignments workspace with a new tab draft already linked to that view. Keep the existing assignment editor and its explicit save action as the only way this flow updates the player's tabs.

## Technical Context

TypeScript/React in `@tdn/campaign`. Use the Campaign workspace navigation and existing UI controls. Use the existing Campaign API and data model; no backend, shared SDK, storage format, or player UI changes are planned. The references below are relative to `apps/web/apps/campaign/src/workspace`.

## Constitution Check

- **Ownership and authorization:** `ViewEditor` owns the outcome of saving the view. `CampaignPagesEditor` owns assignment drafts and writes. The Campaign API remains authoritative for write authorization; the UI continues to require confirmed campaign write access. Player navigation remains driven by the existing player screen response (`CharacterSheet.tsx:201`, `:304`).
- **Compatibility and recovery:** The shortcut carries the saved view key, not a title or a write payload. It does not write. The assignment editor loads the current presentation, saves against its revision, and keeps its existing explicit verification and conflict handling (`CampaignPagesEditor.tsx:111`, `:125`, `:147`). No automatic retry of an uncertain write. Do not treat view creation, editor saves, and assignment saves as a transaction.
- **Reuse and verification:** Use the existing work-tab identity, add-page flow, and form actions. Verify the observable GM and player outcomes described below.

## Design

1. **Offer the shortcut in the newly created view's editor.** The active workspace already opens the editor with creation context (`WorkspacePage.tsx:149–159`). Carry the new-view context for that workspace session only. In `ViewEditor.tsx:237–285` and `:325–333`, distinguish a confirmed save from partial success, rejection, or an unresolved outcome. Offer a secondary action in the existing `ActionRow` (`ViewEditor.tsx:538`) once a save is confirmed, the saved surface is a page, and the editor is writable, idle, and has no unsaved changes. Creating the empty view or saving a local draft does not qualify.
2. **Focus the existing assignments tool and pass a one-shot intent.** Reuse the tokenized workspace edit-intent pattern: update and activate an already open tab (`WorkspaceDisplay.tsx:271–297`), then consume the intent after it is handled (`WorkspaceDisplay.tsx:386–418`). Pass the saved view key to the existing `ViewAssignmentsPage` through `WorkspacePage`. Do not change the tool's tab identity or serialize the intent in the workspace layout (`WorkspacePageRequest.ts:56–77`, `WorkspaceLayoutStorage.ts:148–165`). If the assignment tool already has unsaved changes or an unresolved write, keep them intact and explain that the current work must be resolved first; do not silently merge it into the new-tab assignment.
3. **Seed the existing add-page draft, not a second assignment form.** Once the assignment editor has a loaded baseline, confirmed write access, and the saved view in the campaign directory, use the same draft creation path as **Add page** (`CampaignPagesEditor.tsx:217–229`, `:247`) with the saved `viewKey` preselected. Consume the intent once so re-renders, tab changes, or reopening the tool cannot add another draft. If the view is unavailable, explain why the draft cannot be started instead of creating an empty or invalid assignment. Keep the existing name field, validation, cancel action, and **Save assignments** behavior. An ordinary **Add page** action still starts without a preselected view.

## Verification

- **Build gate after implementation:** run `npm run build:campaign` from `apps/web`. No build has been run for this plan.
- **Unit-test decision:** stop at step 1 of the project decision tree. This is a UI shortcut for an existing assignment operation; it introduces no new domain write or authorization rule. Do not add a unit test or a separate unit-test run for this change by default.
- **Functional acceptance:** in a campaign with an existing tab, save a new page view as GM, open the prefilled assignment draft, and confirm the player still sees only the existing tab. Cancel once and verify no change. Open the shortcut again, name the new tab, and save the assignment. Reload the sheet as a player with access and verify that the new tab displays the saved view and the original tab is unchanged. Check that the already-open assignments tool does not create duplicates or overwrite a pending draft. Verify that a rejected assignment is not reported as success and an uncertain result uses the existing verification action.
