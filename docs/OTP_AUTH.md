> Historical reference. The current app uses [password sign-in and admin-created device accounts](DEVICE_ACCOUNTS.md).

# Min-Sakthi OTP authentication

Implemented on `feature/glassmorphism-otp-auth` and merged into `main` for production release. Administrators authenticate with their password unless the server requires administrator OTP. Operators and viewers receive a six-digit email code after password verification and obtain a session only after verifying that code. New accounts verify email and await approval by an administrator of their requested organization.

The existing session rotation, tenant memberships, dashboard, MQTT configuration, telemetry protocol, ingestion, energy calculations, and silk simulation remain in place. Production release preparation verifies email access and applies database migrations before Vercel publishes the new version.

## Authentication flow

```mermaid
flowchart TD
    A[Work email and password] --> B{Backend verifies password and account}
    B -->|Invalid or disabled| X[Generic authentication error]
    B -->|Active account| C[Read trusted database membership]
    C --> D{Administrator and no mandatory OTP policy?}
    D -->|Yes| S[Create existing authenticated session]
    D -->|No| E[Send email OTP and issue restricted HttpOnly challenge]
    E --> F[Glass verification modal]
    F -->|Invalid or expired| F
    F -->|Resend after 45 seconds| E
    F -->|Back or change email| A
    F -->|Valid code| G[Atomically consume challenge and recheck account]
    G --> S
    S --> H[Dashboard and protected APIs]
    R[Name, work email, password, organization ID] --> P[Create disabled account with no membership]
    P --> Q[Email OTP verification]
    Q --> V[Email verified and awaiting approval]
    V --> W[Organization administrator approves viewer membership]
    W --> A
```

Changing email cancels the challenge, clears the password, and returns to password authentication. A challenge cannot be transferred to another account. Unverified registrations can restart email verification with their original password after delivery failure. Once email is verified, subsequent password login shows the pending approval state without sending another OTP or creating a session. Approval must precede the normal member login flow.

## Email and server configuration

OTP emails can be sent through an existing Gmail, Google Workspace, or other SMTP mailbox; no Resend account is required. The server uses Nodemailer for authenticated TLS delivery and keeps all credentials out of the frontend. The branded HTML and plain-text templates are shared across SMTP and the optional Resend adapter. Configure these values privately in Vercel's Production environment:

| Variable | Requirement |
| --- | --- |
| `DATABASE_URL` | Shared PostgreSQL database used by the existing API and worker |
| `AUTH_OTP_SECRET` | Independent cryptographically random secret, at least 32 characters; identical across API instances |
| `AUTH_EMAIL_PROVIDER` | `smtp` for Gmail or another SMTP mailbox; `resend` is an optional alternative |
| `SMTP_HOST` | `smtp.gmail.com` for Gmail or Google Workspace |
| `SMTP_PORT` | `465` for TLS from connection start, or `587` with mandatory STARTTLS |
| `SMTP_USER` | Sending mailbox email address |
| `SMTP_PASS` | Mailbox App Password or provider-approved SMTP credential; never the ordinary Gmail password |
| `AUTH_EMAIL_FROM` | Optional SMTP sender override; defaults to `SMTP_USER`. Gmail requires an authorized sending address |
| `RESEND_API_KEY` | Only needed when explicitly selecting the optional Resend provider |
| `AUTH_REQUIRE_ADMIN_OTP` | Set to `true` to require email OTP for administrators as well |
| `ALLOWED_ORIGINS` | Existing trusted browser origins, including the production HTTPS frontend |

Keep the existing `AUTH_TOKEN_PEPPER`, origin, cookie, database, and MQTT settings. No new value should use a `VITE_` prefix. Missing mail credentials, rejected delivery, or a timeout returns a generic 503; it never reports simulated delivery or authenticates the user. SMTP enforces TLS certificate verification with TLS 1.2 or newer, disables mail-transport logs, and reports success only after the recipient is accepted.

Vercel's production build runs `scripts/prepare-auth-production.mjs` after compiling the apps. It checks required settings, verifies SMTP authentication without sending a message, and applies the existing migration runner to the configured database. A database advisory lock serializes concurrent release migrations. Preview and local builds do not run production migrations. A missing credential or failed SMTP verification stops the new deployment, leaving the existing production version active.

Migration `0007_auth_challenges.sql` adds `auth_security_records` and `account_requests` without changing existing users or memberships. Production startup rejects a missing/short OTP key and nonpersistent authentication storage. The migration can also be run through `npm run db:migrate` with the intended database explicitly configured.

For Gmail, turn on 2-Step Verification, then create an App Password named Min-Sakthi at [Google App Passwords](https://myaccount.google.com/apppasswords). Save the sending address as `SMTP_USER` and the generated password as `SMTP_PASS` privately in Vercel. Google documents the requirements in [Sign in with App Passwords](https://support.google.com/accounts/answer/185833). SMTP transport settings follow the [Nodemailer documentation](https://nodemailer.com/smtp). If App Passwords are unavailable, use the email provider's approved authentication method rather than weakening account security.

## Challenge and session security

Codes use Node's cryptographic `randomInt` with zero-padding to six digits. The server stores an HMAC-SHA256 digest bound to a randomly generated 256-bit challenge token. Only a hash of that token is persisted. Codes and passwords are absent from API responses and authentication logs. The challenge cookie is HttpOnly, SameSite Lax, restricted to the authentication path, and Secure in production.

Each code expires after five minutes. Resend is available after 45 seconds, replaces the previous digest with a different code, and retains the failed-attempt count. A challenge allows five failed attempts and has an absolute 15-minute lifetime. PostgreSQL transactions lock its record for verification, resend, and cancellation. Consumption commits before session creation, so only one concurrent verification can create a session. A session-creation failure after consumption requires a fresh password login.

The session model remains unchanged: access tokens stay in browser memory, expire in five minutes, and use the existing rotating HttpOnly refresh cookie and refresh-family reuse detection. Login and verification re-read the trusted membership and disabled flag. Existing bearer tokens and refresh tokens also reject disabled accounts. A challenge cannot authenticate a protected API, refresh endpoint, or realtime socket. Existing authenticated sessions remain valid under their original expiration and revocation rules.

| Scope | Limit per 15-minute fixed window |
| --- | --- |
| All authentication POST requests per IP | 120 |
| Password login and registration per IP | 30 |
| Password attempts per email across IPs | 10 |
| New registration attempts per email | 5 |
| Email sends per email, including resend | 5 |
| Requests using one challenge cookie | 30 |

Counters persist across API instances. Their keys hash account, IP, and token identifiers. Standalone Express retains its default rejection of spoofed forwarding headers; the existing cloud entry point retains its one-hop proxy setting. Deploy behind the expected trusted proxy and keep allowed origins explicit.

Expired security records can be removed by the database maintenance job:

```sql
DELETE FROM auth_security_records WHERE expires_at < NOW();
```

The expiry index supports that cleanup. Expired rows cannot authorize authentication even before cleanup.

## Administrator access risk

Password-only administrator access has a higher impact if a password is phished, reused, or stolen: an attacker can obtain administrator access without controlling the registered mailbox. The requested exemption is implemented entirely from database membership; request parameters cannot grant it. No mandatory MFA policy existed in the audited code. `AUTH_REQUIRE_ADMIN_OTP=true` supplies a stronger server-enforced administrator policy and overrides the exemption. Email OTP itself remains vulnerable to phishing and mailbox compromise; it is not phishing-resistant MFA.

Existing sessions are deliberately preserved. If a rollout policy requires every already-signed-in user to complete the new factor immediately, revoke their existing refresh families through a separately planned rollout action.

## Registration approval

The registration form accepts a name, email, password of at least 12 characters, and an organization ID supplied by the administrator. The backend validates that the organization exists, stores a disabled user, and creates an account request without any membership. The request schema rejects role, approval, or other unexpected fields. Email verification marks only the account request; it does not enable the user.

An authenticated administrator can open **Settings → Account approvals** to review their organization's requests and approve a verified email for viewer access. The panel uses `GET /api/v1/auth/accounts/pending` and `POST /api/v1/auth/accounts/:userId/approve`; both require the existing administrator bearer session. Approval atomically inserts a `viewer` membership, enables the account, records the approving administrator, and writes `account.approved` to the existing audit log. Cross-organization and non-administrator approval are rejected. The main energy dashboard remains unchanged; the new administrative panel follows the existing Settings styles.

## Browser evidence

Real Chrome 158.0.8127.38 ran the production frontend bundle with the actual authentication routes, an isolated local PostgreSQL schema, and a test-only mail capture supplied through constructor injection. It used random passwords and fresh random OTPs. The test harness never calls a production mail provider, exposes a mail-capture HTTP endpoint, or installs a production bypass.

| Interface | Desktop | Mobile |
| --- | --- | --- |
| Sign in | [1440 by 1000 screenshot](evidence/otp-auth/login-desktop.png) | [390 by 844 screenshot](evidence/otp-auth/login-mobile.png) |
| OTP verification | [1440 by 1000 screenshot](evidence/otp-auth/otp-desktop.png) | [390 by 844 screenshot](evidence/otp-auth/otp-mobile.png) |

Additional captures show [expired code](evidence/otp-auth/otp-expired-mobile.png), [verification success](evidence/otp-auth/otp-success-mobile.png), and [pending approval](evidence/otp-auth/pending-mobile.png). Codes visible in success captures belong to disposable, consumed test challenges.

The OTP screen shares the login's frosted glass, edge reflections, warm ivory and champagne surfaces, burgundy shadows and button, serif heading, and olive status accents. Screenshots were visually inspected after transitions settled. Responsive bounds passed at 320, 360, 390, 768, 1440, and 1920 pixels. Browser checks covered focus advancement, backspace and arrow navigation, full-code paste, focus trapping, password restart on email change, expired and success states, the real 45-second resend countdown, session restoration, pending restrictions, and reduced-motion rendering. The browser recorded no uncaught JavaScript errors. These are emulated viewports in desktop Chrome; physical-device autofill and mobile keyboards still need device testing.

The machine-readable browser results are in [browser-results.json](evidence/otp-auth/browser-results.json).

## Test and build results

| Check | Result |
| --- | --- |
| Production build `npm run build` | Passed for all packages and both applications |
| Strict workspace type checking `npm run typecheck` | Passed |
| ESLint for modified implementation and test files | Passed with zero warnings |
| Authentication, security, integration, protocol, and silk regression selection | 109 passed across 11 files |
| Full Vitest run with local PostgreSQL tests enabled | 260 passed, 1 pre-existing failure, 261 total |
| Independent PostgreSQL challenge and approval tests | 5 passed; concurrent success consumed once across service instances |
| Real Chrome browser script | 22 checks passed |

The pre-existing failure is `tests/e2e/monitoring.spec.ts`, in the Overview rendering test. It expects `ESP: Live · Partial`, while the current dashboard renders `Receiving readings`. The same failure was reproduced from a clean archive of the original `HEAD`, independently of this implementation. Neither that dashboard component nor that test was changed. The full test report is retained locally under the ignored `test-results/` directory; a compact result is in [test-summary.json](evidence/otp-auth/test-summary.json).

The passing security tests cover administrator login and mandatory administrator OTP, automatic non-administrator delivery, invalid password and code, expiration, resend invalidation and cooldown, failure-attempt persistence, code reuse and concurrent verification, account/IP/challenge limits, session creation and logout, refresh and disabled-account restrictions, registration and pending approval, privilege escalation, direct protected API and socket access before OTP, provider failure, and recovery after registration delivery failure.

The existing MQTT integration, parser/protocol, persistence, organization authorization, and silk-cloth tests pass. MQTT credentials, topics, schemas, ingestion, device permissions, energy calculations, and animation source were not changed. A live production broker connection and physical ESP32 telemetry were outside the local regression test; the MQTT suite uses its isolated test broker.

The build retains Vite's existing advisory about a silk animation chunk exceeding 500 kB. It does not prevent the production build. The production Gmail SMTP connection has since passed the release authentication check, and the project owner confirmed receipt and verification of a real registration OTP.

## Reproducing verification

```powershell
npm run build
npm run typecheck
# Explicit disposable local PostgreSQL only. Set the actual local connection here.
$env:OTP_TEST_DATABASE_URL = '<local PostgreSQL connection URL>'
npx vitest run tests/integration tests/security tests/unit/silk-cloth.test.ts packages/protocol/tests apps/server/src/auth/email.test.ts

# Supply an installed playwright-core entry point and optional Chrome executable.
$env:OTP_QA_PLAYWRIGHT_MODULE = '<absolute path to playwright-core/index.mjs>'
$env:OTP_QA_CHROME = '<absolute path to chrome.exe>'
node scripts/verify-otp-browser.mjs
```

`playwright-core` and standalone PostgreSQL binaries were installed in a temporary QA directory, with no repository dependency or lockfile change. The browser script creates and removes only its own randomly named local database schema and rejects a nonlocal database URL or production execution. The PostgreSQL test file skips when `OTP_TEST_DATABASE_URL` is absent.

## Modified files

| Area | Files |
| --- | --- |
| Server authentication | `apps/server/src/auth/service.ts`, `routes.ts`, `middleware.ts`; new `store.ts`, `email.ts`, `email.test.ts` |
| Account persistence | `apps/server/src/storage/db.ts`, `postgres.ts`; `packages/db/src/schema.ts`; new `packages/db/migrations/0007_auth_challenges.sql` |
| Shared contracts | `packages/contracts/src/auth.ts` |
| Frontend authentication | `apps/web/src/auth/AuthContext.tsx`; `apps/web/src/components/Auth/AuthModal.tsx`, `AuthModal.css`; new `OtpVerification.tsx`; `apps/web/src/pages/SignIn.tsx` |
| Production route gate | `apps/web/src/App.tsx` limits the existing unauthenticated workspace preview to development |
| Configuration | `.env.example` adds empty server-only email/key settings and the optional administrator OTP policy |
| Tests and browser runner | New `tests/helpers/auth.ts`, `tests/integration/otp-auth.test.ts`, `otp-postgres.test.ts`, `scripts/verify-otp-browser.mjs`; updated `tests/integration/auth-socket.test.ts`, `phase5.test.ts`, `phase6-incidents.test.ts`, `tests/security/security.test.ts` to complete real test OTP challenges |
| Gmail and release preparation | `apps/server/package.json`, `package-lock.json` add the Nodemailer server transport and its types; `scripts/prepare-auth-production.mjs`, `tests/unit/production-auth.test.ts`, and `vercel.json` add validated production release preparation |
| Handoff and evidence | This document and `docs/evidence/otp-auth/` screenshots, browser report, and test summary |

Uncommitted changes already present at the start in `AuthModal.tsx`, `AuthModal.css`, `LandingPage.tsx`, and `SignIn.tsx` were retained. The authentication changes build on the first, second, and fourth files; `LandingPage.tsx` was not edited during this implementation. The original implementation checks used local infrastructure; publication and production configuration are tracked separately from these results.

## Gmail release validation

The Gmail SMTP and production migration changes passed 120 targeted tests across 12 files, including six PostgreSQL persistence and migration checks. The production build, cloud handler bundle, and modified-file lint also passed. SMTP tests cover encrypted transport, rejection and connection failure, private error handling, and verification without sending an email. Concurrent production migration preparation was exercised against an isolated local PostgreSQL schema and preserved the existing users, memberships, and sessions.

The historical full-suite and browser results above describe the original OTP implementation. The Gmail transport does not change its modal or OTP challenge rules. Live Gmail authentication and delivery still require an approved mailbox credential in Vercel; local SMTP mocks do not establish external delivery.
