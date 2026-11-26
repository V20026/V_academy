# V ACADEMY Backend — API v3

Express API for the AI Foundations learning workspace, extending the original V2 authentication and lesson API.

## Requirements

- Node.js 20+
- npm
- A private `.env` file

## Setup

```sh
cd backend
npm install
cp .env.example .env
```

Set a unique `ADMIN_PASSWORD` of at least 16 characters and set `CORS_ORIGINS` to the exact frontend origin. The first admin account is bootstrapped when the server starts if no admin account is present. Never commit `.env`.

```sh
npm test
npm start
```

Health: `GET /health`.

## New API groups

- Public published course: `GET /api/courses/ai-foundations`
- Student placement: `POST /api/placement/results`, `GET /api/placement/results/latest`
- Learning: `GET /api/learning/recommendations`, `GET/PUT /api/learning/stages`, `GET/PUT /api/learning/mastery`
- Final assessment summary: `POST /api/assessments/final`
- Admin course editor: `GET/PUT /api/admin/courses/ai-foundations`, publish/unpublish routes
- Admin-only student and instructor provisioning and aggregate analytics: `/api/admin/students`, `/api/admin/instructors`, `/api/admin/analytics/learning`
- Role model: `student`, `instructor` (draft editing only), `admin` (full control and publishing)

The older category, lesson and progress routes remain for backwards compatibility. See `../docs/API_DOCUMENTATION.md` and `../docs/DATABASE_SCHEMA.md` for full detail.

## Persistence and security notes

This prototype stores SQLite data through `sql.js` file persistence and uses a process-local in-memory rate limiter. Passwords use bcrypt; stored bearer tokens are hashed. CORS uses an exact-origin allow-list. Draft course content is stored separately from the last published snapshot; instructor edits do not immediately affect the learner-facing endpoint. The service still needs production-grade persistence, distributed rate limiting, HTTPS/reverse proxy review, backup/restore testing, monitoring, load testing, penetration testing and a privacy review before public deployment.
