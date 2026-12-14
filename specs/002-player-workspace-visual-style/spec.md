# Refine the Player Workspace Visual Style

**Branch**: `enhance/player-workspace-visual-style` | **Date**: 2026-12-11 | **Status**: Approved on 2026-12-11

## Scope and compatibility

Refine the Campaign player workspace on desktop and mobile. Apply shared visual changes to all consumers of the affected components, including the GM workspace. Render the same material content and character header for both roles; use different containers only for placement, scrolling, focus, and dismissal. Show or hide individual controls and sections according to the existing permissions and context. Keep player-specific navigation and do not otherwise rearrange the GM workspace. Preserve existing actions, permissions, section membership, theme configuration, API and data contracts, and GM-configured displays. Do not introduce maximum widths for the character sheet or its game components.

The [Campaign UI guide](../../apps/web/apps/campaign/README.md) documents existing Campaign components and examples. The [Web development guide](../../apps/web/CONTRIBUTING.md) documents shared controls, ownership, and accessibility requirements. Reuse shared components rather than creating variants per role or section to fix common defects. If an existing architectural constraint prevents meeting a requirement, record the constraint and agree on any alternative before implementing it.

## User scenarios and acceptance requirements

Apply the stages in order. Perform technical checks after each implementation stage. Run the desktop and mobile visual checks listed below together at final user acceptance. All dimensions below are CSS pixels.

### 1. Use controls without layout shifts

- Shared UI components use `border-box` and have no built-in outer margins; parent containers set spacing. Use 4, 8, 12, 16, and 24 px as the primary spacing scale, with the explicit dimensions below where specified.
- Standard buttons and input fields are 36 px high on desktop and 44 px on mobile. Their corner radius is 6 px; card radius is 8 px. Fields fit their containers; focus indicators do not change dimensions; embedded icons do not obscure text. Use existing theme colors, not hard-coded colors.

### 2. Find an entry and edit its quantity

- Search and add sit on one row, separated by 8 px. The add button is square and matches the search field height. Search uses the secondary surface, a 20 px icon, and 12 px inner padding; on mobile it fills the remaining width.
- Tables fill their container and align headers and rows on the same column grid. Cells use 8 px vertical and 12 px horizontal padding. Headers use a low-contrast background; rows have 1 px horizontal separators, without vertical separators or an outer frame.
- An inline editor fits its cell without resizing rows or columns. The table scrolls horizontally only when its content cannot fit. In the consumables table, both Name and Quantity are visible without horizontal scrolling while editing the quantity.

### 3. Scan material cards and adjust item quantities

- Inventory, Skills, World, and Reference use consistent material cards: full available width, content-driven height, secondary surface, 8 px corner radius, 12 px inner padding, and 8 px between cards. Omit persistent borders and shadows.
- Show the title first and give it up to two lines. Show the secondary description next, limited to two lines. Put compact tags and metadata below, without high-contrast tag borders; show a `+N` count for hidden tags. Tags do not take space away from long titles.
- Put quantity controls to the right, with equal-sized decrement and increment buttons around the value and no separate high-contrast frame around each control. Move the controls below the content if there is not enough room.

### 4. Read a material and return to the originating list

- Present the material name as the primary heading and the type as secondary text below it. Place the description on the page surface rather than wrapping all content in a decorative frame. Space sections by 24 px and their headings from their contents by 12 px. Use the shared table for characteristics.
- On desktop, the right-hand panel occupies exactly 50% of the player workspace's available content width, measured inside the work area after the navigation rail and outer padding. The source content keeps the other half; the panel does not overlap it. Do not apply a fixed width or a width cap to the panel. It scrolls independently and has a 1 px divider and 16 px inner padding. The heading area contains the name and borderless edit and close icon buttons.
- On mobile, open a full-screen view with a 56 px top bar, back on the left and edit on the right. Place the name and type below the bar, use 16 px page padding, and hide bottom navigation during reading. Show edit in either layout only when the existing permission permits it.
- Read a long description and characteristics on an item and a skill, then close or go back to the originating list.

### 5. Identify, switch, and edit the active character

- Show the active character name once, without the separate “Character” heading and duplicate selector. The name becomes the switcher only when multiple characters are available, with a disclosure indicator next to it.
- Place the tag beside the name or wrap it below, and place the description below the name. Put the borderless edit icon button on the right. Do not show a back button on the main character screen.
- Character switching and editing continue to work. Preserve the placement of game displays configured by the GM.

### 6. Read game values at the configured density

- Compact mode places label and value on one line, with a resource bar between them. Use 6 px vertical and 8 px horizontal padding, sizing to content without reserving extra lines. In a homogeneous group of compact resources, align labels, bars, and values on common vertical axes, with equal-width bars.
- Medium mode puts labels and values on one line and the resource bar beneath, with 8 px vertical and 12 px horizontal padding. Large mode stacks label, value, and resource bar, with 12 px padding.
- Keep current and maximum values together and do not split formatted values. Do not add a persistent background around editable values. Preserve configured font sizes, column counts, component order, and gaps. Compare all three modes in the builder, preview, and live sheet; compact mode must be visibly shorter than large mode.

### 7. Switch local tabs and act on empty states

- Tabs have transparent backgrounds, no individual frames, non-wrapping labels, and 12 px horizontal padding. They are 36 px high on desktop and 44 px on mobile. Draw a full-width bottom divider and a 2 px accent underline for the active tab.
- Place the secondary empty-state message directly in the content area, without a decorative frame. When an add action is available, place it 8 px below the message. Verify the About Character tab with no description.

### 8. Navigate the desktop workspace

- Keep the existing global bar and vertical ActivityBar. Keep all five player sections accessible. In both workspace modes, put the same compact workspace switcher in the global bar, not in the work area. Show it only to users who can enter GM mode. Use 16 px main-area padding in the player workspace.
- Do not bring back the explorer, docking, or open-materials panel in player mode. Switching between player and GM workspaces continues to work.

### 9. Navigate the mobile workspace

- The player top bar is 56 px high excluding the safe area, with 16 px horizontal padding and a borderless 24 px menu icon. Show the campaign name as secondary text above the current section title. In both workspace modes, put the same permission-gated workspace switcher in the global menu, not in the work area. Leave the rest of the GM layout unchanged.
- The bottom bar is 64 px high excluding the safe area. Its five destinations are Персонаж, Инвентарь, Навыки, Мир, Справочник, each with a distinct icon. Display all five directly when they fit; otherwise keep the existing «Ещё» overflow menu and make the remaining destinations available there. Visible items, including «Ещё» when present, have equal dimensions. Use 22–24 px icons, 11–12 px labels, and a 4 px gap. The active item uses an accent color and a rounded 48 × 32 px background behind the icon only.
- Keep both bars stationary while the content scrolls. Use 16 px horizontal content padding and align the outer edges of search, tabs, and cards. Interactive targets are at least 44 × 44 px; content adapts without horizontal scrolling of the whole page. Verify that every section remains reachable on narrow screens, including through «Ещё» when shown, and check for overlaps and bar stability.

### 10. Scroll and interact with pointer, touch, or keyboard

- Where supported, visible scrollbars are 4 px thick, with a transparent track, a theme-colored thumb, and a 2 px thumb radius. Remove high-contrast system tracks and arrows where possible. Do not disable scrolling to hide layout defects.
- Tooltips do not stay on screen after a touch press. Desktop keyboard focus remains visible.

### 11. Verify the complete workspace

- Check desktop viewport widths of 1920, 1440, and 1024 px and mobile widths of 430, 390, 360, and 320 px. Verify light and dark themes and all five player sections, including opening materials, editing values, changing item quantities, and switching characters.
- Verify that the shared visual changes appear in the GM workspace and at other affected consumers without regressions or changes to the GM workspace layout. Record changed components and actual checks for each stage. Capture final desktop and mobile screenshots of every player section.

### Final visual refinements

- On narrow editing forms, horizontal scrolling belongs to the characteristics table. The other fields, description, and actions stay within the form; action rows wrap as necessary.
- In compact resources, keep the current and maximum values together without splitting digits. Move the bar below the label and values when the component, not the viewport, is too narrow. Keep the configured display mode.
- Show character biographies and other text content without a decorative frame. Put edit and delete below the text, with an unfilled danger style for delete. When viewing another character, show one name, no character switcher, and one back or close action appropriate to the host.
- Local tabs have a full-width divider and retain the active underline. Use a 12 px gap above and below material search; search and the list align to the same content edges.
- A touch press does not leave a tooltip visible. Tooltips still work with pointer hover and keyboard focus. Opening a dialog does not leave focus on its default back or close button; keep explicit field focus and return focus to the opener when appropriate.
- The desktop material panel places the title and type to the left of the edit and close controls, with a neutral 1 px theme divider. Long titles wrap without covering controls. Use 24 px before and between content sections, 12 px from section heading to content, and a 1.5 line height for ordinary prose.
- Use the existing Markdown renderer for fields that support Markdown. When a card previews Markdown, display a plain-text excerpt. Do not reinterpret plain-text catalog descriptions as Markdown. Do not show empty characteristic sections or technical catalog settings in the player's read view; preserve applicable edit fields and use a single neutral message when no description is available.
