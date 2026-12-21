# Implementation Plan: Campaign Quests and Promises — Web

**Status:** Approved · **Date:** 2026-12-18 · [Approved specification](spec.md) · [Backend plan](plan-backend.md)

## Scope and existing interactions

Deliver the [approved journal interface](spec.md#web-interface) in Campaign Web.
Paths below are relative to `apps/web/apps/campaign/src/workspace`. Use the live
journal API for each iteration under the [shared journal HTTP contract](web-api-contract.md).
No new Hub navigation, global selection state or independent character directory.

| Action | Closest source | Shared behavior and journal-specific change |
|---|---|---|
| Find, create and open a GM record | `CampaignNavigator.tsx:514–547,690–704,858–863,943` | Follow the active World material branches: searchable tree leaves, a branch add icon, and typed requests into keyed work tabs. Use sibling Quests and Promises branches without a GM list page. |
| Browse and inspect as a player | `PlayerDiary.tsx:39–48,97–107`, `PlayerWorkspace.tsx:39`, `PlayerMaterialDetailFrame.tsx:35–62` | Use the tab strip, vertical list and linked detail host. Supply kind, closure and party labels instead of material categories. |
| Resolve the current playable character | `PlayerCharacterCatalog.tsx:81–99`, `PlayerCharacterChooser.tsx:5`, `WorkspacePage.tsx:84–99` | Share the existing selected-character resolution with inventory and skills. No additional selector or fallback to every assignment. |
| Inspect a readable character | `PlayerDiary.tsx:24–35,74–79`, `WorkspacePage.tsx:90`, `WorkspaceDisplay.tsx:638–683` | Use the inspected sheet's identity and existing detail frame. Return to that sheet without writing the active selection. |
| Render a detail in different hosts | `MaterialDetailPage.tsx:18–33`, `WorkspaceDisplay.tsx:638–683` | One journal detail and editor; hosts control focus, dismissal and layout. Extend supported linked requests rather than pretending a record is a world material. |
| Select parties and confirm removal | `CharacterDirectory.tsx:9–26`, `WorldMaterialDeletion.tsx:4`, `CampaignSheetUI.tsx:75` | Reuse authorized directory data and confirmation controls. A typed name does not select or create a character. |

## W1 — Keep and inspect an undated journal

**Users:** GM, participating players and readers of a character sheet.
**Requires:** live journal B1. **Covers:** QP-01–08, 16–22 and 25 without statuses or
deadlines. Works without a calendar installation or configured date.

### Navigation and character context

1. Place **Приключение** after **Мир** for the GM and keep **Задания и обещания**
   after **Календарь** for players. The GM navigator also opens the existing
   calendar tab. Connect GM tree leaves and per-branch creation to
   `WorkspacePageRequest.ts`, `WorkspacePage.tsx` and `WorkspaceDisplay.tsx`.
   In `PlayerWorkspace.tsx` use the player section and linked detail pattern.
   Keep one player journal list behavior for **Все / Задания / Обещания** and the
   independent open/closed filter. Start with all kinds and open records.
2. Reuse the current playable selection and its eligibility checks. If character
   resolution is inline in inventory and skills, share that resolution with the
   journal instead of copying the storage lookup. Keep the existing sole-character
   behavior. With no valid selection, prompt through the existing character flow;
   never request a campaign-wide list as a fallback.
3. In the character detail opened from **Мир → Персонажи**, expose the same journal
   list and detail as read-only for that character. Preserve the existing detail
   origin so closing a record returns to the inspected list and leaving the list
   returns to the sheet. Do not replace the playable selection or journal filters.
   This path remains available without a playable character.
4. Scope requests, loaded data and drafts by session, campaign, view context and
   character where applicable. A GM's unfiltered list is not a cache for player
   results. Clear private data on context change or revocation before loading
   replacements. Ignore late responses. Protect modified drafts on voluntary
   navigation without retaining visible content after access is lost.

### Record content and actions

- Treat reading and editing as separate surfaces. In the GM work tab, the tab owns
  the title and close action; do not repeat the title or add a back-to-list button.
  Keep the player detail's title and return action with its linked-detail host.
  Use the active `WorldManagement.tsx` detail action grouping and the
  `WorkspaceDisplay.tsx` linked-detail host only for those responsibilities.
  Show type and closure together, then status, deadline, parties and description.
  Keep Edit and the closure command in one compact action area; keep Delete in a
  separate menu action with its existing confirmation. Editing replaces the read
  surface and returns to it in the same context on save or cancel.
- In the player list, make the record title primary and show the kind, closure,
  status when assigned, and deadline as compact supporting facts. Keep full
  party names and description in details. In the editor, display the deadline
  as one value until the user opens date entry; applying the date changes the
  record draft, not persisted state.

- Add typed list, detail and write operations to `api.ts` and `types.ts` using the
  Campaign transport. Use server-authorized actions, further restricted by the
  read-only inspection host. Show loading, no character, empty list, no matches,
  failure and denial distinctly. On conflict or uncertain completion use the
  existing reread flow; never replay an unconfirmed write automatically.
- Build one detail and one editor for both kinds. The author selects the kind at
  creation; only side labels and the meaning of the act differ. Display title,
  description, closure and both parties. Reuse the SDK form, list and action
  controls. Keep the reader view separate from editing. Support save, cancel,
  close, reopen and confirmed deletion. Refresh affected lists and titles and
  return focus to the originating entry when still available.
- For each side, offer **Персонаж** from the readable directory and **Имя** as
  text. Never preselect a side for the player. Require an actual active-character
  link for player creation. Support multiple entries and GM replacement of one
  name by a link. Show inaccessible participants exactly like typed names.
  Submit only explicit party changes against the loaded revision; do not recreate
  parties from displayed text. Preserve correctable drafts while access remains.

**Final acceptance criterion:** Use visual criteria 1, 2 and 5 in the specification. Iva can
create an undated promise without statuses. The GM links Ren in a work tab.
Iva can change the description without losing Ren's access or seeing a hidden link.
Ren's read-only sheet journal remains separate from Iva's playable context. Check
that a closed record can be found again and a deleted one cannot.

## W2 — Track progress separately from closure

**Users:** GM and record authors. **Requires:** W1 and journal B2.
**Covers:** QP-03–04, 07, 09, 20, 23 and 25. No calendar dependency.

- Add status reads and management calls to the existing journal client. Expose
  **Управление статусами** as a modal from the GM navigator header action menu,
  following the active Characters dropdown and catalog dialogs. Use an SDK table with compact create, rename and
  delete actions; do not open a work tab.
  The delete confirmation explains the campaign-wide clearing effect.
- In existing editable records allow choosing a label or **Без статуса**. Keep
  creation unlabelled and never require a status to close or reopen. Readers see
  text, not disabled controls. Refresh affected open lists and details after a
  definition changes; never overwrite another unsaved edit with a stale status.

**Final acceptance criterion:** The GM assigns the same label to a quest and a promise, closes
one, renames and deletes the label. Both lose the label but remain in their
respective closure filters. A player author can select a status, not manage labels.

## W3 — Set dates and open agreements from the calendar

**Users:** GM, authors and authorized readers. **Requires:** W1–W2, live journal
B3 and [calendar W1](../006-campaign-calendar/plan-web.md#w1--set-up-the-calendar-and-browse-the-campaign-date).
Time shifting is not required. **Covers:** QP-05, 10–15, 18–20 and 24–25.

1. Reuse the saved-rule game date fields from calendar W1 in the journal editor.
   Support setting, replacing and clearing a live date. Keep **Без срока** separate
   from **Прежний срок**. Without a configured calendar omit the picker and allow
   undated work. A failed calendar read is not proof of deletion. Never compute
   overdue states, calendar arithmetic or historical text in Web.
2. Compose the calendar and journal at the Campaign workspace boundary. Load
   month-scoped due summaries through the journal client for the current GM or
   playable character, never the character being inspected in **Мир**. Reuse the
   W1 context checks. Match month and calendar revision before displaying results.
   Keep the grid readable without a character or if the journal request fails.
3. Supply journal-owned content to day cells through composition. Keep record
   requests, permissions and detail opening outside calendar components. Show
   authorized titles directly, mark closed records in text and preserve access to
   every title on narrow screens. Open the W1 detail from a title, preserving the
   originating month and focus. Refresh due results on relevant record changes.
4. At the same outer boundary, add the historical-date warning to the existing
   removal confirmation. On a journal blocker conflict keep the calendar draft
   intact and offer each affected title and date. Open the record in its GM tab,
   then allow an explicit retry of the rule change. Do not issue speculative
   preflight writes, resubmit silently or require the calendar to import journal code.

**Final acceptance criterion:** Use visual criteria 3–5. Return from a due title to the same
month on desktop and mobile. Switching characters removes private markers. The GM
can correct a closed record blocking a shorter month without losing the proposed
rules. Deleting and recreating the calendar leaves only historical text until a
new deadline is assigned.

## Constitution check and verification

- **Ownership and compatibility:** use one journal behavior and one record detail
  across both kinds and all hosts. Keep workspace presentation and draft state in
  Campaign Web. Use the existing SDK; do not change Hub navigation, Gateway or
  backend contracts as part of Web implementation.
- **Each iteration:** from `apps/web`, run `npm run typecheck --workspaces --if-present`
  before test work and `npm run build:campaign` as the final build. Review
  `PlayerWorld.test.tsx` and `PlayerCharacterCatalog.test.tsx` for adjacent coverage;
  neither establishes journal authorization. No unit work for layout alone. For
  uncovered client-side domain behavior, limit verification to the main outcome
  after the production gate, for example preserving an unchanged participant during
  an author edit. Do not add browser tests.
- **User acceptance:** after both features' Backend and Web stages and their required
  technical checks are complete, check the five specification scenarios in both
  workspaces, wide and narrow layouts, focus return, long names and access loss.
  Document verified behavior in `apps/web/apps/campaign/README.md` and report
  actual checks separately from planned checks.
