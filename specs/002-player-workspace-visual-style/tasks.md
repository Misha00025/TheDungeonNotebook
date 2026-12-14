# Tasks: Refine the Player Workspace Visual Style

**Status**: Approved on 2026-12-11 | **Inputs**: [Specification](spec.md), [approved plan](plan.md)

Work in order. Each implementation stage must pass the production typecheck and relevant build before the next stage begins. Use the commands and working directory in the plan. Record actual results and affected components. Collect the manual checks listed for T01–T10 for the final desktop and mobile user review in T11; do not pause between stages for visual acceptance. Do not start implementation before this task list is approved. After approval, commit the Spec Kit artifacts before changing production code. Commit each technically verified implementation stage separately before starting the next one.

## Shared UI and material lists

- [x] **T01 — Standard controls.** Update common geometry in the SDK input, button, icon-button, and card styles, keeping explicit embedded, compact, and multiline variants where applicable. Audit box sizing, outer margins, focus, and icon spacing. Include the Showcase and affected consumers at desktop and mobile widths in final visual acceptance, including narrow containers.
- [x] **T02 — Search and tables.** Update shared `SearchBar` and `DataTable` styles and the Campaign search-and-action row. Keep its add action square and aligned with search. Keep inline editors in their cells without resizing the table. At final visual acceptance, verify the Name and Quantity columns and edit a consumable without horizontal scrolling on both layouts; confirm a wider table still scrolls when necessary.
- [x] **T03 — Material cards.** Update the shared `DisclosureListItem` composition and use it for the Reference catalog card path as well as the existing Inventory, Skills, World, and Reference list consumers. Retain the table view and the card's existing actions. At final visual acceptance, verify long titles, two-line descriptions, compact tags and their overflow count, and quantity controls that wrap below on narrow cards. Check affected GM cards.

## Player views and character display

- [x] **T04 — Linked material detail.** Use the existing player detail request, desktop aside, and mobile full-screen dialog. Place title, type, close/back, and permitted edit actions in the intended layout. Keep the originating list mounted and hide mobile bottom navigation from all five sections while detail is open. At final visual acceptance, verify an item and a skill with long content, read-only and writable cases, and return to the same list and filter.
- [x] **T04a — Desktop panel width.** Replace the fixed-width right panel with exactly half of the player work area's available content width (excluding the navigation rail and outer padding). Preserve the source content alongside it, independent scrolling, and the mobile full-screen layout. Verify the split at final visual acceptance.
- [x] **T05 — Character identity.** Present the current character name once, through the existing header and chooser. Keep it a heading for one eligible character and a switcher for multiple characters. Place tag, description, and authorized edit action around it without moving configured displays. At final visual acceptance, check switching and editing and confirm the player landing sheet has no redundant back button.
- [x] **T06 — Display densities.** Update the Campaign renderer primitives for compact, medium, and large modes. Align compact resource groups without reordering or resizing the configured outer grid. At final visual acceptance, verify the three modes in builder, preview, and live sheet; check formatted values, editable values, and unchanged GM display settings.
- [x] **T07 — Local tabs and empty states.** Update shared tab and empty-state presentation without changing selection or loading/error semantics. At final visual acceptance, check the empty About Character tab and an empty view with an existing add action. Verify label fit, keyboard focus, and active-tab styling on both layouts.

## Navigation and interaction

- [x] **T08 — Desktop shell.** Use a neutral Hub header slot and let Campaign place the same permission-gated switcher there in both modes. Remove it from the hosted work area. Preserve all five ActivityBar sections, the rest of GM layout, and the standalone Campaign fallback. At final visual acceptance, verify switching both ways from the global bar and that a read-only player is not offered GM mode.
- [x] **T09 — Mobile shell.** Use neutral Hub mobile heading and menu slots, put the same permission-gated workspace switcher in the global menu in both modes, and use equal-width visible items in the shared bottom navigation renderer. Retain the «Ещё» overflow menu when not all five destinations fit. Keep the rest of the GM layout unchanged. At final visual acceptance, verify switching both ways from the global menu, safe areas, scroll boundaries, stationary bars, tap targets, access to all five destinations at 320 px and a wider mobile viewport, and return from a full-screen detail.
- [x] **T10 — Scroll and focus.** Apply theme-aware scrollbar styling where supported; keep existing scroll ownership. Ensure shared tooltips dismiss on touch without losing keyboard focus indicators, descriptions, or Escape dismissal. At final visual acceptance, verify touch and keyboard interaction and nested scroll regions.

## Final acceptance

- [ ] **T11 — Full visual and interaction pass.** Check desktop widths 1920, 1440, and 1024 px and mobile widths 430, 390, 360, and 320 px in light and dark themes. Check all five player sections, material navigation, inline editing, quantity controls, and character switching. Verify affected shared consumers, including the GM workspace, without changing its layout. Capture desktop and mobile screenshots of every player section and report actual results and any unmet criteria.

No separate automated test phase: the plan records the UI-only decision. Manual checks do not replace the required production builds.
