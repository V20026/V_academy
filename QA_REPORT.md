# V ACADEMY V7.1 — QA Report

## Scope of this update

- The original AI Foundations course content and learning engine from V7 were retained.
- Added a simple local display-name signup gate and a separate homepage.
- Added 12 learner-facing page routes: signup, home, dashboard, course catalog, course details, classroom, activities, progress, glossary, profile, about and help. `index.html` redirects to signup; `learning.html` remains a compatibility redirect to `classroom.html`.
- Reworked public styling to white and sky-blue, with responsive navigation, subtle CSS 3D artwork and reduced-motion support.
- Removed the old large home-reference artwork from the active homepage and package assets. The official V ACADEMY logo remains available in the classroom.
- Added a Persian typewriter presentation for lesson text with a “نمایش کامل متن” control.
- Added direct Telegram links (`https://t.me/V_academy_TL`), a homepage path on standard pages and the V ACADEMY rights notice.

## Course structure

- 10 lessons, 30 ordered stages (Discover / Understand / Apply), and 20 activities remain in the course data.
- 10 concept diagrams remain bundled.
- Declared learning time remains approximately 82 minutes, excluding the 8-question placement assessment.
- The final knowledge check remains 10 questions; the guided project is retained.

## Automated tests actually executed in this update

Command:

```sh
node --test backend/test/*.test.js
```

Result: **33 passed, 0 failed**.

This includes the existing course-structure, stage-order, duration, activity, diagram, assessment, content-equivalence, recommender and security-helper tests, plus new frontend checks for:

- first-visit routing to the signup page,
- a display-name-only registration form with no email/telephone input,
- the presence of 12 separate learner-facing pages,
- homepage, Telegram and rights links across standard pages,
- removal of the old homepage reference image,
- the typewriter feature and Persian stage labels,
- white / sky-blue design tokens.

## Syntax and static checks

- `node --check` passed for frontend JavaScript, backend source and test scripts.
- Relative HTML `href` and `src` references were checked for missing local targets; no missing targets were reported in the HTML-page scan.
- Required literal classroom element IDs were compared against the markup; the one apparent missing ID (`placementStartCourse`) is intentionally created dynamically by the placement-result renderer.
- All **14 HTML routes** checked through the local HTTP server returned `200 OK`.
- The ZIP will be checked with `unzip -t` after packaging.

## Not verified / release blockers

- A full browser visual test and mobile end-to-end interaction test were not completed. A headless Chromium attempt stalled in this runtime; do not interpret static tests as a browser acceptance test.
- The Express backend was not started in this update. Live authentication, persistence, role enforcement, content publishing, CORS, cloud sync and server routes remain unverified.
- Firebase is not connected. The current signup profile and learning progress are browser-local. The display-name-only profile is personalization, not secure authentication and does not provide cross-device access.
- VPN-independent access cannot be guaranteed by a front-end change. It depends on the deployed domain, server reachability, network routing and service configuration. The signup notice is intentionally qualified for this reason.
- No security penetration test, load test, backup/restore drill, accessibility audit, legal/privacy review or production deployment test was run.

## Release assessment

This is an expanded **development release candidate**, not a production-certified platform. The front-end structure and course data passed the automated tests listed above, including static route and asset checks. Before public launch, test the complete signup-to-class flow on actual Android and desktop browsers, verify keyboard and screen-reader navigation, and validate server/network behavior from the intended user locations. Do not collect real student information until authentication, privacy, consent, retention and security controls have been reviewed.


## 2026-11-26 Action API integration update

The signup/login frontend and content admin panel have since been changed to use the action-based API described by the project owner. The older display-name-only signup note above is historical and superseded. Live endpoint testing could not be completed in this environment. See `SERVER_INTEGRATION_README_FA.md` for the current assumptions and supported actions.
