# Campaign Web: shared page lifecycle and reusable interactions

**Status:** Architecture revision for review · **Updated:** 2026-12-28

**Evidence:** [Campaign UI inventory](inventory.md) · **Scope:** Campaign Web, including Home

## What this change is for

Users should be able to rely on familiar actions wherever they encounter them
without losing the arrangement that makes a particular task practical. Adding
another entity to an established interaction should require binding its data
and commands, not designing the interaction again.

There are **two independent requirements**:

1. **Every destination is a Page.** Opening, hosting, leaving and returning
   follow a common contract, including modal and nested work.
2. **Every shared responsibility has one implementation.** Reuse it at the
   smallest independently useful level and again at each larger level where
   the composition itself repeats. It must work without its original Page.

The first requirement applies to every destination. The second applies only
where the responsibility is common. Neither authorizes a general redesign.
The inventory is not a list of screens to rebuild. The previous closed list
of page types and domain-by-domain replacement plan are not requirements.

## Boundaries

- Include recent and all campaigns, the GM and player workspaces on desktop
  and mobile, their direct sections, linked details, modal tasks and callers.
  Keep Hub session, global navigation and theme, login, registration, profile,
  other remotes, backend services and storage contracts outside this change.
- Preserve existing task structure, information density, useful controls,
  interaction order, navigation, rights, data and write outcomes unless a
  specific requirement below changes them. Do not infer a feature from an
  API operation, or retain an old interaction against an explicit decision.
- Exclude formula and character template editors, including their nested
  dialogs, from the MVVM and component migration. Apply only the common
  Page lifecycle around existing content. Preserve existing consumers of
  formulas and templates. Any internal redesign requires a separate sprint.
- Do not refactor legacy export analysis or its character, template-field and
  catalog import workflows as part of this change. Preserve their current
  behavior; the shared Page and modal lifecycle still applies.
- Share mechanisms across domains, not domain identities. Preserve the
  differences between a definition, an owned occurrence, a relationship,
  a draft and a live value. A common View never grants access.
- Refactoring one responsibility must not force adjacent areas to adopt a
  new layout. When a shared contract changes, check every affected consumer
  of that contract, not every screen in the same section.

### Visual and workflow compatibility is a release criterion

Compare each page with **itself before the refactor**, in the same role,
host, width and state. Preserve its recognizable composition, relative
prominence and grouping of information, density, primary working area,
navigation, scroll boundaries and sequence of actions. Apply this to modal
and embedded work as well as standalone destinations. The reference for a
shared part is not a reference for the entire screen.

An approved reference defines the composition, not the implementation.
Reuse only behavior that works correctly and meets these requirements.
Do not preserve defects, obsolete interactions or implementation details
for visual similarity. **Player Reference → Rules** is the composition
reference for `SearchableCardList`. The journal consumes that View; its
original list is not a reference for layout or behavior. Preserve journal
requirements, not incidental behavior of the old UI.

Replace superseded Views for all their consumers and remove the originals
in the same extraction iteration. Complete the removal of obsolete and
unused solutions throughout the in-scope Campaign UI before the domain
MVVM migration. Do not retain duplicate paths behind compatibility wrappers.
Existing exclusions and required external contracts remain in force.

Local differences are expected when reusing an existing component: a
button may move within its action area or change appearance, and equivalent
controls may adopt the same typography, spacing or treatment. Such changes
must preserve discoverability, the action's target, keyboard access and
the number of steps except for the skill configuration modal in B6,
owned-card navigation in B7, direct addition in B8 and group editing in B9.
Pixel identity is not required. Adding missing search
to a collection Page is an explicit requirement, not a redesign exception
that permits changing the rest of the Page.

Do not trade a table for stacked forms, introduce a full search surface for
an embedded collection, replace a direct control with a separate picker,
move an inline task into a modal, or change which action commits a draft
as a side effect of reuse. If a common component cannot preserve the task,
share a smaller part or specialize the View. Obtain separate approval for
any remaining redesign before changing the screen.

## A. Page and MVVM

### A1. Page is a base, not a template

`Page` is the parent of independently opened tasks. It establishes identity,
accessible naming, lifecycle, command availability, exit protection and a
result for the caller. It prescribes no body structure. A specialization
inherits those guarantees and adds only what its task needs. A common page
composition is appropriate when the whole activity repeats. A distinct task
may have its own Page and View without inventing a reusable page family.

`DocumentPage` specializes `Page` for an independently opened document.
It presents one `PageHeader` above `DocumentView`. The header identifies
the current object or creation task and carries the available document
tools. It remains visible without tools, in read-only mode and while
editing. The workspace tab does not replace it. A dialog or linked panel
does not repeat it. Navigation and dismissal remain host responsibilities.

When editing, keep the last confirmed name in the heading until a rename
is confirmed. When creating, keep the task title even if the draft name
is blank. Show the editable name once in the form when permitted. A failed
save preserves the draft and the confirmed heading.

An embedded document uses `DocumentView` directly. It shows its own
summary and permitted tools without a `PageHeader` or separate lifecycle.
This includes nested private text, inline creation, previews inside Add
and settings inside the calendar. No other Page must adopt this layout.

The caller supplies the destination and how to open it. The composer connects
the Page to the requested host. The same task uses the same View and ViewModel
contract whether placed in a tab, main area, side panel or modal. Placement
does not select a different form or change the meaning of an operation.
The user need not choose a host. Do not create artificial routes, history
entries or backing tabs for temporary work.

The workspace host owns placement, available space, scroll boundaries,
focus, dismissal and return. The Page owns its task. Display the title and
commands once. Preserve existing workspace keys, deep links, GM layout
restoration, active character, player detail stack and navigation guards.
Responsive layout may adapt to available space without losing actions.

Every modal task follows this contract, including work opened from another
modal. A confirmation returns a decision; the originating command owns the
operation. Inline controls and embedded collections do not become Pages
merely because their behavior is reusable.

### A2. MVVM separates what changes independently

Use Model–View–ViewModel so that the same domain operation can serve different
presentations and the same presentation can serve different domain objects.

| Owner | Responsibility | Must not own |
|---|---|---|
| Model | Domain values and collections, rules, access to existing data contracts | Layout, controls, host choice |
| ViewModel | Load and update through the Model, expose meaningful state, permitted commands, validation and outcomes; coordinate drafts and recovery | Markup, styles, component constructors, screen-specific rendering instructions |
| View | Compose the task from shared elements, present state and forward intent; own purely visual state | Data fetching, access decisions, write orchestration |

These boundaries also apply inside a Page. A component with independent task
state and commands can have its own ViewModel. A stateless element consumes
the values and commands it needs. Do not impose a new class, store or
ViewModel on every element.

The same collection must be usable as cards or a navigation tree without
changing its producer. Different tasks may compose different ViewModels
over shared data and command behavior. Changing presentation alone never
requires another ViewModel.

### A2.1. Enforce the boundary at every depth

The unit of review is the path from the Page binding through **every child
View and event handler**, not the existence of a hook named ViewModel.

1. The binding selects the task and supplies the workspace context to its
   ViewModel. It connects the prepared state, commands and child outcomes to
   the View. It must not assemble a second collection presentation.
2. The ViewModel resolves domain alternatives, rights, target identity,
   labels, grouping, ordering, derived values and permitted operations.
   The View receives only the result and commands bound to their targets.
   Domain records, request factories, service objects and raw errors are
   not presentation data. A stable opaque key is not a record.
3. Views may branch on presentation state, such as a pending result, an
   optional value or a supported control interaction. They must not decide
   what an entity kind, role, permission or transport status implies.
   This also applies to a specialized View. Domain-specific operations may
   exist in its contract; the View still cannot decide their eligibility.
4. A renamed discriminator is still a discriminator. Replacing `Item` and
   `Skill` with flags that tell a card to construct an item or skill widget
   fails this requirement. So does passing a record to a child that performs
   the same decision, loading or write. A label, icon, key or route name
   must never be parsed to recover the entity kind.
5. Local View state is limited to presentation details such as focus and
   measurement. If a change affects a query, draft, target, permissible
   operation or result after return, the relevant ViewModel owns it.
   A View reports one intent. The ViewModel owns all follow-up operations.

**Substitution criterion:** the same prepared presentation state and commands
must produce the same interaction without any domain provider, router, API
client or knowledge of the producer inside the View. A new producer using
the same capabilities changes neither the View nor the shared input types.

### A3. Results, recovery and return

- Distinguish cancellation, selection, applying changes to a parent draft,
  confirming a decision and saving to the Model. Preserve the existing
  commitment boundary. A child result targets the same object, occurrence
  or node that opened it. Dismissing a child never dismisses its parent.
- Respect dirty and busy guards on every supported exit path. Ask once for
  the affected scope. Restore the caller's selection, query, filters, scroll
  and focus, or a meaningful surviving target if the original disappeared.
- Preserve valid same-context data during refresh. Distinguish initial load,
  empty data, no matches, failure and denied access. Never expose stale
  protected data after a context or permission change. Commands correspond
  to user intentions, not to the number of underlying requests.
- On a rejected or unconfirmed write, keep correctable input and report the
  outcome. Retain confirmed changes and identify what remains unsaved.

## B. Independent reusable interactions

### B1. Compose from shared owners

For each interaction distinguish the invariant behavior, the composition that
belongs together, and the inputs that vary. Reuse an existing owner, extend
it for a related capability, or extract it from the consumer that currently
contains it. A clear independent responsibility in the current task is enough;
do not wait for a second copy or add hypothetical configuration.

Repeat this decision for each composition. Sharing controls while consumers
reconstruct the same assembly is insufficient. Neither matching markup nor
the presence of the same data proves that two tasks need the same View.
Stop generalizing when the remaining arrangement serves a distinct purpose.

**Reuse the largest matching composition.** If the complete interaction has
an owner, assembling it again from that owner's children is a duplicate.
When only one capability is missing, extend that owner with neutral data and
commands and move all matching callers to it. Do not fork by entity, supply
arbitrary body slots, inject a renderer, or pass markup through a ViewModel.
Specialize only the part that actually differs. A different surrounding
task is not an exception for the repeated composition inside it.

### B2. Shared elements and compositions

The following are independently usable capabilities, not a required set of
new files or a fixed hierarchy of Pages.

| Responsibility | Shared behavior | Consumer supplies |
|---|---|---|
| Text | `Text` displays plain content; `FormattedText` displays formatted content. Either can serve a title, description or supporting field. | Content and its declared format, independent of the field's role |
| Tools | One ordered command set, shown as a compact icon strip (`ToolBar`) or a labeled menu behind `⋯` (`ToolMenu`) | Applicable commands, targets and availability |
| Tags | Named values with consistent order, spacing and overflow; show `+N` when constrained and no empty row | Ordered labels and stable identity, not markup |
| Object summary | Title, optional description, tags and tools shared by cards and documents | Prepared fields and available actions |
| Card | Compact object summary, at most one separate `ParameterValue` and one primary activation. Neither tools nor value edits activate the card | Prepared summary, optional value and activation |
| DocumentPage | One PageHeader with the display title, optional subtitle and document ToolBar above DocumentView | Independently opened document and existing Page controls |
| DocumentView | Editable name when applicable, description, tags, ordered parameter groups, optional formatted text and nested documents. Embedded documents also present their own title and tools | Prepared fields, edit state, commands and authorized child documents |
| Card list | Repeated card composition, order, group boundaries, focus and selection feedback | Keyed entries, grouping and selection state |
| Search | Query entry and clearing, with filter settings only when the task requires them | Query state, search semantics and supported filters |
| Search toolbar | One search bar and one toolbar composition, with compact adjacent tools | Search state and available tools |
| Searchable card list | One Search toolbar plus one Card list, with coherent loading, empty, no-match and recovery states | Collection ViewModel and keyed card data, not a custom row or toolbar renderer |
| Formatted content | Consistent reading and optional editing of supported formatted text | Content, format, editability and draft updates |
| Named parameters | Interpret named fields and their human-readable descriptions consistently across records; support viewing and editing permitted values | Field identities, labels, value types, records, constraints and changes |
| Service parameters | Specialize named parameters for operational settings; reuse value presentation and editing | Permitted settings and their meaning |

Title and description are roles in a composition, not text components.
The containing View owns placement, emphasis and accessible heading
semantics. Changing a field's role must not change how its content is
interpreted. Preserve each existing field's format; never infer formatting
from the field name or from markup-like characters in plain text.

Save and Cancel are ordinary tools. They coexist with other permitted
commands in the same ordered strip; editing never replaces the strip with
a separate action area. The producer selects commands, not the View.

Tool strips are not a rule to replace every control in a specialized task
with an icon. Keep explicit decision labels, field controls, links and
direct manipulation distinct from tools.

The containing View chooses the presentation, not the ViewModel. Cards,
documents, parameter rows, static list headings and the root search toolbar
use `ToolBar`. Tree entries and groups use `ToolMenu`: show one `⋯` button
at the trailing edge for any nonempty set, even a single command. Show
neither a button nor an empty menu when there are no tools. Keep the title
on one line, truncating it with an ellipsis before it reaches the button.
Keep the full accessible name. Opening the menu must not open the entry or
toggle the group. Preserve command order, labels, targets, availability,
busy and toggle states, destructive emphasis and existing confirmations.

The player's inventory, skills, world, journal and reference collections use
the same subject-neutral `SearchableCardList` View. It composes the shared
search toolbar and card list; page ViewModels supply prepared card data,
search state and commands. Differences in entity kind, labels, loading source
or available commands belong outside that View. Cards accept neutral,
structured control data where a collection requires an inline interaction;
the card does not branch on domain entity kinds. The quantity and skill
activation controls remain immediately usable and retain their existing
validation, permission and write behavior.

### B2.0. One recursive collection contract

Every `CollectionViewModel` supplies a title, search, tools, state, entries
and groups. Each group is another `CollectionViewModel` with the same
capabilities, including search. Group is a role, not a separate type.
The same child can be displayed independently with its own search.

The task ViewModel determines which collections are independent tabs
and which are groups of one collection. The View must not convert between
them. The GM's World has exactly three groups: Lore, Locations and
Organizations. One query covers all three, even when collapsed. Calendar
is a direct link above all three groups, not a fourth group. The GM
browses characters only in the separate Characters section, never through
World search.
The player's World has four tabs: Lore, Locations, Organizations and
Characters, each with a separate collection. Calendar is a separate section.
Search affects only the active collection. No role-specific search scope
or additional per-group search bar is needed.

`SearchableCardList` and `SearchableTree` each present one search toolbar
and the corresponding `CardList` or `Tree`. All four accept the same
contract. The latter two omit the search row and render nested groups with
their tools and results. Cards use static group headings; the tree supports
expansion. Replacing the View preserves collection boundaries, commands,
permissions, search results and opening destinations.

### B2.1. One collection View across five player sections

The shared boundary begins at the collection search toolbar and ends after
the last result or collection state. The Page may retain its own section
navigation, task filters, prerequisite resolution, surrounding editor and
linked destinations. It must not construct an alternative search row, tool
strip, empty state, group list, card or inline control inside this boundary.
This applies separately to **every tab**, not only to the initial tab.

| Caller | Prepared collection and activation | What remains outside the shared View |
|---|---|---|
| Inventory | Assigned occurrences of the selected character, effective tags, permitted quantity interaction; open the selected occurrence | Character prerequisite, direct addition and owned writes |
| Skills | Assigned occurrences of the selected character, effective tags, permitted active-state interaction; open the selected occurrence | Character prerequisite, direct addition and activation policy |
| World | Lore, locations and organizations open permitted materials; characters open inspected sheets | Four section choices, source selection, access and description reads. Inspection must not switch the active character. |
| Journal | One searchable collection grouped as «Задания», «Обещания», «Закрыто»; activate the intended record | Record editing, inspected identity, calendar return |
| Reference | Rules open materials; grouped items and skills open catalog definitions | Three section choices, group membership, definition reads and permissions. Never treat a definition as an owned occurrence. |

Section chrome is not a second list owner. An active tab changes the
producer, not the searchable list View. A group adds a static heading and
ordered entries, not another search or another card implementation. The
same object may appear in independent groups. Preserve its correct target
in each occurrence. A failed group or description must not hide readable
siblings or appear as an empty result.

### B2.2. Presentation inputs and outcomes

- **Search:** one accessible, controlled query and its change/clear intent.
  Keep the existing source's query timing, filters and order. The View does
  not search an incomplete set or initiate a request. Changing the query
  does not alter the selected character, commit a draft or trigger a card.
- **Tools:** an ordered sequence of prepared icon commands. Availability,
  busy state, target-specific accessible name and tooltip are supplied, not
  inferred. Both presentations consume the same commands. Never invent
  a command because an endpoint exists. Keep an authorized add command next
  to search even in an empty collection; show it once.
- **Results:** one ordered result, flat or grouped. Every card carries an
  opaque occurrence key, title, optional description, ordered tags, tools,
  primary intent and any supported inline interaction. Text, summaries,
  formatting, visibility and action targets are complete before rendering.
  A card receiving a domain record instead is not a valid binding.
- **Inline interactions:** a display value, an adjustable numeric value or
  a pressed-state command are presentation capabilities. They are not object
  kinds. The View never calculates a new domain value. It forwards raw
  input, increment, decrement, commit, cancellation or toggle intent.
  Interacting with a control never activates the card.
- **Feedback:** distinguish waiting for prerequisites, initial load, ready,
  empty, no matches, refresh, denied access and failure. Show feedback at
  the narrowest affected scope. Do not render contradictory states or
  replace usable results during same-context refresh. A stale response
  cannot populate a different scope or change a replacement occurrence.

### B3. Object collections and lists are different

A **collection** is a set of complex domain objects. A **collection Page**
is a destination whose subject is that set of objects. Characters, skills,
items, locations and quests are objects. Their collections share one
mechanism, even when the objects have different data and commands.

A **list** is a sequence of values, fields or records. A field, a set of
fields, a list of named parameters and a table of records are not object
collections. Neither row count, stable keys, editability nor a link to an
object changes that distinction. A card list is a presentation component;
it can display a collection but is not the collection itself.

**Every collection Page must have visible, usable search.** Add it wherever
missing. Keep it available for zero or one object and when no result matches.
Reuse search that targets those objects; do not add a duplicate. The rule
does not impose search on lists, tables, editors or selectors simply because
they display multiple entries. Preserve useful existing search in those
contexts. Opening a collection Page as a modal does not exempt it from search.

One collection mechanism serves standalone and embedded consumers. A
standard collection Page composes search, tools and the card list.
Specialized collection Pages preserve grouping and configured working cards.
Changing the query does not discard selection or unrelated edits. Display
only commands the current workflow offers; create, add an existing object
and choose for a caller are different intentions.

A consumer needing only a card or a collection can use it without inheriting
a page heading, search, route or modal lifecycle. An embedded collection does
not rebuild the card list. Standard card consumers cannot insert arbitrary
controls or replace the card body. Specialized presentations reuse the same
collection behavior and retain justified additional interactions:

- The GM tree remains a navigation tree. Do not add a competing list tab.
- For characters, migrate only the ordinary directory to `SearchableCardList`
  using the Rules composition. Preserve current access, grouping and opening
  commands. Keep configured live cards, character sheets, creation, editing
  and active-character selection unchanged. Leave the bestiary unchanged.
  The separately agreed inventory and skills workflows in B7–B8 remain
  in scope; they do not authorize a wider character or bestiary migration.
- Keep quantity and skill activation immediately usable on owned entries
  through the value and tool contracts in B7. No item/skill branches in
  Card, CardList or SearchableCardList.
- A selector reuses collection behavior when the task is to browse and choose.
  A bounded value input need not open a list Page. An assignment changes
  a relationship; it is not synonymous with selecting a record.

### B4. Reading, editing and creation

Share an entire detail composition when identity, description, tags, tools,
parameters and body serve the same reading task. Reuse the individual parts
elsewhere. Do not restrict all Pages to a fixed vocabulary of content blocks.

Named parameters accept a description of the fields and a list of
records with keyed values. In tabular presentation field names become column
headings; in other presentations they label the corresponding values. Use a
table for catalog characteristics. Preserve repeated occurrences, stable
option keys, precision, units, missing values and the difference between
zero, false and absent. Keep service settings distinguishable and visible
only to authorized users.

Editors share **a vocabulary and behavior, not a universal form layout**.
The specialized View composes named values, standard fields, grouped inputs,
formatted content, selectors, ordered rows, tables and existing domain
controls according to the work. Preserve comparisons, relationships and
editing density. Do not flatten the task into a sequence of singles and
pairs, encode layout in the ViewModel or teach a neutral editor about each
domain. Repeated compositions within editors have their own shared owners.

Distinguish whether a component **supports** editing, whether a particular
value **may** be changed and whether it **is** being edited. Reuse that
capability for whole-object, partial and inline editing where applicable.
Creation may start with a new draft using the same elements. Do not force
all values into edit mode, invent a save action for an immediate operation,
or make a component persist its own changes by default.

Authored tags may be edited through their source. Derived tags reflect the
underlying values and must not become a second writable copy. The same tag
presentation serves both.

### B5. World materials and rules

Lore, locations, organizations and rules share `SearchableCardList` and
`DocumentPage`. Their sources, labels and commands differ, not their Views.
The GM tree remains navigation. Creation binds a new draft to the same
document used to read and edit an existing material. Each field can be
read-only or editable independently.

GM secrets are a second `DocumentView` inside the first, with a heading
and formatted text only. There is no separate secret component, toolbar,
edit session or Save action. The parent controls editing, saving and
cancellation for both documents. Only authorized users receive the nested
document. A single Save need not be atomic; distinguish confirmed changes
from drafts that still need saving.

**An empty string is a value.** Clearing a description, body or secret
saves `""` through the corresponding normal update. Do not omit a cleared
value, convert it to null, offer a field deletion command or issue DELETE.
This does not change tag removal or deletion of the material itself.

### B6. Item and skill definitions

Use the same `DocumentPage` as materials for reading, creating and editing
both definitions. The summary shows derived tags; edit the characteristics
in the named-parameter table, not the tags. Service parameters show permitted
visibility settings and, for items, quantity unit and negative-quantity
policy. Do not add a rich body or a second definition layout.

During standalone catalog skill creation and editing, authorized authors see **Configure
activation** alongside Save and Cancel. It opens a modal Page containing
both the switchability setting and the modifier editor. Neither appears
inline in the document. Items have no such tool.

The modal starts with a copy of the current draft settings. Apply returns
validated settings to that draft only. Cancel or dismissal leaves it
unchanged. Only saving the definition persists the settings. Configuring
a skill never toggles a character's owned skill.

### B7. Character inventory and skills

The GM's dedicated Inventory and Skills tabs use exactly the same
`SearchableCardList` as the player's Inventory and Skills sections, not
a table. The GM acts on the character whose sheet is open; the player acts
on the active playable character. For both roles, activating a card opens
that character's selected occurrence, not its catalog definition. Reference
cards still open definitions directly.

Use the same `DocumentPage` for the occurrence and the definition. The
occurrence shows the definition's read-only name and description, tags
derived from effective characteristics, the effective characteristics
table and applicable service values (quantity or active state). Show
Open definition, Edit occurrence and Delete occurrence independently
according to permissions. Editing changes only permitted occurrence data.
Deleting removes only that occurrence, never the definition or another
character's entry. Opening a definition for reading does not grant editing
rights. Returning restores the originating occurrence and then its list.

Quantity occupies the card's single optional `ParameterValue` outside
`Tools`. Show a fixed value as text and use `NumericStepper` for adjustment.
The card controls placement; the stepper keeps minus, value and plus together.
Skill activation is a toggle tool in `ObjectSummary`, not another value
editor. Only confirmed state can be shown as active or inactive.

The automatically composed character sheet is a separate consumer. Keep
its existing renderer and configured layouts. Do not prescribe a table
or card layout, or require full MVVM migration of that renderer here.
This exception does not extend to the two dedicated GM tabs.

### B8. Add an item or skill to a character

For both roles, Add opens a searchable catalog of the requested kind in
a modal. Activating a card previews its definition without writing. Add
on the card or in the preview immediately adds it to the original character.
There is no selection confirmation or occurrence setup step.

Create in the search toolbar opens the ordinary definition editor. Enter
only definition data, including base characteristics. Create and add submits
both together. This operation does not support skill activation settings;
omit that tool here without removing it from standalone catalog authoring.

Both paths start an item at quantity one and a skill without quantity.
No personal overrides are sent; effective characteristics come from the
definition. After confirmation return to the originating collection.
Adjust quantity on the card or edit the occurrence later. Do not open the
occurrence editor automatically. Bestiary selection is unaffected.

### B9. Catalog attributes, options and groups

Edit the attribute schema and an attribute's options with the same
`NamedParameters` View. The schema shows name, value type, the options
command where applicable and row tools. The options editor shows names
and row tools. Apply changes only the originating draft row; Cancel
discards the option edits. Only schema Save persists them.

`NamedParameters` supports drag and drop when the caller provides move
commands. Flat records have no parent, depth, children or expansion state.
`HierarchicalParameters` is a separate specialization that reuses the
record editor and drag interaction and adds nesting, expansion and
reparenting. Do not enable ordering on a surface merely because the
component supports it.

In the group editor, show group name, condition and row tools. Configure
inclusion through conditions only. Do not show a membership column or
offer direct assignment or removal. Preserve existing explicit bindings
when saving other changes; new groups start without direct bindings.
Do not change how the catalog resolves or displays membership.

Move a whole branch onto another group or to the root without a dialog.
Reject self-parenting and cycles. Offer the same move without dragging
for keyboard and touch users. Moves change only the draft until Save.
Only the editor has expandable groups; browsing remains static.

### B10. Edit conditions

Use `HierarchicalParameters` for both catalog group inclusion rules and
catalog filters in the sheet designer. Show Operator, Attribute, Value
and row tools. Logical groups have children instead of attribute and
value inputs. Existence checks need only an attribute. Other comparisons
offer operators and values compatible with the selected attribute.

Move a condition or subtree between logical groups without recreating it.
Use the same drag and non-drag interactions as B9. A move must preserve
the expression tree: one root, no cycles, at least one child for All or
Any, exactly one for Not, and no children for comparisons. An invalid
move leaves the draft unchanged. Preserve untouched obsolete conditions
without silently replacing their fields or values.

In the group dialog, Apply returns the expression to the group draft;
Cancel discards the child edits. Only group Save persists it. In the
designer, update the current component settings draft under its existing
commit rules. Do not introduce a second save step.

### B11. Journal

Use one `SearchableCardList` with three ordered groups: «Задания» for
open quests, «Обещания» for open promises, and «Закрыто» for all closed
records of either kind. Each visible record belongs to exactly one group.
Search all three together. Remove kind tabs and open/closed controls;
do not add filters. Show available status and deadline as tags.

Use `DocumentPage` for opened quests and promises in either role and
for creation from the GM tree. Inline creation uses the same document
content embedded in the list task. Present
record properties as service parameters, the two participant roles as
named parameters and the description as formatted text. Preserve permissions
and the distinction between closing a record and assigning its status.

Use the shared `ParameterValue` editors, not journal-specific Views:

- Each role is a multi-value parameter. Add, replace or remove individual
  values on that side. A value is either a free-text name or a reference
  to an accessible character. A typed name never becomes a link by matching
  a character's display name.
- Deadline is a date value in `ServiceParameters`. Use the campaign
  calendar to choose a date. Preserve existing textual deadlines and
  support records without a deadline. Cancelling a value edit leaves
  the record draft unchanged; applying it does not save the record.
- Manage the status directory with `NamedParameters`: one editable name
  per keyed row, Add and row actions for deletion and undo. Choosing a
  status for a record does not edit the directory.

If a value needs a dialog, the shared value editor owns the interaction
through the common Page lifecycle. The journal supplies permitted values,
role labels and draft commands, not a second picker or editor.

### B12. Calendar and multiple parameter groups

`DocumentView` supports multiple independently titled `NamedParameters`
and `ServiceParameters` groups in the same document. Each group retains
its own fields, records and row tools. The document owns the shared Save
and Cancel commands. A group is not a nested document or a separate save.

The GM and players use the same `CalendarView`. Preserve the current date
summary, month and year navigation, weekday headings, month grid, past and
current day indicators and dated events. Browsing another month or returning
to today never changes campaign time. Without a configured calendar, show
the unconfigured state, not a real-world date.

Authorized users can advance one day, shift by a signed number of days,
set an exact date and open settings through Tools. Use a numeric value
editor for the shift and the same campaign date editor for the exact date,
week anchor, initial date and journal deadlines.

Calendar settings use `DocumentView`, not a separate settings View:

1. Weekdays and months are two independently ordered `NamedParameters`
   tables with row tools and drag and drop. Preserve ordinary and leap
   lengths and leap-only months.
2. Leap cycle, week anchor (date and weekday) and initial date are separate
   `ServiceParameters` groups. Show initial date only during creation.
3. Save commits the configuration together. Cancel discards the draft.
   Keep deletion of an existing calendar separate and confirmed. Preserve
   deadline blockers and the warning about conversion to historical text.

### Calendar acceptance

Browse a different month as a player, open a deadline and return to that
month without changing campaign time. As GM, reorder weekdays and months
independently, cancel and verify neither order changed. Repeat and save a
valid configuration: both orders persist. Editing rules never resets the
current date to an initial date.

## C. Preservation and explicit product decisions

For the delivered Web product, the decisions below supersede earlier
phase descriptions where the scope changed. In particular, B11 and
journal references in the original collection and calendar scenarios
describe the pre-removal scope, not functionality to restore.

| Task | Required boundary |
|---|---|
| Home and campaign entry | Preserve recent visits as a compact shortcut and the full directory as a separate task. Do not force search onto the recent block or move creation to a different host merely for reuse. |
| GM inventory and skills | B7 explicitly replaces the dedicated tabs' table with the player collection View. Preserve the configured renderer elsewhere. |
| Campaign overview | A specialized Page. Keep statistics, controller roster, partial availability and sheet navigation. Do not turn it into a generic document or expose a retry icon per successful read. |
| Membership and access | Leave campaign administration, overview, membership and permissions unchanged. Do not migrate their internals as part of the navigation change. |
| Material text | Apply B5 to descriptions, bodies and secrets. Keep protected data and write scope separate. An untouched secret causes no write. |
| Catalog groups | Show browse groups as static sections without expansion. Preserve membership, branch identity, search and tags. This does not flatten the group editor, change the GM tree or prescribe a data-loading strategy. |
| Journal removal | Remove journal navigation, records, statuses, sheet shortcuts, due events and links from Campaign Web for both roles. Retain stored records and Backend contracts. Old journal destinations must not prevent restoration of other workspace tabs. |
| Calendar | Keep calendar browsing, configuration and time controls. If stored deadlines prevent a rule change, report the rejection without a link or instruction to edit a journal record. Do not change deadlines. |
| Characters and creatures | Include only the outer metadata, directory and Workspace bindings. Preserve existing sheet behavior, editing, rendering and selection. The agreed owned catalog workflows and removal of the journal shortcut remain in scope. |
| Presentation design and assignment | Exclude saved views, the designer, preview, renderer and assignment of pages, headers and cards from component and MVVM migration. Beyond the common Page lifecycle, only connect the shared condition editor in B10. Preserve the existing settings draft, validation and commit behavior. |

Mandatory collection search and the explicit decisions on material text,
browse groups and journal removal take precedence over the source snapshot
and earlier filtering requirements. Otherwise preserve the contracts for [presentation
assignment](../001-assign-saved-view/spec.md), [player workspace](../002-player-workspace-visual-style/spec.md),
[resource links](../003-share-campaign-resources/spec.md), [bestiary](../005-web-bestiary/spec.md),
[calendar](../006-campaign-calendar/spec.md) and [journal](../007-campaign-quests-and-promises/spec.md).

## User scenarios and acceptance

### P1 — Open and return without changing the task

1. A GM opens a definition from the tree; a player opens the permitted
   definition from search. The same reading behavior appears in the GM tab,
   player panel or mobile detail. Only authorized data and actions appear.
   Returning restores the origin. A shared link resolves the same object.
2. Two callers open the same editor in different hosts. Given equal inputs,
   rights and available width, both offer the same task, validation and
   outcome. There is one title, one command area and one guarded exit.
3. In an attribute schema, edit options for one row. Apply updates that
   draft only. Cancel leaves it intact. Parent Save commits the schema.
   Closing the child restores focus without losing edits to other rows.

### P1 — Find, read and create a skill

1. The GM finds skills under Catalog in the existing tree. The player searches
   the reference collection. Clearing a query with no matches restores the
   collection. A permitted tool acts without opening the card.
2. Open a skill. Identify the name, type, description, tags and tools. Inspect
   characteristics in a table and permitted settings in their specialized
   presentation. Read formatted content where the source supports it.
3. While creating a skill, configure activation and Apply. Reopen the modal:
   it shows the applied draft. Change a modifier and cancel; the previous
   draft remains. Neither modal action writes the definition. Parent Cancel
   discards the draft, while Save includes the applied settings.
4. A permitted author creates a skill using the same editable elements.
   Only applicable values are editable. A rejected write leaves the draft
   correctable. Confirmed creation updates the relevant collection without
   creating an owned skill or changing an unrelated character.
5. Repeating the common steps for an item uses the same interaction owners.
   Item quantity rules and skill activation remain distinct.

**Data boundary:** The current catalog contract supplies description,
attributes and skill activation, not an independent rich body or writable
tag list. Use existing data and semantics. Do not reinterpret plain text as
markup or invent a second persisted field. A separate authored body would
require a separately approved data contract.

### P1 — Preserve specialized work

1. Compare campaign size with the controller roster, then open a character.
   The count still refers to all characters, not the number of roster rows.
   One unavailable profile does not erase the remaining overview.
2. Compare two members' permissions for the same character. Change one
   grant and revoke it after confirmation. The other grant, memberships and
   character remain intact. Declining a confirmation changes nothing. The
   access table does not acquire a second search by the collection rule.
3. Inspect a character without switching the active one. Adjust owned
   quantity or activate a skill without losing the sheet or altering the
   catalog definition. A configured working card remains interactive.
4. As player and GM, open a sword with an individual damage value of
   `1d8+2`. Its document shows `1d8+2`. Open definition shows the base
   `1d8`. Return to the same sword, then to the filtered inventory.
   Opening a skill likewise shows the owned skill without toggling it.

### P1 — Add without configuring an occurrence

1. Preview an item and return without adding it. Add from its card. The
   original character receives one item with the definition's values.
2. Add a skill from preview. No quantity or personal fields are requested.
3. Create and add a new definition. Only definition fields are presented.
   Cancelling before submission creates neither definition nor occurrence.
   An unconfirmed submission never appears as confirmed or retries itself.

### P2 — Edit a group hierarchy

Move a branch to another parent and then to the root. Its descendants
stay attached. A drop onto a descendant leaves the draft unchanged.
Cancel leaves the saved hierarchy intact. Repeat and save: the new parent
is retained without losing existing explicit bindings or changing conditions.

### P2 — Move a condition

In an All group containing a comparison and an Any subgroup, move the
comparison into Any. Its attribute, operator and value stay intact. The
other conditions do not change. Cancel restores the original expression;
Apply updates only the target group's draft. Moving the only child out
of Not is unavailable with or without dragging.

### P2 — Preserve context across component boundaries

1. Clear the description, body and an existing GM secret, then save once.
   Each changed value is sent as `""` by ordinary update, never DELETE.
   Reopening shows empty values. If only one write succeeds,
   retain its confirmed result and the other draft. Do not retry the
   confirmed write. A player never receives secret content.
2. Browse static catalog groups and select an existing entry for a caller.
   Return the intended identity, not its label. Cancelling leaves the
   caller's draft unchanged. Editing a hierarchy still preserves its branches.
3. Restore a workspace with a journal tab and a material tab. Keep the
   material available without opening the journal. Browse a different
   month without changing campaign time. A rule change rejected due to
   existing deadlines leaves the editor open with no broken recovery link.
4. Edit ordered data or presentation settings. Preserve the relevant existing
    order, preview and draft.
   A shared editor component never adds or removes a commitment step.

## Acceptance of reuse

The [implementation contracts](plan.md#binding-and-component-contracts)
make these checks concrete. A path that fails any of the following is not
accepted even when its domain iteration is checked off:

1. Trace inventory, skills, all four World tabs and all three
   Reference tabs to **one** `SearchableCardList`, including group, empty,
   no-match, partial-error and refresh paths. No consumer reconstructs it.
2. Change the shared search/tool alignment, card activation behavior or tag
   overflow policy conceptually. Each change has one implementation owner;
   none requires editing individual section Views or per-kind branches.
3. Trace both dedicated GM tabs and both player sections to the same list.
   In each context, trace an assigned item adjustment and a skill toggle. Each affects only
   its original occurrence. A pending action cannot fire twice, a denied
   action cannot write, and a failed write cannot be displayed as confirmed.
   Zero, fractional quantities and non-adjustable values retain their
   current meaning. An unavailable capability is not presented as inactive.
4. Follow a card from an embedded list through a detail and back. Its tools
   and controls work independently by keyboard and touch. The query, filters,
   selected tab, focus and scroll return to the correct caller.
5. Inspect the complete View subtree, not just its root. Reject raw records,
   domain-shaped flags, access checks, reads, writes, data joins, payload
   construction, route construction and chained domain commands in Views.

### Whole-migration checks

- In a narrow GM catalog tree, check long entry and group names with zero,
  one and several tools. Titles never overlap actions. Open `⋯` by keyboard,
  dismiss it with Escape and return focus to the trigger without navigating
  or changing expansion. Invoke Edit on a specific entry and verify its
  target. Switching to cards exposes the same commands as inline buttons.

- Substitute cards for the GM World tree: retain three groups, one search
  and the Calendar link above the groups. A query matching only a character returns no
  World result. The same character remains searchable in Characters.
  Substitute trees for the player's lists: retain four tabs with
  separate collections. In both cases the same entry opens in the same
  host as before. Searching reveals matching paths in the tree; clearing
  restores prior expansion. A nested group shown independently supports
  search without a new ViewModel.

- Each extracted View has an approved composition reference and live
  consumers. No retired implementation, unused alternative or orphaned
  dependency remains in scope. Moving orchestration to ViewModels does
  not introduce another presentation of the same interaction.

- Every in-scope destination, including direct sections and nested modal
  tasks, participates in the Page lifecycle. No feature requires a second
  View merely to change host.
- On each collection Page, find an entry, obtain no matches and clear the
  query. Search stays available, the collection returns in its prior order
  under the remaining filters, and drafts and selections survive. Searching
  must not change the scope of Save, Apply or a destructive action.
- Opening a character collection provides search. Opening a character's
  parameter list, editing field options or inspecting an assignment table
  does not invoke collection behavior. Existing task-specific search is
  independent of this distinction.
- Trace a user action through its View, ViewModel, Model or navigation
  outcome and back. Identify the owner of each common interaction at every
  level, not just the SDK controls or outer Page.
- A change to tag overflow, card activation, search clearing or named-value
  editing has one implementation owner for all matching consumers. A caller
  can reuse the part without constructing its original Page.
- A new entity matching an established task binds data and commands without
  a new View for that task. A distinct task can specialize Page and compose
  shared parts without extending an unrelated renderer.
- Neither fewer page types, identical screenshots, shared imports nor a
  successful build alone establish completion. Verify the observable
  scenarios and the actual ownership of the shared mechanisms.
- At final acceptance, compare each affected surface to its own baseline
  on the applicable desktop and mobile hosts. Identify each visible change
  and the shared component or approved decision that explains it. Reject
  changes that make the user relearn the task or lose a familiar working
  arrangement, even if they reduce implementation duplication.
