# Deployment Notes

## Frontend-only local mode

A static server is enough for the offline learner experience:

```sh
python -m http.server 8000
```

Open `http://localhost:8000/` or `http://localhost:8000/learning.html`. Progress is saved in the current browser's local storage. Local-only mode does not require account creation.

## Backend setup

Requires Node.js 20 or newer.

```sh
cd backend
npm install
cp .env.example .env
```

Edit `.env` with a unique admin password (16+ characters), exact frontend origin(s), a private data directory and the intended environment. Then run:

```sh
npm test
npm start
```

The health endpoint is `http://localhost:3000/health`.

## Frontend API configuration

Set the public API base in the root `config.js`:

```js
window.VA_CONFIG = { apiBaseURL: 'https://api.example.invalid' };
```

Replace the example with the actual HTTPS API URL. This file is public; never place secrets, API keys or admin credentials in it. The backend `CORS_ORIGINS` must list the exact origin serving the frontend (scheme, host and port).

## Production checklist

- Serve the frontend and API over HTTPS.
- Use a supported reverse proxy and configure trusted proxy behavior correctly before relying on client IP rate limits.
- Replace the prototype persistence/rate-limit model with an architecture suitable for expected concurrency.
- Keep `.env`, database files and backups outside the public web root.
- Test backup and restore.
- Add monitoring, structured logs and operational alerting.
- Review account creation, consent, privacy notice, retention and deletion workflows.
- Perform dependency, integration, accessibility, browser, load and security testing.
- Check the exact domain and CORS configuration before enabling account sync.
- Do not use production learner information in development fixtures.

This project is a development build. It is not penetration-tested or certified for production deployment.
