# Developer Handoff — V ACADEMY V7

## Mission

Continue the V ACADEMY AI Foundations learning workspace from this ZIP. The current release candidate includes the official brand assets, a Persian RTL learning frontend, a structured 10-part course, local-first progress, optional account synchronization, an Express backend and Admin Studio.

## Implemented in this package

- AI Foundations: exactly 10 parts, 30 stages (Discover / Understand / Apply), 20 activities, an 8-question placement assessment, a 10-question final assessment and two guided project choices.
- Declared active learning time: 82 minutes; placement quiz is estimated separately at 6–8 minutes.
- Canonical course JSON and generated browser fallback are checked for equivalence by a test.
- Learner workspace includes lesson navigation, progress, concept review, glossary, project form and final summary.
- Optional student login can upload local records and hydrate placement, stage completion, concept mastery and final assessment summary from the server.
- Admin Studio includes course JSON editing, validation, draft/publish/unpublish, student provisioning and aggregate counts.
- Other course paths remain Coming Soon.

## Important limitations

- Do not describe the current backend as production-ready. It uses `sql.js` file persistence and process-local in-memory rate limiting.
- npm dependency installation and live API route testing have not been completed in the current environment.
- Browser automation did not complete in the packaging environment. Static HTTP and HTML/resource checks were completed, but visual/browser E2E is still required.
- The full text fields of the final project are kept locally; only the project type and final quiz summary are synchronized.
- This is a formative learning product. Placement and final assessment answers are included in the client course payload and are not a secure high-stakes examination or accredited certification mechanism.
- Account recovery, production hosting, data retention/deletion policy, privacy notice and age-specific legal review require owner decisions before public deployment.

## Recommended next steps

1. Install dependencies in a network-enabled development environment and run `npm test` plus API integration tests.
2. Run desktop and Android-browser E2E tests for placement, stage activities, progress restore, project completion, student sync and Admin Studio.
3. Have a subject-matter reviewer check scientific accuracy, Persian terminology and educational depth across all 30 stages.
4. Review accessibility: keyboard flow, screen reader announcements, contrast, zoom and reduced motion.
5. Decide hosting, production API origin, account recovery, privacy/consent, data retention, export/deletion and backup requirements.
6. Migrate to a database and rate-limit architecture appropriate for expected concurrency before public production use.

## Useful commands

```sh
cd backend
npm install
npm test
npm start
```

Frontend local-only mode:

```sh
python -m http.server 8000
```

Open `/` or `/learning.html`. Keep `.env`, database files, backups and credentials private. Never place admin secrets in `config.js`.
