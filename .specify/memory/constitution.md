# The Dungeon Notebook Constitution

## Core Principles

### I. Keep Domain Decisions and Data with Their Owner

Use the [architecture map](../../docs/architecture.md) to identify the owner of the affected data or
business rule. Implement domain rules and control data changes in that component. Have consumers use
the owner's supported contracts. Keep identity, session, API transport, and presentation concerns in
their respective components. If ownership needs to change, name the affected responsibilities and
the proposed owner in the plan.

### II. Enforce Security at the Relevant Boundary

Validate untrusted input where it enters the system. Derive caller identity only from verified
authentication context. Apply client and token restrictions at the public API boundary. Check
resource permissions in the owning service when it handles the operation; use client-side checks to
guide the user, not to grant access. If the required identity or permission cannot be established,
deny the operation without disclosing protected data. Supply secrets through the intended secure
configuration, keep them out of source, documentation, and diagnostics, and keep browser-session
OAuth credentials server-side.

### III. Preserve Contracts and Protect Stored Data

Use existing public API and data contracts as the compatibility baseline. If a change requires an
exception, identify affected consumers and stored data, describe the transition, and obtain explicit
approval before implementation. Plan the required changes on both sides of an affected service
boundary in the same delivery iteration. For writes, describe atomicity, retry, and recovery in
terms of the guarantees the contract actually provides. For changes to deletion or persistence,
state what is removed, retained, or migrated and how relationships are handled.

### IV. Prefer the Simplest Maintainable Change

Solve the agreed problem within the approved scope. Reuse an existing project pattern or standard
framework capability when it meets the requirement. Use abstractions to clarify responsibilities,
keep shared rules consistent, or isolate details that change independently. Introduce extension
points, dependencies, and exceptions when they address a concrete need in the approved scope.
Keep deployment-specific choices in configuration.

For the same user task, use one page implementation and one visual composition across roles,
workspaces, and containers. Within that page, branch on role, permissions, or workspace only to
show or hide individual elements, such as a GM-only command. Do not use those conditions to
replace the page's overall layout, apply a different visual treatment to shared elements, or
duplicate a common action and its handling. The tab, side panel, or dialog that hosts the page
owns placement, scrolling, focus, and dismissal; it renders the same page content rather than
reconstructing it.

Responsive differences between desktop and mobile are not subject to this layout restriction.
Adapt the shared composition to the available space while keeping the same actions, permission
checks, and data handling.

### V. Verify Observable Outcomes

Write acceptance criteria as observable results and applicable constraints. Use the engineering
rules to choose how to verify each relevant outcome and whether a new test is warranted. In
automated tests, assert the functional result or required denial, treating internal calls and
presentation as ways to exercise the behavior rather than as evidence of the outcome. Run the
standard build for the affected code and report the checks actually performed.

When a functional test is warranted, choose the order that suits the change and is supported by
the execution environment. Test-first is an option, not a requirement.

## Documentation and Evidence

Maintain each contract in the documentation owned by the affected area. Update that source when
verified behavior changes and link to it from feature artifacts and overviews. Use specifications
as evidence of agreed intent, builds as evidence of buildability, and functional verification as
evidence of behavior. Label known debt and unresolved assumptions separately from facts and
decisions. Follow [AGENTS.md](../../AGENTS.md#documentation) for language and repository scope.

When a change depends on adjacent behavior or could affect it, verify the part that matters to the
change. Link to its existing contract or fill the gap in the documentation owned by that area.
Record behavior verified only in the implementation as an observation until its intended status
is established.

## Specification and Review

Follow [task routing](../../AGENTS.md#task-routing): use Spec Kit for enhancements and new
functionality, and the direct workflow for bug fixes and maintenance. Scope a specification by
user intent, interaction, and observable outcome. When changing an existing scenario, link to its
current contract and state what changes and what stays compatible. Give an independent user outcome
its own scenario. If evidence leaves expected behavior uncertain and that affects routing or
acceptance, present the evidence and plausible interpretations and get agreement on the intended
behavior before proceeding.

Obtain approval for the specification before planning, for the plan before preparing tasks, and
for the task list before implementation. In the Spec Kit plan's Constitution Check, record the
applicable owners, trust boundaries, compatibility constraints, and verification. Use commands and
workflows that preserve these review points and verification steps. Review the delivered change
against the commitments in the plan.

## Governance

Use this constitution to guide Spec Kit decisions and [AGENTS.md](../../AGENTS.md) and area guides
for operating procedures and technical details. When instructions conflict, identify the affected
rules and seek a decision before proceeding. Treat tool defaults as local settings unless the
project explicitly adopts them.

Proposed amendments must state the rationale, affected principles and artifacts, and any required
transition. Amendments take effect only after explicit approval. Use semantic versioning: major
for incompatible governance changes, minor for new or materially expanded principles, and patch
for non-semantic clarifications. Record the original ratification date on first approval and update
the amendment date on each approved revision.

**Version**: 0.3.0 (draft) | **Ratified**: Pending approval | **Draft revised**: 2026-12-11
