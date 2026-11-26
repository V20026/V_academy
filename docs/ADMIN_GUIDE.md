# Admin Studio Guide

## Sign in

Open `admin.html`. Enter the backend URL, admin username and password. The admin account is bootstrapped once from `ADMIN_USERNAME` and `ADMIN_PASSWORD` at backend startup if no admin account exists. Use a unique password of at least 16 characters. No default production password is supplied.

## Edit course content

1. Sign in with an account whose role is `admin` or `instructor`. An instructor signs in with their phone number; an admin signs in with the configured username. Both use the assigned password.
2. Admin Studio loads the stored `ai-foundations` course document.
3. Edit the structured JSON in the editor. The included lesson outline buttons help locate a lesson in the document.
4. Click **Validate** before saving. The current validator enforces 10 lessons, 3 stages per lesson, 2 activities per lesson, an 82-minute declared total, 8 placement questions, 10 final questions and a glossary of at least 10 terms.
5. Click **Save draft** to save the new version as a draft. Both admins and instructors may save drafts. Saving a draft does not replace the currently published version.
6. Only an `admin` can **Publish** the validated document through the public course endpoint.
7. Only an `admin` can **Unpublish** the course from the public endpoint.

The browser course can run from its bundled offline copy. To load a published API copy, set `apiBaseURL` in root `config.js` to the API base URL and configure CORS for the exact frontend origin.

## Student account provisioning

Registration is closed by default. An admin can provision student accounts in the Admin Studio student form and content-manager (`instructor`) accounts in the Content Team form. Use a unique phone number and a temporary initial password that is delivered securely to the learner. The backend hashes the password; it is not returned in plaintext after account creation.

## Analytics

Admin Studio currently displays aggregate counts for students, placement attempts, completed stages and final-assessment submissions. These are simple operational counts, not detailed learner profiling or an assessment of educational effectiveness.

## Important

The content JSON editor is powerful and should be used by trusted content administrators only. Review scientific accuracy and Persian editing before publishing. Save a backup of the current course document before significant revisions.

## Role boundaries

- `student`: access to learner APIs and personal learning progress only.
- `instructor`: access to the structured course editor and draft saving; cannot publish/unpublish, provision accounts or read admin analytics.
- `admin`: full administrative access, including publication, account provisioning and aggregate analytics.
