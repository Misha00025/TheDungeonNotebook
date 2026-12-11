# The Dungeon Notebook Constitution

## Core Principles

### I. Specify the Change, Not the Existing Product

Apply the routing rules in [AGENTS.md](../../AGENTS.md). An enhancement or new capability needs an agreed specification before planning and a reviewed plan and task list before implementation. Describe the affected scenarios and the intended change; link to existing contracts for behavior that stays the same. If evidence does not settle expected behavior, obtain a decision instead of treating the implementation as a product decision.

### II. Respect Ownership and Compatibility

Start from the [architecture map](../../docs/architecture.md) and the affected area's instructions. Keep decisions and state with the component that owns them. Preserve public API and data contracts unless the approved scope explicitly changes them. Plan coordinated changes where a single contract crosses a boundary, and identify affected consumers, permissions, and persistence or lifecycle constraints where relevant.

### III. Verify Functional Outcomes

Acceptance criteria describe observable results and constraints. A checkable criterion does not automatically require a new automated test. Where automated tests are warranted, assert the functional result and relevant constraints, not private calls, markup, or styling. Use the applicable engineering workflow to choose the smallest relevant build and test work and to determine its order; stock Spec Kit test instructions do not replace that workflow.

Writing a warranted functional test before implementation is allowed by the TDN Spec Kit policy where the engineering workflow permits it. Test-first development is not required for every change.

## Applying Spec Kit

1. Use `/speckit.specify` to describe the affected users, the intended outcome, and acceptance criteria. Use `/speckit.clarify` if needed; obtain approval before planning.
2. Use `/speckit.plan` to identify affected owners and consumers, preserved contracts, and relevant verification. Approve the plan before generating tasks.
3. Use `/speckit.tasks` with the [project task template](../templates/overrides/tasks-template.md); review and approve the task list before implementation. Use `/speckit.analyze` when a consistency check would help.
4. Hand approved artifacts to the established engineering workflow. Do not use a bundled workflow or `/speckit.implement` to bypass project approvals, build checks, or test rules.
5. After verification, update the existing document that owns each changed contract. An approved specification does not prove a feature has shipped.

## Governance

[AGENTS.md](../../AGENTS.md) and the area guides own detailed engineering rules. Keep confirmed behavior, agreed changes, debt, and unresolved assumptions separate. Amend project policy only with explicit approval; do not make a local tool default a project rule.

**Version**: 0.1.0 (draft) | **Last amended**: 2026-12-11
