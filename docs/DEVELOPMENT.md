# TimeChat — Developer Guide & Tooling Documentation

This document describes the code quality, formatting, linting, testing, and Docker workflows available in the TimeChat repository.

---

## 1. Backend Tooling (Java 21 / Spring Boot)

### Java Code Formatting (Spotless)
TimeChat uses the **Spotless Maven Plugin** (`spotless-maven-plugin` v2.44.2) with **Google Java Format** (`1.25.2`) to maintain clean, readable, and consistent code formatting across all backend source and test files.

#### Commands (Native Maven)
```bash
# Verify formatting across src/main/java and src/test/java
mvn spotless:check

# Automatically format all Java source files
mvn spotless:apply
```

#### Commands (Isolated Docker Workflow)
When local host Maven is unavailable or unconfigured, use the verified Docker Maven container:
```bash
# Verify formatting
docker run --rm -v "timechat-maven-cache:/root/.m2" -v "${PWD}/backend:/workspace" -w /workspace maven:3.9.11-eclipse-temurin-21 mvn spotless:check

# Apply formatting
docker run --rm -v "timechat-maven-cache:/root/.m2" -v "${PWD}/backend:/workspace" -w /workspace maven:3.9.11-eclipse-temurin-21 mvn spotless:apply

# Compile and verify tests
docker run --rm -v "timechat-maven-cache:/root/.m2" -v "${PWD}/backend:/workspace" -w /workspace maven:3.9.11-eclipse-temurin-21 mvn test-compile
```

---

## 2. Frontend Tooling (React / Vite)

All frontend commands should be executed from the `frontend/` directory.

### Linting (ESLint 9)
Configured in `frontend/eslint.config.js` using modern flat config with `eslint-plugin-react-hooks` and global environment definitions for Browser, Node.js, and Vitest/Playwright test runners.

```bash
cd frontend

# Run lint checks on src/ and e2e/
npm run lint

# Automatically fix fixable lint issues
npm run lint:fix
```

### Code Formatting (Prettier)
Configured in `frontend/.prettierrc.json` and `frontend/.prettierignore` (enforcing single quotes, no semicolons, 2-space indentation, and clean 100-character print width).

```bash
cd frontend

# Verify formatting
npm run format:check

# Automatically format all source files
npm run format
```

### Unit & Component Testing (Vitest)
```bash
cd frontend

# Run all unit and component tests
npm run test

# Run tests with V8 coverage report
npm run test:coverage
```

### Production Build
```bash
cd frontend

# Run production build (Vite bundle)
npm run build
```

---

## 3. End-to-End & Browser Verification (Playwright)

### Prerequisites
1. Ensure the PostgreSQL 17 test container is active:
   ```bash
   docker start timechat-e2e-postgres
   ```
2. Start the backend daemon on port `8081`:
   ```bash
   java -Dspring.datasource.url=jdbc:postgresql://127.0.0.1:5434/timechat_e2e -Dserver.port=8081 -jar backend/target/timechat-backend-0.1.0.jar
   ```
3. Start the Vite development server on port `5174`:
   ```bash
   cd frontend
   npx vite --port 5174 --host 127.0.0.1
   ```

### Running Tests
```bash
cd frontend

# Run all Playwright E2E specifications
npx playwright test

# Run specific functional suites
npx playwright test e2e/01-auth.spec.js e2e/02-messaging.spec.js e2e/03-scheduled-messages.spec.js

# Run accessibility and responsive layout tests
npx playwright test e2e/06-accessibility-responsive.spec.js

# Capture Phase 6D portfolio screenshots
npx playwright test e2e/capture-phase6d-screenshots.spec.js
```

---

## 4. Accessibility & Responsive Design Guidelines

1. **WAI-ARIA Compliance**:
   - Filter pills use `role="tab"` and `role="tablist"` with full arrow key navigation (`ArrowRight`, `ArrowLeft`, `Home`, `End`) and roving `tabIndex`.
   - Category summary cards provide `aria-pressed` states.
   - Modals provide focus trapping, visible focus outlines, `Escape` key closing, and focus restoration to the triggering element.
2. **Responsive Breakpoints**:
   - Mobile: 360px – 480px (stacked layout, bottom navigation rail).
   - Tablet: 768px – 1024px (responsive conversation sidebar).
   - Desktop: 1440px+ (fluid 3-pane layout).
3. **Motion Preferences**:
   - `prefers-reduced-motion: reduce` media query is enforced globally.
