# Tasks: Campaign Quests and Promises — Web

**Status:** Approved · **Date:** 2026-12-18

**Inputs:** [Web interface](spec.md#web-interface) · [Web plan](plan-web.md) · [HTTP contract](web-api-contract.md) · [Backend handoffs](tasks-backend.md)

Source paths are relative to `apps/web/apps/campaign/src/workspace`. Use the live
API under `/api/campaigns/{campaignId}/chronology`. Do not implement server rules
or change Gateway, Hub or Backend as part of these tasks.

## W1 — Keep and inspect an undated journal

**Requires:** journal B1 only. **Outcome:** The GM and players can record, inspect
and close agreements without calendar setup or status definitions.
**Scope:** QP-01–08, 16–22 and 25 for undated records.

### Production

- [ ] **W001 — Connect the journal client.** In `types.ts` and `api.ts` add typed
  record reads, creation, PATCH and deletion. Preserve omitted fields, original
  participant positions, scope and expected revisions. Handle `204` after loss
  of participation without retaining the old record. Do not replay an uncertain
  creation or change.
- [ ] **W002 — Resolve the player context.** Share the playable selection used by
  `PlayerCharacterCatalog.tsx` and `PlayerCharacterChooser.tsx`. Keep the existing
  sole-character behavior and selection flow. Never substitute a readable sheet,
  union of assignments or unscoped request for a missing playable character.
  Scope data by session, campaign, character and view context.
- [ ] **W003 — Add both journal entry points.** In `CampaignNavigator.tsx` place
  **Задания и обещания** after **Календарь**, or after **Мир** if absent. Use the
  existing GM tree and work tabs through `WorkspacePageRequest.ts`, `WorkspacePage.tsx`
  and `WorkspaceDisplay.tsx`. Connect the player section in `PlayerWorkspace.tsx`.
  Open or focus the same GM record tab regardless of origin.
- [ ] **W004 — Browse records.** Reuse the list and tab interactions from
  `PlayerDiary.tsx` with **Все / Задания / Обещания** and an independent closure
  filter, initially all kinds and open records. Show role-labelled parties, title,
  kind and absence of a deadline. Distinguish missing selection, loading, empty
  journal, no matches, failure and denial.
- [ ] **W005 — Open the same record in both workspaces.** Reuse the host pattern
  from `MaterialDetailPage.tsx` and `PlayerMaterialDetailFrame.tsx` for one journal
  detail. Support GM tabs, player side panel and mobile full-screen detail.
  Show the full act and closure. Restore the originating filter, scroll position
  and focus on return. Readers see content rather than disabled inputs.
- [ ] **W006 — Inspect a journal through a character sheet.** From the character
  detail opened in **Мир → Персонажи**, reuse W004–W005 in read-only mode for
  that character. Return from record to inspected list and then to sheet. Preserve
  the playable selection and its journal filters. Support a readable sheet even
  when the caller has no playable character.
- [ ] **W007 — Create and edit both kinds.** Use one editor with title, description,
  kind selection at creation and the prescribed side labels. Use `CharacterDirectory.tsx`
  for readable links and separate text entry for names. Require both sides and an
  actual active-character link on player creation. Do not infer the player's side.
  A GM can replace one typed name with a link in its original position.
- [ ] **W008 — Preserve hidden participants.** Display inaccessible participants
  exactly like typed names. Submit explicit add, remove and replace operations
  against the original revision, never a reconstructed party list. Preserve
  unchanged entries, including identical names, on unrelated edits.
- [ ] **W009 — Manage lifecycle and recovery.** Apply `canManage` subject to the
  read-only host. Support save, cancel, close, reopen and confirmed deletion.
  Refresh lists and affected tabs. Guard dirty drafts on voluntary navigation;
  clear private details and ignore late responses after context change or lost
  access. Preserve correctable input only while authorized. Offer a reread on
  conflict or uncertain completion.

### Verification and handoff

- [ ] **W010 — Pass the production check** below for W1.
- [ ] **W011 — Check the undated workflow.** After W010 apply the unit-test
  decision below to W008. Against B1, exercise visual criteria 1, 2 and 5 from the
  [specification](spec.md#states-and-visual-acceptance), excluding calendar markers
  until W3. Check closure, reopening and deletion. Complete the iteration checks.

## W2 — Track progress separately from closure

**Requires:** W1 and journal B2. **Outcome:** The GM manages shared labels and
eligible authors can set or clear them. **Scope:** QP-03–04, 07, 09, 20, 23 and 25.

- [ ] **W012 — Connect statuses.** Extend `types.ts`, `api.ts` and the journal
  client with status reads and management, independent definition revisions and
  record `statusId` changes. Distinguish clearing a label from omitting the field.
- [ ] **W013 — Manage definitions in the GM workspace.** Open **Управление статусами**
  from the journal using the existing workspace host. Add creation, renaming and
  deletion with SDK controls. Explain before deletion that both kinds lose the
  label while closure is preserved.
- [ ] **W014 — Show and assign labels.** Show status separately from closure in
  lists and details. Offer eligible editors a label or **Без статуса** on existing
  records. Refresh affected views after changes without overwriting dirty drafts.
  Keep new records unlabelled and creation available when the status list is empty.
- [ ] **W015 — Pass the production check** for W2.
- [ ] **W016 — Check the status workflow.** Against B2, assign a shared label,
  close one record and rename then delete the definition. Verify both records
  remain in the correct closure filters, with no management controls for players.
  Complete the iteration checks.

## W3 — Schedule and open records from the calendar

**Requires:** W2, journal B3 and [calendar W1](../006-campaign-calendar/tasks-web.md).
**Outcome:** Authorized readers can follow a due title to its record. The GM can
resolve blocking deadlines without losing proposed rules. **Scope:** QP-05, 10–15,
18–20 and 24–25. Calendar time shifting is not required.

- [ ] **W017 — Add optional deadlines.** Extend journal types and transport with
  live dates, historical text and calendar revisions. Reuse the calendar's saved
  game date fields. Allow setting, replacing and clearing a live date. Keep
  **Без срока** separate from **Прежний срок**. Retain historical text until
  replaced. Distinguish an unavailable calendar from an unconfigured one.
- [ ] **W018 — Load due results in the correct scope.** Request `/records/due`
  through the journal client for the viewed month and calendar revision. Use GM
  scope or W002's playable character, never the inspected sheet. Discard stale
  results, reconcile calendar revision conflicts and clear previous markers on
  context change. Keep the calendar readable without an active character.
- [ ] **W019 — Compose day content at the workspace boundary.** Supply visible
  titles and textual closed markers to the existing calendar grid. Keep journal
  data and imports outside calendar components. Show no hidden counts or overdue
  styling. Reuse W005 for opening records and return to the same month and focus.
  Refresh affected results after edits, closure and deletion.
- [ ] **W020 — Resolve calendar conflicts.** Handle `journal_deadline_conflict`
  at the same outer boundary. Show blocking titles and dates, open each record
  in its GM tab and preserve the unsaved calendar draft for explicit retry.
  Extend the existing removal confirmation with the historical-date warning.
  Do not add a separate preflight request or second confirmation.
- [ ] **W021 — Pass the production check** for W3.
- [ ] **W022 — Check the integrated workflow.** Exercise all five visual acceptance
  scenarios against the live API in both workspaces. Verify character isolation,
  return to the originating month, correction of a closed record's deadline and
  historical text after calendar recreation. Complete the iteration checks.

## Checks required in each iteration

- **Production check:** from `apps/web` run `npm run typecheck --workspaces --if-present`.
  Resolve errors and repeat before any selected unit work.
- **Unit scope:** skip presentation-only tests. Check whether existing tests already
  cover the main client-side domain result. If W008 introduces uncovered change
  construction, verify only that an author changing the description preserves the
  untouched participant in the outgoing change. Use the real edit logic and run
  only the selected case with `npm run test:run --workspace @tdn/campaign -- <file> -t <case>`.
  Do not add browser tests or repeat backend authorization tests in Web.
- **Finish:** check the specified outcomes against the live API. At final visual
  acceptance check wide and narrow layouts, keyboard use, focus return and long
  participant names. Document verified behavior in `apps/web/apps/campaign/README.md`.
  Run `npm run build:campaign` from `apps/web`. Record actual commands, results and
  any unverified scenarios separately.
