# TimeChat — Automated Testing & Verification Guide

This document describes the comprehensive testing infrastructure, test suites, execution procedures, and coverage reports for the TimeChat application.

---

## 1. Testing Strategy Overview

TimeChat employs a multi-tiered test pyramid ensuring end-to-end correctness, data integrity, and real-time responsiveness without introducing architectural complexity:

```
          / \
         /   \        Browser End-to-End Tests (Playwright)
        / E2E \       16 tests: Auth, Messaging, Scheduling, Timezones, A11y
       /-------\
      / Concurr \     Concurrency & Failure Recovery Tests (Testcontainers PG 17)
     / & Flyway  \    FOR UPDATE SKIP LOCKED, Idempotency, Migration compatibility
    /-------------\
   /  Integration  \  Spring Boot & STOMP Integration Tests (H2 & Testcontainers PG 17)
  /-----------------\ Real WebSocket handshakes, Session security, Worker leases
 /    Unit Tests     \ Vitest & JUnit 5 Unit Tests
/---------------------\ Timezone calculations, Repositories, Reducers, Hooks
```

---

## 2. Test Execution Quick Reference

| Test Suite | Framework | Scope | Command |
| :--- | :--- | :--- | :--- |
| **Backend Unit & Integration** | JUnit 5, Spring Boot Test, Testcontainers | 59 tests | `docker run --rm -v "${PWD}/backend:/workspace" -v timechat-maven-cache:/root/.m2 -v //var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true -w /workspace maven:3.9.11-eclipse-temurin-21 mvn test jacoco:report` |
| **Frontend Unit & Component** | Vitest, React Testing Library, jsdom | 56 tests | `cd frontend && npm run test:coverage` |
| **Browser End-to-End (E2E)** | Playwright (Chromium) | 16 tests | `cd frontend && npm run test:e2e` |

---

## 3. Backend Testing Suite

### 3.1 Test Categories & Classes

The backend test suite consists of **59 automated tests** across 12 test classes:

1. **API & Authentication Sessions**:
   - `AuthenticationSessionIntegrationTest`: Cookie-based HttpOnly JWT sessions, multi-device tracking, session revocation.
   - `ConversationIntegrationTest`: Conversation CRUD, member authorization, unread counts.
2. **Scheduled Messaging Core**:
   - `PostgresScheduledWorkerIntegrationTest`: Worker lease claiming, expired lease recovery, retry limit enforcement, transaction isolation.
   - `ScheduledDeliveryProcessorTest`: UTC instant conversion, outbox event generation, idempotent delivery.
   - `ScheduledMessageServiceTest`: Timezone-aware updates, DST validation, fall-back ambiguous instant resolution.
3. **Outbox & Real-Time Event Dispatch**:
   - `PostgresOutboxPublisherIntegrationTest`: Polling, publishing to STOMP broker, exponential retry backoff, terminal failure state handling.
4. **Real WebSocket & STOMP Integration (`WebSocketIntegrationTest.java`)**:
   - Real connection with valid JWT cookie.
   - Rejection of unauthenticated WebSocket connections.
   - STOMP authorization for `/topic/conversations/{id}`.
   - Prevention of unauthorized eavesdropping.
   - Ephemeral typing indicator delivery.
   - End-to-end socket message sending -> outbox publication -> user inbox queue.
5. **PostgreSQL Concurrency (`PostgresConcurrencyIntegrationTest.java`)**:
   - High-contention atomic claims with 8 concurrent worker threads claiming 20 messages simultaneously; verifies zero duplicate deliveries.
   - High-contention manual retries; 6 concurrent threads retry same failed message; exactly 1 succeeds, 5 receive `409 Conflict`.
   - Concurrent conversation creation; 8 concurrent threads attempt conversation creation between the same user pair; unique constraint caught and handled idempotently with exactly 1 conversation created.
6. **Flyway Migration Compatibility (`FlywayMigrationIntegrationTest.java`)**:
   - Clean database migration from empty schema applying all migrations (V1 to V5).
   - Incremental migration from V4 to V5 verifying existing message data and requested timezone preservation.

### 3.2 Backend Code Coverage (JaCoCo)

JaCoCo coverage report is automatically generated upon running `mvn test jacoco:report`:
- **Report Location**: `backend/target/site/jacoco/index.html`
- **Line Coverage**: **87.47%** (628 / 718 lines covered)
- **Instruction Coverage**: **85.45%** (3,760 / 4,400 instructions covered)
- **Branch Coverage**: **65.27%** (171 / 262 branches covered)

---

## 4. Frontend Testing Suite

### 4.1 Component & Hook Tests (Vitest)

The frontend test suite contains **56 automated tests** across 11 test files:
- `timezone.test.js`: IANA timezone conversions, UTC instant normalization, Spring forward gap and fall back overlap resolution.
- `useConversationHistory.test.jsx`: Keystroke debouncing, cache invalidation, pagination cursor tracking.
- `useConversationInbox.test.jsx`: WebSocket inbox subscription, real-time unread badge increments, sound/visual toast triggers.
- `useTypingIndicator.test.jsx`: Multi-user typing throttle and automatic timeout expiration.
- `useScheduledMessages.test.jsx`: Filter tab transitions, search debouncing, optimistic state updates.
- `AuthContext.test.jsx`: Session bootstrap from `/api/auth/me`, logout cookie cleanup, BroadcastChannel notification.
- `ScheduleDialog.test.jsx`: Presets (+15m, +1h, Tomorrow 9 AM), past delivery time rejection, fall-back radio selection.
- `NewConversationModal.test.jsx`: Debounced user search, existing conversation redirect.
- `ScheduledPage.test.jsx`: Status pill filtering, summary counter cards, retry modal interaction.
- `ChatPage.test.jsx`: Feed autoscroll, message bubbles, offline reconnection banners.
- `AuthPage.test.jsx`: Form validation, password visibility toggle, error alert presentation.

### 4.2 Frontend Code Coverage (Vitest / v8)

Run coverage via `npm run test:coverage`:
- **Statement Coverage**: **73.06%**
- **Line Coverage**: **76.67%**
- **Function Coverage**: **69.76%**
- **Branch Coverage**: **60.27%**

---

## 5. End-to-End Testing (Playwright)

### 5.1 Architecture & Setup

Playwright tests run against a dedicated isolated environment:
- **Database**: PostgreSQL 17 on port 5434 (`timechat_e2e`).
- **Backend**: Spring Boot server on port 8081 (`server.port=8081`).
- **Frontend**: Vite dev server on port 5174 (`--port 5174 --host 127.0.0.1`).
- **Browser Runner**: Playwright Chromium (v1255).

### 5.2 Playwright Test Specifications

All **16 E2E tests** pass with 100% reliability:

| Spec File | Test Case | Description |
| :--- | :--- | :--- |
| `01-auth.spec.js` | Valid registration | Registers new user, verifies cookie and redirect to `/chat`. |
| `01-auth.spec.js` | Short password validation | Rejects < 8 character passwords with client validation. |
| `01-auth.spec.js` | Login with credentials | Logs in registered user and accesses authenticated session. |
| `01-auth.spec.js` | Invalid credentials | Displays error banner when given incorrect password. |
| `01-auth.spec.js` | Isolated contexts | Verifies two distinct browser contexts maintain separate sessions. |
| `01-auth.spec.js` | Multi-tab logout sync | Logging out in Tab A broadcasts across tabs and redirects Tab B. |
| `02-messaging.spec.js` | Real-time chat & typing | Two browser contexts exchange instant messages and typing indicators without page reload. |
| `02-messaging.spec.js` | Duplicate prevention | Attempting new chat with existing contact opens existing thread. |
| `03-scheduled-messages.spec.js` | Full scheduling lifecycle | Schedule via preset (+1h), verify recipient cannot see early, edit content, and cancel with status transition to CANCELLED. |
| `03-scheduled-messages.spec.js` | Status filter tabs | Filters messages by Upcoming, Sent, Failed, and All. |
| `04-timezones.spec.js` | Timezone badge & IANA | User in `Asia/Kolkata` registers, verifies timezone badge preservation in schedule dialog. |
| `04-timezones.spec.js` | Past time validation | Schedule dialog rejects dates in the past. |
| `05-reconnection.spec.js` | Network drop & recovery | Context goes offline via `setOffline(true)`, UI shows Offline badge; restored via `setOffline(false)`, reconnects to Connected. |
| `06-accessibility-responsive.spec.js` | Escape key closes modals | Pressing Escape closes open modal dialogs. |
| `06-accessibility-responsive.spec.js` | ARIA landmarks | Verifies `nav[aria-label="Primary"]` with Chats, Scheduled, Profile. |
| `06-accessibility-responsive.spec.js` | Mobile viewport | Verifies responsive layout on mobile (375x667). |

---

## 6. Performance Benchmarks

Measured under local environment on Spring Boot 3.5.16 + PostgreSQL 17:

### REST API Latency (20 consecutive requests per endpoint)

| Endpoint | Min Latency | Median Latency | 95th Percentile |
| :--- | :--- | :--- | :--- |
| `GET /api/auth/me` | 2.55 ms | 3.56 ms | 6.08 ms |
| `GET /api/conversations` | 2.77 ms | 3.33 ms | 4.59 ms |
| `GET /api/scheduled-messages` | 4.08 ms | 5.83 ms | 9.81 ms |
| `GET /api/scheduled-messages/summary` | 2.46 ms | 2.99 ms | 4.02 ms |

### Scheduled Delivery Lag

- **Target Scheduled Instant**: `2026-11-26T06:56:19.767Z`
- **Actual Delivered Instant**: `2026-11-26T06:56:19.915Z`
- **Delivery Lag**: **148 ms** (well within sub-second precision requirement)
