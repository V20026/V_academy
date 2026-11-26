# V ACADEMY V7 — Implementation Status and Remaining Work

Status meanings:
- **Implemented:** code/content exists in this ZIP.
- **Verified:** a test or repeatable check was actually executed.
- **Pending:** work or independent verification remains.

## P0 — Core learning experience

- [x] Preserve the supplied official logo and original visual assets.
- [x] Build a dedicated responsive Persian RTL learning workspace.
- [x] Create exactly 10 AI Foundations parts and exactly 3 stages per part (30 total).
- [x] Add 20 purposeful lesson activities with explanatory feedback.
- [x] Add an 8-question placement test with concept-specific weak areas and non-blocking A/B/C guidance.
- [x] Add a 10-question final assessment and two guided project choices.
- [x] Add local progress persistence, progress export and reset.
- [x] Keep non-AI learning paths visibly Coming Soon.
- [x] Add course schema validation and synchronized canonical JSON/browser course copies.

## P1 — Backend and content management

- [x] Extend the existing backend tables and APIs for course content, placement, stage progress, concept mastery and final assessment summaries.
- [x] Add optional student-side upload and restore for placement, stage progress, concept mastery and final assessment summary.
- [x] Add adaptive recommendation endpoint based on transparent, configurable rules.
- [x] Add Admin Studio with draft/publish/unpublish and course structure validation.
- [x] Add admin-managed student provisioning and aggregate learning counts.
- [ ] Run live route integration tests after npm dependencies can be installed.
- [ ] Exercise cloud sync and conflict/merge cases against a live backend.
- [ ] Add version-aware migration policy for future course content changes.

## P2 — Quality and release readiness

- [x] Node syntax checks for all project JavaScript files.
- [x] 20 built-in Node unit tests pass in the packaged workspace.
- [x] Verify 10 lessons, 30 stages, 20 activities, 82 minutes, 8 placement questions and 10 final questions.
- [x] Verify generated browser course data matches the canonical JSON.
- [x] Verify relative HTML resource paths and duplicate IDs in the main pages.
- [x] Verify static HTTP responses for primary pages, scripts, styles and official assets.
- [ ] Complete browser E2E, including mobile viewport testing.
- [ ] Complete assistive-technology and accessibility review.
- [ ] Complete independent scientific/content review and source bibliography.
- [ ] Perform dependency audit, load/concurrency testing and penetration testing.

## P3 — Production operations

- [ ] Choose hosting provider, production domains and exact CORS origins.
- [ ] Add HTTPS, reverse-proxy configuration, secrets management and monitoring.
- [ ] Replace or formally validate the current `sql.js` persistence and process-local rate limiter for production load.
- [ ] Complete backup/restore drill and disaster-recovery notes.
- [ ] Publish privacy notice and set consent, retention, deletion, export and incident-handling processes.
- [ ] Decide account recovery and operational support processes.

## Remaining product-owner decisions

- Target age range and any age-specific access policy.
- Hosting provider and production API/frontend domains.
- Account recovery channel/provider.
- Privacy notice owner, data retention period and deletion/export process.
- Independent course reviewer and preferred source/reference style.

See `QA_REPORT.md` for the exact checks and limitations of this package.
