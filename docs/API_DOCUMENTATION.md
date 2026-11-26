# API Documentation — V ACADEMY

Base URL is deployment-specific. The local default is `http://localhost:3000`. Send JSON with `Content-Type: application/json`. Authenticated routes use `Authorization: Bearer <token>`.

## Public

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Health and API version. |
| GET | `/api/courses/ai-foundations` | Published course document only. Returns 404 when unpublished. |

## Authentication

| Method | Route | Access | Body / result |
|---|---|---|---|
| POST | `/api/auth/login` | Public, rate-limited | Student/instructor: `{ phone, password }`; admin or instructor via Admin Studio: `{ username, password }` (phone accepted as instructor identifier). Returns token and user summary. |
| POST | `/api/auth/register` | Public, rate-limited; disabled unless configured | Optional self-registration when `ALLOW_REGISTRATION=true`. |
| POST | `/api/auth/logout` | Authenticated | Revokes the current bearer session. |

## Student learning APIs

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/placement/results` | Save an 8-item placement result, level A/B/C and weak concept IDs. |
| GET | `/api/placement/results/latest` | Get the signed-in student's latest placement result. |
| GET | `/api/learning/recommendations` | Return a next-step or review recommendation. |
| GET | `/api/learning/stages` | List this student's stage completion records. |
| PUT | `/api/learning/stages/:lessonId/:stageId` | Update a lesson stage completion record. |
| GET | `/api/learning/mastery` | Get concept mastery records. |
| PUT | `/api/learning/mastery/:conceptId` | Update a concept mastery record. |
| POST | `/api/assessments/final` | Save a final assessment summary. |
| GET | `/api/assessments/final/latest` | Retrieve the signed-in student’s latest final summary. |

The student frontend works locally without an API. Account login is optional. When an API is configured, completed placement, stage, mastery and final-result data can be synchronized. Local browser storage remains the current offline fallback.

## Admin APIs

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/admin/courses/ai-foundations` | Admin/instructor: load draft document plus published version metadata. |
| PUT | `/api/admin/courses/ai-foundations` | Admin/instructor: save a structurally validated draft without replacing the public version. |
| POST | `/api/admin/courses/ai-foundations/publish` | Validate stored course and publish it. |
| POST | `/api/admin/courses/ai-foundations/unpublish` | Remove it from the public course endpoint. |
| POST | `/api/admin/students` | Admin only: provision a student account; password is hashed. |
| POST | `/api/admin/instructors` | Admin only: provision an instructor/content-manager account. |
| POST | `/api/admin/instructors` | Admin only: provision an instructor account; password is hashed. |
| GET | `/api/admin/students` | Admin only: list limited student records (no phone or password hash). |
| GET | `/api/admin/analytics/learning` | Admin only: aggregate counts. |

## Legacy routes retained

The V2 category, lesson and basic progress routes remain available for backward compatibility. They are not the primary API for the new 10-part learning workspace.

## Errors and constraints

- `400`: invalid payload or course structure.
- `401`: missing, expired or invalid bearer token.
- `403`: role or CORS origin not permitted.
- `404`: missing or unpublished resource.
- `409`: duplicate account or conflicting resource.
- `429`: rate limit exceeded.

Course content is capped at 1.5 MB by the course validator; the JSON request body cap is 2 MB. Placement payloads must include exactly 8 answers and a score-consistent level. These assessment endpoints store learner results; they are not a high-stakes exam integrity system. Draft course edits are kept separate from the published JSON snapshot; saving a draft does not change what students receive until an admin publishes it.

## Role permissions

- `student`: learner, placement, stage progress, mastery and final assessment endpoints.
- `instructor`: read/edit the structured course document and save drafts only.
- `admin`: instructor capabilities plus publication/unpublication, student and instructor provisioning, and aggregate analytics.
