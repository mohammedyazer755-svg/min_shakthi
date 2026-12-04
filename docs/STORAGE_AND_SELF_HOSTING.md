# Storage and self hosting

Min-Sakthi's production telemetry is stored in managed Neon PostgreSQL. Vercel runs the website, HTTP API, and a separate MQTT ingestion daemon. GitHub stores the source code and documentation. Browser sessions control access to the dashboard; they do not control whether the MQTT daemon records readings.

The public `/health/ready` endpoint was checked without authentication during this audit. It reported a connected database, a connected and subscribed broker client, and a running worker. That verifies current component health, not that every physical device is publishing or that every reading has reached storage.

## Current data locations

| Data | Current storage | Code responsible |
| --- | --- | --- |
| Accepted channel history | PostgreSQL `runtime_telemetry`; each event includes device, channel, receipt time, readings, and quality information | [Telemetry repository](../apps/server/src/storage/postgres.ts) |
| Latest reading per channel | Queried from the same `runtime_telemetry` history | `getLatestTelemetry` in the telemetry repository |
| User accounts and password hashes | PostgreSQL `users` | [Authentication service](../apps/server/src/auth/service.ts) and telemetry repository |
| Organizations and roles | PostgreSQL `sites` and `memberships` | Telemetry repository and [authorization middleware](../apps/server/src/auth/middleware.ts) |
| Device ownership and channel configuration | PostgreSQL `devices` and `device_channels` | Telemetry repository |
| Login sessions | PostgreSQL `sessions`, containing token hashes and expiry/revocation metadata | Authentication service and telemetry repository |
| OTP digests, attempts, resend state, and rate limits | PostgreSQL `auth_security_records` | [Challenge storage](../apps/server/src/auth/store.ts) |
| Email verification and registration approval | PostgreSQL `account_requests` | Authentication service and telemetry repository |
| Preferences, alert rules, alerts, incidents, worker heartbeat, and persistence checkpoints | PostgreSQL `runtime_documents`, separated by `kind` | Telemetry repository |
| Administrative audit records | PostgreSQL `audit_log` | Telemetry repository |
| Reports and energy views | Generated from stored telemetry by request; declared report tables do not establish that every generated report is archived | [Report routes](../apps/server/src/routes/reports.ts) and [calculation engine](../apps/server/src/reports/engine.ts) |
| Current process caches and device registry | Server RAM; recreated after restart | [Ingest cache](../apps/server/src/ingest/cache.ts), [registry](../apps/server/src/ingest/registry.ts) |
| Recent quarantined packets | A bounded RAM buffer of 100 packets; not a permanent archive | [Quarantine manager](../apps/server/src/ingest/quarantine.ts) |
| Browser authentication | Access token in browser memory; refresh token in an HttpOnly cookie | [Auth context](../apps/web/src/auth/AuthContext.tsx) |
| Browser animation preference | Browser `localStorage`, key `minsakthi_animation_pref` | [Motion preference](../apps/web/src/motion/motionPreference.ts) |
| Mail credentials and server secrets | Private Vercel production environment variables | [Email adapter](../apps/server/src/auth/email.ts) and server configuration |

The current PostgreSQL connection comes from `DATABASE_URL`. Physical database files are managed by Neon, not stored in this repository or in the user's VS Code workspace. The active repository implementation is selected in [storage/db.ts](../apps/server/src/storage/db.ts). Its memory implementation is for development/tests; production requires PostgreSQL.

## Processes that run today

The daemon named `mqtt` is declared in [vercel.json](../vercel.json). Its [Dockerfile](../Dockerfile) starts:

```text
node apps/server/dist/cloud-worker.js
```

[cloud-worker.ts](../apps/server/src/cloud-worker.ts) loads registered device/channel configuration, starts the MQTT subscription, commits accepted samples to PostgreSQL, evaluates configured alert rules, and writes a worker heartbeat. It does not wait for a user login or a browser connection.

The daemon is a subscriber to the existing external MQTT broker. It is not the MQTT broker itself. The separately deployed [cloud API](../apps/server/src/cloud-api.mts) handles authentication, history queries, configuration, and live dashboard connections.

## Recording while everyone is logged out

```mermaid
flowchart LR
    Meter[Powered ESP32 and sensors] --> Broker[MQTT broker]
    Broker --> Worker[Always-running MQTT subscriber]
    Worker --> Database[(PostgreSQL history)]
    Database --> API[Protected history API]
    API --> Browser[Dashboard when a user signs in]
```

Continuous collection requires powered devices, working networking, an available broker, a running ingestion process, valid device/channel mappings, database connectivity, and enough database capacity. Every raw channel that should be archived must be registered and enabled. Malformed, unregistered, or unmapped packets do not become normal history rows.

Logging out closes dashboard access. It does not stop the worker. Closing a laptop or VS Code also does not stop the deployed cloud worker. A worker hosted on a sleeping personal computer, however, would stop recording while that computer is unavailable.

### Current buffering limitation

The cloud worker writes directly to PostgreSQL. It has persistent MQTT sessions and delays acknowledgement of QoS 1 deliveries until persistence completes, but recovery still depends on publisher QoS, broker persistence, queue limits, and outages. A publisher sending at QoS 0 does not gain QoS 1 delivery guarantees just because the subscriber requests QoS 1.

The standalone entry point [index.ts](../apps/server/src/index.ts) includes a [durable disk spool](../apps/server/src/storage/spool.ts) and [batch persister](../apps/server/src/storage/persister.ts). Its spool file is `telemetry.spool` beneath `SPOOL_DIR`. That path is not currently attached to the deployed cloud worker. A durable volume and recovery tests are required before treating it as outage protection in a new deployment.

For stronger continuity, configure publisher/broker durability and a collector queue that persists across process and machine restarts. Backups protect stored records; they cannot recover sensor readings that never reached a durable component. MQTT retained messages are not a complete historical archive.

## Domain ownership and hosting are separate

A domain is the public address. The server runs the application. PostgreSQL holds the application data. These can belong to different providers.

You can connect a purchased domain to the existing Vercel project and keep Neon unchanged. That requires DNS configuration rather than a server/database migration. See [Vercel's custom-domain instructions](https://vercel.com/docs/domains/working-with-domains/add-a-domain).

## A self hosted deployment

A suitable layout would use a Linux server or VPS with a public IP, a domain pointing to it, a reverse proxy for HTTPS and WebSockets, the Node API and collector, and PostgreSQL with persistent storage. The existing MQTT broker can remain external. Hosting a new broker would additionally require configuring that broker and updating affected ESP32 connection settings.

The current Dockerfile starts only the MQTT worker. It is not a complete frontend/API/database hosting package. A self-hosting configuration must also build/serve `apps/web/dist`, start the API, proxy `/api`, `/health`, and `/socket.io`, and mount the database and any spool storage persistently.

The standalone server already combines API, collection, and spool/persister startup. We can use that entry point or retain a split API/worker design. Do not accidentally start two collectors for the same intended subscription or reuse one MQTT client identity across concurrently running workers.

| Requirement | What is needed |
| --- | --- |
| Domain and DNS | Domain registrar/DNS access; records pointing the app hostname to the new server |
| Server access | Server IP, SSH username, and an SSH key; SFTP can use the same SSH access if file transfer is needed |
| Runtime | Node.js version compatible with the repository, dependency installation, and application build |
| HTTPS and reverse proxy | Caddy or another configured reverse proxy, with WebSocket forwarding and certificate renewal |
| Database | PostgreSQL database name, application user, password, private network address, and connection settings |
| MQTT | Broker URL/port, credentials when required, subscription topic, and stable unique client ID |
| Email | Existing Gmail SMTP mailbox and App Password, or another approved SMTP service |
| Application secrets | OTP HMAC secret, existing authentication settings, allowed origins, and public API origin |
| Persistent storage | PostgreSQL volume, spool volume if used, and any broker persistence volume |
| Supervision | Docker restart policies or systemd startup/restart configuration, independent of browser activity |
| Recovery | Encrypted off-server backups, restore testing, monitoring, and disk-capacity alerts |

FTP is not required for this application. Git-based deployment and SSH are sufficient for server management. Keep actual passwords, keys, and connection strings private rather than placing them in README files or chat.

[Docker volumes](https://docs.docker.com/engine/storage/volumes/) preserve data beyond an individual container's lifetime. [Caddy's automatic HTTPS](https://caddyserver.com/docs/automatic-https) can manage certificates when DNS and network requirements are met. The database should remain on a private network rather than requiring public access for ordinary website users.

## Moving existing data

The migration must copy existing data, not just create empty tables. Export/restore the PostgreSQL database, preserving users, password hashes, memberships, device mappings, history, approvals, and audit records. PostgreSQL's [backup and restore documentation](https://www.postgresql.org/docs/current/backup-dump.html) describes the available dump tools.

A snapshot taken while the old collector continues writing will not include later rows. Plan a buffered final cutover or replication, verify row counts and permissions, then point application/database settings and DNS at the new host. Coordinate worker shutdown/startup to avoid competing MQTT identities. Users may need to sign in again on a new domain even though their accounts and history are preserved.

For a physical server at home, also account for power backup, internet reliability, router/firewall configuration, and whether the ISP permits inbound access or uses carrier-grade NAT. A domain alone does not make a private home machine publicly reachable.

## Capacity and retention

Raw telemetry grows according to channel count and publishing frequency, even with zero logged-in users:

```text
rows per day = active channels × 86,400 ÷ publishing interval in seconds
```

For example, ten channels sending once every five seconds produce 172,800 rows per day, or approximately 5.18 million rows in 30 days. This is an illustrative workload, not a measurement of the current installation. Actual disk use includes payloads, indexes, logs, and backups and must be measured before choosing a storage plan.

No scheduled telemetry-retention cleanup was found in the reviewed application code. Decide how long to retain raw readings, when to archive or aggregate older data, and how to clean expired authentication records. Automatic retention must not silently remove history the owner expects to keep.
