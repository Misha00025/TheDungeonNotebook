# Tasks: Share Campaign Resources

**Status**: Accepted on 2026-12-14

**Inputs**: [Approved specification](spec.md), [approved implementation plan](plan.md)

The tasks form one delivery iteration. Complete the production changes before the type-check gate. Do not write or run the new test before the gate passes.

## Production

- [x] **T001 — Open shared resources in the existing workspace.** Implement the Campaign-local URL parser and formatter, the shared entry route, and the one-shot handoff to GM tabs or the player section and linked detail. Use the existing authentication, permission gates, and resource loaders. Handle malformed, denied, and unavailable targets without opening a different resource. Leave normal workspace URLs, state restoration, and navigation guards intact.
- [x] **T002 — Copy the share URL from an open resource.** Add the shared Campaign copy action and wire it to the existing headers for all in-scope resource views. Generate an absolute URL through the router basename and the formatter from T001. Use one accessible SDK icon button and report clipboard failure. Do not add a menu, a dialog, or a new layout.
- [x] **T003 — Pass the production gate.** From `apps/web`, run `npm run typecheck --workspace @tdn/campaign`. Record the working directory, exact command, and result. Resolve production errors and repeat the gate before test work.

## Verification and documentation

- [x] **T004 — Add the primary scenario test.** After T003 passes, add `apps/web/apps/campaign/src/App.resourceLink.test.tsx`. An authenticated read-only recipient opens a shared item URL for a known catalog item with a valid GUID and distinctive saved description. Use the actual Campaign entry and workspace opening flow with mocked API responses. Assert that the recipient sees that item's saved description and that the current address is the normal player workspace URL without the share query. Do not rewrite historical route tests or add presentation assertions.
- [x] **T005 — Check the selected test and run the final build.** From `apps/web`, run `npm run typecheck --workspace @tdn/campaign`, `npm run test:run --workspace @tdn/campaign -- src/App.resourceLink.test.tsx`, and `npm run build:campaign`. Record actual results. If a production fix is needed, repeat the production gate before resuming the test phase.
- [x] **T006 — Review the completed workflow and document the contract.** The Campaign UI guide documents shared links. The user accepted the result after the type check, selected test, and final build passed. No manual browser checks were run as part of this delivery.
