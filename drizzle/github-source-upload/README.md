# Haven

Haven is a trust-first, India-oriented real-estate discovery and listing-management platform. Demo listings are synthetic and explicitly labeled. Freshness means the date an account holder last confirmed availability; it does not guarantee the property is currently available.

## Stack and local setup

- Next.js App Router, React, TypeScript strict mode, Tailwind CSS.
- Better Auth for password handling and cookie-backed sessions.
- Drizzle ORM with PostgreSQL. `pnpm dev` starts a persistent local PostgreSQL-compatible PGlite server, runs migrations and seeds demo data, then starts Next.js.
- Production uses managed PostgreSQL through `DATABASE_URL`; PGlite is a local development adapter, not a production database.

Prerequisites: Node.js 20.9 or later and pnpm 11. From a clean checkout:

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
# Set BETTER_AUTH_SECRET to a long random value for this environment.
pnpm dev
```

Open http://localhost:3000. Local state lives under `.local/postgres/` and is ignored by Git. The development server creates/migrates the schema and inserts deterministic demo records on start. To apply a new migration and reseed explicitly, use `pnpm db:migrate` and `pnpm db:seed`.

## Demo accounts

The seed script creates these accounts only in development. Passwords are for local demonstration and must never be reused in production.

| Role | Email | Password |
| --- | --- | --- |
| Seeker | seeker@haven.local | HavenSeeker!234 |
| Owner | owner@haven.local | HavenOwner!234 |
| Agent | agent@haven.local | HavenAgent!234 |
| Support | support@haven.local | HavenSupport!234 |
| Admin | admin@haven.local | HavenAdmin!234 |

Demo listing addresses, values, people, inbox records and artwork are illustrative only. They are not current market inventory or verified facts.

## Commands

```powershell
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

`pnpm test:e2e` requires the Playwright browser to be installed (`pnpm exec playwright install chromium`). The production build needs no database access at build time. `pnpm start` expects a migrated managed PostgreSQL database and a secure `BETTER_AUTH_SECRET`.

## Configuration

See `.env.example`. Production requires `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `NEXT_PUBLIC_APP_URL`. `EMAIL_API_KEY` and `EMAIL_FROM` enable the transactional email adapter; without them, recovery/verification requests return safe generic status but are not delivered. `NEXT_PUBLIC_MAP_STYLE_URL` adds a map only after a licensed provider style and attribution are configured. Object storage and monitoring are optional and not claimed as live in this release.

## Features

- Public search with URL-backed filters, server-side sorting/pagination, synthetic listing detail pages, transparent disclosed cost totals and freshness explanations.
- Better Auth sign-up/sign-in; server-validated role checks; seeker favorites, saved searches, inquiries and support tickets.
- Owner/agent listing drafts and lifecycle actions, inquiry pipeline and availability reconfirmation.
- Admin listing review, report triage, user-role operations and audit records.
- Contextual authored help drawer with route-aware guidance and escapable tours; optional local sound preview and reduced-motion preferences.
- Responsive, keyboard-accessible interfaces, security headers and rate-limited account actions.

## Database and deployment

Migrations are committed under `drizzle/` and must be applied as a deployment step before starting the app:

```sh
pnpm install --frozen-lockfile
DATABASE_URL="$DATABASE_URL" pnpm db:migrate:run
DATABASE_URL="$DATABASE_URL" SEED_DEMO_DATA=false pnpm build
DATABASE_URL="$DATABASE_URL" pnpm start
```

Use a managed PostgreSQL service with TLS, backups, connection pooling suitable for the host, and a private connection string. Never set `SEED_DEMO_DATA=true` in a public production environment. Configure HTTPS at the host and provide a unique random auth secret. Apply schema migrations before rolling out application code; keep a database backup and a rollback plan for releases that change data shape.

### Netlify

The repository includes `netlify.toml` for a Next.js production build. Create a persistent PostgreSQL database in Netlify or use another managed PostgreSQL provider; local PGlite is only for development. Netlify Database exposes `NETLIFY_DB_URL`, which the app reads when `DATABASE_URL` is not set. Set a unique production `BETTER_AUTH_SECRET`, and set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the site's HTTPS URL. Netlify's read-only `URL` is used as a fallback for the app URL.

After the database is available to the linked Netlify site, apply the schema and optionally add public synthetic listings:

```powershell
netlify env:run --context production -- pnpm run db:migrate:run
netlify env:run --context production -- pnpm run db:seed:public
netlify deploy --build --prod
```

`db:seed:public` adds 60 clearly labeled synthetic listings and a passwordless publisher record. It does not create the local demo seeker, owner, support, or admin accounts. Never run `pnpm db:seed` against production; it intentionally refuses production mode.

## Security and scope notes

All private reads and mutations check the Better Auth session and resource ownership/role on the server. Sign-up cannot assign privileged roles. Admin decisions and workflow transitions are audited. Public listing queries include only `PUBLISHED` records. User-submitted images are not accepted in this release; listing artwork comes from bundled original SVG illustrations. Map, email and S3 services need provider credentials/configuration. No payments, escrow, legal estimates, government checks or identity verification are implemented.

The audit baseline is OWASP ASVS 5.0.0 and WCAG 2.2 AA for core flows; this project is not certified. Measurement hooks cover search, inquiries, listing status and support timestamps, but there are no user-study results or impact claims.

## Architecture notes

See [docs/adr/0001-platform-architecture.md](docs/adr/0001-platform-architecture.md), [docs/design-system.md](docs/design-system.md), [docs/security-deployment.md](docs/security-deployment.md), and [docs/help-content.md](docs/help-content.md).
