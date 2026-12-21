# Feature Specification: Campaign Quests and Promises

**Status:** Approved · **Created:** 2026-12-18 · **Approved:** 2026-12-18 · **Scope:** Campaign Web and Backend

## Purpose and scope

Participants record who asked whom to do something or who gave their word to whom.
The author chooses the kind. Both kinds share participation, access, editing, status,
closure and deadline behavior. They work without a [campaign calendar](../006-campaign-calendar/spec.md).

## User scenarios and acceptance criteria

### P1 — Record a request or a promise

1. The captain asks Iva and Ren to deliver a letter. Iva's player links Iva and
   enters Ren by name because Ren's sheet is inaccessible. Ren cannot see the quest
   through that name. The GM replaces it with Ren's character link. Ren can now read
   the quest; Iva still sees only Ren's name. Accepting the request neither converts
   the quest nor creates a promise.
2. Iva independently gives her word to repay a debt. Her player creates a promise with
   Iva as the person giving her word and the captain as recipient. If the captain is
   not a campaign character, the author can enter the captain's name as text.
3. With no calendar and no configured statuses, both records can be saved, reopened
   and read. Each starts open, without a status or deadline.

### P1 — Keep a private agreement within its participating characters

1. One player is assigned both Iva and Ren. Only Iva participates in a private promise.
   In Iva's context the player sees it. Switching play to Ren removes it from the list,
   open details and calendar. A direct request in Ren's context cannot read or change it.
2. Ren participates in a different quest but is not its author. Ren can read it but
   cannot change the status, close, edit or delete it. The GM can do all of these.
3. When the GM removes the author's only participating character, authorship alone
   grants no further access. A matching text name does not restore access.
4. When a linked character is deleted, its last name remains on the same side as text.
   The record survives even if this was the only linked character. The GM retains access.
5. While playing Iva, a player opens Ren's read-only sheet in the world directory.
   The player can read Ren's agreements there, even a record they previously authored,
   but cannot edit them. Iva remains active in the journal and calendar.

### P1 — Track a deadline without deciding the outcome

1. With an active calendar, the author sets a deadline on day 14. Authorized readers
   see the title on day 14 and can open the same record from the grid.
2. If the GM advances from day 13 to day 15, the deadline stays visible on day 14.
   There is no overdue label, automatic failure, status change or closure.
3. If delivery happens on day 10 and the author closes the quest, the title stays on
   day 14 with a closed indicator. Removing the deadline removes the calendar entry.
4. If the GM deletes the calendar, the former deadline remains readable as text only.
   After a new calendar is created, explicitly assigning a deadline replaces that text.

### P2 — Manage progress separately from closure

1. The GM creates “Awaiting reward” once. Authors can select it on both quests and
   promises. A completed delivery can stay open until the party collects the reward.
2. Closing and reopening a record preserves its status. Changing or clearing the status
   preserves its open or closed state.
3. The GM deletes a status used by open and closed records. All affected records lose
   that status, keep their closure state and remain readable to the same characters.

## Functional requirements

### Records and participation

- **QP-01** — Each record belongs to one campaign and has a kind, title, description
  of the requested or promised act, author, two nonempty sides, optional status,
  open/closed state and optional deadline. A quest identifies requesters and performers;
  a promise identifies those giving their word and the recipients. The kind is not
  inferred from the viewer, acceptance or progress.
- **QP-02** — Each side supports one or more linked campaign characters, free-text names
  or a mixture. A text name is not an identity and is never linked by name matching.
  Linking a character does not grant access to that character's sheet. The GM may
  select any campaign character. A player may link only characters they can already
  read. Enforce this on submitted links, not just in the selection list.

### Web

- **QP-03** — Let the GM and players browse and open accessible records of either kind,
  distinguish open from closed records and find closed records again. Show the parties
  with their roles, the act, status if set, and any live or historical deadline.
- **QP-04** — Offer creation, editing, status selection or clearing, closing, reopening
  and deletion only as permitted below. Use the same interactions for both kinds, with
  the appropriate labels for the two sides. The GM manages one campaign status list.
- **QP-05** — Permit undated records whether or not a calendar exists. Offer date selection
  only with a calendar. In each due day's cell, show accessible titles directly, distinguish
  closed records and let the reader open the record. Never expose a hidden title, count
  or presence marker. Reapply these rules when the active character changes.

### Backend access and lifecycle

- **QP-06** — The campaign service enforces access for every request, including direct
  reads, lists, writes and calendar results. The GM can read and manage every record.
  For a player, verify access to the selected character under the
  [campaign assignment rules](../../apps/backend/campaign-service/docs/characters.md)
  and require that exact character to be linked on either side. An account's other
  assignments do not contribute visibility in the selected context.
- **QP-07** — A player may create a record only with their current writable character
  linked on one side. Only the GM or an author with write access to the participating
  character in the current context may edit, change status, close, reopen or delete it.
  A read-only assignment permits reading that character's records, never writing them,
  even for the author. Determine authorship from the authenticated caller, not a
  supplied author name. Reject links to characters in other campaigns.
- **QP-08** — On character deletion, replace each affected link with the character's
  last name as text and revoke access through that link. Preserve the remaining parties
  and record data. Deleting a record removes it from all lists, details and calendar
  results without deleting any participant, status definition or calendar.
- **QP-09** — Only the GM can create, rename and delete campaign status definitions.
  Both kinds use the same list. Renaming updates the displayed label wherever assigned.
  Deleting a definition clears its assignments without closing or reopening records.
  A status from another campaign is not valid.
- **QP-10** — Validate deadlines against the campaign's
  [calendar rules](../006-campaign-calendar/spec.md#calendar-and-date-rules).
  Except for explicit removal or replacement, preserve the date on record edits.
  Historical text from calendar deletion has no scheduling effect. Never infer outcome
  or lateness from the current date.
- **QP-11** — Quest and promise operations share the campaign-scoped parent API path
  with the calendar and current day. No common Web route is required. Rejected changes
  must not partially update records, participation, visibility or calendar results.

### Calendar integration owned by quests and promises

The dependency runs from this feature to the [calendar HTTP contract](../006-campaign-calendar/web-api-contract.md),
never in reverse. Deliver these guarantees with the first live deadline.

- **QP-12** — Keep the numeric year, month and day of every live deadline when rules
  change, even if the month name changes. Validate open and closed records against
  the proposed rules using the calendar's date semantics. If any deadline would become
  invalid, reject the complete change and identify the blocking records to the GM.
  Web preserves the proposed edits while the GM resolves the blockers.
- **QP-13** — Before calendar removal, explain the conversion to historical text.
  Preserve every live deadline as readable text using the old month names and date,
  clear its live association and retain all other record data, including earlier
  historical text. Conversion and calendar deletion succeed or fail together.
- **QP-14** — This feature owns coordination of rule replacement and deletion with
  deadline writes, including concurrent and direct API requests. Enforce these
  guarantees at the outer campaign operation, not by a Web preflight or a check
  inside the calendar. No public write path may bypass them. Define blocker responses
  in this feature's contract, not the calendar contract.
- **QP-15** — Compose the calendar grid with character-scoped record results. This
  feature supplies titles, closed indicators, detail actions and deletion warnings.
  Do not add record information, counts or character filters to calendar responses.

**Acceptance:** With today and the anchor valid, shortening a month to 28 days is
blocked by a closed quest due on day 30. A direct API request leaves both calendar
and records unchanged. Correcting the deadline allows the edit. Deleting and
recreating the calendar leaves the old date as text only. Switching to a character
outside the quest reveals neither the title nor a marker in the grid.

## Web interface

### Journal navigation

**QP-16** — Place **Приключение** after **Мир** for the GM and keep **Задания и обещания**
after **Календарь** for players. The journal is independent of the calendar and does not
require a calendar or a date. In the player journal, **Все / Задания / Обещания** selects the kind.
**Открытые / Закрытые** selects closure independently of the campaign-defined status.
Start with all kinds and open records. Include undated records in the same results.

**QP-17** — In the GM workspace, use two sibling collection branches, **Задания**
and **Обещания**, following the active world-material tree. Show records under their
own branch, including closed records, and find them with the navigator's existing
search. Open or focus a record's work tab by selecting its tree item. Start creation
from the add action on the corresponding branch with the kind already selected.
Do not open a GM list page. Include **Календарь** as a work-tab entry, shared with
**Мир**. Open the status management modal from the navigator header's action menu,
not from a tree item or work tab.

```text
Поиск…                    │ Доставить письмо   × │ Календарь   ×
Задания              [+] │
  Доставить письмо       │ Задание · Открыто             [Изменить]
                          │ Доставить письмо
Обещания             [+] │ Просит: Капитан
  Вернуть долг            │ Исполнители: Ива, Рен
                          │ Передать письмо начальнику порта.
  Управление статусами    │ Статус: В пути       Срок: 14 Цветня, 12 год
                          │ [Закрыть]                       [Удалить]
```

**QP-18** — In the player workspace, use the current playable character as in
inventory and skills. Show the character's name. Use the existing character
selection flow when selection is required. Do not introduce a journal-specific
identity switcher. Reading another character's sheet in **Мир → Персонажи** does
not make that character active or change whose deadlines appear in the calendar.
Without an active character, show no private records or markers. The calendar
itself remains readable.

Use the player material list and linked detail pattern. Open a record in the side
panel on wide screens and a full-screen detail on mobile. Closing returns to the
same list position and filters or to the originating calendar month. Use the same
record content and actions in either workspace, subject to permissions.

```text
Задания и обещания · Ива              [+ Новая запись]
[Все] [Задания] [Обещания]            [Открытые ▾]

Доставить письмо                         Задание
Капитан просит: Ива, Рен
В пути                                14 Цветня, 12 год

Вернуть долг                             Обещание
Ива обещает: Капитану                    Без срока
```

**QP-19** — In **Мир → Персонажи**, the character detail offers **Задания и обещания**
for that character. Reuse the journal list and record detail in read-only mode,
scoped to the character being inspected. Preserve the active playable character,
their journal filters and their calendar context. Return to the inspected character
on close. If there is no playable character, this read-only entry remains available
for an accessible sheet. Reading a record here never grants the right to act as
the inspected character.

### Read, create and edit

**QP-20** — Show the title, kind, parties, optional status and deadline in the
list. In the detail, show the full act and distinguish the closure state from
the status by text. Use explicit role labels rather than an ambiguous arrow.
Readers see the record, not a disabled form. The GM and eligible author can
edit, close or reopen and delete. Confirm deletion separately from closing.
After closure the record can be found under **Закрытые**, regardless of its status.

**QP-21** — Use one editor for both kinds. The GM opens it in the workspace;
the player uses the same detail host as for reading. Let the author choose the
kind when creating the record. Label the two sides **Кто просит / Исполнители**
for a quest and **Кто обещает / Кому обещают** for a promise. Do not infer the
active character's side. The player must include that character as a link, not
as typed text.

```text
Новая запись                                   [Отмена] [Сохранить]
Вид           [Задание ▾]
Название      [Доставить письмо                                  ]
Описание      [Передать письмо начальнику порта.                 ]
Кто просит    [Капитан]        [+ Персонаж] [+ Имя]
Исполнители   [Ива] [Рен]      [+ Персонаж] [+ Имя]
Срок          Без срока        [Назначить срок]
```

Each side accepts multiple entries. **Персонаж** selects an accessible campaign
character; **Имя** adds text without granting access. Never suggest inaccessible
characters or silently match typed names. The GM can replace a name with a
character in the same position without re-entering the record. Show an invalid
or empty side next to the affected controls and preserve the rest of the draft.

**QP-22** — An inaccessible linked participant appears as a plain name, including
in the editor. Do not expose a sheet link, identifier, badge or hint distinguishing
it from a typed name. The same restriction applies to API results. Saving unrelated
changes must preserve the underlying participation and access. A player cannot
use an existing name to discover or submit a hidden character link.

### Status and deadline actions

**QP-23** — New records start open without a status. In an existing record the GM
or eligible author can choose a campaign status or **Без статуса**. Only the GM
can open **Управление статусами** from the journal, add or rename a label, or
confirm its deletion. Explain that deletion clears the status on both kinds of
records without closing or reopening them. An empty status list never blocks creation.

**QP-24** — With a configured calendar, **Назначить срок** uses the calendar's
game date fields. Allow changing and clearing a live date. Without a calendar,
omit the picker but keep creation and editing available. Distinguish **Без срока**
from a historical date labelled **Прежний срок**. Never style a date as overdue.

In the grid, selecting a title opens the same detail as the journal. Identify
closed entries with a text marker, not color alone. If a calendar edit is blocked,
show the GM the affected titles and dates with a way to open each record. Keep the
calendar draft available for an explicit retry. Include the historical conversion
warning in the existing calendar removal confirmation, not a second dialog.

### States and visual acceptance

**QP-25** — Distinguish loading, an empty journal, an empty filter result, missing
character context, denied access and a failed load. Show creation only when allowed.
Protect unsaved edits on voluntary navigation. On character change or access loss,
remove stale details, drafts, titles and markers from view before showing new data.
Do not carry an old response into the new context. Failed saves retain correctable
input only while the user still has access.

On narrow screens wrap the filters, controls and participant names without hiding
the kind, closure or deadline. Provide visible labels, keyboard access and focus
return to the originating list entry or calendar action when still accessible.

1. With no calendar or statuses, Iva creates an undated promise and finds it
   under **Все** and **Обещания**, but not **Задания**.
2. The GM links Ren in a work tab. Iva sees only the name before and after the
   change. Editing the description does not remove Ren's access.
3. A non-author opens the same detail from a due title and the journal without
   write actions. Closing it restores the originating context on desktop and mobile.
4. A GM can correct a blocking deadline and return to the unsaved calendar rules.
   The list of closed records remains accessible even when there are no statuses.

5. Opening Ren's read-only journal from **Мир → Персонажи** exposes no write actions
   and does not change Iva's journal or the markers visible on her calendar.

## Success criteria

A player can record either kind without a calendar or predefined status. Each view reveals
only its subject character's records. Inspecting a sheet does not change the active character.
A GM can change time, status or closure independently without losing the recorded
agreement or exposing it to an uninvolved character.
