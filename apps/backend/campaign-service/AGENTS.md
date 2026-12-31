# Campaign Service instructions

Apply [CONTRIBUTING.md](CONTRIBUTING.md) when designing, implementing and reviewing changes. Use the approved feature contract for domain decisions. Read the [service overview](README.md), [API index](docs/README.md), source and tests to establish what exists and which callers and stored data the change affects. Existing code alone does not establish an architectural rule.

## Apply the architecture

- Start with the caller's action, required authority and observable result. Identify the owner and lifecycle before choosing endpoints, tables or documents.
- Find the existing implementation of each shared action. Reuse it across consumers. Justify differences with a domain requirement that the shared behavior cannot satisfy.
- Trace each read and write through the layers. Check where access is enforced, which store owns each value, what commits together and what remains after a failure or deletion.
- Preserve contracts outside the approved change. Do not copy legacy mechanisms into new behavior. If a requirement conflicts with an architectural rule, explain the conflict and obtain a decision before proceeding.
- In review, check actual dependencies, shared execution paths and observable results. Matching names, signatures or response shapes alone do not establish reuse.

## Maintain these instructions

Keep reusable design rules in `CONTRIBUTING.md` and instructions for applying them here. A rule must tell a developer how to make or verify a decision for a new resource. Keep individual entity definitions, table names, field lists, role matrices and migration mappings in the relevant feature documents.

## API Gateway

- Any addition, modification, or removal of a Campaign Service API route must include the corresponding API Gateway route/method changes and cleanup of obsolete proxy routes in the same work iteration.
- Preserve the HTTP contract across the service and Gateway: path, query, body, status codes, `Location`, and `ProblemDetails`. Forward `X-Subject` only from the verified Gateway context; enforce domain access in Campaign Service.
- Update the relevant service and Gateway documentation when changing their API integration, as specified in `CONTRIBUTING.md`.
- For API changes, consult the service's contribution guide for required service/Gateway verification.
