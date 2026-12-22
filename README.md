# MIN-SAKTHI

**Reinstalling after deleting this folder:** see [RESTORE.md](RESTORE.md) for exact runtime versions, locked package installation, services and data that need a private backup.

### Energy intelligence. Live operations. Thoughtful design.

Min-Sakthi is an energy operations workspace for ESP32 telemetry. It connects MQTT ingestion, a PostgreSQL-backed API, and live dashboards with organization permissions and administrator-managed access. The interface pairs warm ivory and burgundy with an interactive silk cloth landing page and frosted-glass authentication.

[Open the live app](https://min-shakthi.vercel.app) · [Watch the silk demo](docs/media/readme/silk-cloth-demo.mp4) · [Authentication guide](docs/DEVICE_ACCOUNTS.md) · [Deployment guide](docs/CLOUD_DEPLOYMENT.md)

![Min-Sakthi landing page with its suspended ivory silk surface and energy hardware illustration](docs/media/readme/landing-desktop.png)

## See the silk in motion

Drag the fabric to deform it, then release it to watch the material settle. This recording shows the real WebGL simulation responding to pointer input.

[![Animated preview of the Min-Sakthi cloth being dragged and released; click to watch the full video](docs/media/readme/silk-cloth-preview.gif)](docs/media/readme/silk-cloth-demo.mp4)

**[Watch or download the full MP4 recording](docs/media/readme/silk-cloth-demo.mp4)**

Reduced-motion preferences use a static presentation. A motion toggle lets visitors pause the simulation.

## The workspace

| Energy operations | Secure access |
| --- | --- |
| Live device and channel readings over Socket.IO | Database-trusted roles and organization isolation |
| Freshness, broker, persistence, and connection status | Username and password sign-in |
| Historical charts, reports, alerts, and incident investigation | Administrators create accounts and assign MQTT devices |
| Five mapped channel slots with explicit unconfigured states | In-memory access tokens and rotating HttpOnly refresh cookies |
| Durable ingestion buffering and PostgreSQL persistence | Responsive glass forms with keyboard and reduced-motion support |

### Energy dashboard

![Min-Sakthi dashboard with device status and channel reporting](docs/media/readme/dashboard-desktop.png)

## Authentication

The administrator signs in and uses **Settings ? Create device account** to choose a username, password and MQTT device ID. Each new account gets viewer access to that device. Existing enabled accounts can sign in with their existing credentials. See the [setup and deployment instructions](docs/DEVICE_ACCOUNTS.md).

## Architecture

```mermaid
flowchart LR
    ESP[ESP32 meters] --> Broker[MQTT broker]
    Broker --> Worker[Continuous ingestion worker]
    Worker --> DB[(PostgreSQL)]
    DB --> API[Express API and Socket.IO]
    API --> Web[React energy workspace]
    API --> Mail[Authenticated SMTP]
    Mail --> Inbox[Registered email inbox]
```

The API and MQTT worker share persistent data. Vercel serves the frontend and API while its configured daemon maintains the broker subscription, even without logged-in users. Raw device identifiers, topics, and payload semantics stay intact. The cloud worker writes directly to PostgreSQL. The separate standalone server has disk-spool support, which must be configured on persistent storage; it is not currently attached to the cloud worker.

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Visuals | Three.js/WebGL, interactive cloth, Lucide icons |
| Backend | Node.js 24, Express, Socket.IO |
| Persistence | PostgreSQL, SQL migrations, durable spool |
| Devices | MQTT and ESP32 telemetry |
| Email | Nodemailer with TLS SMTP; optional Resend adapter |
| Verification | Vitest, real Chrome browser checks, isolated PostgreSQL tests |

## Run locally

Use **Node.js 24** and the npm version declared in [package.json](package.json). Configure a development database and an MQTT broker you are authorized to use. Keep development and production credentials separate.

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env` privately. Set `NODE_ENV=development`, configure `DATABASE_URL`, and provide the MQTT settings. Allow `http://localhost:5173` through `ALLOWED_ORIGINS`.

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection for accounts, sessions, telemetry, and configuration |
| `MQTT_URL`, `MQTT_TOPIC` | Your configured broker and existing telemetry topic |

Build and migrate the configured database, then start the backend:

```powershell
npm run build:server
node --env-file=.env packages/db/dist/migrate.js
npm run start:server
```

In a second terminal:

```powershell
npm run dev
```

Open `http://localhost:5173`. The development frontend uses `http://localhost:3001` for its API by default. See the [administrator setup](docs/DEVICE_ACCOUNTS.md) if your database has no administrator.

## Validate changes

```powershell
npm run build
npm run typecheck
npm run test:integration
npm run test:security
npx vitest run tests/unit/silk-cloth.test.ts tests/unit/production-auth.test.ts
```

The PostgreSQL account tests require `AUTH_TEST_DATABASE_URL` pointing to a disposable local database.

Test telemetry must stay on isolated test brokers. Do not publish fixtures to the production MQTT topic.

## Deploy to Vercel

The existing `min-shakthi` project is connected to GitHub `main`. The root [vercel.json](vercel.json) builds the frontend and cloud handler and retains the continuously running MQTT daemon.

Production preparation applies SQL migrations under a database lock before publication. Missing credentials or failed preparation stop the new release while the existing production version stays active. Environment changes take effect in a new deployment.

Use [the cloud deployment guide](docs/CLOUD_DEPLOYMENT.md) and [the authentication setup guide](docs/DEVICE_ACCOUNTS.md) for private server configuration and operational checks.

## Repository map

```text
apps/
  web/             React workspace, glass authentication, silk simulation
  server/          Express API, password authentication, MQTT ingestion, realtime delivery
packages/
  contracts/       Shared schemas and authorization contracts
  protocol/        Telemetry parser and validation
  db/              PostgreSQL schema, migrations, password utilities
scripts/           Build, production preparation, browser verification
tests/             Unit, integration, security, visual, and hardware contracts
docs/              Architecture, operations, evidence, and README media
```

## Technical documentation

| Guide | What it covers |
| --- | --- |
| [Authentication](docs/DEVICE_ACCOUNTS.md) | Admin setup, device assignment, deployment and login checks |
| [Cloud deployment](docs/CLOUD_DEPLOYMENT.md) | Vercel API and daemon topology |
| [Storage and self hosting](docs/STORAGE_AND_SELF_HOSTING.md) | Data locations, continuous collection, server requirements, and migration |
| [Architecture](docs/ARCHITECTURE.md) | System boundaries and design decisions |
| [MQTT protocol](docs/MQTT_PROTOCOL.md) | Payload contract, freshness, identity, counter semantics |
| [Data model](docs/DATA_MODEL.md) | Tenant ownership and persistence |
| [Test plan](docs/TEST_PLAN.md) | Regression coverage and acceptance criteria |
| [Design system](docs/DESIGN_SYSTEM.md) | Workspace components and visual foundations |

Energy units, counter behavior, calibration, and wiring require hardware-owner confirmation before readings can support verified billing. The interface preserves unknown and stale states rather than fabricating live readings.
