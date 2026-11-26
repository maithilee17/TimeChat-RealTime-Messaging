# TimeChat — Deployment & Containerization Guide

This guide describes how to run TimeChat using Docker Compose, understand its production architecture, and perform day-to-day operations.

---

## 1. Architecture Overview

In containerized production mode, TimeChat operates as a unified three-tier modular monolith:

```
[ Browser / Client ]
        │
        │ HTTP & STOMP / WebSocket (Port 8080)
        ▼
┌────────────────────────────────────────────────────────┐
│ Nginx Reverse Proxy (Frontend Container)               │
│                                                        │
│ • Serves compiled React production bundle (HTML/JS/CSS) │
│ • Proxies /api/* to Spring Boot backend                │
│ • Proxies /ws to Spring Boot WebSocket STOMP broker     │
│ • Proxies /actuator/health to Spring Boot health probe  │
└────────────────────────────────────────────────────────┘
        │
        │ Internal Docker Network (timechat-network)
        ▼
┌────────────────────────────────────────────────────────┐
│ Spring Boot 3.5.16 Application (Backend Container)     │
│                                                        │
│ • Stateless JWT authentication with HttpOnly cookies   │
│ • REST API controllers                                 │
│ • STOMP WebSocket broker                               │
│ • Scheduled message delivery worker (SKIP LOCKED)      │
│ • Transactional outbox publisher                       │
└────────────────────────────────────────────────────────┘
        │
        │ JDBC Connection (Port 5432)
        ▼
┌────────────────────────────────────────────────────────┐
│ PostgreSQL 17 (Database Container)                     │
│                                                        │
│ • Schema managed via Flyway migrations (V1 to V5)      │
│ • Row-level & advisory transactional locking           │
│ • Persistent named volume: timechat-prod-postgres      │
└────────────────────────────────────────────────────────┘
```

Only the Nginx frontend gateway port (`8080` by default) is exposed to the host machine. PostgreSQL and the internal Spring Boot Tomcat port (`8080` inside the container) remain private within the bridge network.

---

## 2. Prerequisites

- **Docker Desktop** (version 20+ / Docker Compose v2+) on Windows, macOS, or Linux.
- Windows users should ensure Docker Desktop has WSL2 engine integration enabled.
- Port `8080` available on the host machine (or customize `APP_PORT` in `.env.production`).

---

## 3. Environment Preparation

1. Create your production environment file from the provided template:

   ```powershell
   Copy-Item .env.production.example .env.production
   ```

2. Open `.env.production` and configure your settings:

   | Variable | Default / Description |
   |---|---|
   | `APP_PORT` | `8080` — The host port mapped to the Nginx gateway. |
   | `POSTGRES_DB` | `timechat` — Target PostgreSQL database name. |
   | `POSTGRES_USER` | `timechat` — PostgreSQL username. |
   | `POSTGRES_PASSWORD` | Strong password for PostgreSQL. |
   | `JWT_SECRET` | Cryptographically secure random string (minimum 32 characters). |
   | `JWT_ACCESS_MINUTES` | `480` (8 hours) — Lifetime of the JWT access cookie. |
   | `COOKIE_SECURE` | `false` for local HTTP; set `true` when placed behind HTTPS in production. |
   | `CORS_ALLOWED_ORIGINS` | `http://localhost:8080,http://127.0.0.1:8080,http://localhost` |
   | `SCHEDULER_POLL_MS` | `1000` — Polling interval for due scheduled messages. |
   | `OUTBOX_POLL_MS` | `500` — Polling interval for unpublished outbox events. |

> [!WARNING]
> Never commit `.env.production` or `.env` files to source control. They are strictly ignored by `.gitignore`.

---

## 4. Starting the Application

Build the images and launch the complete stack in detached mode:

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Docker Compose will automatically:
1. Initialize the PostgreSQL 17 container and wait for its health check (`pg_isready`).
2. Build the Spring Boot backend JAR from source and launch it.
3. Automatically execute Flyway migrations V1 through V5 on database startup.
4. Wait for the Spring Boot health probe (`/actuator/health`) to report `UP`.
5. Build the production React static bundle using Vite and launch Nginx.

---

## 5. Accessing the Application

- **Web Application**: Open [http://localhost:8080](http://localhost:8080)
- **Actuator Health Probe**: [http://localhost:8080/actuator/health](http://localhost:8080/actuator/health)
- **REST API Endpoints**: Available under `http://localhost:8080/api/*`
- **Real-Time WebSocket**: STOMP over WebSocket at `ws://localhost:8080/ws`

---

## 6. Operational Commands

### Check Container Status
```powershell
docker compose -f docker-compose.prod.yml ps
```

### Inspect Container Logs
```powershell
# Follow all logs
docker compose -f docker-compose.prod.yml logs -f

# Follow backend logs specifically
docker compose -f docker-compose.prod.yml logs -f backend

# Follow database logs
docker compose -f docker-compose.prod.yml logs -f postgres
```

### Restart Services
```powershell
# Restart the backend service only
docker compose -f docker-compose.prod.yml restart backend

# Restart the entire stack
docker compose -f docker-compose.prod.yml restart
```

### Safe Shutdown (Preserving Data)
```powershell
docker compose -f docker-compose.prod.yml down
```

> [!CAUTION]
> Do NOT pass `-v` or `--volumes` to `docker compose down` unless you intend to permanently delete all database records. Running `docker compose down` without flags safely stops and removes containers while preserving the `timechat-prod-postgres` named volume.

---

## 7. Troubleshooting & Common Issues

### Port 8080 Already in Use
If port `8080` is in use by another application, modify `APP_PORT` in `.env.production`:
```env
APP_PORT=8090
CORS_ALLOWED_ORIGINS=http://localhost:8090,http://127.0.0.1:8090,http://localhost
```
Then restart the stack.

### Docker Engine Connectivity
If Docker commands fail with `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`, ensure Docker Desktop is running and WSL2 is healthy.

### Resetting the Database
To perform a complete factory reset of the containerized production database:
```powershell
docker compose -f docker-compose.prod.yml down -v
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```
