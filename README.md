# TimeChat

**Talk now. Deliver later.**

TimeChat is a full-stack, one-to-one messaging application that combines real-time chat with reliable scheduled message delivery. Users can send messages instantly or schedule them for a future date and time, even if they are logged out when the message becomes due.

Built with Java, Spring Boot, React and PostgreSQL, TimeChat uses WebSocket/STOMP for live updates and a database-backed scheduler for durable delivery.

## Features

- **Authentication:** Registration, login, BCrypt password hashing, JWT authentication through HttpOnly cookies, CSRF protection and revocable login sessions.
- **Real-time messaging:** User search, one-to-one conversations, typing indicators, unread counts and live conversation previews.
- **Message history:** Persistent chat history, cursor-based pagination, message deduplication and reconnection handling.
- **Scheduled messaging:** Create, edit, cancel and retry scheduled messages; search, filter and sort the scheduled-message dashboard.
- **Timezone-aware delivery:** UTC-based delivery instants, IANA timezones and daylight saving time validation.
- **Reliable processing:** Database row locking, processing leases, bounded retries, idempotent message creation and a transactional outbox.
- **Responsive interface:** Desktop and mobile layouts, accessible forms and keyboard-friendly dialogs.
- **Reproducible setup:** Full-stack Docker Compose, Nginx reverse proxy and automated build/test workflow configuration.

## Screenshots

### Login

![TimeChat sign-in page](docs/screenshots/login-page.png)

### Real-time chat and scheduled message delivery

![Desktop chat showing a received scheduled message with a scheduled-origin icon](docs/screenshots/desktop-chat.png)

### Schedule a message

<p align="center">
  <img src="docs/screenshots/schedule-message-dialog.png" alt="Schedule dialog with future delivery time and timezone confirmation" width="480">
</p>

### Scheduled-message lifecycle

The sender schedules a reminder for 7:16 PM. It appears in the upcoming queue, changes to **Sent** after processing, and appears in the recipient's conversation at 7:16 PM with a scheduled-message indicator.

**Before delivery — Upcoming**

![Scheduled message awaiting delivery, with edit and cancel actions](docs/screenshots/scheduled-message-upcoming.png)

**After delivery — Sent**

![Scheduled dashboard showing the successfully processed message](docs/screenshots/scheduled-message-sent.png)

### Mobile interface

<p align="center">
  <img src="docs/screenshots/mobile-chat.png" alt="Responsive TimeChat mobile conversation in browser device emulation" width="320">
</p>

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, JavaScript, Axios, CSS |
| Backend | Java 21, Spring Boot, Spring Security, Spring Data JPA, Hibernate |
| Real-time communication | WebSocket, STOMP |
| Database | PostgreSQL 17, Flyway |
| Authentication | JWT, BCrypt, HttpOnly cookies, server-managed sessions |
| Testing | JUnit, Mockito, Testcontainers, JaCoCo, Vitest, React Testing Library, Playwright |
| Code quality | Spotless, ESLint, Prettier |
| Infrastructure | Maven, Docker, Docker Compose, Nginx, GitHub Actions |

## System Architecture

```mermaid
flowchart TD
    Browser[Browser] -->|HTTP / WebSocket| Gateway[Nginx gateway]
    subgraph Docker[Docker Compose]
        Gateway -->|Static assets| React[React SPA]
        Gateway -->|REST /api| API[Spring Boot REST API]
        Gateway -->|WebSocket /ws| WS[STOMP messaging]
        API --> Services[Application services]
        Services --> DB[(PostgreSQL 17)]
        Worker[Scheduled worker] --> DB
        Publisher[Outbox publisher] --> DB
        Publisher --> WS
        DB --- Volume[(Persistent volume)]
    end
```

The backend is a modular monolith. PostgreSQL stores authoritative application state; REST retrieves and modifies that state, while WebSocket/STOMP provides live notifications. Nginx serves the compiled React application and proxies requests to the backend through the same origin.

### How scheduled delivery works

1. The sender selects a recipient, message and future delivery time. The backend stores the schedule in PostgreSQL.
2. A background worker polls for due schedules and claims eligible rows using `FOR UPDATE SKIP LOCKED` and a processing lease.
3. The delivery processor persists the chat message, records an outbox event and marks the schedule as `SENT` within a transaction.
4. A unique source-schedule reference protects against duplicate persisted messages. Expired leases and bounded retries support recovery from interrupted processing.
5. The outbox publisher attempts to publish the event to connected clients. Offline recipients can retrieve the persisted message from history when they return.

```mermaid
stateDiagram-v2
    [*] --> SCHEDULED
    SCHEDULED --> PROCESSING: Due and claimed
    SCHEDULED --> CANCELLED: Cancel
    PROCESSING --> SENT: Successful transaction
    PROCESSING --> SCHEDULED: Retry or lease recovery
    PROCESSING --> FAILED: Attempts exhausted
    FAILED --> SCHEDULED: Manual retry
```

`SENT` represents successful backend message creation, not a recipient read receipt. The outbox supports retryable event publication; it does not guarantee exactly-once WebSocket delivery. The client reconciles persisted state after reconnecting.

## Getting Started

### Prerequisites

- Docker Desktop (Windows/macOS) or Docker Engine with the Docker Compose plugin (Linux).
- Git, if cloning the repository.

No separate Java, Maven, Node.js or PostgreSQL installation is required for the Docker-based setup.

### 1. Prepare the environment

Clone or download the repository and open a terminal in the TimeChat root directory. Create the local environment file **only if it does not already exist**.

**Windows PowerShell**

```powershell
if (!(Test-Path .env.production)) {
    Copy-Item .env.production.example .env.production
}
```

**Linux / macOS**

```bash
test -f .env.production || cp .env.production.example .env.production
```

Open `.env.production` and replace the placeholder `POSTGRES_PASSWORD` and `JWT_SECRET` with strong, randomly generated values (JWT secret: at least 32 characters). Keep the file private. For local HTTP use, leave `COOKIE_SECURE=false` and keep the configured origins aligned with the application URL.

### 2. Start the application

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

### 3. Verify and open TimeChat

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production ps
```

Wait for the services to become healthy, then open:

- Application: [http://localhost:8080](http://localhost:8080)
- Backend health: [http://localhost:8080/actuator/health](http://localhost:8080/actuator/health)

The URLs assume the default `APP_PORT=8080`.

### 4. Try the application

Register two different accounts using a normal browser window and an incognito window (or separate browser profiles). Search for the other user, start a conversation and send a message. Schedule a second message for a near-future time, then observe the scheduled dashboard and recipient's conversation.

To test offline sender delivery, log out of the sending account after creating a schedule while keeping the backend running.

### 5. Stop the application

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production down
```

The PostgreSQL volume retains users, messages and schedules. Do not add `-v` unless you intend to delete stored data.

> **Existing database:** PostgreSQL initializes its role password when the data volume is first created. Changing `POSTGRES_PASSWORD` later does not automatically update that role. Keep the existing credentials or deliberately synchronize the role password before restarting; do not delete the volume to fix an authentication error.

For native development, troubleshooting and detailed commands, see [Deployment Guide](docs/DEPLOYMENT.md) and [Development Guide](docs/DEVELOPMENT.md).

## Testing and Quality

The Phase 6E full-stack verification established the following baseline:

| Test category | Passing tests |
| --- | ---: |
| Backend unit and integration tests | 60 |
| Frontend unit and component tests | 79 |
| Functional browser E2E tests | 21 |
| **Total** | **160** |

| Quality metric | Reported baseline |
| --- | ---: |
| Backend line coverage (JaCoCo) | 86.08% |
| Frontend line coverage (Vitest) | 77.08% |

Additional Phase 7 smoke and persistence tests exercise the Dockerized application, including backend restart and full-stack restart. They are not included in the 160-test baseline.

### Run checks locally

With Java 21, Maven and Docker available for backend integration tests, run from `backend/`:

```bash
mvn spotless:check
mvn test
mvn package -DskipTests
```

With a compatible Node.js installation, run from `frontend/`:

```bash
npm ci
npm run lint
npm run format:check
npm run test:coverage
npm run build
```

Browser tests require the appropriate isolated full-stack environment. Follow the [Testing Guide](docs/TESTING.md) for Playwright setup and execution and the [Development Guide](docs/DEVELOPMENT.md) for the Maven Docker alternative.

A GitHub Actions CI workflow is configured to run backend and frontend checks on repository changes. Remote execution results are available in GitHub Actions after publication.

## Project Structure

```text
TimeChat/
├── backend/                  # Spring Boot application, migrations and tests
├── frontend/                 # React application, styles and browser tests
├── docs/                     # Development, testing and deployment guides
│   └── screenshots/          # Application screenshots
├── .github/workflows/ci.yml    # Continuous integration workflow
├── docker-compose.yml         # Local development database
├── docker-compose.prod.yml    # Complete containerized application
├── .env.example               # Development environment template
├── .env.production.example    # Docker environment template
└── README.md
```

## Scope and Limitations

TimeChat is a software engineering portfolio project focused on one-to-one messaging and durable scheduling. It uses Spring's in-process STOMP broker with a single backend instance. It does not implement group chats, attachments, end-to-end encryption or recipient read receipts.

Scheduled delivery is independent of browser sessions, but the backend and database must be available for on-time processing. Overdue schedules can be processed when the service resumes. The local Docker setup is intended for demonstration, not public internet exposure; a public deployment would require HTTPS and appropriate production security configuration.
