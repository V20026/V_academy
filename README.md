# V ACADEMY V7 — AI Foundations Learning Workspace

A Persian, RTL-first learning environment built on the V6 project assets. The official V ACADEMY logo and original supplied brand images are preserved.

## What is included

- `index.html` — first-visit redirect to the display-name signup page; after signup, learners enter `home.html`.
- `classroom.html`, `learning.css`, `learning-refresh.css`, `learning.js` — responsive learning workspace, placement assessment, 10-part reader, 30 stages, interactive activities, project and final quiz. `learning.html` remains a compatibility redirect.
- `content/ai-foundations/course.json` — canonical structured course content.
- `content/course-data.js` — offline browser copy of the course JSON.
- `config.js` — Action API base URL (`https://vacadmiv1srvrr.onrender.com`) and `/action` endpoint configuration; do not put secrets here.
- `admin.html`, `admin.css`, `admin-actions.js` — content panel for the provided Action API; admins can create categories, lesson folders and Markdown lessons. The legacy `admin.js` and `backend/` REST server are separate and are not the Render Action API.
- `backend/` — existing authentication foundation upgraded with course, placement, progress, mastery, final assessment and admin content APIs.
- `docs/` — course map, editorial guidelines, API/database reference, administrator guide and deployment notes.
- `QA_REPORT.md` — tests actually run and known limitations.

## Run the frontend

From the project root, run a local web server:

```sh
python -m http.server 8000
```

Open `http://localhost:8000/` to start at the signup page. After account registration or login succeeds, the learner is sent to `home.html`. The class workspace is at `classroom.html` (or its compatibility redirect `learning.html`). The frontend uses local browser storage and can run without the backend.

## Run the backend

See `backend/README.md`. Requires Node.js 20+, `npm install`, a private `.env` file and a strong `ADMIN_PASSWORD` (16+ characters). Configure the exact local frontend origin in `CORS_ORIGINS`.

To retrieve a course version published from Admin Studio, set `apiBaseURL` in `config.js` to the public API base URL (no trailing slash is required). Otherwise, the bundled course JSON is used. No secrets belong in `config.js`.

## Learning design

The active course contains exactly 10 parts, 3 stages per part (30 stages total), 2 activities per part, 10 concept diagrams, an 8-question placement test, a 10-question final knowledge check and a guided project. Roles are `student`, `instructor` (draft editing) and `admin` (full management and publication). The displayed total time is approximately 82 minutes of learning and interaction; the placement assessment is estimated separately at 6–8 minutes. Timing is an estimate, not a forced timer.

## Storage and privacy

The profile is stored locally; progress remains local. The updated signup/login screen uses the configured action-based API for user authentication, and lesson content can be requested from the server. The API contract for user actions is assumed to use `username`, `password`, and return `user_hash`; verify this against the backend. Authenticated progress synchronization is not implemented in the action-based API integration. Real learner data should not be used before a privacy, consent, retention, deletion, backup and deployment review.

## Release status

This is a substantially expanded development build, not a production-certified service. The backend uses `sql.js` file persistence and process-local rate limiting; deployment hardening, HTTPS/proxy configuration, multi-device conflict resolution, penetration testing, load testing, backup/restore drills and legal/privacy review remain operator responsibilities. See `QA_REPORT.md` for exact verification status.


## V7.1 interface refresh

The public entry is `index.html` -> `signup.html`. Signup/login uses the external action API and stores username/display name locally, while the user_hash is held in sessionStorage. Existing learning progress remains in `vacademy.learning.v3` and is not removed.

Separate user-facing pages: `signup.html`, `home.html`, `dashboard.html`, `courses.html`, `course.html`, `classroom.html`, `activities.html`, `progress.html`, `glossary.html`, `profile.html`, `about.html`, and `help.html`. `learning.html` remains a compatibility redirect to `classroom.html`.

The classroom retains the original V7 AI Foundations course, interactive practice, placement, final assessment and progress engine. Lesson text now has an optional typewriter presentation with a skip control. The visual system is white and sky blue with CSS-based decorative 3D elements and responsive navigation. The large reference hero image is not used by the new public homepage.

The Telegram channel is linked directly to https://t.me/V_academy_TL. All standard portal pages include a footer home link and the intellectual/property rights notice.

### Important behavior notes

- The registration page's VPN note is deliberately qualified: whether access works without a VPN depends on the actual server, network routing and domain availability; the front end cannot guarantee this.
- The profile is local-only. A display name alone is not authentication and must not be treated as a secure identity.
- Firebase is removed from the frontend configuration. Action API login/registration and content actions are implemented but not live-tested; authenticated progress sync is not supported by the supplied action contract.
- Use an HTTP server (not `file://`) as explained above. The app is not production-certified; review `QA_REPORT.md`.


The updated signup page now uses username/password action-based authentication and requires a user_hash from the server. Hashes are kept in sessionStorage, not the long-term profile. Access without a VPN depends on the deployed server and network route; the frontend cannot guarantee it. See SERVER_INTEGRATION_README_FA.md for integration notes and remaining API assumptions.
