# V ACADEMY Backend 14.2 — V Mail Engine

This package starts the V14.1 API and includes the internal V Mail Engine for verification emails.
The engine owns email templates, provider selection, HTTPS delivery, retry handling, and safe server-side diagnostics.
Actual delivery still requires an HTTPS transactional-email provider (Resend or Brevo); a mail engine cannot independently deliver to Gmail/Outlook without an authorized delivery network.

## Render deployment

- Root Directory: leave blank (repository root)
- Build Command: `npm install`
- Start Command: `npm start`
- Node: 20 or newer

The root `package.json` starts `backend/src/server.js`. Do not set Root Directory to `backend`; the course content folder at repository root is required.

## Render Environment

Keep all existing database/disk and security variables. For email choose ONE provider:

### Resend via HTTPS
- `MAIL_PROVIDER` = `resend`
- `RESEND_API_KEY` = private Resend API key
- `EMAIL_FROM` = exact sender email/address verified in Resend

### Brevo via HTTPS
- `MAIL_PROVIDER` = `brevo`
- `BREVO_API_KEY` = private Brevo API key
- `EMAIL_FROM` = exact sender email/address verified in Brevo

Optional:
- `EMAIL_FROM_NAME` = `V ACADEMY`
- `MAIL_MAX_ATTEMPTS` = `2` (maximum 3)
- `MAIL_TIMEOUT_MS` = `15000`

Do not set `MAIL_PROVIDER=auto` if both provider keys exist and you specifically want Brevo; choose `brevo` explicitly. If using Resend, choose `resend`.

Required existing security values (do not change them during this update):
- `ADMIN_USERNAME` = `ahmad_fallah`
- `ADMIN_PASSWORD` = your private strong password (16+ characters)
- `CERTIFICATE_SIGNING_SECRET` = private random value (32+ characters)
- `EMAIL_CODE_SECRET` = keep the existing private value (32+ characters)
- Keep `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `CF_AI_MODEL` if using V AI.
- Keep the existing `DATA_DIR` and Render persistent disk mount exactly as they are.

CORS: `https://v20026.github.io` is allowed by default. `CORS_ORIGINS` may contain additional exact origins, comma-separated, without URL paths or trailing slashes.

## Important
- Never put API keys/passwords in frontend files or GitHub Pages.
- Keep this backend repository private: it contains private assessment answer keys.
- Do not delete, detach, or change the mount of the Render persistent disk. Back up the data before deployment.
- Resend/Brevo must approve/verify the sender. A test sender may only deliver to verified recipient addresses according to the provider account's restrictions.
- Provider errors are written to Render logs as `[V Mail Engine] Delivery failed`; API secrets are never intentionally logged.
- `/health` should return `status: ok`. Registration and login endpoints continue to use `/api/auth/...`; the legacy `/action` demo server is not used by this package.

## Tests
Run `npm test` from the repository root. The V Mail Engine tests mock HTTPS calls and do not send real email.


## Gmail delivery (Google Apps Script)

The verification-code delivery engine uses the Google Apps Script Web App configured in Render. It does not use Resend or Brevo.

Set these Render environment variables:
- `GMAIL_SCRIPT_URL`: the Apps Script Web App URL ending in `/exec`.
- `GMAIL_SCRIPT_TOKEN`: the exact random secret configured as `SECRET_TOKEN` in Apps Script (at least 32 characters).

Keep `EMAIL_CODE_SECRET`, `CERTIFICATE_SIGNING_SECRET`, admin credentials, `DATA_DIR`, and the existing persistent disk unchanged. Do not put the Apps Script token in frontend files or public repositories. Deploy this backend, then test registration with an email address you control. The Apps Script deployment must execute as your Google account and allow access to Anyone. Google account quotas and anti-abuse restrictions apply.
