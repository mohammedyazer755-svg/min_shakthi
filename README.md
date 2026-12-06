# MIN-SAKTHI

**Reinstalling after deleting this folder:** see [RESTORE.md](RESTORE.md) for exact runtime versions, locked package installation, services and data that need a private backup.

### Energy intelligence. Live operations. Thoughtful design.

Min-Sakthi is an energy operations workspace for ESP32 telemetry. It connects MQTT ingestion, a PostgreSQL-backed API, and live dashboards with organization permissions and email-verified access. The interface pairs warm ivory and burgundy with an interactive silk cloth landing page and frosted-glass authentication.

[Open the live app](https://min-shakthi.vercel.app) · [Watch the silk demo](docs/media/readme/silk-cloth-demo.mp4) · [Authentication guide](docs/OTP_AUTH.md) · [Deployment guide](docs/CLOUD_DEPLOYMENT.md)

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
| Freshness, broker, persistence, and connection status | Password verification followed by email OTP for non-administrators |
| Historical charts, reports, alerts, and incident investigation | Email-verified registration with administrator approval |
| Five mapped channel slots with explicit unconfigured states | In-memory access tokens and rotating HttpOnly refresh cookies |
| Durable ingestion buffering and PostgreSQL persistence | Responsive glass forms with keyboard and reduced-motion support |

### Glass authentication

| Sign in | Verify access |
| --- | --- |
| ![Warm ivory and burgundy glass sign-in modal](docs/media/readme/login-desktop.png) | ![Glass verification modal with six individual code inputs](docs/media/readme/otp-desktop.png) |

[View the mobile verification screen](docs/media/readme/otp-mobile.png).

### Energy dashboard

![Min-Sakthi dashboard showing device status, channel reporting coverage, and energy panels](docs/media/readme/dashboard-desktop.png)

### Organization approval

Administrators review verified requests in **Settings → Account approvals** and grant viewer access. Accounts awaiting approval remain outside the dashboard and see a clear status message.

![Administrator account approval panel in Min-Sakthi Settings](docs/media/readme/account-approvals-desktop.png)

Authentication and dashboard screenshots use disposable local QA accounts. The dashboard capture has no production telemetry; empty states are intentional. The landing illustration is presentation artwork, not a live meter reading.

## Authentication flow

```mermaid
flowchart LR
    A[Email and password] --> B{Backend verifies credentials}
    B -->|Administrator| C[Authenticated session]
    B -->|Approved member| D[Send six-digit email code]
    D --> E[Verify and consume OTP]
    E --> C
    C --> F[Dashboard]
    G[Create account] --> H[Verify email with OTP]
    H --> I[Await organization approval]
    I --> J[Administrator approves viewer access]
    J --> A
```

Administrator password-only access is the requested default. Set `AUTH_REQUIRE_ADMIN_OTP=true` to enforce administrator email verification too. Password-only administrator access carries greater risk if a password is stolen; the exemption is determined exclusively from database membership.

Codes expire after five minutes, allow at most five failed attempts, and have a 45-second resend cooldown. Server-keyed digests and PostgreSQL transactions protect against reuse and concurrent verification. Resending invalidates the previous code. A temporary challenge never grants access to protected APIs or realtime sockets.

Email delivery supports **Gmail/Google Workspace SMTP** and other authenticated SMTP providers. Resend is an optional alternative. Sender credentials stay on the server. See [OTP configuration, security details, and test evidence](docs/OTP_AUTH.md).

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

Edit `.env` privately. Set `NODE_ENV=development`, configure `DATABASE_URL`, and provide the MQTT and email settings. Allow `http://localhost:5173` through `ALLOWED_ORIGINS`.

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection for accounts, sessions, telemetry, and configuration |
| `MQTT_URL`, `MQTT_TOPIC` | Your configured broker and existing telemetry topic |
| `AUTH_OTP_SECRET` | Independent random key of at least 32 characters |
| `AUTH_EMAIL_PROVIDER=smtp` | Use your existing mailbox without a Resend account |
| `SMTP_HOST`, `SMTP_PORT` | Gmail uses `smtp.gmail.com` and TLS port `465` |
| `SMTP_USER`, `SMTP_PASS` | Sending mailbox and its approved SMTP/App Password |
| `AUTH_EMAIL_FROM` | Optional SMTP sender override; defaults to the sending mailbox |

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

Open `http://localhost:5173`. The development frontend uses `http://localhost:3001` for its API by default. Existing users retain their memberships; a new registration needs the organization ID supplied by its administrator and approval after email verification.

Gmail App Passwords require Google 2-Step Verification and must be saved privately. Never commit `.env`, mailbox passwords, database URLs, or OTP values. [Google's App Password guide](https://support.google.com/accounts/answer/185833) explains account eligibility.

## Validate changes

```powershell
npm run build
npm run typecheck
npm run test:integration
npm run test:security
npx vitest run tests/unit/silk-cloth.test.ts apps/server/src/auth/email.test.ts tests/unit/production-auth.test.ts
```

For persistent challenge, concurrent verification, and migration tests, explicitly point `OTP_TEST_DATABASE_URL` at a **disposable local PostgreSQL database**. They skip when it is absent and reject a nonlocal URL.

The browser runner exercises login, verification, resend countdowns, pending restrictions, administrator approval, dashboard access, and session restoration:

```powershell
$env:OTP_TEST_DATABASE_URL = '<local PostgreSQL connection>'
$env:OTP_QA_PLAYWRIGHT_MODULE = '<absolute path to playwright-core/index.mjs>'
node scripts/verify-otp-browser.mjs
```

The full Vitest suite also contains an existing Overview text assertion expecting an earlier status label. Its baseline reproduction is documented in [the authentication handoff](docs/OTP_AUTH.md). Scoped results and browser evidence are reported with their coverage rather than presented as a completely passing full suite.

Test telemetry must stay on isolated test brokers. Do not publish fixtures to the production MQTT topic.

## Deploy to Vercel

The existing `min-shakthi` project is connected to GitHub `main`. The root [vercel.json](vercel.json) builds the frontend and cloud handler and retains the continuously running MQTT daemon.

Production preparation verifies SMTP authentication and applies SQL migrations under a database lock before publication. Missing credentials or failed preparation stop the new release while the existing production version stays active. Environment changes take effect in a new deployment.

Use [the cloud deployment guide](docs/CLOUD_DEPLOYMENT.md) and [the authentication setup guide](docs/OTP_AUTH.md) for private server configuration and operational checks.

## Repository map

```text
apps/
  web/             React workspace, glass authentication, silk simulation
  server/          Express API, OTP service, MQTT ingestion, realtime delivery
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
| [Authentication](docs/OTP_AUTH.md) | OTP lifecycle, SMTP setup, approval, security evidence |
| [Cloud deployment](docs/CLOUD_DEPLOYMENT.md) | Vercel API and daemon topology |
| [Storage and self hosting](docs/STORAGE_AND_SELF_HOSTING.md) | Data locations, continuous collection, server requirements, and migration |
| [Architecture](docs/ARCHITECTURE.md) | System boundaries and design decisions |
| [MQTT protocol](docs/MQTT_PROTOCOL.md) | Payload contract, freshness, identity, counter semantics |
| [Data model](docs/DATA_MODEL.md) | Tenant ownership and persistence |
| [Test plan](docs/TEST_PLAN.md) | Regression coverage and acceptance criteria |
| [Design system](docs/DESIGN_SYSTEM.md) | Workspace components and visual foundations |

Energy units, counter behavior, calibration, and wiring require hardware-owner confirmation before readings can support verified billing. The interface preserves unknown and stale states rather than fabricating live readings.
