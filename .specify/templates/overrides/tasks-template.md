# Tasks: [FEATURE]

**Inputs**: Agreed `spec.md`, reviewed `plan.md`, and any supporting artifacts relevant to the change.

Use `- [ ] T001 [US1] Description with a concrete file path`; omit the story label for shared tasks, and add `[P]` only for truly independent tasks. Replace the examples and omit empty sections.

## Shared prerequisites (only if needed)

- [ ] T001 [Complete a prerequisite required by an agreed story] in [path]

## User Story 1 — [name from spec.md]

**Functional acceptance**: [Observable result and relevant constraints from the specification.]

- [ ] T002 [Deliver the complete story across affected layers] in [paths]
- [ ] T003 [Run the relevant production build/type check] from [directory]

Repeat for other agreed stories. Keep each iteration independently verifiable. Do not combine implementation and test-code changes in a single task. Specify functional checks up front; add automated test work only when warranted by the applicable project workflow and place it in the order that workflow requires. Do not turn every acceptance criterion into an automated test task.

## Documentation and completion (as needed)

- [ ] T004 [Update the existing document that owns the changed behavior] in [path]

**Dependencies**: [State blocking work and any required cross-service coordination.]
