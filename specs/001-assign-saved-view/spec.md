# Assign a New View to a Character Sheet Tab

**Task**: TDN-F-28 | **Date**: 2026-12-11 | **Status**: Approved on 2026-12-11

## User Scenario

The GM creates a view for a character sheet page, configures it in the editor, and saves it. To add it to the sheet, the GM opens a new tab draft directly from the editor. The saved view is already selected. The GM names the tab and explicitly saves the assignment. A player with access sees the new tab when they open or refresh the sheet.

Offer the shortcut after the first confirmed save of changes in the editor, not immediately after creating an empty view.

## Requirements

- **FR-001.** A GM with confirmed write access can open the assignment draft from the editor after successfully saving a new page view. The GM does not need to find the assignment editor or select the view again.
- **FR-002.** The shortcut opens a new tab draft with the saved view selected. The GM can name the tab and save the assignment or cancel. Opening or canceling the draft does not change the player's tabs.
- **FR-003.** A successful assignment adds a new tab linked to the selected view without changing existing tabs or their assignments.
- **FR-004.** Report an assignment error separately from the result of saving the view. If the assignment encounters a conflict or its outcome is unknown, do not report success until the existing verification flow confirms it. Do not retry the write automatically.
- **FR-005.** Saving a view and saving an assignment remain separate operations with their existing API contracts and permission checks.

## Scope

Web only, for assignments to new character sheet tabs. Header and card assignments, changes to existing tabs, and automatic publication on view save are out of scope.

## Acceptance Criteria

1. The GM saves a new view and opens a new tab draft from the same editor. The draft already has that exact view selected; the GM does not select it again.
2. A player with access does not see a new tab after the view is saved on its own or after the assignment draft is canceled. After the GM explicitly confirms the assignment and it succeeds, the player reloads the sheet and sees the new tab with the saved view. Existing tabs remain unchanged.
3. If the assignment write is rejected, the UI does not report it as successful and the saved view remains available. If the outcome is unknown, the UI offers to verify it and reports success only once confirmed.
