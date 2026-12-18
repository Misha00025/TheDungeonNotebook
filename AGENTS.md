# General Project Instructions

These rules apply to the entire repository. Use source code and tests as evidence of actual behavior, and current contracts and agreed decisions as evidence of expected behavior. The historical HTML API reference is not a current contract. This file does not describe the target architectural state.

## Scope and Decisions

- Implement the requested feature or service, not an unrequested platform around it.
- Do not add product policies, operational or deployment constraints, or mechanisms for hypothetical future needs without a user request.
- Do not expand the task or redesign related architecture for convenience. Report adjacent issues separately and ask for approval before addressing them.
- Preserve existing API and data contracts unless the user explicitly requests a change. Do not invent product policy; ask questions only about genuinely blocking decisions.
- Prefer standard framework and library capabilities. Every additional check or mechanism must serve a specific requirement or protocol correctness.

## Shared Behavior

When a task is framed as making one thing work like another, treat “like” as a requirement to share behavior, not as evidence that both things are the same entity. Start by identifying the referenced behavior and what its users and clients can rely on. If the task concerns distinct domain entities, preserve their identities, lifecycles, and separate persistence. Reuse the contract and implementation for shared actions, adding only the requested differences. Never copy the referenced behavior, in whole or in part. This rule applies throughout the project, including Web and Backend.

Use one or a combination of these approaches:

1. **One entity with variants.** Use the same entity and implementation with different paths, data, or parameters only when the requirements establish that the variants have the same domain identity and lifecycle. The fact that both can use the same implementation does not establish that they are one entity.
2. **Base and specialization.** Put the shared contract in the simpler model. The specialization extends that model with the additional behavior. If the requested model is simpler than an existing one, make the simpler model the base and the existing model its specialization, not the reverse.
3. **Shared parent.** If distinct entities share an operation, move its implementation to a common parent. Both entities use the parent's behavior rather than keeping their own implementations.
4. **Composition.** Assemble both variants from the same existing building blocks and replace or extend only the block that needs different behavior.

Before approving a plan, identify what remains shared and list each proposed difference. Tie each difference to the requirement that makes it necessary. Start by checking whether different inputs, paths, or access rules are enough. If the plan proposes a different contract, storage type, or mechanism for the same action, explain which requirement the existing one cannot satisfy. Remove the difference if no such requirement exists.

In review, verify that consumers actually use the shared implementation and preserve the agreed behavior and contracts. Similar output, matching layouts, and shared low-level utilities do not by themselves establish reuse of the behavior.

Decide the model relationship before choosing its storage mapping. In a relational schema, give every new domain entity its own table. Sharing a base model does not make one entity's row the base record of another. Do not insert or reserve a row in the referenced entity's table just to persist the new entity or mark it with a variant flag. Rows that represent shared external data, such as catalog definitions, remain with their existing owner and can be referenced by both entities.

## Task Routing

Before implementation, determine whether expected behavior is changing and choose the process:

- **Bug fix** — the implementation does not match the current specification or other already-established expected behavior. Fix the implementation without changing the expected behavior.
- **Maintenance** — changes improve the development process, structure, deployment, or other technical aspects without changing expected behavior.
- **Enhancement** — the specification and implementation of an existing capability are changed or extended, but no fundamentally new capability is added.
- **New functionality** — a fundamentally new capability is added.

Handle bug fixes and maintenance directly, without the full Spec Kit cycle. Use Spec Kit for enhancements and new functionality: prepare and approve the specification, then the plan and tasks, before proceeding to implementation. If analysis reveals that a bug fix requires changing expected behavior, reclassify it as an enhancement and use Spec Kit.

If the available evidence conflicts or does not establish expected behavior and the distinction affects task routing or acceptance criteria, present the evidence and proposed interpretations to the user. Get agreement on the expected behavior before finalizing the classification or proceeding to planning or implementation. Do not treat current behavior as approval of a product rule.

See the [TDN Spec Kit constitution](.specify/memory/constitution.md) for the application of these rules to Spec Kit artifacts.

## Documentation

- Write project rules and development instructions in English, including every `AGENTS.md`.
- Write all project specifications in English, including Spec Kit drafts.
- Keep target specifications and their contracts separate from documentation of current behavior. Derive current documentation from the implementation and verified results. Do not link specifications or their target contracts from implementation documentation; link to the documentation of the current interface instead.
- Write rules as actionable instructions: state what to do, when it applies, and the basis for the decision where it is not obvious. Use explicit prohibitions when they define a necessary safety or policy boundary; state the permitted action or alternative when one exists.
- Keep temporary notes, handoffs, audit worklists, and instructions for immediate next steps out of the repository. Record them in ignored local files or the task tracker as appropriate. Shared documentation should contain durable guidance, verified system descriptions, and agreed decisions. Specification, plan, and task artifacts for an actual Spec Kit change are not temporary notes.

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
- Do not plan, assign, or run integration tests or live cross-service smoke checks unless the user explicitly requests them.
- Schedule user acceptance only after the entire agreed scope is implemented and its required technical checks are complete, never per iteration or layer.
- After code changes, run the relevant standard build and report only checks that were actually performed.
- Do not add operational self-checks of the implementation's own consistency (for example, checking that every permission registry entry has an API route) that block service startup or operation. Missing routes are handled by the standard router; missing permissions result in denial of the specific request. Do not turn these cases into service-wide failures. This does not remove the need to validate required configuration or protocol/security requirements.
- Before working in a new or changed area, read the nearest `AGENTS.md` and relevant `CONTRIBUTING.md`; area-specific instructions define its rules.
- When reverting changes, remove only the specific unwanted changes. Do not affect unrelated work or valuable data.
- Do not disclose secrets or credentials. Handle operational data and generated files carefully.
- Do not add comments or XML documentation to code or tests.
