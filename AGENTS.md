# CampusCharts project decisions

The current prototype uses plain HTML, CSS and classic JavaScript. Keep it directly
openable until a migration is requested. See README.md for the prototype workflow.

## Agreed staging and production architecture

Use the same monorepo structure in staging and production. Deploy web and API
independently, keeping environment configuration and data separate.

- `apps/web/src/` uses Next.js App Router, React, TypeScript, Tailwind CSS,
  Radix UI or shadcn/ui, TanStack Query and Zustand where necessary. Use
  `app/`, `components/`, `features/`, `hooks/`, `lib/`, `services/` and `types/`
  plus `styles/`. Keep public assets and tests alongside src.
- Use dedicated URLs and hybrid rendering with seamless client navigation.
  Cache public charts, artist and song pages with revalidation and share metadata.
  Keep personalized views private. Prioritize mobile performance, low data use,
  accessible controls, PWA support and cached chart access.
- `apps/api/` is a Go + Chi modular monolith with `cmd/server`, `cmd/worker`,
  `migrations/` and domain packages in `internal/`. Go owns authentication,
  artist verification, rankings, publication, interactions, medals and analytics.
- Use PostgreSQL, Redis when needed and R2 or S3 for artwork. Define the REST
  contract in `contracts/openapi.yaml` for web and future mobile clients.
- Keep Docker and deployment configuration in `infrastructure/`, CI/CD in
  `.github/workflows/`, Compose at the root, designs in `design/` and guides in `docs/`.

## Living requirements

Read [product requirements](docs/requirements.md) before changing rankings or integrations. Update relevant requirements as decisions and verified discoveries change the product. Record the date, rationale, affected behavior and acceptance checks. Keep proposed ideas distinct from adopted decisions. If earlier source documents become available, reconcile them with the decision history.

Only first-party CampusCharts activity may affect ranking. Keep provider analytics and account links separate from scoring.

## Go development conventions

Use `docs/modules.md` to map work to M01–M15 and follow the latest dated
decisions in `docs/requirements.md`. M04 remains deferred. Check
`docs/backend.md` for the implemented staging baseline. A policy decision
does not enable a feature. Keep the prototype directly openable during backend work.

- Keep one Go module in `apps/api`. Keep both commands thin. As wiring grows,
  assemble dependencies explicitly in `internal/app` with constructors. Pass
  each service only what it needs. Avoid global state and dependency containers.
- Organize by business capability under `internal/<feature>`. Each package owns
  its rules, handlers, persistence, jobs and tests. Start flat and add packages
  when responsibilities emerge. Keep environment parsing in `internal/config`,
  shared HTTP concerns in `internal/httpapi`, infrastructure in focused
  `internal/platform` packages and capability switches in `internal/modules`.
- Keep handlers thin. Make rules testable without HTTP or a database. Define
  small interfaces where consumed, avoid import cycles and enforce permissions
  in use cases. Pass context through blocking calls, release resources and
  wrap errors with useful context without exposing secrets to clients or logs.
- Use pgx and explicit SQL. Introduce sqlc when it improves maintainability.
  Keep applied migrations immutable and add ordered changes in `apps/api/migrations`.
  For durable downstream work, persist the event with the business change in
  one transaction and make retries safe. Test duplicate delivery and recovery.
- Keep ranking deterministic and versioned, separate from chart publication.
  Apply the same capability rules to API routes and workers. Test disabled
  behaviour, re-enabling, unavailable dependencies and permission failures.

## Documentation and definition of done

Develop the following alongside each relevant change. Distinguish the current
implementation from planned behaviour in every diagram and contract.

- Write idiomatic Go documentation for packages and exported identifiers.
  Explain important blocks, invariants, trade-offs, transaction boundaries
  and concurrency choices in code. Explain relevant Go concepts and decisions
  to the user as implementation progresses. Avoid comments that restate syntax.
- Maintain schema design, relationships, constraints, data dictionary and
  Mermaid ERDs in `docs/database/`. Maintain system architecture, module
  dependencies and relevant sequence diagrams in Mermaid in `docs/architecture/`.
- Record significant technical decisions, alternatives and consequences in
  `docs/decisions/`. Keep module details, setup guides and acceptance scenarios
  in `docs/modules/`, `docs/guides/` and `docs/testing/` as needed. Link existing
  policy documents to avoid competing copies.
- Keep `contracts/openapi.yaml` aligned with implemented endpoints. Consider
  Next.js server rendering, session cookies, CSRF, CORS, private caching,
  pagination and consistent errors when designing the API.
- Keep unit tests beside Go code and cross-module integration and end-to-end
  tests under `apps/api/tests/`. Format changed Go files with gofmt. Run
  `go vet ./...` and `go test ./...` from `apps/api`. Follow `docs/backend.md`
  for disposable database checks and CI race testing. Never test against staging
  or production. Run `node tests/smoke.cjs` from the root for prototype changes.
- Before marking work complete, check acceptance criteria, authorization,
  failure paths, migrations, tests, diagrams and API documentation. Report
  skipped checks, known limitations and unresolved decisions explicitly.

## Git workflow

Start a new module or distinct concept on its own descriptive `codex/` branch.
Commit completed work with its tests, API contract and relevant diagrams.
Keep unrelated user edits outside the commit. Push only when requested.
