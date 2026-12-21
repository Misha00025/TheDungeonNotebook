# Feature Specification: Campaign Calendar and Current Date

**Status:** Approved · **Created:** 2026-12-18 · **Approved:** 2026-12-18 · **Scope:** Campaign Web and Backend

## Purpose and scope

The GM defines how time works in a fictional world and tells the party what day it is.
Players can inspect any month without advancing the campaign. The calendar owns its
rules, anchor and current date. Features that use dates own their data and checks.

## User scenarios and acceptance criteria

### P1 — Establish the world's calendar

1. Given a new or existing campaign without a calendar, the GM and players can continue
   using it without a current date. Web shows that no calendar is configured, not a real-world date.
2. The GM names and orders the months and weekdays, sets month lengths, selects an anchor
   date and its weekday, and sets the initial current date. After saving and reopening,
   the party sees the same date and weekday.
3. Given a five-day week and day 10 of month 1 in year 100 anchored to the third weekday,
   days 9 and 11 fall on the second and fourth weekdays. The anchor is not the start of time.

### P1 — Advance time and browse independently

1. Given day 29 of a 30-day month, when the GM advances three days, the current date
   becomes day 2 of the next month. Moving back three days restores the original date.
2. The GM can instead set an exact valid date. Both methods yield the same weekday
   for the same date, including across a year boundary.
3. A player browses another month and year, then returns to today. Neither browsing nor
   a rejected attempt to change the date through the API changes the party's date.
4. Moving back from the first day of year 1 fails without changing the saved date.

### P1 — Follow a leap cycle

Given a first leap year of 3 and an interval of 5 years, years 3 and 8 are leap years,
but years 2 and 4 are not. The GM defines the following calendar:

| Month in configured order | Ordinary days | Leap days |
|---|---:|---:|
| Ice | 30 | 31 |
| Thaw | absent | 2 |
| Bloom | 20 | 22 |
| Harvest | absent | 4 |

1. In year 2, the day after Ice 30 is Bloom 1, month 2. In year 3 the day after Ice 31
   is Thaw 1, month 2, followed after Thaw 2 by Bloom 1, month 3.
2. Advancing one day from Harvest 4 in year 3 reaches Ice 1 in year 4. Every transition
   advances the weekday by one, including transitions through inserted months.

### P2 — Correct or remove the calendar

1. Inserting a month before May keeps a stored date at month number 5 even if that
   month is no longer named May. This applies to today and the weekday anchor.
2. If reducing a month from 30 to 28 days would invalidate today on day 30, the GM
   sees which date blocks the change. The original calendar and dates remain intact.
   After setting today to a valid date, the GM can save the change.
3. On deletion, the campaign returns to having no calendar or current date.

## Functional requirements

### Calendar and date rules

- **CAL-01** — A campaign has at most one calendar. A configured calendar has a current
  date. A date is a year, month number and day number, all starting at 1.
- **CAL-02** — The GM defines an ordered, nonempty list of named weekdays and an ordered
  list of named months. Every year must contain at least one month. Each present month
  has a positive whole number of days. A day always belongs to a month and a weekday.
- **CAL-03** — Without a leap cycle every year uses ordinary lengths. An optional cycle
  starts at a specified first leap year and repeats at a positive whole-year interval.
  Multiple months may have different leap-year lengths. Any number of leap-only months
  may appear anywhere in the order. Number only the months present in the selected year,
  consecutively from 1. No exception years or days outside the week are in scope.
- **CAL-04** — The GM assigns any listed weekday to a valid anchor date. Count continuously
  in both directions from that date, wrapping in the configured weekday order. Changing
  today does not move the anchor. Recompute weekdays under the saved calendar rules.

### Web

- **CAL-05** — Show the current date and weekday and a month grid with the configured
  weekday headings. Distinguish today from the month being viewed. Support browsing
  months and years and returning to today. Browsing does not write campaign data.
- **CAL-06** — Only the GM has calendar setup, editing, deletion, exact date and signed
  whole-day shift controls. Let the GM correct invalid inputs and identify the
  invalid anchor or current date when a change is blocked.
- **CAL-07** — Before deletion, explain that the rules and current date will be removed.

### Backend and lifecycle

- **CAL-08** — The campaign service enforces campaign access and GM-only changes independently
  of Web. It supplies the calendar, current date and weekday information needed for browsing.
  Calendar and current day share one campaign-scoped parent API path.
  This does not prescribe a shared Web route.
- **CAL-09** — Apply the same validity and weekday rules to direct dates, day shifts,
  and browsing. Reject nonexistent dates rather than normalizing them.
  Only an explicit GM action changes the current date; real time does not advance it.
- **CAL-10** — Evaluate the proposed calendar and anchor together. Preserve numeric dates
  unless explicitly edited. Reject the entire change if the resulting anchor or
  current date would be invalid. Identify the invalid date to the GM.
- **CAL-11** — Deleting a calendar removes its rules, anchor and current date together
  or leaves the original state unchanged.

## Web interface

### Entry and shared month view

**CAL-12** — Place **Календарь** inside both **Мир** and **Приключение** in the GM
workspace; both entries open the same work tab. Keep **Календарь** directly after
**Мир** in player navigation. Open the month containing the campaign's current date. Players
and GMs see the same month view. Only a GM with write access sees **Настройки**
and the date commands. Do not show disabled administrative controls to players.

The following sketch shows a GM viewing a five-day week. Labels illustrate the
Russian interface; names and the number of columns come from the campaign.

```text
Календарь                                              [Настройки]
Сегодня: 14 · Цветень · 1492 год · День Огня
[+1 день] [Сдвинуть на…] [Установить дату…]

[‹]          [Цветень ▾] [1492]          [›]     [К текущей дате]

  День Воды    День Земли   День Ветра   День Огня    День Света
┌────────────┬────────────┬────────────┬────────────┬────────────┐
│ 1          │ 2          │ 3          │ 4          │ 5          │
├────────────┼────────────┼────────────┼────────────┼────────────┤
│ 6          │ 7          │ 8          │ 9          │ 10         │
├────────────┼────────────┼────────────┼────────────┼────────────┤
│ 11         │ 12         │ 13         │ 14 Сегодня │ 15         │
├────────────┼────────────┼────────────┼────────────┼────────────┤
│ 16         │ 17         │ 18         │ 19         │ 20         │
└────────────┴────────────┴────────────┴────────────┴────────────┘
```

**CAL-13** — Keep the saved game date and weekday visible above the month navigation
even when browsing another year. Arrows move by one month, including across years.
Selecting a year opens its first month; the month selector offers only months present
in that year. **К текущей дате** returns to the month containing today and brings
today into view. Neither browsing nor selecting a cell changes game time.

**CAL-14** — Use the available content width for a grid with one column per weekday
in configured order. Align day 1 under its actual weekday. Leave leading and trailing
spaces empty rather than showing dates from adjacent months. Give each day a distinct
cell with its number at the upper leading edge. Keep past dates readable but quieter
than future dates. Mark today with a contrasting outline, a tinted background and
the label **Сегодня**. Never highlight a matching day number in another month or year.

### GM commands during play

**CAL-15** — Place compact time controls together beside or immediately below the saved date.
**+1 день** applies one step directly. **Сдвинуть на…** opens a signed whole-day field.
**Установить дату…** opens a modal with year, month and day initialized from the
saved date; opening it does not change the date. Both forms have explicit apply
and cancel actions. Show which
date a shift starts from, even when another month is open. Prevent repeat submissions
while a write is pending. On success, show the new current date and its month. On
rejection, leave today unchanged and keep the input available for correction.

### GM setup and editing

**CAL-16** — **Настроить календарь** in the empty state and **Настройки** in the
month view open the same full-page editor in place of the grid, not a modal.
Use a single full-width flow with editable rows modeled on campaign characteristics.
Keep Save and Cancel at the top, available while scrolling. Do not repeat the tab
title inside the editor. The sketch shows creation with a leap cycle enabled.

```text
[Сохранить] [Отмена]

Дни недели                                        [+ День недели]
⠿ [Воды  ]  [↑] [↓] [Удалить]
⠿ [Земли ]  [↑] [↓] [Удалить]
⠿ [Ветра ]  [↑] [↓] [Удалить]

Месяцы     Дней    В високосном
⠿ Стужа    [30]        [31]
⠿ Оттепель   —         [ 5]
⠿ Цветень  [30]        [30]
[+ Месяц]

Високосный цикл [вкл]  Первый год [4]  Интервал [4]
Точка отсчёта недели   Год [1]  Месяц № [1]  День [1]  День недели [Воды ▾]
Начальная дата         Год [3]  Месяц № [1]  День [30]
```

- Add, rename, remove and reorder weekdays and months. Support drag and drop and
  keyboard-accessible move actions. Each month has a length; when the cycle is enabled,
  offer a different leap length or **Только в високосном году**. For a leap-only month,
  show no ordinary length, not zero. Clearing an override restores the ordinary length.
- Set the anchor date and choose its weekday independently of the column order.
  For unsaved rules, enter the numeric month in the specified year, counting only
  months present that year. Explain this next to the date fields. Never silently
  change a date to make a draft valid.
- Show the initial date fields only during creation. When editing, show the saved
  current date as context; changing today is a separate command in the month view.
  Keep **Удалить календарь** away from **Сохранить** and require confirmation.
- **No live preview.** Editing does not refresh the grid or publish partial changes.
  After a successful save, exit the editor and display the saved current month under
  the new rules. Cancel returns to the previous view without saving. Warn before
  discarding a modified draft.

### States, narrow screens and visual acceptance

**CAL-17** — Distinguish loading, unavailable data, denied access and a campaign
without a calendar. In the last case, show **Календарь не настроен** and offer setup
only to the GM. Identify invalid values near their fields. If the saved date blocks
a rule change, name that date and explain that the GM must change it separately.
Keep rejected drafts editable. Report a failed or unconfirmed save without
asking the GM to compare versions or resolve a conflict. If part of the save
was confirmed, keep that result and identify the unsaved part. Do not resolve
the error by substituting a newer revision, merging drafts, or resubmitting
the change.

**CAL-18** — Group the month arrows, compact month selector and numeric year
field in one toolbar; wrap groups only when space requires it. Use compact
icon actions with accessible names and tooltips where an icon communicates the action.
Keep row actions horizontal and give weekday and month tables a `#` column and
a single visible name column header rather than labels in every row.
Keep weekday names aligned with their columns.
If the week cannot fit at a readable width, scroll the grid and its headings
horizontally together, not the page. Keep full names accessible, visible focus,
keyboard navigation and accessible labels for arrow controls.

Accept the Web interface when these observations hold:

1. A player browsing another month can still identify today and return to it without
   seeing GM actions. On a five-day week starting midweek, the first row has the
   correct leading blanks and exactly one cell is marked today in the current month.
2. With twelve long weekday names on a narrow screen, the last column is reachable,
   headings remain aligned and the date controls do not scroll out sideways.
3. A GM can reorder the lists without dragging, add a leap-only month, correct a
   rejected save and see the updated grid only after a successful save. Cancelling
   a change leaves the saved calendar intact.
4. While browsing another year, a GM can advance one day from the saved date in
   one action. The resulting month opens with the new day marked **Сегодня**.

## Success criteria

The party can reconstruct the weekday of a past or future date without changing today.
The leap-cycle example produces the same dates in Web and through the API. No accepted
calendar change leaves an impossible date.
