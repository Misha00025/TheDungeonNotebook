# General Project Instructions

These rules apply to the entire repository. Current behavior is established by source code, tests, and public HTML documentation; this file does not describe the target architectural state.

## Scope and Decisions

- Implement the requested feature or service, not an unrequested platform around it.
- Do not add product policies, operational or deployment constraints, or mechanisms for hypothetical future needs without a user request.
- Do not expand the task or redesign related architecture for convenience. Report adjacent issues separately and ask for approval before addressing them.
- Preserve existing API and data contracts unless the user explicitly requests a change. Do not invent product policy; ask questions only about genuinely blocking decisions.
- Prefer standard framework and library capabilities. Every additional check or mechanism must serve a specific requirement or protocol correctness.

## Task Routing

Before implementation, determine whether expected behavior is changing and choose the process:

- **Bug fix** — the implementation does not match the current specification or other already-established expected behavior. Fix the implementation without changing the expected behavior.
- **Maintenance** — changes improve the development process, structure, deployment, or other technical aspects without changing expected behavior.
- **Enhancement** — the specification and implementation of an existing capability are changed or extended, but no fundamentally new capability is added.
- **New functionality** — a fundamentally new capability is added.

Handle bug fixes and maintenance directly, without the full Spec Kit cycle. Use Spec Kit for enhancements and new functionality: prepare and approve the specification, then the plan and tasks, before proceeding to implementation. If analysis reveals that a bug fix requires changing expected behavior, reclassify it as an enhancement and use Spec Kit.

## Configuration and Project Structure

- Set connections, operational parameters, and selectable policies through configuration rather than branching in source code. Changing configuration must not require source edits or rebuilding the application.
- Use reasonable defaults without presenting arbitrary limits as protocol requirements. Validate configuration without imposing an invented deployment model.
- Separate source code, configuration, tests, and build files. Minimal Dockerfiles, Compose files, entrypoints, or `.dockerignore` files are appropriate when required by the requested service; do not create surrounding infrastructure such as an IdP, database, or ingress without a request.
- If a containerized service starts writing data to the container filesystem that must survive container recreation, or changes the path where such data is stored, add or update `volumes` in the same change in every standard Compose file that runs the service (local and deployment). Mount the actual write directory using the project's established bind mount or named volume. If data may already have been written to the old container, explain how to move it to persistent storage before recreating the container.
- Set up a new service using the project's standard tools before writing application code.

## Entity Lifecycle

- Do not exclude deletion from an entity's lifecycle solely because of its relationships or the complexity of deletion.
- Define when deletion is allowed, the order in which it is performed, and how relationships are handled. Prohibiting cascade deletion of dependent entities does not prohibit deleting the entity itself.
- Do not replace deletion with archiving, hiding, deactivation, or an indefinite prohibition without the user's approval.

## Verification and Security

- Follow the global workflow when deciding whether unit tests are needed and for mandatory production compilation/builds. Do not add browser tests unless the user explicitly requests another type of testing.
- After code changes, run the relevant standard build and report only checks that were actually performed.
- Do not add operational self-checks of the implementation's own consistency (for example, checking that every permission registry entry has an API route) that block service startup or operation. Missing routes are handled by the standard router; missing permissions result in denial of the specific request. Do not turn these cases into service-wide failures. This does not remove the need to validate required configuration or protocol/security requirements.
- Before working in a new or changed area, read the nearest `AGENTS.md` and relevant `CONTRIBUTING.md`; area-specific instructions define its rules.
- When reverting changes, remove only the specific unwanted changes. Do not affect unrelated work or valuable data.
- Do not disclose secrets or credentials. Handle operational data and generated files carefully.
- Do not add comments or XML documentation to code or tests.
