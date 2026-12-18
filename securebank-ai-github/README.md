# SecureBank AI

**Intelligent Banking Application with Real-Time SQL Injection Detection, Analysis, and Prevention**

SecureBank AI is a unified dual-pane full-stack application where a customer online banking interface (**Left Panel**) and a real-time Security Operations Center (**Right Panel**) operate simultaneously on the same screen over a shared backend and Socket.IO telemetry stream.

> **Disclaimer**: Educational banking prototype using simulated demo accounts and simulated funds (`₹`). Do not enter real banking credentials or payment data.

---

## Architecture

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, Socket.IO Client.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Socket.IO, Zod validation, Helmet, express-rate-limit, bcryptjs, JWT + HTTP-only cookies.
- **Database (`database/`)**: MySQL 8.0 (`mysql2/promise` prepared statements) with automatic local SQLite (`node:sqlite`) fallback when `DB_DRIVER=auto` and MySQL is not running locally. Every SQL query uses `?` parameter binding.
- **Security Engine (`backend/src/security/`)**:
  - `sqlInjectionDetector.ts`: Multi-signal context-aware SQLi detector covering Tautology, UNION-based, Error-based, Boolean-blind, Time-blind, Comment-based, and Stacked-query injections while avoiding false positives on ordinary English words like `"select"`.
  - `riskScoring.ts`: Deterministic 0–100 evidence-based risk scoring (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
  - `preventionEngine.ts`: Pre-execution Express middleware that blocks malicious requests (`403`), logs sanitized security events, generates alerts, and pushes real-time events via Socket.IO.
  - `queryAnalyzer.ts`: Static scanner inspecting backend TypeScript files for parameterized queries vs unsafe SQL string concatenation.

---

## Setup & Installation

### 1. Environment Configuration
Copy `.env.example` to `backend/.env` (a development `backend/.env` is included):
```bash
cp .env.example backend/.env
```
If using MySQL 8.0 (e.g. via Docker):
```bash
docker compose up -d
```
And set `DB_DRIVER=mysql` (or leave `DB_DRIVER=auto`) and matching `DB_PASSWORD` in `backend/.env`. When MySQL is not running locally, `DB_DRIVER=auto` automatically initializes an embedded SQLite database at `backend/data/securebank_ai.db`.

### 2. Install Dependencies
```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. Run Migrations & Seed Demo Data
```bash
cd backend
npm run migrate
npm run seed
```

### 4. Start Backend & Frontend
Terminal 1 (Backend on port `4000`):
```bash
cd backend
npm run dev
```
Terminal 2 (Frontend on port `5173`):
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Demo Credentials

- **Demo Customer 1**: `aarav_demo` / `Demo@1234` (Account `1002456701`)
- **Demo Customer 2**: `priya_demo` / `Demo@5678` (Account `1002456789`)
- **SOC Administrator** (from `backend/.env`): `soc_admin` / `Admin@Secure2026!`

---

## Running Acceptance Tests

```bash
cd backend
npm test
```
The acceptance test suite exercises customer registration, login, cross-customer isolation, atomic transfers, idempotency replay protection, benign SQL keyword handling, SQLi pre-execution blocking, RBAC enforcement, Attack Simulation Lab, Socket.IO real-time delivery, socket-disconnect resilience, and Query Analyzer verification.
