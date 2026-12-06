# Restore Min-Sakthi from GitHub

Recorded on 2026-12-06. Source: https://github.com/mohammedyazer755-svg/min_shakthi.

## Runtime and packages

- Node.js **24.19.0**, recorded in `.nvmrc` and used for this checkout.
- npm **11.17.0**, recorded in `package.json` as `packageManager`.
- `package.json` files declare the npm workspaces and dependencies; `package-lock.json` locks their resolved versions and integrity values. Use **`npm ci`** to restore them. Keep the lockfile; `npm install` may resolve a different dependency tree.
- PostgreSQL and an authorized MQTT broker are separate services. The disposable test configuration uses PostgreSQL 16 and Mosquitto 2.0; production data lives outside GitHub.
- Python is not required by the application. Do not install a pip `requirements.txt` for this Node/TypeScript project.

## Fresh checkout

```powershell
git clone https://github.com/mohammedyazer755-svg/min_shakthi.git min_shakthi-main
Set-Location -LiteralPath '.\min_shakthi-main'
node --version  # expected: v24.19.0
npm --version   # expected: 11.17.0
npm ci
Copy-Item .env.example .env  # only when not restoring your private .env
npm run build
npm run typecheck
```

Use the branch containing this guide if it has not been merged into `main`.
The existing lockfile is the package recovery source; this change does not upgrade dependencies.

Edit `.env` privately for local use: `NODE_ENV=development`, `ALLOWED_ORIGINS=http://localhost:5173`, `COOKIE_SECURE=false` for local HTTP, a local writable `SPOOL_DIR` (for example `./.spool`), and your development database/MQTT/email settings. Keep real credentials out of GitHub. Set the required auth secrets to independent random values for a new development database; restore the original secrets when preserving an existing environment. Review all required settings in `.env.example` and `packages/contracts/src/env.ts`.

Build first, then migrate only the database you deliberately configured:

```powershell
node --env-file=.env packages/db/dist/migrate.js
npm run start:server
```

In a second terminal in the same folder, run `npm run dev` and open `http://localhost:5173`. The API defaults to port 3001. The migration command explicitly loads `.env`; the root migration runner does not load it automatically. Do not seed a production database with test accounts.

For isolated automated database/broker tests, Docker Compose is optional:

```powershell
docker compose -f infra/compose.test.yml up -d
```

This configuration uses ports 5433/18883 and **temporary database storage**. It is for disposable tests and is not a persistent development or production database. Some browser verification scripts need an externally installed Playwright module and browser; follow [OTP_AUTH.md](docs/OTP_AUTH.md) for those optional checks.

## Files and data GitHub cannot restore

- `.env`, private auth/SMTP/MQTT/database credentials and hosting secret-manager values.
- PostgreSQL users, organizations, memberships, device mappings and telemetry. Reuse the existing managed database or take and verify a private database dump to move it. SQL migrations create schema; they do not restore data.
- Uncommitted spool records in `.spool/` or the configured `SPOOL_DIR`. Stop the local collector before copying that directory. Do not start duplicate collectors against production while testing recovery.
- `output/github-profile/` is a separate local generated profile project, currently untracked. A clone of Min-Sakthi will not restore it. Back up its source/assets/ZIP separately if wanted; its `.preview-deps/` directory is a disposable Python dependency installation.
- Browser local storage and logged-in sessions; these are outside Git.

See [storage and self hosting](docs/STORAGE_AND_SELF_HOSTING.md) for production data locations and a migration checklist. The Dockerfile starts the MQTT worker; it is not a complete local application/database stack.

## Before deleting this checkout

Validation on 2026-12-06: an isolated source copy with no `.env` passed `npm ci`, `npm run build` and `npm run typecheck` on Node 24.19.0 / npm 11.17.0. This verifies package installation and compilation; it does not exercise production credentials, databases or physical devices.

Commit and push the intended source/setup changes, verify the GitHub commit, preserve private configuration and local-only data outside this folder, and test a fresh clone with `npm ci`, build and typecheck. Keep a verified database backup if moving or deleting the database. Reinstallable `node_modules/`, `dist/` and caches do not need to be committed.
