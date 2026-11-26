# Database Schema — V ACADEMY

The current development backend uses `sql.js` and persists a SQLite database file under the configured `DATA_DIR`. Tables are created idempotently by `backend/src/db.js`.

| Table | Purpose | Important fields |
|---|---|---|
| `users` | Student and admin accounts | `id`, `name`, unique `phone`, `password_hash`, `role` (`student`, `instructor`, `admin`), `created_at` |
| `sessions` | Bearer sessions | `user_id`, unique `token_hash`, `expires_at`, `created_at` |
| `categories` | Legacy course categories | `slug`, `title`, `created_at` |
| `lessons` | Legacy Markdown lessons | `slug`, `category_slug`, `title`, `content_md`, `status` |
| `progress` | Legacy lesson progress | `user_id`, `lesson_slug`, `completed`, `attempts`, `updated_at` |
| `course_documents` | Structured AI Foundations content and release state | `course_id`, `title`, `status`, `content_json`, `version`, `published_content_json`, `published_version`, `updated_at`, `updated_by` |
| `placement_results` | Placement assessment history | `user_id`, `quiz_version`, `score`, `total`, `level`, `answers_json`, `weak_concepts_json`, `completed_at` |
| `stage_progress` | Three-stage completion records | `user_id`, `lesson_id`, `stage_id`, `completed`, `updated_at` |
| `concept_mastery` | Lightweight mastery estimate | `user_id`, `concept_id`, `score`, `attempts`, `correct`, `updated_at` |
| `final_assessments` | Final quiz summaries | `user_id`, `score`, `total`, `percent`, `project_type`, `submitted_at` |
| `admin_audit` | Important admin actions | `user_id`, `action`, `target`, `created_at` |

## Data handling

Passwords are stored as bcrypt hashes. Bearer tokens are stored as SHA-256 hashes, not raw tokens. Admin analytics returns aggregate counts. The student list endpoint omits phone numbers and credential hashes.

## Deployment limitations

`sql.js` is suitable for a small development prototype, not a high-write or multi-instance production system. Persistence currently rewrites the SQLite file on writes. The process-local rate limiter does not coordinate across instances. Before public production use, plan a tested migration to PostgreSQL (or an appropriately managed SQLite deployment), backup/restore procedures, durable session and rate-limit strategy, monitoring, HTTPS/reverse-proxy configuration, retention/deletion policy and concurrency testing.

## Course publication snapshots

`course_documents.content_json` and `version` hold the editable draft. `published_content_json` and `published_version` hold the last administrator-approved public snapshot. Saving a draft does not change the public endpoint; publishing copies the validated draft into the published snapshot. Unpublishing clears the public snapshot. Startup migration adds these snapshot columns to older V2/V3 databases and preserves the prior published document.
